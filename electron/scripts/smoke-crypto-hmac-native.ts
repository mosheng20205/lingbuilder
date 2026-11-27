// Node | ≥ 20.11（用到 import.meta.dirname）+ tsx | TypeScript
// 运行：cd electron && npx tsx scripts/smoke-crypto-hmac-native.ts
// 依赖：本机 Visual Studio（MSBuild + x86/x64 构建工具）、随包 crypto.sdk（Botan / BLAKE3）
//
// lingbuilder.crypto.hash 的 HMAC 命令族真机冒烟：生成 Win32 工程 → MSBuild 编译 Win32 与 x64 →
// 运行两个平台的 exe → 断言退出码 0 且报告全部通过。C++ 侧期望值全部由 node:crypto 的 createHmac 现算；
// Node 侧基准再用 RFC 4231 / RFC 2202 的公开向量钉住，避免“Node 与 C++ 一起算错”的假绿。

import assert from 'node:assert/strict';
import { execFile, type ExecFileException } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import type { InstalledModule } from '../src/services/modules/types';
import { exportModuleNativeDependencies } from '../src/services/modules/nativeDependencyService';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { LingWindowProject } from '../src/services/windowDesigner/types';
import { exportVisualStudioProject } from '../src/services/windowDesigner/visualStudioProjectExporter';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const projectDir = path.resolve(repoRoot, '.lingbuilder-build', 'crypto-hmac-native-smoke');
const REPORT_FILE_NAME = 'crypto-hmac-native-smoke.txt';
const PLATFORMS = ['Win32', 'x64'] as const;

// 公开向量（均为大写十六进制）。Jefe 这组：HMAC-SHA256 取自 RFC 4231 Test Case 2，HMAC-SHA1 取自 RFC 2202 Test Case 2
// （RFC 4231 不含 SHA-1 向量）。其余 HMAC-SHA256 向量取自 RFC 4231 的 Test Case 1 / 3 / 4 / 6。
const RFC_2202_TC2_SHA1 = 'EFFCDF6AE5EB2FA2D27416D5F184DF9C259A7C79';
const RFC_4231_TC1_SHA256 = 'B0344C61D8DB38535CA8AFCEAF0BF12B881DC200C9833DA726E9376C2E32CFF7';
const RFC_4231_TC2_SHA256 = '5BDCC146BF60754E6A042426089575C75A003F089D2739839DEC58B964EC3843';
const RFC_4231_TC3_SHA256 = '773EA91E36800E46854DB8EBD09181A72959098B3EF8C122D9635514CED565FE';
const RFC_4231_TC4_SHA256 = '82558A389A443C0EA4CC819899F2083A85F0FAA3E578F8077A2E3FF46729665B';
const RFC_4231_TC6_SHA256 = '60E431591EE0B67F0D8A26AACBF5B77F8E0BC6213728C5140546040F0EE37F54';
const JEFE_KEY = 'Jefe';
const JEFE_DATA = 'what do ya want for nothing?';
// 运行时中文错误文案（与 cryptoRuntime.ts 的 HASH_RUNTIME 逐字一致）。
const EMPTY_KEY_ERROR = 'HMAC 密钥不能为空字节集。';
const UNSUPPORTED_PREFIX = '不支持的 HMAC 算法';
const AVAILABLE_TAIL = '；可用 SHA1、SHA256、SHA384、SHA512、MD5。';

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

const hmacHex = (algorithm: string, key: Buffer, data: Buffer) => createHmac(algorithm, key).update(data).digest('hex').toUpperCase();
const hmacHexText = (algorithm: string, key: string, data: string) => hmacHex(algorithm, Buffer.from(key, 'utf8'), Buffer.from(data, 'utf8'));
const hex = (buffer: Buffer) => buffer.toString('hex').toUpperCase();
const repeat = (value: number, count: number) => Buffer.alloc(count, value);

