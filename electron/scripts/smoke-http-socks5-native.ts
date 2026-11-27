// Node | ≥ 20.11（用到 import.meta.dirname）+ tsx | TypeScript
// 运行：cd electron && npx tsx scripts/smoke-http-socks5-native.ts
// 依赖：本机 Visual Studio（MSBuild + x86/x64 构建工具）；场景 6 需要外网（无外网自动跳过并在输出注明）。
//
// lingbuilder.net.http-client 2.4.0 纯 WinHTTP 路径 SOCKS5 本地中继的真机冒烟：
// 生成 Win32 工程（不调 HTTP客户端_设置TLS指纹，确保走纯 WinHTTP + 本地中继）→ MSBuild 编译 Win32 与 x64 →
// 异步运行两个平台的 exe → 断言退出码 0、报告全部通过，且 Node 侧假 SOCKS5 服务记录到的 CONNECT 目标 /
// RFC 1929 认证 / 入站连接数与场景一一对应。
// 目标地址用本机非回环 IPv4（WinHTTP 对回环目标无条件直连，回环目标测不到中继），目标 HTTP 服务只监听
// 127.0.0.1：非回环 IP 只出现在 CONNECT 目标串里，假 SOCKS5 收到 CONNECT 后改连 127.0.0.1:<端口>。

import assert from 'node:assert/strict';
import { execFile, type ExecFileException } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import type { InstalledModule } from '../src/services/modules/types';
import { exportModuleNativeDependencies } from '../src/services/modules/nativeDependencyService';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { LingWindowProject } from '../src/services/windowDesigner/types';
import { exportVisualStudioProject } from '../src/services/windowDesigner/visualStudioProjectExporter';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const projectDir = path.resolve(repoRoot, '.lingbuilder-build', 'http-socks5-native-smoke');
const REPORT_FILE_NAME = 'http-socks5-native-smoke.txt';
const PLATFORMS = ['Win32', 'x64'] as const;

const SOCKS_USER = 'lb-user';
const SOCKS_PASSWORD = 'lb-secret';

interface ProcessResult {
  /** 0 = 正常退出；其它数字 = 进程退出码；null = 没能正常结束（启动失败、超时或被终止）。 */
  exitCode: number | null;
  stdout: string;
  stderr: string;
  error?: ExecFileException;
}

// MSBuild / MSVC 的输出编码跟随系统代码页：UTF-8 代码页下是 UTF-8，中文传统代码页下是 GBK。
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const GBK_DECODER = (() => { try { return new TextDecoder('gbk'); } catch { return new TextDecoder('utf-8'); } })();

function decodeOutput(chunk: string | Buffer): string {
  if (typeof chunk === 'string') return chunk;
  try { return UTF8_DECODER.decode(chunk); } catch { return GBK_DECODER.decode(chunk); }
}

function runProcess(command: string, args: string[], options: { cwd: string; timeout: number }): Promise<ProcessResult> {
  return new Promise(resolve => {
    // 必须异步（execFile + 回调）：假服务与驱动在同一个 Node 进程，spawnSync 会卡死事件循环，服务永远 accept 不了。
    execFile(command, args, { cwd: options.cwd, windowsHide: true, timeout: options.timeout, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      const result: ProcessResult = { exitCode: null, stdout: decodeOutput(stdout), stderr: decodeOutput(stderr), error: error || undefined };
      if (!error) result.exitCode = 0;
      else if (typeof error.code === 'number') result.exitCode = error.code;
      resolve(result);
    });
  });
}

async function findMsBuild(): Promise<string> {
  const vswhere = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  const lookup = await runProcess(vswhere, ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'], { cwd: repoRoot, timeout: 60 * 1000 });
  if (lookup.exitCode !== 0 || !lookup.stdout.trim()) throw new Error(`找不到 Visual Studio C++ 构建工具（vswhere 退出码 ${lookup.exitCode}）：\n${lookup.stdout}\n${lookup.stderr}`);
  return path.join(lookup.stdout.trim(), 'MSBuild', 'Current', 'Bin', 'MSBuild.exe');
}

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

const listenPort = (server: net.Server | http.Server) => new Promise<number>((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => resolve((server.address() as net.AddressInfo).port));
});

// ---------------- 假目标 HTTP 服务（只监听 127.0.0.1） ----------------

