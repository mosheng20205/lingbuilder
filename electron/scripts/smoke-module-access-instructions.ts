/**
 * stdio 握手验收（2026-11-25 收费模块门禁口径收紧批次）：
 * 真机拉起 dist/cli.cjs ai-server --stdio-only，断言
 * 1) 工具数仍为 26；
 * 2) InitializeResult.instructions 含第 16 条新口径（稳定前缀、只读工具不拦截、超时处置）与第 32 条禁止绕过红线，
 *    且第 27 条不再把直接写 window-designer.json 当作常规路径；
 * 3) edit.apply / edit.propose / lingcpp.diagnostics 的工具描述带稳定前缀或 moduleAuthorization；
 * 4) 在一个启用了收费模块、桥进程拿不到授权的临时工作区里，lingcpp.diagnostics 与 edit.propose 照常完成并带
 *    moduleAuthorization，edit.apply 被硬拦且报错点名工具与模块，审计日志留下 module-access 记录。
 * 不访问云端、不触碰真实工作区：工作区是临时目录，发现文件指向不存在的路径（代理不可达分支，
 * 避免扫到本机真实运行中的 IDE 而拿到授权）。
 * 运行：cd electron && npm run build:cli && npx tsx scripts/smoke-module-access-instructions.ts
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cli = path.resolve(import.meta.dirname, '../dist/cli.cjs');
if (!fs.existsSync(cli)) {
  console.error(`未找到 ${cli}，请先 npm run build:cli`);
  process.exit(1);
}
const moduleId = 'lingbuilder.new_emoji.ui';
const projectId = 'paid-smoke';
const relativeSource = `src/${projectId}/MainWindow.lcpp`;
const source = '.版本 2\n.程序集 窗口程序集_启动窗口\n\n.子程序 _窗口_创建完毕\n    调试输出("启动")\n';
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-smoke-module-access-'));

const write = (relativePath: string, content: string) => {
  const target = path.join(workspace, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
};
write(relativeSource, source);
write('.lingbuilder/solution.json', JSON.stringify({
  schemaVersion: 1, id: 'paid-smoke-solution', name: '收费模块冒烟', startupProjectId: projectId,
  projects: [{ id: projectId, name: '收费模块冒烟', type: 'visual-cpp', sourceRoot: `src/${projectId}`, configRoot: `config/${projectId}`, designerPath: `.lingbuilder/projects/${projectId}/window-designer.json` }]
}, null, 2));
write(`.lingbuilder/projects/${projectId}/project-modules.json`, JSON.stringify({
  schemaVersion: 1, enabledModuleIds: ['lingbuilder.win32.basic', moduleId], pinnedVersions: {}
}, null, 2));
// 只需一份能通过清单校验的最小模块：门禁按「项目已启用的收费模块 ID」判定，不依赖命令表。
write(`.lingbuilder/modules/${moduleId}/lingbuilder.module.json`, JSON.stringify({
  schemaVersion: 2, id: moduleId, name: 'new_emoji 冒烟桩', version: '2.0.0', category: '其他',
  description: 'stdio 握手冒烟用的收费模块桩。', contributes: { commands: [], docs: [], examples: [] },
  targets: [{ id: 'windows-msvc-win32', platform: 'windows', arch: 'win32', toolchain: 'msvc', includeDirs: [], headers: [], libs: [], runtimeFiles: [] }],
  bindings: { commands: [] }
}, null, 2));

const childEnv: NodeJS.ProcessEnv = { ...process.env, LINGBUILDER_LOCAL_AUTH_FILE: path.join(workspace, 'missing-local-auth.json') };
delete childEnv.LINGBUILDER_MODULE_ACCESS_STATE;
const child = spawn(process.execPath, [cli, 'ai-server', '--workspace', workspace, '--permission', 'preview', '--mcp', '--stdio-only'], {
  cwd: path.resolve(import.meta.dirname, '..'),
  env: childEnv,
  stdio: ['pipe', 'pipe', 'pipe']
});
const exited = new Promise<void>(resolve => child.once('exit', () => resolve()));
const finish = (code: number): never => {
  child.kill();
  exited.then(() => fs.rmSync(workspace, { recursive: true, force: true })).catch(() => undefined);
  process.exit(code);
};
setTimeout(() => {
  console.error('SMOKE_FAILED 握手超时（60 秒内没有完成全部调用）');
  finish(1);
}, 60_000).unref();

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
  clientInfo: { name: 'smoke-module-access-instructions', version: '0.0.0' },
});
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

const toolList: any[] = (await rpc('tools/list', {})).result?.tools ?? [];
const callTool = async (name: string, args: Record<string, unknown>) => {
  const response = await rpc('tools/call', { name, arguments: args });
  return { isError: response.result?.isError === true, text: String(response.result?.content?.[0]?.text ?? '') };
};

const diagnostics = await callTool('lingbuilder.lingcpp.diagnostics', { filePath: relativeSource, projectId });
const proposal = await callTool('lingbuilder.edit.propose', {
  filePath: relativeSource, projectId, instruction: '追加一行',
  files: [{ filePath: relativeSource, updatedSource: `${source}    调试输出("改")\n` }]
});
const proposalPayload = JSON.parse(proposal.text);
const apply = await callTool('lingbuilder.edit.apply', { proposalId: proposalPayload.proposal?.id, approved: true });
const auditPath = path.join(workspace, '.lingbuilder', 'ai-bridge-log.jsonl');
const audit = fs.existsSync(auditPath)
  ? fs.readFileSync(auditPath, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  : [];
const sourceUnchanged = fs.readFileSync(path.join(workspace, ...relativeSource.split('/')), 'utf8') === source;

const instructions = String(init.result?.instructions ?? '');
const describe = (name: string) => String(toolList.find(tool => tool.name === name)?.description ?? '');
let diagnosticsPayload: any;
try { diagnosticsPayload = JSON.parse(diagnostics.text); } catch { /* 下方断言兜底 */ }
let failed = 0;
const check = (name: string, ok: boolean, detail?: string) => {
  if (ok) console.log('PASS', name);
  else { failed += 1; console.log('FAIL', name, detail ?? ''); }
};