/** 哈希_HMAC 的通用算法入参；nodeAlgorithm 是 node:crypto 里对应的算法名。 */
const GENERIC_CALLS: ReadonlyArray<{ label: string; algorithm: string; nodeAlgorithm: string }> = [
  { label: 'SHA1', algorithm: 'SHA1', nodeAlgorithm: 'sha1' },
  { label: 'SHA256', algorithm: 'SHA256', nodeAlgorithm: 'sha256' },
  { label: 'SHA384', algorithm: 'SHA384', nodeAlgorithm: 'sha384' },
  { label: 'SHA512', algorithm: 'SHA512', nodeAlgorithm: 'sha512' },
  { label: 'MD5', algorithm: 'MD5', nodeAlgorithm: 'md5' },
  { label: 'sha-256', algorithm: 'sha-256', nodeAlgorithm: 'sha256' }
];

interface ByteCase {
  name: string;
  /** 写进生成源码的行注释，说明密钥与数据的来源。 */
  comment: string;
  key: Buffer;
  data: Buffer;
  /** RFC 4231 给出的 HMAC-SHA256 向量；用来钉住 Node 侧基准，没有公开向量的用例不填。 */
  rfc4231Sha256?: string;
}

const BYTE_CASES: ReadonlyArray<ByteCase> = [
  { name: 'RFC4231-TC1', comment: 'key = 20 个 0x0B，data = Hi There', key: repeat(0x0b, 20), data: Buffer.from('Hi There', 'utf8'), rfc4231Sha256: RFC_4231_TC1_SHA256 },
  { name: 'RFC4231-TC2', comment: 'key = Jefe，data = what do ya want for nothing?', key: Buffer.from(JEFE_KEY, 'utf8'), data: Buffer.from(JEFE_DATA, 'utf8'), rfc4231Sha256: RFC_4231_TC2_SHA256 },
  { name: 'RFC4231-TC3', comment: 'key = 20 个 0xAA，data = 50 个 0xDD', key: repeat(0xaa, 20), data: repeat(0xdd, 50), rfc4231Sha256: RFC_4231_TC3_SHA256 },
  { name: 'RFC4231-TC6', comment: 'key = 131 个 0xAA（长于分组），data = Test Using Larger Than Block-Size Key - Hash Key First', key: repeat(0xaa, 131), data: Buffer.from('Test Using Larger Than Block-Size Key - Hash Key First', 'utf8'), rfc4231Sha256: RFC_4231_TC6_SHA256 },
  { name: 'EMPTY-DATA', comment: 'data 为空字节集', key: Buffer.from(JEFE_KEY, 'utf8'), data: Buffer.alloc(0) },
  // 这组 key/data 同时是 RFC 4231 Test Case 4 与 RFC 2202 Test Case 4。
  { name: 'RFC4231-TC4', comment: 'key = 25 字节 01..19，data = 50 个 0xCD', key: Buffer.from('0102030405060708090a0b0c0d0e0f10111213141516171819', 'hex'), data: repeat(0xcd, 50), rfc4231Sha256: RFC_4231_TC4_SHA256 }
];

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