async function startTargetServer(body: string): Promise<{ server: http.Server; port: number; hits: () => number }> {
  const state = { hits: 0 };
  const server = http.createServer((request, response) => {
    state.hits += 1;
    response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
    response.end(body);
  });
  const port = await listenPort(server);
  return { server, port, hits: () => state.hits };
}

// ---------------- 假 SOCKS5（RFC 1928 无认证 + RFC 1929 用户名密码） ----------------

interface FakeSocks5 {
  server: net.Server;
  port: number;
  requiresAuth: boolean;
  connectTargets: Map<string, number>;
  authEvents: Array<{ user: string; success: boolean }>;
  totalInbound: number;
  rejectTargets: Set<string>;
}

async function startFakeSocks5(options: {
  requiresAuth: boolean;
  user?: string;
  password?: string;
  rejectTargets?: string[];
  /** CONNECT 目标 host 命中这些本机地址时改连 127.0.0.1（目标服务只监听回环）。 */
  localHosts: string[];
}): Promise<FakeSocks5> {
  const fake: FakeSocks5 = {
    server: undefined as unknown as net.Server,
    port: 0,
    requiresAuth: options.requiresAuth,
    connectTargets: new Map(),
    authEvents: [],
    totalInbound: 0,
    rejectTargets: new Set(options.rejectTargets || [])
  };
  fake.server = net.createServer(socket => {
    fake.totalInbound += 1;
    let upstream: net.Socket | null = null;
    let stage: 'greeting' | 'auth' | 'command' | 'tunnel' = 'greeting';
    let buffered = Buffer.alloc(0);
    socket.on('error', () => {});
    socket.on('close', () => { if (upstream) upstream.destroy(); });
    socket.on('data', chunk => {
      if (stage === 'tunnel') { if (upstream) upstream.write(chunk); return; }
      buffered = Buffer.concat([buffered, chunk]);
      if (stage === 'greeting') {
        if (buffered.length < 2) return;
        const nmethods = buffered[1];
        if (buffered.length < 2 + nmethods) return;
        buffered = buffered.subarray(2 + nmethods);
        socket.write(Buffer.from([5, fake.requiresAuth ? 2 : 0]));
        stage = fake.requiresAuth ? 'auth' : 'command';
        return tryCommand();
      }
      if (stage === 'auth') {
        if (buffered.length < 2) return;
        const ulen = buffered[1];
        if (buffered.length < 2 + ulen + 1) return;
        const plen = buffered[2 + ulen];
        if (buffered.length < 3 + ulen + plen) return;
        const user = buffered.subarray(2, 2 + ulen).toString('utf8');
        const password = buffered.subarray(3 + ulen, 3 + ulen + plen).toString('utf8');
        buffered = buffered.subarray(3 + ulen + plen);
        const success = user === (options.user || '') && password === (options.password || '');
        fake.authEvents.push({ user, success });
        socket.write(Buffer.from([1, success ? 0 : 1]));
        if (!success) { socket.end(); return; }
        stage = 'command';
        return tryCommand();
      }
      return tryCommand();
    });
    const tryCommand = () => {
      if (buffered.length < 5) return;
      const atyp = buffered[3];
      let host = '';
      let port = 0;
      let consumed = 0;
      if (atyp === 1) {
        if (buffered.length < 10) return;
        host = `${buffered[4]}.${buffered[5]}.${buffered[6]}.${buffered[7]}`;
        port = (buffered[8] << 8) | buffered[9];
        consumed = 10;
      } else if (atyp === 3) {
        const length = buffered[4];
        if (buffered.length < 5 + length + 2) return;
        host = buffered.subarray(5, 5 + length).toString('utf8');
        port = (buffered[5 + length] << 8) | buffered[6 + length];
        consumed = 7 + length;
      } else if (atyp === 4) {
        if (buffered.length < 22) return;
        host = Array.from(buffered.subarray(4, 20)).join('.');
        port = (buffered[20] << 8) | buffered[21];
        consumed = 22;
      } else {
        socket.end();
        return;
      }
      buffered = buffered.subarray(consumed);
      const target = `${host}:${port}`;
      fake.connectTargets.set(target, (fake.connectTargets.get(target) || 0) + 1);
      if (fake.rejectTargets.has(target)) {
        // REP=5 连接被拒；BND.ADDR/BND.PORT 照常给全 0（中继必须读完）。
        socket.write(Buffer.from([5, 5, 0, 1, 0, 0, 0, 0, 0, 0]));
        setTimeout(() => socket.end(), 50);
        return;
      }
      const connectHost = options.localHosts.includes(host) ? '127.0.0.1' : host;
      upstream = net.connect(port, connectHost, () => {
        socket.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0]));
        if (buffered.length) upstream?.write(buffered);
        stage = 'tunnel';
      });
      upstream.on('data', data => socket.write(data));
      upstream.on('close', () => socket.end());
      upstream.on('error', () => socket.destroy());
    };
  });
  fake.port = await listenPort(fake.server);
  return fake;
}

