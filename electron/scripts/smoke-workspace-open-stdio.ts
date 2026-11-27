/**
 * workspace.open stdio 握手验收（2026-11-23，第 26 个 MCP 工具）：
 * 真机拉起 dist/cli.cjs ai-server --stdio-only，断言
 * 1) 工具数为 26 且含 lingbuilder.workspace.open，描述含「独立实例/approved=true」关键词；
 * 2) InitializeResult.instructions 第 15 条含 workspace.open 开窗出口；
 * 3) preview 权限未批准 → 中文权限错误；
 * 4) 路径不存在 → 中文报错、不静默建目录；
 * 5) LINGBUILDER_EXECUTABLE_PATH 指向假 exe + approved=true → 走到 spawn 并回报「启动 IDE 窗口失败」
 *    （证明解析链与权限门禁全通，且冒烟不会真开窗口）。
 * 运行：npx tsx scripts/smoke-workspace-open-stdio.ts
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cli = path.resolve(import.meta.dirname, '../dist/cli.cjs');
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-ws-open-'));
const child = spawn(process.execPath, [cli, 'ai-server', '--workspace', workspace, '--permission', 'preview', '--mcp', '--stdio-only'], {
  cwd: path.resolve(import.meta.dirname, '..'),
  env: { ...process.env, LINGBUILDER_EXECUTABLE_PATH: 'C:\\fake\\LingBuilder.exe' },
  stdio: ['pipe', 'pipe', 'pipe'],
});

let buffer = '';
const pending = new Map<number, (msg: any) => void>();
child.stdout.on('data', chunk => {
  buffer += String(chunk);
  let idx: number;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    try {
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        pending.get(msg.id)?.(msg);
        pending.delete(msg.id);
      }
    } catch { /* 忽略非 JSON 行 */ }
  }
});
child.stderr.on('data', chunk => process.stderr.write(chunk));

let nextId = 1;
function rpc(method: string, params: unknown): Promise<any> {
  return new Promise(resolve => {
    const id = nextId++;
    pending.set(id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}

function callTool(name: string, args: Record<string, unknown>): Promise<any> {
  return rpc('tools/call', { name, arguments: args });
}

const failures: string[] = [];
function check(label: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(label);
}

async function main() {
  const init = await rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'workspace-open-smoke', version: '0.0.1' }
  });
  await rpc('notifications/initialized', {});
  const instructions: string = init.result?.instructions || '';

  const tools = await rpc('tools/list', {});
  const list: Array<{ name: string; description?: string }> = tools.result?.tools || [];
  check('工具数 26', list.length === 26, `实际 ${list.length}`);
  const openTool = list.find(tool => tool.name === 'lingbuilder.workspace.open');
  check('workspace.open 已注册', Boolean(openTool));
  check('描述含「独立实例」', /独立实例/u.test(openTool?.description || ''));
  check('描述含「不会静默创建目录」', /不会静默创建目录/u.test(openTool?.description || ''));
  check('instructions 第 15 条含 workspace.open', /lingbuilder\.workspace\.open/u.test(instructions));
  check('instructions 含「绝不关闭或打断」口径', /绝不关闭或打断现有进程/u.test(instructions));

  const missingPath = await callTool('lingbuilder.workspace.open', {});
  check('缺 workspacePath 报中文错误', String(missingPath.result?.content?.[0]?.text || missingPath.result || '').includes('缺少 workspacePath')
    || /缺少 workspacePath/u.test(String(missingPath.result?.content?.[0]?.text || '')), String(missingPath.result?.content?.[0]?.text || ''));

  const unapproved = await callTool('lingbuilder.workspace.open', { workspacePath: workspace });
  const unapprovedText = String(unapproved.result?.content?.[0]?.text || '');
  check('preview 未批准被拒', /approved=true/u.test(unapprovedText), unapprovedText);

  const notExists = await callTool('lingbuilder.workspace.open', { workspacePath: path.join(workspace, '不存在'), approved: true });
  const notExistsText = String(notExists.result?.content?.[0]?.text || '');
  check('路径不存在报错且带修法', /工作区路径不存在/u.test(notExistsText) && /不会静默创建目录/u.test(notExistsText), notExistsText);

  const spawnFail = await callTool('lingbuilder.workspace.open', { workspacePath: workspace, approved: true });
  const spawnFailText = String(spawnFail.result?.content?.[0]?.text || '');
  check('假 exe 走到 spawn 并中文报错', /启动 IDE 窗口失败/u.test(spawnFailText), spawnFailText);

  child.kill();
  console.log(failures.length === 0 ? '\nSMOKE OK：workspace.open stdio 全链验收通过（26 工具）。' : `\nSMOKE FAILED：${failures.length} 项未过。`);
  process.exitCode = failures.length === 0 ? 0 : 1;
  fs.rmSync(workspace, { recursive: true, force: true });
}

const readyWait = setInterval(() => {
  if (child.stdout.readable && (child.exitCode === null)) {
    clearInterval(readyWait);
    void main();
  }
}, 200);
const fallbackTimer = setTimeout(() => {
  if (!child.stdout.readable) {
    console.error('SMOKE FAILED：CLI 未就绪（stdio 未打开）。');
    child.kill();
    process.exit(1);
  }
}, 15000);
fallbackTimer.unref();