/** 组装 .lcpp 源码：`expect` 每调用一次对应 exe 内的一条 check，调用数必须与 exe 报告的 checkCount 一致。 */
function buildSource(): { source: string; expectedChecks: number } {
  const lines: string[] = [];
  let expectedChecks = 0;
  const lcpp = (statement: string) => lines.push(`        ${statement}`);
  const inline = (statement: string) => lines.push(`        @ ${statement}`);
  const expect = (statement: string) => { expectedChecks += 1; inline(`${statement};`); };
  const wide = (text: string) => `L"${text}"`;
  const decodeHex = (buffer: Buffer) => `字节集_十六进制解码(${wide(hex(buffer))})`;
  const openBlock = (declarations: string) => inline(`{ ${declarations}`);

  lines.push('类 MainWindow', '    事件 _MainWindow_创建完毕()');

  // ---------- .lcpp 语法层：模块命令经 DSL 翻译成 C++ 之后的真实调用 ----------
  lcpp('局部 文本型 初始错误 = 哈希_取错误()');
  lcpp(`局部 文本型 文本签名1 = 哈希_HMAC_SHA1文本("${JEFE_KEY}", "${JEFE_DATA}")`);
  lcpp(`局部 文本型 文本签名256 = 哈希_HMAC_SHA256文本("${JEFE_KEY}", "${JEFE_DATA}")`);
  lcpp(`局部 字节集 语法层密钥 = 字节集_十六进制解码("${hex(repeat(0x0b, 20))}")`);
  lcpp('局部 字节集 语法层数据 = 字节集_从文本("Hi There")');
  lcpp('局部 字节集 语法层认证码 = 哈希_HMAC("sha-256", 语法层密钥, 语法层数据)');
  lcpp(`局部 字节集 语法层专用认证码 = 哈希_HMAC_SHA256(字节集_从文本("${JEFE_KEY}"), 字节集_从文本("${JEFE_DATA}"))`);
  lcpp('局部 文本型 语法层错误 = 哈希_取错误()');

  // ---------- @ 内联 C++：对拍 ----------
  inline('std::vector<std::string> failures;');
  inline('int checkCount = 0;');
  inline('auto check = [&](bool value, const char* name) { ++checkCount; if (!value) failures.emplace_back(name); };');
  inline('auto checkHex = [&](const std::wstring& actual, const wchar_t* expected, const char* name) { ++checkCount; if (actual != expected) failures.emplace_back(std::string(name) + " | actual=" + LB_WideToUtf8(actual.c_str()) + " | expected=" + LB_WideToUtf8(expected)); };');
  inline('auto macHex = [&](const std::vector<unsigned char>& mac) { return std::wstring(字节集_到十六进制文本(mac)); };');
  inline('const auto errorText = []() { return std::wstring(哈希_取错误()); };');

  expect(`check(初始错误.empty(), "ERR-EMPTY-BEFORE-FIRST-CALL")`);
  expect(`checkHex(文本签名1, ${wide(hmacHexText('sha1', JEFE_KEY, JEFE_DATA))}, "LCPP/HMAC_SHA1文本")`);
  expect(`checkHex(文本签名256, ${wide(hmacHexText('sha256', JEFE_KEY, JEFE_DATA))}, "LCPP/HMAC_SHA256文本")`);
  expect(`checkHex(macHex(语法层认证码), ${wide(hmacHex('sha256', repeat(0x0b, 20), Buffer.from('Hi There', 'utf8')))}, "LCPP/哈希_HMAC")`);
  expect(`checkHex(macHex(语法层专用认证码), ${wide(hmacHexText('sha256', JEFE_KEY, JEFE_DATA))}, "LCPP/哈希_HMAC_SHA256")`);
  expect(`check(语法层错误.empty(), "LCPP/哈希_取错误")`);

  // 文本命令：入参按 UTF-8 编码，返回大写十六进制。先对 Node 现算值，再对公开向量。
  expect(`checkHex(哈希_HMAC_SHA1文本(${wide(JEFE_KEY)}, ${wide(JEFE_DATA)}), ${wide(hmacHexText('sha1', JEFE_KEY, JEFE_DATA))}, "TEXT/HMAC_SHA1文本/NODE")`);
  expect(`checkHex(哈希_HMAC_SHA1文本(${wide(JEFE_KEY)}, ${wide(JEFE_DATA)}), ${wide(RFC_2202_TC2_SHA1)}, "TEXT/HMAC_SHA1文本/RFC2202")`);
  expect(`checkHex(哈希_HMAC_SHA256文本(${wide(JEFE_KEY)}, ${wide(JEFE_DATA)}), ${wide(hmacHexText('sha256', JEFE_KEY, JEFE_DATA))}, "TEXT/HMAC_SHA256文本/NODE")`);
  expect(`checkHex(哈希_HMAC_SHA256文本(${wide(JEFE_KEY)}, ${wide(JEFE_DATA)}), ${wide(RFC_4231_TC2_SHA256)}, "TEXT/HMAC_SHA256文本/RFC4231")`);
  // 中文与 BMP 之外的字符（4 字节 UTF-8 序列）必须按 UTF-8 参与运算。
  const utf8Key = '密钥😀', utf8Data = '中文数据：LingBuilder HMAC 测试';
  expect(`checkHex(哈希_HMAC_SHA1文本(${wide(utf8Key)}, ${wide(utf8Data)}), ${wide(hmacHexText('sha1', utf8Key, utf8Data))}, "TEXT/UTF8-SHA1")`);
  expect(`checkHex(哈希_HMAC_SHA256文本(${wide(utf8Key)}, ${wide(utf8Data)}), ${wide(hmacHexText('sha256', utf8Key, utf8Data))}, "TEXT/UTF8-SHA256")`);
  // 文本密钥 UTF-8 编码长于 64 字节：先做一次摘要再参与运算（RFC 2104）。
  const longTextKey = 'k'.repeat(100);
  expect(`checkHex(哈希_HMAC_SHA256文本(${wide(longTextKey)}, L"data"), ${wide(hmacHexText('sha256', longTextKey, 'data'))}, "TEXT/LONG-KEY-SHA256")`);
  // 空数据是合法值；空文本密钥视为空密钥。
  expect(`checkHex(哈希_HMAC_SHA256文本(${wide(JEFE_KEY)}, L""), ${wide(hmacHexText('sha256', JEFE_KEY, ''))}, "TEXT/EMPTY-DATA-SHA256")`);
  expect(`check(std::wstring(哈希_HMAC_SHA1文本(L"", L"data")).empty() && errorText() == ${wide(EMPTY_KEY_ERROR)}, "TEXT/EMPTY-KEY")`);

  // 字节集命令：每个用例 × 两种专用命令 × 哈希_HMAC 的六种算法写法。
  for (const item of BYTE_CASES) {
    const key = decodeHex(item.key), data = decodeHex(item.data);
    inline(`// ${item.name}：${item.comment}`);
    openBlock(`const std::vector<unsigned char> key = ${key}, data = ${data};`);
    expect(`checkHex(macHex(哈希_HMAC_SHA1(key, data)), ${wide(hmacHex('sha1', item.key, item.data))}, "${item.name}/哈希_HMAC_SHA1")`);
    expect(`checkHex(macHex(哈希_HMAC_SHA256(key, data)), ${wide(hmacHex('sha256', item.key, item.data))}, "${item.name}/哈希_HMAC_SHA256")`);
    for (const call of GENERIC_CALLS) {
      expect(`checkHex(macHex(哈希_HMAC(${wide(call.algorithm)}, key, data)), ${wide(hmacHex(call.nodeAlgorithm, item.key, item.data))}, "${item.name}/哈希_HMAC[${call.label}]")`);
    }
    inline('}');
  }

  // 算法名归一化与输出长度。
  inline('const std::vector<unsigned char> normKey = 字节集_从文本(L"key"), normData = 字节集_从文本(L"data");');
  const norm = (algorithm: string, nodeAlgorithm: string, label: string) => expect(`checkHex(macHex(哈希_HMAC(${wide(algorithm)}, normKey, normData)), ${wide(hmacHexText(nodeAlgorithm, 'key', 'data'))}, "NORM/${label}")`);
  norm('SHA-1', 'sha1', 'SHA-1');
  norm('sha_256', 'sha256', 'sha_256');
  norm('  Sha256  ', 'sha256', 'blank-padded-mixed-case');
  norm('SHA_384', 'sha384', 'SHA_384');
  norm('sha512', 'sha512', 'sha512');
  norm('md5', 'md5', 'md5');
  const length = (algorithm: string, bytes: number) => expect(`check(哈希_HMAC(${wide(algorithm)}, normKey, normData).size() == ${bytes}, "LENGTH/${algorithm}")`);
  length('SHA1', 20);
  length('SHA256', 32);
  length('SHA384', 48);
  length('SHA512', 64);
  length('MD5', 16);
  expect(`check(哈希_HMAC_SHA1(normKey, normData).size() == 20 && 哈希_HMAC_SHA256(normKey, normData).size() == 32, "LENGTH/DEDICATED-COMMANDS")`);

  // 长密钥预处理这一层端到端对拍观测不到：CNG 的 HMAC 句柄自己也会对超长密钥做 RFC 2104 摘要（实测禁用
  // 预处理后上面的 RFC4231-TC6 仍然通过）。所以直接钉住内部函数：预处理用的 CNG 摘要结果，以及块长度表。
  const longKey = repeat(0xaa, 131);
  inline(`const std::vector<unsigned char> longKey = ${decodeHex(longKey)};`);
  inline('std::vector<unsigned char> digested;');
  expect(`check(LB_CryptoDigest(std::wstring(BCRYPT_SHA256_ALGORITHM), longKey.data(), longKey.size(), digested) && digested.size() == 32, "PREPROCESS/DIGEST-SIZE")`);
  // CNG 的 SHA-256 与模块既有的 Botan SHA-256 是两套独立实现，长密钥摘要必须一致。
  expect(`checkHex(macHex(digested), 哈希_SHA256字节集(longKey), "PREPROCESS/DIGEST-EQUALS-BOTAN-SHA256")`);
  expect(`check(LB_CryptoDigest(std::wstring(BCRYPT_SHA512_ALGORITHM), longKey.data(), longKey.size(), digested) && digested.size() == 64, "PREPROCESS/DIGEST-SHA512-SIZE")`);
  expect(`checkHex(macHex(digested), ${wide(createHash('sha512').update(longKey).digest('hex').toUpperCase())}, "PREPROCESS/DIGEST-SHA512")`);
  for (const [algorithm, constant, block] of [['SHA1', 'BCRYPT_SHA1_ALGORITHM', 64], ['SHA256', 'BCRYPT_SHA256_ALGORITHM', 64], ['SHA384', 'BCRYPT_SHA384_ALGORITHM', 128], ['SHA512', 'BCRYPT_SHA512_ALGORITHM', 128], ['MD5', 'BCRYPT_MD5_ALGORITHM', 64]] as const) {
    expect(`check([]() { std::wstring provider; size_t block = 0; return LB_CryptoHmacAlgorithm(L"${algorithm}", provider, block) && provider == ${constant} && block == ${block}; }(), "PREPROCESS/BLOCK-${algorithm}-${block}")`);
  }
  expect(`check([]() { std::wstring provider; size_t block = 0; return !LB_CryptoHmacAlgorithm(L"SHA3", provider, block); }(), "PREPROCESS/BLOCK-UNKNOWN-REJECTED")`);

  // 错误边界：空密钥或不支持的算法 → 空字节集 + 中文错误；每次调用任何 HMAC 命令都先清空 哈希_取错误。
  openBlock('const std::vector<unsigned char> key = 字节集_从文本(L"key"), data = 字节集_从文本(L"data");');
  const emptyKeyError = `${wide(EMPTY_KEY_ERROR)}`;
  expect(`check(哈希_HMAC_SHA1(std::vector<unsigned char>(), data).empty() && errorText() == ${emptyKeyError}, "ERR/EMPTY-KEY/HMAC_SHA1")`);
  expect(`check(哈希_HMAC_SHA256(std::vector<unsigned char>(), data).empty() && errorText() == ${emptyKeyError}, "ERR/EMPTY-KEY/HMAC_SHA256")`);
  expect(`check(哈希_HMAC(L"SHA512", std::vector<unsigned char>(), data).empty() && errorText() == ${emptyKeyError}, "ERR/EMPTY-KEY/哈希_HMAC")`);
  expect(`check(errorText() == ${emptyKeyError}, "ERR/STICKY-ON-READ")`);
  expect(`check(哈希_HMAC(L"SHA3", std::vector<unsigned char>(), data).empty() && errorText() == ${emptyKeyError}, "ERR/EMPTY-KEY-WINS-OVER-ALGORITHM")`);
  expect(`check(哈希_HMAC(L"SHA3", key, data).empty() && errorText().rfind(${wide(UNSUPPORTED_PREFIX)}, 0) == 0, "ERR/UNSUPPORTED/PREFIX")`);
  expect(`check(errorText() == ${wide(`${UNSUPPORTED_PREFIX}：“SHA3”${AVAILABLE_TAIL}`)}, "ERR/UNSUPPORTED/FULL-TEXT")`);
  expect(`check(哈希_HMAC(L"", key, data).empty() && errorText() == ${wide(`${UNSUPPORTED_PREFIX}：“”${AVAILABLE_TAIL}`)}, "ERR/UNSUPPORTED/EMPTY-NAME")`);
  expect(`check(macHex(哈希_HMAC_SHA256(key, data)) == ${wide(hmacHexText('sha256', 'key', 'data'))} && errorText().empty(), "ERR/CLEARED-AFTER-SUCCESS")`);
  expect(`check(哈希_HMAC(L"md5", std::vector<unsigned char>(), data).empty() && !errorText().empty(), "ERR/SET-AGAIN-AFTER-SUCCESS")`);
  expect(`check(macHex(哈希_HMAC(L"MD5", key, data)) == ${wide(hmacHexText('md5', 'key', 'data'))} && errorText().empty(), "ERR/CLEARED-AGAIN")`);
  inline('}');

  inline(`std::ofstream report("${REPORT_FILE_NAME}", std::ios::binary | std::ios::trunc);`);
  inline('report << "checks=" << checkCount << std::endl;');
  inline('if (failures.empty()) report << "OK" << std::endl; else { report << "FAIL" << std::endl; for (const auto& failure : failures) report << failure << std::endl; }');
  inline('report.close();');
  inline('ExitProcess(failures.empty() ? 0 : 9);');

  lines.push('    结束', '结束类');
  return { source: lines.join('\n'), expectedChecks };
}