// ---------------- .lcpp 源码组装 ----------------

interface SourceBuild {
  source: string;
  expectedChecks: number;
  internetScenario: boolean;
}

function buildSource(config: {
  lanIp: string;
  noAuthPort: number;
  authPort: number;
  plainAPort: number;
  reusePort: number;
  rejectPort: number;
  internetScenario: boolean;
}): SourceBuild {
  const { lanIp, noAuthPort, authPort, plainAPort, reusePort, rejectPort } = config;
  const lines: string[] = [];
  let expectedChecks = 0;
  const lcpp = (statement: string) => lines.push(`        ${statement}`);
  const inline = (statement: string) => lines.push(`        @ ${statement}`);
  const expect = (statement: string) => { expectedChecks += 1; inline(`${statement};`); };

  lines.push('类 MainWindow', '    事件 _MainWindow_创建完毕()');

  inline('std::vector<std::string> failures;');
  inline('std::vector<std::string> diag;');
  inline('int checkCount = 0;');
  inline('auto check = [&](bool value, const char* name) { ++checkCount; if (!value) failures.emplace_back(name); };');
  inline('auto requestError = [this](long long request) { return std::wstring(HTTP客户端_取请求错误(request)); };');
  inline('auto bodyText = [this](long long request) { return std::wstring(HTTP客户端_取响应文本编码(request, L"UTF-8")); };');
  inline('auto containsText = [](const std::wstring& text, const wchar_t* needle) { return text.find(needle) != std::wstring::npos; };');
  // 失败诊断：把错误原文/状态码/响应头写进 diag 区（不影响 OK/FAIL），Node 侧直接可读。
  inline('auto dumpError = [&](const char* tag, long long request) { diag.emplace_back(std::string(tag) + " ok=" + (HTTP客户端_请求是否成功(request) ? "1" : "0") + " status=" + std::to_string(HTTP客户端_取响应状态码(request)) + " sys=" + std::to_string(HTTP客户端_取系统错误码(request)) + " err=" + LB_WideToUtf8(requestError(request).c_str())); };');

  // 场景 1：客户端级 socks5:// 代理，GET 非回环目标成功，假代理记录到 CONNECT。
  lcpp(`局部 HTTP客户端 客户端A = HTTP客户端_创建客户端()`);
  lcpp(`HTTP客户端_设置超时(客户端A, 5000, 5000, 8000, 8000)`);
  lcpp(`HTTP客户端_设置代理(客户端A, 2, "socks5://127.0.0.1:${noAuthPort}", "")`);
  lcpp(`局部 HTTP客户端请求 请求A = HTTP客户端_创建请求(客户端A, "GET", "http://${lanIp}:${plainAPort}/plain-a")`);
  lcpp(`HTTP客户端_执行同步(请求A)`);
  expect(`check(HTTP客户端_请求是否成功(请求A) && HTTP客户端_取响应状态码(请求A) == 200, "S1/客户端级socks5-成功")`);
  expect(`check(bodyText(请求A) == L"relay-plain-a-ok", "S1/客户端级socks5-正文")`);
  expect(`check(requestError(请求A).empty(), "S1/客户端级socks5-无错误")`);

  // 场景 2：客户端级凭据认证成功 + 错误密码负例（RFC 1929）。
  lcpp(`局部 HTTP客户端 客户端B = HTTP客户端_创建客户端()`);
  lcpp(`HTTP客户端_设置超时(客户端B, 5000, 5000, 8000, 8000)`);
  lcpp(`HTTP客户端_设置代理(客户端B, 2, "socks5://127.0.0.1:${authPort}", "")`);
  lcpp(`HTTP客户端_设置代理凭据(客户端B, "${SOCKS_USER}", "${SOCKS_PASSWORD}")`);
  lcpp(`局部 HTTP客户端请求 请求B = HTTP客户端_创建请求(客户端B, "GET", "http://${lanIp}:${plainAPort}/plain-b")`);
  lcpp(`HTTP客户端_执行同步(请求B)`);
  expect(`check(HTTP客户端_请求是否成功(请求B) && HTTP客户端_取响应状态码(请求B) == 200 && bodyText(请求B) == L"relay-plain-a-ok", "S2/客户端级凭据-成功")`);
  lcpp(`局部 HTTP客户端 客户端C = HTTP客户端_创建客户端()`);
  lcpp(`HTTP客户端_设置超时(客户端C, 3000, 3000, 5000, 5000)`);
  lcpp(`HTTP客户端_设置代理(客户端C, 2, "socks5://127.0.0.1:${authPort}", "")`);
  lcpp(`HTTP客户端_设置代理凭据(客户端C, "${SOCKS_USER}", "wrong-password")`);
  lcpp(`局部 HTTP客户端请求 请求C = HTTP客户端_创建请求(客户端C, "GET", "http://${lanIp}:${plainAPort}/plain-c")`);
  lcpp(`HTTP客户端_执行同步(请求C)`);
  expect(`check(!HTTP客户端_请求是否成功(请求C) && containsText(requestError(请求C), L"SOCKS5 代理认证失败（用户名或密码错误）"), "S2/错误密码-请求错误")`);
  expect(`check(HTTP客户端_取系统错误码(请求C) == 12015, "S2/错误密码-系统错误码")`);

  // 场景 3：地址内联 socks5://user:pass@host:port。
  lcpp(`局部 HTTP客户端 客户端D = HTTP客户端_创建客户端()`);
  lcpp(`HTTP客户端_设置超时(客户端D, 5000, 5000, 8000, 8000)`);
  lcpp(`HTTP客户端_设置代理(客户端D, 2, "socks5://${SOCKS_USER}:${SOCKS_PASSWORD}@127.0.0.1:${authPort}", "")`);
  lcpp(`局部 HTTP客户端请求 请求D = HTTP客户端_创建请求(客户端D, "GET", "http://${lanIp}:${plainAPort}/plain-d")`);
  lcpp(`HTTP客户端_执行同步(请求D)`);
  expect(`check(HTTP客户端_请求是否成功(请求D) && HTTP客户端_取响应状态码(请求D) == 200 && bodyText(请求D) == L"relay-plain-a-ok", "S3/内联凭据-成功")`);

  // 场景 4：请求级 HTTP客户端请求_设置代理（无认证）+ 请求级凭据（认证代理）。
  lcpp(`局部 HTTP客户端 客户端E = HTTP客户端_创建客户端()`);
  lcpp(`HTTP客户端_设置超时(客户端E, 5000, 5000, 8000, 8000)`);
  lcpp(`局部 HTTP客户端请求 请求E = HTTP客户端_创建请求(客户端E, "GET", "http://${lanIp}:${plainAPort}/plain-e")`);
  lcpp(`HTTP客户端请求_设置代理(请求E, "socks5://127.0.0.1:${noAuthPort}")`);
  lcpp(`HTTP客户端_执行同步(请求E)`);
  expect(`check(HTTP客户端_请求是否成功(请求E) && HTTP客户端_取响应状态码(请求E) == 200 && bodyText(请求E) == L"relay-plain-a-ok", "S4/请求级代理-成功")`);
  lcpp(`局部 HTTP客户端 客户端F = HTTP客户端_创建客户端()`);
  lcpp(`HTTP客户端_设置超时(客户端F, 5000, 5000, 8000, 8000)`);
  lcpp(`局部 HTTP客户端请求 请求F = HTTP客户端_创建请求(客户端F, "GET", "http://${lanIp}:${plainAPort}/plain-f")`);
  lcpp(`HTTP客户端请求_设置代理(请求F, "socks5://127.0.0.1:${authPort}")`);
  lcpp(`HTTP客户端请求_设置代理凭据(请求F, "${SOCKS_USER}", "${SOCKS_PASSWORD}")`);
  lcpp(`HTTP客户端_执行同步(请求F)`);
  expect(`check(HTTP客户端_请求是否成功(请求F) && HTTP客户端_取响应状态码(请求F) == 200 && bodyText(请求F) == L"relay-plain-a-ok", "S4/请求级凭据-成功")`);

  // 场景 5：被拒目标（假代理对指定目标回 REP=5）→ 请求错误与系统错误码 + 客户端错误镜像。
  lcpp(`局部 HTTP客户端 客户端R = HTTP客户端_创建客户端()`);
  lcpp(`HTTP客户端_设置超时(客户端R, 3000, 3000, 5000, 5000)`);
  lcpp(`HTTP客户端_设置代理(客户端R, 2, "socks5://127.0.0.1:${noAuthPort}", "")`);
  lcpp(`局部 HTTP客户端请求 请求R = HTTP客户端_创建请求(客户端R, "GET", "http://${lanIp}:${rejectPort}/plain-r")`);
  lcpp(`HTTP客户端_执行同步(请求R)`);
  expect(`check(!HTTP客户端_请求是否成功(请求R) && containsText(requestError(请求R), L"SOCKS5 代理拒绝连接（REP=5）"), "S5/拒绝目标-请求错误")`);
  expect(`check(HTTP客户端_取系统错误码(请求R) == 12029, "S5/拒绝目标-系统错误码")`);
  expect(`check(containsText(HTTP客户端_取客户端错误(客户端R), L"SOCKS5 代理拒绝连接（REP=5）"), "S5/拒绝目标-客户端错误镜像")`);

  // 场景 6（可选）：HTTPS 经 CONNECT 隧道访问真实公网站点。
  if (config.internetScenario) {
    lcpp(`局部 HTTP客户端 客户端G = HTTP客户端_创建客户端()`);
    lcpp(`HTTP客户端_设置超时(客户端G, 5000, 8000, 15000, 15000)`);
    lcpp(`HTTP客户端_设置代理(客户端G, 2, "socks5://127.0.0.1:${noAuthPort}", "")`);
    lcpp(`局部 HTTP客户端请求 请求G = HTTP客户端_创建请求(客户端G, "GET", "https://www.baidu.com/")`);
    lcpp(`HTTP客户端_执行同步(请求G)`);
    expect(`check(HTTP客户端_请求是否成功(请求G) && HTTP客户端_取响应状态码(请求G) == 200, "S6/HTTPS隧道-成功")`);
  }

  // 场景 7：连接复用治理——同一客户端连续 3 个明文请求全部成功，Node 侧断言入站连接数=3。
  lcpp(`局部 HTTP客户端 客户端H = HTTP客户端_创建客户端()`);
  lcpp(`HTTP客户端_设置超时(客户端H, 5000, 5000, 8000, 8000)`);
  lcpp(`HTTP客户端_设置代理(客户端H, 2, "socks5://127.0.0.1:${noAuthPort}", "")`);
  lcpp(`局部 HTTP客户端请求 请求H1 = HTTP客户端_创建请求(客户端H, "GET", "http://${lanIp}:${reusePort}/reuse-1")`);
  lcpp(`HTTP客户端_执行同步(请求H1)`);
  lcpp(`局部 HTTP客户端请求 请求H2 = HTTP客户端_创建请求(客户端H, "GET", "http://${lanIp}:${reusePort}/reuse-2")`);
  lcpp(`HTTP客户端_执行同步(请求H2)`);
  lcpp(`局部 HTTP客户端请求 请求H3 = HTTP客户端_创建请求(客户端H, "GET", "http://${lanIp}:${reusePort}/reuse-3")`);
  lcpp(`HTTP客户端_执行同步(请求H3)`);
  expect(`check(HTTP客户端_请求是否成功(请求H1) && HTTP客户端_请求是否成功(请求H2) && HTTP客户端_请求是否成功(请求H3), "S7/复用三连-全部成功")`);
  expect(`check(bodyText(请求H1) == L"relay-reuse-ok" && bodyText(请求H3) == L"relay-reuse-ok", "S7/复用三连-正文")`);

  // 失败诊断（不影响 checks 计数）：把每个请求的 status/sys/err 明细写进报告 diag 区。
  inline(`dumpError("DIAG-A", 请求A); dumpError("DIAG-B", 请求B); dumpError("DIAG-C", 请求C); dumpError("DIAG-D", 请求D);`);
  inline(`dumpError("DIAG-E", 请求E); dumpError("DIAG-F", 请求F); dumpError("DIAG-R", 请求R);`);
  inline(`dumpError("DIAG-H1", 请求H1); dumpError("DIAG-H3", 请求H3);`);
  if (config.internetScenario) inline(`dumpError("DIAG-G", 请求G);`);
  inline(`diag.emplace_back("DIAG-headers-A=[" + LB_WideToUtf8(std::wstring(HTTP客户端_取全部响应头(请求A)).c_str()) + "]");`);

  inline(`std::ofstream report("${REPORT_FILE_NAME}", std::ios::binary | std::ios::trunc);`);
  inline('report << "checks=" << checkCount << std::endl;');
  inline('if (failures.empty()) report << "OK" << std::endl; else { report << "FAIL" << std::endl; for (const auto& failure : failures) report << failure << std::endl; }');
  inline('for (const auto& line : diag) report << line << std::endl;');
  inline('report.close();');
  inline('ExitProcess(failures.empty() ? 0 : 9);');

  lines.push('    结束', '结束类');
  return { source: lines.join('\n'), expectedChecks, internetScenario: config.internetScenario };
}

