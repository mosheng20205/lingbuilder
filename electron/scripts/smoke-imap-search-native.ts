// Node | ≥ 20.11（用到 import.meta.dirname）+ tsx | TypeScript
// 运行：cd electron && npx tsx scripts/smoke-imap-search-native.ts
// 依赖：本机 Visual Studio（MSBuild + x86/x64 构建工具）；不联外网，假 IMAP 服务器跑在 127.0.0.1 随机端口（明文）
//
// lingbuilder.net.imap 1.1.0 的 IMAP_搜索 真机冒烟：Node 起一台按脚本应答的明文假 IMAP 服务器 → 生成 Win32 工程 →
// MSBuild 编译 Win32 与 x64 → 运行两个平台的 exe → 断言退出码 0 且报告全部通过。
// 服务器侧另外核对线上字节，这三条靠单测里的字符串断言看不到：
//   ① 纯 ASCII 条件不带字符集、单行原样发送（A3 SEARCH UNSEEN）；
//   ② 含非 ASCII 的条件带 CHARSET UTF-8，非 ASCII 片段改写成同步字面量 {字节数}，
//      必须等服务器续行（+ 开头）之后才发字节——续行被扣住 200 毫秒，窗口内到达任何字节即判失败；
//   ③ 服务器在续行之前夹带未标记行、SEARCH 行前后夹带 EXISTS 行时，搜索结果与邮件数量互不串扰。

import assert from 'node:assert/strict';
import { execFile, type ExecFileException } from 'node:child_process';
import fs from 'node:fs/promises';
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
const defaultProjectDir = path.resolve(repoRoot, '.lingbuilder-build', 'imap-search-native-smoke');
const REPORT_FILE_NAME = 'imap-search-native-smoke.txt';
const PLATFORMS = ['Win32', 'x64'] as const;
/** 每个 IMAP 连接里 exe 会登录两次（第二次不选文件夹就断开）。 */
const CONNECTIONS_PER_RUN = 2;
/** 收到 {n} 字面量标记后扣住续行的时间：客户端抢跑同步字面量会在这段时间内暴露。 */
const CONTINUATION_DELAY_MS = 200;
/** 首轮连接里出网的 SEARCH 条数（buildSource 里除空条件、纯空白、回车换行、字面量标记这四次本地拦截之外的全部搜索调用）。 */
const FIRST_CONNECTION_SEARCHES = 18;

// 运行时中文错误文案（与 mailClientRuntime.ts 的 MAIL_CLIENT_RUNTIME 逐字一致）。
const NOT_CONNECTED = '尚未连接 IMAP 服务器。';
const NO_FOLDER = '请先选择文件夹。';
const EMPTY_CRITERIA = '搜索条件不能为空。';
const CRLF_REJECTED = '搜索条件不能包含回车或换行符。';
const LITERAL_MARKER_PREFIX = '搜索条件不能包含 {字节数} 字面量标记';
const SERVER_REJECTED_PREFIX = 'IMAP 服务端拒绝：';

interface SearchScript {
  /** 逐行发出的未标记响应（不含 CRLF）；空数组 = 不发 SEARCH 行（无匹配时允许不回）。 */
  untagged: string[];
  /** 带 tag 的结束行（不含 tag 与其后空格）；缺省 OK SEARCH completed。 */
  tagged?: string;
  /** 期望客户端发来的字面量内容（按出现顺序）；缺省不带字面量。 */
  literals?: string[];
  /** 期望每个字面量之后紧跟的命令余文；缺省为空。 */
  tails?: string[];
}