check('工具数 = 26', toolList.length === 26, `实际 ${toolList.length}`);
check('instructions 第16条稳定前缀', instructions.includes('收费模块授权未通过'));
check('instructions 第16条只读工具不拦截', instructions.includes('只读与提案类工具（lingcpp.diagnostics、edit.propose、modules.list）不拦截'));
check('instructions 第16条超时处置', instructions.includes('等 3 秒以上重试同一操作'));
check('instructions 第16条保留按需换发语义', instructions.includes('宿主在授权失败时会自动向 IDE 按需换发 Permit'));
check('instructions 第32条禁止绕过红线', instructions.includes('禁止绕过红线'));
check('instructions 第27条收口', !instructions.includes('或直接写 window-designer.json 时必读'));
check('edit.apply 描述带稳定前缀', describe('lingbuilder.edit.apply').includes('收费模块授权未通过'));
check('edit.propose 描述带 moduleAuthorization', describe('lingbuilder.edit.propose').includes('moduleAuthorization'));
check('lingcpp.diagnostics 描述带 moduleAuthorization', describe('lingbuilder.lingcpp.diagnostics').includes('moduleAuthorization'));

check('lingcpp.diagnostics 照常完成', diagnostics.isError === false && diagnosticsPayload?.ok === true, diagnostics.text.slice(0, 200));
check('lingcpp.diagnostics 带 moduleAuthorization', diagnosticsPayload?.moduleAuthorization?.blocked === true
  && String(diagnosticsPayload?.moduleAuthorization?.message ?? '').includes('收费模块授权未通过（只读放行）'));
check('edit.propose 照常创建提案', proposal.isError === false && typeof proposalPayload.proposal?.id === 'string', proposal.text.slice(0, 200));
check('edit.propose 提示后续 edit.apply 与构建会被拒', String(proposalPayload.moduleAuthorization?.message ?? '').includes('lingbuilder.edit.apply 与构建类工具会被拒绝'));
check('edit.apply 被硬拦', apply.isError === true, apply.text.slice(0, 200));
check('edit.apply 报错点名工具与模块', apply.text.includes('收费模块授权未通过：lingbuilder.edit.apply 被拒绝') && apply.text.includes(`「${moduleId}」`));
check('edit.apply 报错带禁止绕过', apply.text.includes('不要绕过'));
check('edit.apply 报错为代理不可达而非未购买', (apply.text.includes('本机授权代理不可达') || apply.text.includes('宿主启动时未取得授权')) && !apply.text.includes('购买'));
const applyDenial = audit.find((entry: any) => entry.action === 'lingbuilder.edit.apply' && entry.ok === false && entry.details?.kind === 'module-access');
check('审计留下 module-access 拒绝记录', applyDenial?.operation === 'write' && applyDenial?.details?.category === 'unreachable' && applyDenial?.target === moduleId,
  JSON.stringify(applyDenial ?? null).slice(0, 200));
check('只读放行不写拒绝审计', !audit.some((entry: any) => entry.ok === false && entry.action !== 'lingbuilder.edit.apply'));
check('被拒的提案没有落盘', sourceUnchanged);

console.log(failed === 0 ? 'SMOKE_OK' : `SMOKE_FAILED failed=${failed}`);
finish(failed === 0 ? 0 : 1);