// ---------------- 主流程 ----------------

async function main() {
  if (!projectDir.startsWith(`${repoRoot}${path.sep}`)) throw new Error('SOCKS5 冒烟测试目录越出工作区。');

  // ---- 0. 目标 IP（第一个非内部 IPv4）与外网探测 ----
  const lanIp = Object.values(os.networkInterfaces()).flat().find(item => item && item.family === 'IPv4' && !item.internal)?.address;
  if (!lanIp) throw new Error('本机没有非回环 IPv4 地址，无法构造 SOCKS5 目标（回环目标会被 WinHTTP 直连绕过）。');
  let internetScenario = false;
  try {
    const response = await fetch('https://www.baidu.com/', { signal: AbortSignal.timeout(8000) });
    internetScenario = response.status === 200;
  } catch {
    internetScenario = false;
  }
  console.log(`目标 IP=${lanIp}；外网场景=${internetScenario ? '启用' : '跳过（无外网）'}。`);

  // ---- 1. 起假目标与假 SOCKS5 ----
  const plainTarget = await startTargetServer('relay-plain-a-ok');
  const reuseTarget = await startTargetServer('relay-reuse-ok');
  const localHosts = [lanIp, 'localhost', ...Object.values(os.networkInterfaces()).flat().filter(item => item && item.family === 'IPv4' && !item.internal).map(item => item!.address)];
  const noAuthSocks = await startFakeSocks5({ requiresAuth: false, localHosts, rejectTargets: [`${lanIp}:9`] });
  const authSocks = await startFakeSocks5({ requiresAuth: true, user: SOCKS_USER, password: SOCKS_PASSWORD, localHosts });
  const rejectPort = 9; // 无监听的保留端口：假代理按目标串直接回 REP=5，从不真正连接。
  console.log(`假 SOCKS5：无认证=${noAuthSocks.port} 认证=${authSocks.port}；目标：明文=${plainTarget.port} 复用=${reuseTarget.port} 拒绝=${lanIp}:${rejectPort}。`);

  // ---- 2. 组装源码并生成工程 ----
  const built = buildSource({ lanIp, noAuthPort: noAuthSocks.port, authPort: authSocks.port, plainAPort: plainTarget.port, reusePort: reuseTarget.port, rejectPort, internetScenario });
  const enabledModules = [builtin('lingbuilder.win32.basic'), builtin('lingbuilder.net.http-client')];
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'http-socks5-native-smoke',
    name: 'HTTP SOCKS5 原生冒烟测试',
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: 'HTTP SOCKS5 原生冒烟测试', width: 420, height: 240, background: '#202028', description: '验证纯 WinHTTP 路径 SOCKS5 本地中继', controls: [] }]
  };
  const generated = generateLingCppNativeWin32Project(project, { enabledModules, lingCppSourceCode: built.source });
  if (generated.blockingDiagnostics.length) throw new Error(`SOCKS5 冒烟源码生成被阻断：\n${generated.blockingDiagnostics.join('\n')}`);
  const mainCpp = generated.files.filter(file => file.relativePath === 'main.cpp' || file.relativePath === 'lingbuilder_runtime.h').map(file => file.content).join('\n');
  for (const symbol of ['HTTP客户端_设置代理(', 'HTTP客户端_设置代理凭据(', 'HTTP客户端请求_设置代理(', 'HTTP客户端请求_设置代理凭据(', 'LingHttpClientSocks5Relay']) {
    if (!mainCpp.includes(symbol)) throw new Error(`生成的 main.cpp/lingbuilder_runtime.h 缺少 ${symbol}`);
  }
  console.log(`源码就绪：${built.expectedChecks} 条断言（外网场景${internetScenario ? '含' : '不含'}），main.cpp ${mainCpp.length} 字符。`);

  await fs.rm(projectDir, { recursive: true, force: true });
  await fs.mkdir(projectDir, { recursive: true });
  for (const file of generated.files) {
    const target = path.resolve(projectDir, file.relativePath);
    if (!target.startsWith(`${projectDir}${path.sep}`)) throw new Error(`生成文件越界：${file.relativePath}`);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, file.content, 'utf8');
  }
  const dependencyDiagnostics = await exportModuleNativeDependencies(enabledModules, projectDir);
  if (dependencyDiagnostics.length) throw new Error(dependencyDiagnostics.join('\n'));
  await fs.mkdir(path.join(projectDir, 'resources'), { recursive: true });
  await fs.copyFile(path.join(repoRoot, 'image', 'lingbuilder-ide-icon-v1.ico'), path.join(projectDir, 'resources', 'lingbuilder-app.ico'));
  const exported = await exportVisualStudioProject({ projectDir, projectId: project.id, generatedFiles: generated.files, enabledModules });

  // ---- 3. MSBuild 编译 Win32 与 x64 ----
  const msbuild = await findMsBuild();
  for (const platform of PLATFORMS) {
    const build = await runProcess(msbuild, [exported.solutionPath, '/m', '/t:Build', '/p:Configuration=Release', `/p:Platform=${platform}`, '/v:minimal'], { cwd: projectDir, timeout: 10 * 60 * 1000 });
    if (build.exitCode !== 0) throw new Error(`MSBuild ${platform} 编译失败（退出码 ${build.exitCode}）：\n${build.stdout}\n${build.stderr}`);
    console.log(`[${platform}] 编译成功。`);
    if (build.stdout.trim()) console.log(build.stdout.trim());
  }

  // ---- 4. 异步运行两个平台的 exe：退出码 0、报告断言数一致、假代理增量对拍 ----
  const reports: Record<string, string> = {};
  const plainKey = `${lanIp}:${plainTarget.port}`;
  const reuseKey = `${lanIp}:${reuseTarget.port}`;
  const rejectKey = `${lanIp}:${rejectPort}`;
  interface SocksSnapshot { noAuth: Map<string, number>; authEvents: Array<{ user: string; success: boolean }>; reuseHits: number; }
  const snapshotSocks = (): SocksSnapshot => ({ noAuth: new Map(noAuthSocks.connectTargets), authEvents: [...authSocks.authEvents], reuseHits: reuseTarget.hits() });
  const deltaOf = (map: Map<string, number>, before: Map<string, number>, key: string) => (map.get(key) || 0) - (before.get(key) || 0);
  const dumpSocksObservations = () => console.error('假 SOCKS5 观察：' + JSON.stringify({
    noAuth: Object.fromEntries(noAuthSocks.connectTargets),
    noAuthInbound: noAuthSocks.totalInbound,
    auth: Object.fromEntries(authSocks.connectTargets),
    authEvents: authSocks.authEvents
  }, null, 2));
  for (const platform of PLATFORMS) {
    const executable = path.join(projectDir, platform, 'Release', 'bin', `${exported.projectName}.exe`);
    const cwd = path.dirname(executable);
    // 两平台共用同一组假服务：每平台跑 exe 前后各拍一次快照，按平台增量断言。
    const before = snapshotSocks();
    const run = await runProcess(executable, [], { cwd, timeout: 3 * 60 * 1000 });
    const report = await fs.readFile(path.join(cwd, REPORT_FILE_NAME), 'utf8').catch(() => '');
    const reportLines = report.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const executedChecks = Number(/checks=(\d+)/.exec(reportLines[0] || '')?.[1]);
    const failedChecks = reportLines.slice(2);
    try {
      if (run.exitCode === null) throw new Error(`${platform} exe 未能正常结束（启动失败或超时）：${run.error?.message || '未知错误'}`);
      if (run.exitCode !== 0) throw new Error(`${platform} exe 退出码 ${run.exitCode}，SOCKS5 原生验证失败：\n${failedChecks.length ? failedChecks.join('\n') : report || '（exe 没有写出报告）'}`);
      if (reportLines[1] !== 'OK') throw new Error(`${platform} exe 报告异常：\n${report || '（exe 没有写出报告）'}`);
      if (!Number.isInteger(executedChecks) || executedChecks !== built.expectedChecks) throw new Error(`${platform} exe 执行的断言数 ${Number.isInteger(executedChecks) ? executedChecks : '未知'} 与脚本登记的 ${built.expectedChecks} 不一致。\n${report}`);
      const plainDelta = deltaOf(noAuthSocks.connectTargets, before.noAuth, plainKey);
      const reuseDelta = deltaOf(noAuthSocks.connectTargets, before.noAuth, reuseKey);
      const rejectDelta = deltaOf(noAuthSocks.connectTargets, before.noAuth, rejectKey);
      const baiduDelta = deltaOf(noAuthSocks.connectTargets, before.noAuth, 'www.baidu.com:443');
      const authEventsDelta = authSocks.authEvents.slice(before.authEvents.length);
      const authSuccessDelta = authEventsDelta.filter(item => item.success).length;
      const authFailureDelta = authEventsDelta.filter(item => !item.success).length;
      const reuseHitsDelta = reuseTarget.hits() - before.reuseHits;
      assert.ok(plainDelta >= 1, `[${platform}] 假代理没有记录到场景 1 的 CONNECT ${plainKey}`);
      assert.equal(rejectDelta, 1, `[${platform}] 场景 5 被拒目标的 CONNECT 应恰好 1 次，实际 ${rejectDelta}`);
      assert.equal(reuseDelta, 3, `[${platform}] 场景 7 复用目标应恰好 3 条入站连接（3 明文请求 3 连接），实际 ${reuseDelta}：${JSON.stringify([...noAuthSocks.connectTargets])}`);
      assert.equal(reuseHitsDelta, 3, `[${platform}] 复用目标服务应恰好收到 3 个请求，实际 ${reuseHitsDelta}`);
      assert.equal(authSuccessDelta, 3, `[${platform}] RFC 1929 认证成功应 3 次（客户端级/内联/请求级），实际 ${authSuccessDelta}`);
      assert.equal(authFailureDelta, 1, `[${platform}] RFC 1929 错误密码应 1 次，实际 ${authFailureDelta}`);
      assert.ok(authEventsDelta.filter(item => !item.success).every(item => item.user === SOCKS_USER), `[${platform}] 错误密码负例应携带同一用户名`);
      if (internetScenario) {
        assert.ok(baiduDelta >= 1, `[${platform}] 场景 6 应记录到 CONNECT www.baidu.com:443`);
      }
    } catch (error) {
      dumpSocksObservations();
      throw error;
    }
    reports[platform] = reportLines.join(' / ');
    console.log(`[${platform}] exe 报告：${reports[platform]}`);
    console.log(`[${platform}] 假代理增量对拍通过（plain=${deltaOf(noAuthSocks.connectTargets, before.noAuth, plainKey)}, reject=${deltaOf(noAuthSocks.connectTargets, before.noAuth, rejectKey)}, reuse=${deltaOf(noAuthSocks.connectTargets, before.noAuth, reuseKey)}）。`);
  }

  console.log(JSON.stringify({
    ok: true,
    projectDir,
    platforms: [...PLATFORMS],
    checks: built.expectedChecks,
    internetScenario,
    socksObservations: {
      noAuth: Object.fromEntries(noAuthSocks.connectTargets),
      noAuthInbound: noAuthSocks.totalInbound,
      auth: Object.fromEntries(authSocks.connectTargets),
      authEvents: authSocks.authEvents
    }
  }, null, 2));

  for (const server of [plainTarget.server, reuseTarget.server]) {
    server.closeAllConnections?.();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
  for (const fake of [noAuthSocks, authSocks]) {
    (fake.server as unknown as { closeAllConnections?: () => void }).closeAllConnections?.();
    await new Promise<void>(resolve => fake.server.close(() => resolve()));
  }
}

main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