// 键是规范化后的搜索条件：字面量内容还原成引号串、去掉 CHARSET UTF-8 前缀，与 .lcpp 里写的条件逐字对应。
const SEARCH_SCRIPTS = new Map<string, SearchScript>([
  // 验收目标：EXISTS 行夹在前面，SEARCH 行给 1 3
  ['UNSEEN', { untagged: ['* 12 EXISTS', '* SEARCH 1 3'] }],
  ['SUBJECT "报表" UNSEEN', { untagged: ['* SEARCH CHARSET (UTF-8) 3'], literals: ['报表'], tails: [' UNSEEN'] }],
  ['OR (FROM "张三") (SUBJECT "周报")', { untagged: ['* SEARCH 1 2 3 5'], literals: ['张三', '周报'], tails: [') (SUBJECT ', ')'] }],
  ['FROM "nobody"', { untagged: [] }],
  ['UNANSWERED', { untagged: ['* SEARCH'] }],
  ['SINCE 1-Feb-2026', { untagged: ['* SEARCH CHARSET (UTF-8) 3 5'] }],
  ['FLAGGED', { untagged: ['* SEARCH 5 1 3 1'] }],
  ['OLDER 7', { untagged: ['* SEARCH 2 4 MODSEQ 12345'] }],
  ['DELETED', { untagged: ['* 13 EXISTS', '* SEARCH 6'] }],
  ['SUBJECT "😀"', { untagged: ['* SEARCH 7'], literals: ['😀'], tails: [''] }],
  ['TO "李四"', { untagged: ['* SEARCH 8'], literals: ['李四'], tails: [''] }],
  ['SUBJECT "说\\"你好\\""', { untagged: ['* SEARCH 9'], literals: ['说"你好"'], tails: [''] }],
  ['SUBJECT "say \\"hi\\""', { untagged: ['* SEARCH 10'] }],
  ['TEXT "维护"', { untagged: ['* SEARCH 11'], literals: ['维护'], tails: [''] }],
  ['BOGUSKEY', { untagged: [], tagged: 'BAD Error in IMAP command SEARCH: Unknown argument BOGUSKEY' }],
  ['FROM "denied"', { untagged: [], tagged: 'NO [CANNOT] Search not permitted' }]
]);
/** 这条搜索的续行之前先夹一条未标记行，验证客户端会跳过它继续等续行。 */
const NOISE_BEFORE_CONTINUATION = 'SEARCH CHARSET UTF-8 TO {6}';

interface CommandRecord {
  tag: string;
  name: string;
  /** 不含 tag 的完整命令文本（字面量内容已还原成引号串）。 */
  text: string;
}

interface SearchRecord {
  tag: string;
  charset: boolean;
  criteria: string;
  /** 去掉 tag 后的各段命令文本；除最后一段外都以 {n} 字面量标记结尾。 */
  parts: string[];
  literals: string[];
}

class SessionRecord {
  readonly commands: CommandRecord[] = [];
  readonly searches: SearchRecord[] = [];
  loggedOut = false;
}

interface LiveState {
  record: SessionRecord;
  pending: Buffer;
  /** 接下来的这些字节是字面量内容而不是命令行。 */
  literalRemaining: number;
  awaitingLiteral: boolean;
  /** 已收到 {n} 标记行、续行尚未发出：此时到达的任何字节都是客户端抢跑。 */
  awaitingContinuation: boolean;
  parts: string[];
  literals: string[];
}

/** 明文假 IMAP 服务器：只实现 LOGIN / SELECT / SEARCH / FETCH / LOGOUT，SEARCH 按脚本应答并核对客户端发来的字节。 */
class FakeImapServer {
  private readonly server = net.createServer();
  private readonly sockets = new Set<net.Socket>();
  private readonly scripts: ReadonlyMap<string, SearchScript>;
  readonly violations: string[] = [];
  readonly sessions: SessionRecord[] = [];
  port = 0;

  constructor(scripts: ReadonlyMap<string, SearchScript>) {
    this.scripts = scripts;
  }

  async listen(): Promise<number> {
    this.server.on('connection', socket => this.onConnection(socket));
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = this.server.address();
    assert.ok(address && typeof address !== 'string', '假 IMAP 服务器没有拿到监听地址。');
    this.port = address.port;
    return this.port;
  }

  async close(): Promise<void> {
    for (const socket of this.sockets) socket.destroy();
    await new Promise<void>(resolve => this.server.close(() => resolve()));
  }

  private violation(record: SessionRecord, message: string): void {
    this.violations.push(`第 ${this.sessions.indexOf(record) + 1} 条连接：${message}`);
  }

  private reply(socket: net.Socket, untagged: string[], tagged: string): void {
    socket.write(`${untagged.map(line => `${line}\r\n`).join('')}${tagged}\r\n`);
  }

  private onConnection(socket: net.Socket): void {
    const record = new SessionRecord();
    this.sessions.push(record);
    this.sockets.add(socket);
    socket.on('close', () => this.sockets.delete(socket));
    socket.on('error', () => undefined);
    const state: LiveState = { record, pending: Buffer.alloc(0), literalRemaining: 0, awaitingLiteral: false, awaitingContinuation: false, parts: [], literals: [] };
    socket.on('data', (chunk: Buffer) => {
      if (state.awaitingContinuation) this.violation(record, `续行尚未发出就收到 ${chunk.length} 字节：客户端抢跑了同步字面量。`);
      state.pending = state.pending.length ? Buffer.concat([state.pending, chunk]) : chunk;
      this.drain(state, socket);
    });
    // 问候行刻意不宣告 LITERAL+：非同步字面量 {n+} 在这台服务器上不合法，客户端只能用等续行的同步字面量。
    socket.write('* OK [CAPABILITY IMAP4rev1 ID ENABLE] LingBuilder fake IMAP ready\r\n');
  }

