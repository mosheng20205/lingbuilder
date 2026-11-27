// Base32 + HMAC 联合原生冒烟（RFC 6238 附录 B）：
// .lcpp 里用 编码_Base32解码 还原密钥，再用 哈希_HMAC_SHA1 + 时间计数器算出 8 位动态口令；
// 期望值由 Node node:crypto 的独立参考实现现算，并钉死 RFC 常量 T=59 → 94287082。
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { promisify } from 'node:util';

import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import { exportModuleNativeDependencies } from '../src/services/modules/nativeDependencyService';
import type { InstalledModule } from '../src/services/modules/types';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { LingWindowProject } from '../src/services/windowDesigner/types';
import { exportVisualStudioProject } from '../src/services/windowDesigner/visualStudioProjectExporter';

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const projectDir = path.resolve(repoRoot, '.lingbuilder-build', 'totp-native-smoke');
const RFC_SECRET_ASCII = '12345678901234567890';
const RFC_SECRET_BASE32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const RFC_PINNED = 94287082;

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

function decodeBase32(text: string): Buffer {
  const digits = text.replace(/=+$/u, '').toUpperCase().replace(/[-\s]/gu, '');
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const character of digits) {
    const digit = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(character);
    if (digit < 0) throw new Error(`参考实现收到非法 Base32 字符：${character}`);
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      output.push((value >>> bits) & 0xff);
      value &= (1 << bits) - 1;
    }
  }
  return Buffer.from(output);
}

function totpSha1(secret: Buffer, timeSeconds: number, digits = 8): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(timeSeconds / 30)));
  const digest = createHmac('sha1', secret).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

