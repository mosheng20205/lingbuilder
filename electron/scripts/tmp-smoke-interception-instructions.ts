// 一次性验收：dist/cli.cjs stdio（换行分隔 JSON）→ 工具数 26 → instructions 含 Interception 第 34 条关键词。
import { spawn } from 'node:child_process';
import path from 'node:path';

const cli = path.resolve('dist/cli.cjs');
const workspace = path.resolve('..');
const child = spawn(process.execPath, [cli, 'ai-server', '--workspace', workspace, '--permission', 'preview', '--mcp', '--stdio-only'], {
    cwd: path.resolve('.'),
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
child.stderr.on('data', (c: Buffer) => process.stderr.write(c));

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
    clientInfo: { name: 'interception-smoke', version: '1.0.0' },
});
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
const instructions = String(init.result?.instructions || '');
const tools = await rpc('tools/list', {});
const toolNames = (tools.result?.tools || []).map((t: any) => t.name);

const checks: Array<[string, boolean]> = [
    ['工具数 = 26', toolNames.length === 26],
    ['instructions 含 硬件级键鼠驱动注入模块（lingbuilder.interception', instructions.includes('硬件级键鼠驱动注入模块（lingbuilder.interception')],
    ['instructions 含 拦截驱动_待重启生效', instructions.includes('拦截驱动_待重启生效')],
    ['instructions 含 硬件键盘_注入粘贴文本', instructions.includes('硬件键盘_注入粘贴文本')],
    ['instructions 含 禁止用于在线游戏', instructions.includes('禁止用于在线游戏')],
    ['instructions 含 module.info 查 lingbuilder.interception', instructions.includes('lingbuilder.module.info 查 lingbuilder.interception')],
];
let failed = 0;
for (const [name, ok] of checks) {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
    if (!ok) failed++;
}
console.log(`工具数实际值: ${toolNames.length}`);
child.kill();
process.exit(failed ? 1 : 0);