  private drain(state: LiveState, socket: net.Socket): void {
    while (!state.awaitingContinuation && !socket.destroyed) {
      if (state.awaitingLiteral) {
        if (state.pending.length < state.literalRemaining) return;
        state.literals.push(state.pending.subarray(0, state.literalRemaining).toString('utf8'));
        state.pending = state.pending.subarray(state.literalRemaining);
        state.awaitingLiteral = false;
        continue;
      }
      const lineEnd = state.pending.indexOf('\r\n');
      if (lineEnd < 0) return;
      const line = state.pending.subarray(0, lineEnd).toString('utf8');
      state.pending = state.pending.subarray(lineEnd + 2);
      this.handleLine(state, socket, line);
    }
  }

  private handleLine(state: LiveState, socket: net.Socket, line: string): void {
    const marker = /\{(\d+)\}$/.exec(line);
    if (marker) {
      // 字面量标记：记下占位，扣一会儿再回续行，期间到达的字节在 data 回调里判为抢跑。
      const count = Number(marker[1]);
      state.parts.push(`${line.slice(0, marker.index)}{${count}}`);
      state.awaitingContinuation = true;
      const noise = state.parts.length === 1 && state.parts[0].endsWith(NOISE_BEFORE_CONTINUATION) ? ['* 2 RECENT'] : [];
      const sendContinuation = () => {
        if (socket.destroyed) return;
        for (const untagged of noise) socket.write(`${untagged}\r\n`);
        state.awaitingContinuation = false;
        socket.write('+ OK\r\n');
        if (count > 0) { state.awaitingLiteral = true; state.literalRemaining = count; } else state.literals.push('');
        this.drain(state, socket);
      };
      setTimeout(sendContinuation, CONTINUATION_DELAY_MS);
      return;
    }
    state.parts.push(line);
    const parts = state.parts;
    const literals = state.literals;
    state.parts = [];
    state.literals = [];
    // 还原成等价的引号串写法，脚本才能按 .lcpp 里的条件原文查表。
    const canonical = parts.map((part, index) => {
      if (index === parts.length - 1) return part;
      const cut = part.lastIndexOf('{');
      return `${part.slice(0, cut)}${JSON.stringify(literals[index] ?? '')}`;
    }).join('');
    const space = canonical.indexOf(' ');
    const tag = space < 0 ? canonical : canonical.slice(0, space);
    const command = space < 0 ? '' : canonical.slice(space + 1);
    const name = command.split(' ')[0].toUpperCase();
    const record = state.record;
    record.commands.push({ tag, name, text: command });
    switch (name) {
      case 'LOGIN':
        this.reply(socket, [], command === 'LOGIN "user" "pass"' ? `${tag} OK LOGIN completed` : `${tag} NO [AUTHENTICATIONFAILED] Authentication failed.`);
        break;
      case 'SELECT':
        this.reply(socket, [
          '* 12 EXISTS',
          '* 3 RECENT',
          '* FLAGS (\\Answered \\Flagged \\Deleted \\Seen \\Draft)',
          '* OK [UIDVALIDITY 1] UIDs valid',
          '* OK [UIDNEXT 13] Predicted next UID'
        ], `${tag} OK [READ-WRITE] SELECT completed`);
        break;
      case 'SEARCH':
        this.onSearch(socket, record, tag, command, parts, literals);
        break;
      case 'FETCH': {
        // 回一封固定邮件（字面量紧跟右括号），验证搜索到的序号能直接喂给 IMAP_接收邮件。
        const sequence = Number(/^FETCH (\d+) /.exec(command)?.[1]);
        const raw = [
          'From: "Report Bot" <bot@example.com>',
          'Subject: weekly report',
          'Date: Fri, 27 Nov 2026 10:00:00 +0800',
          'Content-Type: text/plain; charset=utf-8',
          '',
          'Hello from fake IMAP'
        ].join('\r\n');
        socket.write(`* ${sequence} FETCH (FLAGS (\\Seen) BODY[] {${Buffer.byteLength(raw, 'utf8')}})\r\n${raw})\r\n${tag} OK FETCH completed\r\n`);
        break;
      }
      case 'LOGOUT':
        record.loggedOut = true;
        socket.write(`* BYE Logging out\r\n${tag} OK LOGOUT completed\r\n`);
        socket.end();
        break;
      default:
        socket.write(`${tag} BAD Unknown command\r\n`);
    }
  }