async function main(): Promise<void> {
  if (!projectDir.startsWith(`${repoRoot}${path.sep}`)) throw new Error('TOTP 冒烟测试目录越出工作区。');
  const secret = decodeBase32(RFC_SECRET_BASE32);
  if (secret.toString('ascii') !== RFC_SECRET_ASCII) throw new Error('RFC 6238 密钥的 Base32 形态与 ASCII 明文不一致。');
  const vectors = [59, 1111111109, 1111111111, 1234567890, 2000000000, 20000000000];
  const expected = new Map(vectors.map(time => [time, totpSha1(secret, time)]));
  if (expected.get(59) !== String(RFC_PINNED)) throw new Error(`参考实现与 RFC 6238 附录 B 不符：T=59 得到 ${expected.get(59)}`);

  const enabledModules = [
    builtin('lingbuilder.win32.basic'),
    builtin('lingbuilder.std.encoding'),
    builtin('lingbuilder.std.bytes'),
    builtin('lingbuilder.std.math'),
    builtin('lingbuilder.std.text'),
    builtin('lingbuilder.crypto.hash')
  ];
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'totp-native-smoke',
    name: 'Base32 与 HMAC 联合原生冒烟测试',
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: 'Base32 与 HMAC 联合原生冒烟测试', width: 420, height: 240, background: '#202028', description: '验证 RFC 6238 动态口令向量', controls: [] }]
  };
  const source = [
    '类 MainWindow',
    '    事件 _MainWindow_创建完毕()',
    '        @ std::vector<std::string> failures;',
    '        @ auto check = [&](bool value, const char* name) { if (!value) failures.emplace_back(name); };',
    '        局部 文本型 密钥文本',
    '        密钥文本 = 编码_字节集转文本(编码_Base32解码("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"), "UTF-8")',
    '        调试输出("密钥=" + 密钥文本)',
    '        调试输出("再编码=" + 编码_Base32编码(编码_文本转字节集(密钥文本, "UTF-8")))',
    `        @ check(std::wstring(密钥文本) == L"${RFC_SECRET_ASCII}", "BASE32-SECRET");`,
    `        @ check(std::wstring(编码_Base32编码(编码_文本转字节集(密钥文本.c_str(), L"UTF-8"))) == L"${RFC_SECRET_BASE32}", "BASE32-ENCODEROUNDTRIP");`,
    ...vectors.flatMap((time, index) => [
      `        局部 文本型 口令${index + 1}`,
      `        口令${index + 1} = 取动态口令(${time})`,
      `        调试输出("TOTP(${time})=" + 口令${index + 1})`,
      `        @ check(std::wstring(口令${index + 1}) == L"${expected.get(time)}", "TOTP-T${time}");`
    ]),
    `        @ check(std::wstring(口令1) == L"${RFC_PINNED}", "TOTP-RFC-PINNED");`,
    '        @ ExitProcess(failures.empty() ? 0 : 2);',
    '    结束',
    '    文本型 取动态口令(长整数型 时间戳)',
    '        局部 字节集 密钥',
    '        密钥 = 编码_Base32解码("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")',
    '        局部 长整数型 计数',
    '        计数 = 时间戳 / 30',
    '        局部 字节集 计数器',
    '        计数器 = 字节集_重复(8, 字节集_十六进制解码("00"))',
    '        字节集_置无符号32(计数器, 0, 计数 / 4294967296, 真)',
    '        字节集_置无符号32(计数器, 4, 计数, 真)',
    '        局部 字节集 摘要',
    '        摘要 = 哈希_HMAC_SHA1(密钥, 计数器)',
    '        局部 整数型 偏移',
    '        偏移 = 字节集_取字节(摘要, 19) % 16',
    '        局部 长整数型 值',
    '        值 = 字节集_取无符号32(字节集_截取(摘要, 偏移, 4), 0, 真)',
    '        值 = 位_与(值, 2147483647)',
    '        值 = 值 % 100000000',
    '        返回(文本_填充左边(到文本(值), 8, "0"))',
    '    结束',
    '结束类'
  ].join('\n');

  const generated = generateLingCppNativeWin32Project(project, { enabledModules, lingCppSourceCode: source });
  if (generated.blockingDiagnostics.length) throw new Error(`生成被阻断诊断拦下：\n${generated.blockingDiagnostics.join('\n')}`);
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
  const vswhere = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  const installation = (await execFileAsync(vswhere, ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'], { windowsHide: true })).stdout.trim();
  if (!installation) throw new Error('未找到包含 MSVC C++ 工具链的 Visual Studio。');
  const msbuild = path.join(installation, 'MSBuild', 'Current', 'Bin', 'MSBuild.exe');
  for (const platform of ['Win32', 'x64']) {
    await execFileAsync(msbuild, [exported.solutionPath, '/m', '/t:Build', '/p:Configuration=Release', `/p:Platform=${platform}`, '/v:minimal'], { cwd: projectDir, windowsHide: true, timeout: 10 * 60 * 1000, maxBuffer: 32 * 1024 * 1024 })
      .catch((error: NodeJS.ErrnoException & { stdout?: string; stderr?: string }) => {
        throw new Error(`${platform} 平台 MSBuild 失败：\n${error?.stdout ?? ''}\n${error?.stderr ?? ''}`);
      });
  }
  const results: Array<Record<string, unknown>> = [];
  for (const [platform, binaryDir] of [['Win32', 'Win32'], ['x64', 'x64']] as const) {
    const executable = path.join(projectDir, binaryDir, 'Release', 'bin', `${exported.projectName}.exe`);
    const run = await execFileAsync(executable, [], { cwd: path.dirname(executable), windowsHide: true, timeout: 3 * 60 * 1000, maxBuffer: 1024 * 1024 }).catch((error: NodeJS.ErrnoException & { stdout?: string; stderr?: string; code?: number | string }) => ({ error }));
    if ('error' in run) throw new Error(`${platform} 平台 TOTP 冒烟 exe 未正常退出（退出码 ${String(run.error?.code ?? '?')}，非零即断言失败）：\n${run.error?.stdout ?? ''}\n${run.error?.message ?? ''}`);
    results.push({ platform, executable, exitCode: 0 });
  }
  console.log(JSON.stringify({
    ok: true,
    projectDir,
    secretAscii: secret.toString('ascii'),
    secretBase32: RFC_SECRET_BASE32,
    vectors: Object.fromEntries(expected),
    pinned: { time: 59, code: RFC_PINNED },
    platforms: results
  }, null, 2));
}

main().catch(error => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exitCode = 1;
});