async function main() {
  if (!projectDir.startsWith(`${repoRoot}${path.sep}`)) throw new Error('HMAC 冒烟测试目录越出工作区。');

  // ---- 1. Node 侧基准先对公开向量：C++ 与 Node 一起算错的假绿在这里被挡住。 ----
  assert.equal(hmacHexText('sha256', JEFE_KEY, JEFE_DATA), RFC_4231_TC2_SHA256, 'Node createHmac 的 HMAC-SHA256 与 RFC 4231 Test Case 2 不符');
  assert.equal(hmacHexText('sha1', JEFE_KEY, JEFE_DATA), RFC_2202_TC2_SHA1, 'Node createHmac 的 HMAC-SHA1 与 RFC 2202 Test Case 2 不符');
  for (const item of BYTE_CASES) {
    if (item.rfc4231Sha256) assert.equal(hmacHex('sha256', item.key, item.data), item.rfc4231Sha256, `Node createHmac 的 HMAC-SHA256 与 ${item.name} 不符`);
  }

  // ---- 2. 组装源码并生成工程 ----
  const { source, expectedChecks } = buildSource();
  const enabledModules = [builtin('lingbuilder.win32.basic'), builtin('lingbuilder.crypto.hash'), builtin('lingbuilder.std.bytes')];
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'crypto-hmac-native-smoke',
    name: 'HMAC 原生冒烟测试',
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: 'HMAC 原生冒烟测试', width: 420, height: 240, background: '#202028', description: '验证 HMAC 命令的真实运行时', controls: [] }]
  };
  const generated = generateLingCppNativeWin32Project(project, { enabledModules, lingCppSourceCode: source });
  if (generated.blockingDiagnostics.length) throw new Error(`HMAC 冒烟源码生成被阻断：\n${generated.blockingDiagnostics.join('\n')}`);
  const mainCpp = generated.files.find(file => file.relativePath === 'main.cpp')?.content || '';
  for (const symbol of ['哈希_HMAC_SHA1文本(', '哈希_HMAC_SHA256文本(', '哈希_HMAC_SHA1(', '哈希_HMAC_SHA256(', '哈希_HMAC(', '哈希_取错误(']) {
    if (!mainCpp.includes(symbol)) throw new Error(`生成的 main.cpp 缺少调用 ${symbol}`);
  }
  console.log(`源码就绪：${expectedChecks} 条断言，main.cpp ${mainCpp.length} 字符。`);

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

  // ---- 4. 运行两个平台的 exe：退出码必须为 0，报告的断言数必须与脚本登记的一致 ----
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
    if (run.exitCode === null) throw new Error(`${platform} exe 未能正常结束（启动失败或超时）：${run.error?.message || '未知错误'}`);
    if (run.exitCode !== 0) throw new Error(`${platform} exe 退出码 ${run.exitCode}，HMAC 原生验证失败：\n${failedChecks.length ? failedChecks.join('\n') : report || '（exe 没有写出报告）'}`);
    if (reportLines[1] !== 'OK') throw new Error(`${platform} exe 报告异常：\n${report || '（exe 没有写出报告）'}`);
    if (!Number.isInteger(executedChecks) || executedChecks !== expectedChecks) throw new Error(`${platform} exe 执行的断言数 ${Number.isInteger(executedChecks) ? executedChecks : '未知'} 与脚本登记的 ${expectedChecks} 不一致。\n${report}`);
    reports[platform] = reportLines.join(' / ');
  }

  console.log(JSON.stringify({ ok: true, projectDir, platforms: [...PLATFORMS], checks: expectedChecks, reports }, null, 2));
}

main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