  /** command 是去掉 tag、还原字面量内容后的完整命令；parts 保留 {n} 标记原貌，用来核对字面量与其后的余文。 */
  private onSearch(socket: net.Socket, record: SessionRecord, tag: string, command: string, parts: string[], literals: string[]): void {
    const rest = command.slice('SEARCH'.length);
    const charset = rest.startsWith(' CHARSET UTF-8 ');
    const criteria = charset ? rest.slice(' CHARSET UTF-8 '.length) : rest.slice(1);
    record.searches.push({ tag, charset, criteria, parts: [parts[0].slice(tag.length + 1), ...parts.slice(1)], literals: [...literals] });
    const script = this.scripts.get(criteria);
    const nonAscii = /[^\x00-\x7F]/.test(criteria);
    const problems: string[] = [];
    if (nonAscii && !charset) problems.push('条件含非 ASCII 字符却没有带 CHARSET UTF-8');
    if (!nonAscii && charset) problems.push('纯 ASCII 条件却带了 CHARSET UTF-8');
    if (!script) problems.push(`脚本里没有这条搜索条件：${JSON.stringify(criteria)}`);
    else {
      const expectedLiterals = script.literals ?? [];
      if (expectedLiterals.length !== literals.length || expectedLiterals.some((value, index) => value !== literals[index])) {
        problems.push(`字面量内容不符：期望 ${JSON.stringify(expectedLiterals)}，实际 ${JSON.stringify(literals)}`);
      }
      // 非末段的余文以 {n} 标记收尾（标记是客户端生成的，不参与比对），比对时去掉
      const tails = parts.length > 1 ? [...parts.slice(1, -1).map(part => part.replace(/\{\d+\}$/, '')), parts[parts.length - 1]] : [];
      const expectedTails = script.tails ?? [];
      if (tails.length !== expectedTails.length || tails.some((value, index) => value !== expectedTails[index])) {
        problems.push(`字面量之后的命令余文不符：期望 ${JSON.stringify(expectedTails)}，实际 ${JSON.stringify(tails)}`);
      }
      parts.slice(0, -1).forEach((part, index) => {
        const declared = Number(/\{(\d+)\}$/.exec(part)?.[1]);
        const actual = Buffer.byteLength(literals[index] ?? '', 'utf8');
        if (declared !== actual) problems.push(`字面量标记声明的字节数不符：声明 {${declared}}，实际 ${actual} 字节`);
      });
    }
    if (problems.length) {
      // 回 BAD 让 exe 侧的断言一起失败，两边都留下线索。
      for (const problem of problems) this.violation(record, problem);
      socket.write(`${tag} BAD smoke script mismatch\r\n`);
      return;
    }
    this.reply(socket, script!.untagged, `${tag} ${script!.tagged ?? 'OK SEARCH completed'}`);
  }
}

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

interface ProcessResult {
  /** 0 = 正常退出；其它数字 = 进程退出码；null = 没能正常结束（启动失败、超时或被终止）。 */
  exitCode: number | null;
  stdout: string;
  stderr: string;
  error?: ExecFileException;
}

// MSBuild / MSVC 的输出编码跟随系统代码页：UTF-8 代码页下是 UTF-8，中文传统代码页下是 GBK。
// 先按 UTF-8 严格解码，遇到非法序列再回退 GBK，保证编译失败时贴出的是可读的原始报错。
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const GBK_DECODER = (() => { try { return new TextDecoder('gbk'); } catch { return new TextDecoder('utf-8'); } })();

function decodeOutput(chunk: string | Buffer): string {
  if (typeof chunk === 'string') return chunk;
  try { return UTF8_DECODER.decode(chunk); } catch { return GBK_DECODER.decode(chunk); }
}

