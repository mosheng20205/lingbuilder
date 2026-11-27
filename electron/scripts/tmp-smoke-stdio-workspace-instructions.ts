/**
 * stdio 握手验收（2026-11-23 工作区分型处置批次）：
 * 真机拉起 dist/cli.cjs ai-server --stdio-only，断言
 * 1) 工具数仍为 25；
 * 2) InitializeResult.instructions 第 15 条含宿主分型处置新口径；
 * 3) workspace.list 工具描述含写死绝对路径的处置分支；
 * 4) tools/call 回读 workspaceRoot 与传入工作区一致。
 * 运行：npx tsx scripts/tmp-smoke-stdio-workspace-instructions.ts
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cli = path.resolve(import.meta.dirname, '../dist/cli.cjs');
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-ws-instr-'));
const child = spawn(process.execPath, [cli, 'ai-server', '--workspace', workspace, '--permission', 'preview', '--mcp', '--stdio-only'], {
  cwd: path.resolve(import.meta.dirname, '..'),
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

const init = await rpc('initialize', {
  protocolVersion: '2024-11-05',
  capabilities: {},
  clientInfo: { name: 'tmp-smoke-workspace-instructions', version: '0.0.0' },
});
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

const tools = await rpc('tools/list', {});
const toolList = tools.result?.tools ?? [];
const workspaceListTool = toolList.find((tool: any) => tool.name === 'lingbuilder.workspace.list');
const call = await rpc('tools/call', { name: 'lingbuilder.workspace.list', arguments: {} });
let firstEntry: any;
try {
  const text = call.result?.content?.[0]?.text ?? '';
  firstEntry = JSON.parse(text)[0];
} catch (error) {
  console.log('workspace.list 响应解析失败:', error);
}

const instructions = String(init.result?.instructions ?? '');
let failed = 0;
const check = (name: string, ok: boolean, detail?: string) => {
  if (ok) console.log('PASS', name);
  else { failed += 1; console.log('FAIL', name, detail ?? ''); }
};

check('工具数 = 25', toolList.length === 25, `实际 ${toolList.length}`);
check('instructions 第15条含分型处置', instructions.includes('按接入配置分型处置'));
check('instructions 桌面宿主口径', instructions.includes('桌面宿主（Qoder/灵码系等当前目录不跟项目走的）'));
check('instructions --workspace 参数值口径', instructions.includes('stdio 模式下=--workspace 参数值'));
check('instructions 保留回归短语', instructions.includes('workspaceRoot 字段即当前 Bridge 工作区根绝对路径'));
check('workspace.list 描述含绝对路径处置分支', String(workspaceListTool?.description ?? '').includes('把用户级 MCP 配置中 lingbuilder 条目的 --workspace 改成当前项目绝对路径并完全退出重开宿主'));
check('workspace.list 描述含终端型分支', String(workspaceListTool?.description ?? '').includes('终端型宿主切换启动目录后重启 MCP 宿主'));
check('workspaceRoot 回读一致', firstEntry?.workspaceRoot === fs.realpathSync.native(path.resolve(workspace)), `实际 ${firstEntry?.workspaceRoot}`);
check('首项为 workspace 合成条目', firstEntry?.type === 'workspace');

child.kill();
console.log(failed === 0 ? 'SMOKE_OK' : `SMOKE_FAILED failed=${failed}`);
process.exit(failed === 0 ? 0 : 1);