function runProcess(command: string, args: string[], options: { cwd: string; timeout: number }): Promise<ProcessResult> {
  return new Promise(resolve => {
    // 启动失败（如 ENOENT）、超时与被终止都走同一个回调：exitCode = null，由调用方决定如何报错。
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

/** 解析到真实路径（展开 ADMINI~1 这类 8.3 短名）；路径本身还不存在时，先取最近一级已存在的祖先，再把缺的尾巴接回去。 */
async function realpathWithMissingTail(candidate: string): Promise<string> {
  const absolute = path.resolve(candidate);
  const missing: string[] = [];
  let current = absolute;
  for (;;) {
    try {
      return path.join(await fs.realpath(current), ...missing.reverse());
    } catch { /* 这一级还不存在，继续往上找 */ }
    const parent = path.dirname(current);
    if (parent === current) return absolute;
    missing.push(path.basename(current));
    current = parent;
  }
}

/** 产物目录：缺省落在仓库的 .lingbuilder-build 下；LINGBUILDER_SMOKE_PROJECT_DIR 只允许改到系统临时目录下（脚本开头会清空该目录）。 */
async function prepareProjectDir(): Promise<string> {
  const override = (process.env.LINGBUILDER_SMOKE_PROJECT_DIR || '').trim();
  const projectDir = path.resolve(override || defaultProjectDir);
  if (override) {
    // 两边都取真实路径再比，大小写不敏感。
    const tempRoot = `${await fs.realpath(os.tmpdir())}${path.sep}`.toLowerCase();
    const target = (await realpathWithMissingTail(projectDir)).toLowerCase();
    if (!target.startsWith(tempRoot)) throw new Error(`LINGBUILDER_SMOKE_PROJECT_DIR 只允许指向系统临时目录下的路径，收到：${projectDir}`);
  } else if (!projectDir.startsWith(`${repoRoot}${path.sep}`)) {
    throw new Error('IMAP 搜索冒烟测试目录越出工作区。');
  }
  await fs.rm(projectDir, { recursive: true, force: true });
  return projectDir;
}

// C 风格转义（引号、反斜杠、回车、换行）：.lcpp 字面量与内联 C++ 宽字符串共用同一套写法，避免手数反斜杠。
const ESCAPES: Record<string, string> = { '"': '\\"', '\\': '\\\\', '\r': '\\r', '\n': '\\n' };

/** 组装 .lcpp 源码：`expect` 每调用一次对应 exe 内的一条 check，调用数必须与 exe 报告的 checkCount 一致。 */
function buildSource(port: number): { source: string; expectedChecks: number } {
  const lines: string[] = [];
  let expectedChecks = 0;
  const lcpp = (statement: string) => lines.push(`        ${statement}`);
  const inline = (statement: string) => lines.push(`        @ ${statement}`);
  const expect = (statement: string) => { expectedChecks += 1; inline(`${statement};`); };
  const literal = (text: string) => `"${Array.from(text).map(character => ESCAPES[character] ?? character).join('')}"`;
  const wide = (text: string) => `L${literal(text)}`;
  /** 内联 C++ 里的一次 IMAP_搜索 调用（结果立即拷成 std::wstring：返回指针指向轮换缓冲，下一次调用会覆盖）。 */
  const criteria = (text: string) => `search(${wide(text)})`;
  const connect = `IMAP_连接("127.0.0.1", ${port}, "user", "pass", 假)`;

  lines.push('类 MainWindow', '    事件 _MainWindow_创建完毕()');

  inline('std::vector<std::string> failures;');
  inline('int checkCount = 0;');
  inline('auto check = [&](bool value, const char* name) { ++checkCount; if (!value) failures.emplace_back(name); };');
  inline('auto checkText = [&](const std::wstring& actual, const wchar_t* expected, const char* name) { ++checkCount; if (actual != expected) failures.emplace_back(std::string(name) + " | actual=" + LB_WideToUtf8(actual.c_str()) + " | expected=" + LB_WideToUtf8(expected)); };');
  inline('const auto search = [](const wchar_t* text) { return std::wstring(IMAP_搜索(text)); };');
  inline('const auto errorText = []() { return std::wstring(IMAP_取错误()); };');
  inline('const auto startsWith = [](const std::wstring& text, const std::wstring& prefix) { return text.size() >= prefix.size() && text.compare(0, prefix.size(), prefix) == 0; };');
  inline('const auto contains = [](const std::wstring& text, const std::wstring& part) { return text.find(part) != std::wstring::npos; };');

  // 生成器把带初值的 局部 声明连同初始化调用一起提升到事件体最前（保持源码顺序）执行，所以 .lcpp 语法层的调用
  // 统一写在最前、按真实调用顺序排列；后面的内联断言只读取它们留下的结果与会话状态。
  // ---------- .lcpp 语法层：模块命令经 DSL 翻译成 C++ 之后的真实调用 ----------
  lcpp(`局部 逻辑型 已连接 = ${connect}`);
  lcpp('局部 逻辑型 已选择 = IMAP_选择文件夹("INBOX")');
  lcpp('局部 整数型 邮件数量 = IMAP_取邮件数量()');
  lcpp(`局部 文本型 未读序号 = IMAP_搜索(${literal('UNSEEN')})`);
  // .lcpp 的 \" 解释成引号；运行时把中文引号串改写成同步字面量
  lcpp(`局部 文本型 中文序号 = IMAP_搜索(${literal('SUBJECT "报表" UNSEEN')})`);
  // 不加引号直接写中文也按字面量发送
  lcpp(`局部 文本型 裸中文序号 = IMAP_搜索(${literal('TEXT 维护')})`);
  // 回车换行会被服务器当成命令边界，必须本地拒绝；紧跟的 IMAP_取错误 同样被提升、紧挨着它执行
  lcpp(`局部 文本型 注入序号 = IMAP_搜索(${literal('UNSEEN\r\nA9 LOGOUT')})`);
  lcpp('局部 文本型 注入错误 = IMAP_取错误()');
  // 搜索到的序号直接取件
  lcpp('局部 逻辑型 已取件 = IMAP_接收邮件(3)');
  lcpp('局部 文本型 邮件主题 = IMAP_取主题()');

  expect('check(已连接, "CONNECT/PLAIN")');
  expect('check(IMAP_是否已连接(), "CONNECT/FLAG")');
  expect('check(已选择, "SELECT/OK")');
  expect('check(邮件数量 == 12, "SELECT/EXISTS-COUNT")');
  expect('checkText(未读序号, L"[1,3]", "LCPP/UNSEEN")');
  expect('checkText(中文序号, L"[3]", "LCPP/SUBJECT-CJK")');
  expect('checkText(裸中文序号, L"[11]", "LCPP/BARE-CJK")');
  expect(`check(注入序号.empty() && 注入错误 == ${wide(CRLF_REJECTED)}, "LCPP/CRLF-REJECTED")`);
  expect('check(已取件, "RECEIVE/BY-SEARCH-SEQUENCE")');
  expect('checkText(邮件主题, L"weekly report", "RECEIVE/SUBJECT")');

  // ---------- 响应形态（内联调用；会话仍是已连接、已选文件夹） ----------
  expect(`checkText(${criteria('OR (FROM 张三) (SUBJECT "周报")')}, L"[1,2,3,5]", "SEARCH/TWO-LITERALS")`);
  expect(`checkText(${criteria('FROM "nobody"')}, L"[]", "SEARCH/NO-SEARCH-LINE")`);
  expect(`checkText(${criteria('UNANSWERED')}, L"[]", "SEARCH/EMPTY-SEARCH-LINE")`);
  expect(`checkText(${criteria('SINCE 1-Feb-2026')}, L"[3,5]", "SEARCH/CHARSET-SUFFIX")`);
  expect(`checkText(${criteria('FLAGGED')}, L"[1,3,5]", "SEARCH/SORT-DEDUPE")`);
  expect(`checkText(${criteria('OLDER 7')}, L"[2,4]", "SEARCH/MODSEQ-TAIL")`);
  expect(`checkText(${criteria('DELETED')}, L"[6]", "SEARCH/UNTAGGED-EXISTS-BEFORE")`);
  expect('check(IMAP_取邮件数量() == 13, "SEARCH/EXISTS-STILL-TRACKED")');
  // BMP 之外的字符是 4 字节 UTF-8，字面量字节数按字节算而不是按字符算
  expect(`checkText(${criteria('SUBJECT "😀"')}, L"[7]", "SEARCH/4BYTE-UTF8")`);
  expect(`checkText(${criteria('TO "李四"')}, L"[8]", "SEARCH/NOISE-BEFORE-CONTINUATION")`);
  // 引号串里的 \" 与 \\ 是转义：中文串去转义后进字面量，ASCII 串原样发送
  expect(`checkText(${criteria('SUBJECT "说\\"你好\\""')}, L"[9]", "SEARCH/ESCAPED-QUOTE-CJK")`);
  expect(`checkText(${criteria('SUBJECT "say \\"hi\\""')}, L"[10]", "SEARCH/ESCAPED-QUOTE-ASCII")`);
  expect('check(errorText().empty(), "SEARCH/NO-ERROR-AFTER-SUCCESS")');

  // ---------- 服务端拒绝：BAD / NO 都返回空文本并留下原始响应 ----------
  expect(`check(${criteria('BOGUSKEY')}.empty() && startsWith(errorText(), ${wide(SERVER_REJECTED_PREFIX)}) && contains(errorText(), L"BAD"), "SEARCH/BAD")`);
  expect(`check(${criteria('FROM "denied"')}.empty() && contains(errorText(), ${wide('NO [CANNOT]')}), "SEARCH/NO")`);
  // 错误反映最近一次搜索：失败之后再搜成功，IMAP_取错误 为空
  expect(`checkText(${criteria('UNSEEN')}, L"[1,3]", "ERROR/CLEARED-AFTER-SUCCESS")`);
  expect('check(errorText().empty(), "ERROR/CLEARED-AFTER-SUCCESS/NO-ERROR")');

  // ---------- 本地拦截：不出网，原因经 IMAP_取错误 读取 ----------
  expect(`check(search(L"").empty() && errorText() == ${wide(EMPTY_CRITERIA)}, "LOCAL/EMPTY")`);
  expect(`check(search(${wide('   ')}).empty() && errorText() == ${wide(EMPTY_CRITERIA)}, "LOCAL/BLANK")`);
  expect(`check(${criteria('SUBJECT {6}')}.empty() && startsWith(errorText(), ${wide(LITERAL_MARKER_PREFIX)}), "LOCAL/LITERAL-MARKER")`);
  expect(`checkText(${criteria('UNSEEN')}, L"[1,3]", "LOCAL/NEXT-SEARCH-STILL-WORKS")`);

  // ---------- 断开后再搜：未连接；重新连接但不选文件夹：未选文件夹 ----------
  lcpp('IMAP_断开()');
  expect('check(IMAP_是否已连接() == false, "STATE/DISCONNECTED-FLAG")');
  expect(`check(${criteria('UNSEEN')}.empty() && errorText() == ${wide(NOT_CONNECTED)}, "STATE/DISCONNECTED")`);
  lcpp(`已连接 = ${connect}`);
  expect('check(已连接, "CONNECT/AGAIN")');
  expect(`check(${criteria('UNSEEN')}.empty() && errorText() == ${wide(NO_FOLDER)}, "STATE/NO-FOLDER-AGAIN")`);
  lcpp('IMAP_断开()');

  inline(`std::ofstream report("${REPORT_FILE_NAME}", std::ios::binary | std::ios::trunc);`);
  inline('report << "checks=" << checkCount << std::endl;');
  inline('if (failures.empty()) report << "OK" << std::endl; else { report << "FAIL" << std::endl; for (const auto& failure : failures) report << failure << std::endl; }');
  inline('report.close();');
  inline('ExitProcess(failures.empty() ? 0 : 9);');

  lines.push('    结束', '结束类');
  return { source: lines.join('\n'), expectedChecks };
}

/** 服务器侧核对：每个平台两次连接，线上的 tag、命令、字面量与脚本逐条对应，抢跑与形态不符都记在 violations 里。 */
function assertServerBehavior(server: FakeImapServer, runs: number): void {
  assert.deepEqual(server.violations, [], '假 IMAP 服务器发现线上字节不符合预期');
  assert.equal(server.sessions.length, runs * CONNECTIONS_PER_RUN, '假 IMAP 服务器的连接数与 exe 登录次数不一致');
  server.sessions.forEach((session, index) => {
    // tag 在一条连接内逐条连续：被本地拒绝的搜索（空条件、回车换行、字面量标记）没有出网、不占 tag。
    // 运行时的 tag 计数器不随 IMAP_连接 复位，重新连接后接着上一条连接的编号，所以只断言连续、不断言从 A1 重新开始。
    const numbers = session.commands.map(item => Number(/^A(\d+)$/.exec(item.tag)?.[1]));
    assert.ok(numbers.every(number => Number.isInteger(number)), `第 ${index + 1} 条连接的 tag 不是 A<数字> 形态：${JSON.stringify(session.commands.map(item => item.tag))}`);
    assert.deepEqual(numbers, numbers.map((_, position) => numbers[0] + position), `第 ${index + 1} 条连接的 tag 不连续`);
    assert.ok(session.loggedOut, `第 ${index + 1} 条连接没有以 LOGOUT 收尾`);
  });
  for (let run = 0; run < runs; run += 1) {
    const first = server.sessions[run * CONNECTIONS_PER_RUN];
    const second = server.sessions[run * CONNECTIONS_PER_RUN + 1];
    assert.equal(first.commands[0].text, 'LOGIN "user" "pass"');
    assert.equal(first.commands[1].text, 'SELECT "INBOX"');
    // 验收目标：纯 ASCII 条件单行原样发送
    assert.deepEqual(first.searches[0], { tag: 'A3', charset: false, criteria: 'UNSEEN', parts: ['SEARCH UNSEEN'], literals: [] });
    // 中文条件：CHARSET UTF-8 + {6} 占位，字面量之后紧跟 ' UNSEEN' 与 CRLF
    assert.deepEqual(first.searches[1], { tag: 'A4', charset: true, criteria: 'SUBJECT "报表" UNSEEN', parts: ['SEARCH CHARSET UTF-8 SUBJECT {6}', ' UNSEEN'], literals: ['报表'] });
    // 首轮连接里出网的 SEARCH 条数：空条件、纯空白、回车换行、字面量标记这四次被本地拒绝，不在这个数里
    assert.equal(first.searches.length, FIRST_CONNECTION_SEARCHES, '首轮连接里的 SEARCH 条数与脚本不一致');
    // 语法层的三次搜索之后紧跟按序号取件，最后以 LOGOUT 收尾
    assert.equal(first.commands[5].name, 'FETCH');
    assert.equal(first.commands[first.commands.length - 1].name, 'LOGOUT');
    // 第二次连接只登录不选文件夹：搜索在本地被拒，没有出网
    assert.deepEqual(second.commands.map(item => item.name), ['LOGIN', 'LOGOUT']);
    assert.deepEqual(second.searches, []);
  }
}

async function main(): Promise<void> {
  const server = new FakeImapServer(SEARCH_SCRIPTS);
  const port = await server.listen();
  try {
    // ---- 1. 组装源码并生成工程 ----
    const { source, expectedChecks } = buildSource(port);
    const enabledModules = [builtin('lingbuilder.win32.basic'), builtin('lingbuilder.win32.common-controls'), builtin('lingbuilder.net.imap')];
    const project: LingWindowProject = {
      schemaVersion: 2,
      id: 'imap-search-native-smoke',
      name: 'IMAP 搜索原生冒烟测试',
      windows: [{ id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: 'IMAP 搜索原生冒烟测试', width: 420, height: 240, background: '#202028', description: '验证 IMAP_搜索 的真实运行时', controls: [] }]
    };
    const generated = generateLingCppNativeWin32Project(project, { activeWindowId: 'main', lingCppSourceCode: source, lingCppSourceFilePath: 'MainWindow.lcpp', enabledModules });
    if (generated.blockingDiagnostics.length) throw new Error(`IMAP 搜索冒烟源码生成被阻断：\n${generated.blockingDiagnostics.join('\n')}`);
    const mainCpp = generated.files.find(file => file.relativePath === 'main.cpp')?.content || '';
    for (const symbol of ['IMAP_连接(', 'IMAP_搜索(L"UNSEEN")', 'IMAP_搜索(L"SUBJECT \\"报表\\" UNSEEN")', 'IMAP_接收邮件(3)']) {
      if (!mainCpp.includes(symbol)) throw new Error(`生成的 main.cpp 缺少调用 ${symbol}`);
    }
    console.log(`源码就绪：${expectedChecks} 条断言，假 IMAP 服务器 127.0.0.1:${port}，main.cpp ${mainCpp.length} 字符。`);

    const projectDir = await prepareProjectDir();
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

    // ---- 2. MSBuild 编译 Win32 与 x64 ----
    const msbuild = await findMsBuild();
    for (const platform of PLATFORMS) {
      const build = await runProcess(msbuild, [exported.solutionPath, '/m', '/t:Build', '/p:Configuration=Release', `/p:Platform=${platform}`, '/v:minimal'], { cwd: projectDir, timeout: 10 * 60 * 1000 });
      if (build.exitCode !== 0) throw new Error(`MSBuild ${platform} 编译失败（退出码 ${build.exitCode}）：\n${build.stdout}\n${build.stderr}`);
      console.log(`[${platform}] 编译成功。`);
      if (build.stdout.trim()) console.log(build.stdout.trim());
    }

    // ---- 3. 运行两个平台的 exe：退出码必须为 0，报告的断言数必须与脚本登记的一致 ----
    // exe 写出的报告：首行 checks=<执行到的断言数>，次行 OK 或 FAIL，之后每行一条未通过的断言名。
    const reports: Record<string, string> = {};
    for (const platform of PLATFORMS) {
      const executable = path.join(projectDir, platform, 'Release', 'bin', `${exported.projectName}.exe`);
      const cwd = path.dirname(executable);
      const run = await runProcess(executable, [], { cwd, timeout: 3 * 60 * 1000 });
      const report = await fs.readFile(path.join(cwd, REPORT_FILE_NAME), 'utf8').catch(() => '');
      const reportLines = report.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      const executedChecks = Number(/checks=(\d+)/.exec(reportLines[0] || '')?.[1]);
      const failedChecks = reportLines.slice(2);
      if (run.exitCode === null) throw new Error(`${platform} exe 未能正常结束（启动失败或超时）：${run.error?.message || '未知错误'}\n服务器侧：${server.violations.join('；') || '无'}`);
      if (run.exitCode !== 0) throw new Error(`${platform} exe 退出码 ${run.exitCode}，IMAP_搜索 原生验证失败：\n${failedChecks.length ? failedChecks.join('\n') : report || '（exe 没有写出报告）'}\n服务器侧：${server.violations.join('；') || '无'}`);
      if (reportLines[1] !== 'OK') throw new Error(`${platform} exe 报告异常：\n${report || '（exe 没有写出报告）'}`);
      if (!Number.isInteger(executedChecks) || executedChecks !== expectedChecks) throw new Error(`${platform} exe 执行的断言数 ${Number.isInteger(executedChecks) ? executedChecks : '未知'} 与脚本登记的 ${expectedChecks} 不一致。\n${report}`);
      reports[platform] = reportLines.join(' / ');
    }

    // ---- 4. 服务器侧核对线上字节 ----
    assertServerBehavior(server, PLATFORMS.length);

    console.log(JSON.stringify({ ok: true, projectDir, port, platforms: [...PLATFORMS], checks: expectedChecks, reports }, null, 2));
  } finally {
    await server.close();
  }
}

main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
