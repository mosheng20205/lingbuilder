import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import type { InstalledModule } from '../src/services/modules/types';
import { exportModuleNativeDependencies } from '../src/services/modules/nativeDependencyService';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { LingWindowProject } from '../src/services/windowDesigner/types';
import { exportVisualStudioProject } from '../src/services/windowDesigner/visualStudioProjectExporter';

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const projectDir = path.resolve(repoRoot, '.lingbuilder-build', 'base32-native-smoke');
const reportFileName = 'base32-native-smoke.txt';
const platforms = ['Win32', 'x64'] as const;

/** RFC 4648 第 6 节测试向量：原文 → Base32 文本（与 tests/base32.test.ts 的参考实现同一组值）。 */
const RFC_4648_VECTORS: readonly (readonly [string, string])[] = [
  ['', ''],
  ['f', 'MY======'],
  ['fo', 'MZXQ===='],
  ['foo', 'MZXW6==='],
  ['foob', 'MZXW6YQ='],
  ['fooba', 'MZXW6YTB'],
  ['foobar', 'MZXW6YTBOI======']
];

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

function cxxString(text: string): string {
  return text.replace(/\\/gu, '\\\\').replace(/"/gu, '\\"');
}

async function findMsBuild(): Promise<string> {
  const vswhere = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  const installation = (await execFileAsync(vswhere, ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'], { windowsHide: true })).stdout.trim();
  if (!installation) throw new Error('未找到包含 MSVC C++ 工具链的 Visual Studio。');
  return path.join(installation, 'MSBuild', 'Current', 'Bin', 'MSBuild.exe');
}

function buildSource(): string {
  // 全部断言都在 _MainWindow_创建完毕 的 @ 内联 C++ 里执行：失败项记入 failures，最后 ExitProcess(非零)。
  const lines: string[] = [
    '类 MainWindow',
    '    事件 _MainWindow_创建完毕()',
    '        @ std::vector<std::string> failures;',
    '        @ auto check = [&](bool value, const char* name) { if (!value) failures.emplace_back(name); };',
    '        @ auto ascii = [](const char* text) { std::vector<unsigned char> out; while (*text) out.push_back(static_cast<unsigned char>(*text++)); return out; };',
    // 往返：编码结果与期望值一致，期望值再解码回原文。
    '        @ check(std::wstring(编码_Base32编码(编码_文本转字节集(L"Hello World", L"UTF-8"))) == L"JBSWY3DPEBLW64TMMQ======", "ROUNDTRIP-ENCODE");',
    '        @ check(std::wstring(编码_字节集转文本(编码_Base32解码(L"JBSWY3DPEBLW64TMMQ======"), L"UTF-8")) == L"Hello World", "ROUNDTRIP-DECODE");'
  ];
  // RFC 4648 七个向量逐条：编码等于期望，期望解码回原文。
  RFC_4648_VECTORS.forEach(([text, expected], index) => {
    lines.push(`        @ check(std::wstring(编码_Base32编码(ascii("${cxxString(text)}"))) == L"${expected}", "RFC4648-${index}-ENCODE");`);
    lines.push(`        @ check(编码_Base32解码(L"${expected}") == ascii("${cxxString(text)}") && std::wstring(编码_取错误()).empty(), "RFC4648-${index}-DECODE");`);
  });
  lines.push(
    // 多字节 UTF-8：6 字节 = 5 字节整块 + 1 字节尾组（2 个字符 + 6 个等号）。
    '        @ check(std::wstring(编码_Base32编码(编码_文本转字节集(L"你好", L"UTF-8"))) == L"4S62BZNFXU======", "ENCODE-MULTIBYTE");',
    '        @ check(std::wstring(编码_字节集转文本(编码_Base32解码(L"4S62BZNFXU======"), L"UTF-8")) == L"你好", "DECODE-MULTIBYTE");',
    // 0 到 33 字节逐长度往返：覆盖 1/2/3/4 字节四种尾组与跨整块边界。
    '        @ { bool roundtrip = true; for (size_t length = 0; length <= 33; ++length) { std::vector<unsigned char> raw; for (size_t index = 0; index < length; ++index) raw.push_back(static_cast<unsigned char>(index * 37 + 5)); const std::vector<unsigned char> decoded = 编码_Base32解码(编码_Base32编码(raw)); roundtrip = roundtrip && decoded == raw && std::wstring(编码_取错误()).empty(); } check(roundtrip, "ROUNDTRIP-ALL-LENGTHS"); }',
    // 容忍：大小写不敏感、空白与换行、连字符、末尾补齐可省。
    '        @ check(编码_Base32解码(L"jbswy3dpeblw64tmmq") == ascii("Hello World"), "TOLERANT-LOWERCASE");',
    '        @ check(编码_Base32解码(L"JBSW Y3DP\\nEBLW64TM MQ======") == ascii("Hello World"), "TOLERANT-SPACE-NEWLINE");',
    '        @ check(编码_Base32解码(L"JBSWY3DPEBLW64TMMQ") == ascii("Hello World"), "TOLERANT-NO-PADDING");',
    '        @ check(编码_Base32解码(L"jbsw-y3dp-eblw64tm-mq") == ascii("Hello World"), "TOLERANT-HYPHEN");',
    '        @ check(编码_Base32解码(L"\\tJBSW\\tY3DP\\r\\nEBLW64TM\\r\\nMQ= = = = = =") == ascii("Hello World"), "TOLERANT-TAB-CRLF");',
    // 边界：空文本解码得到空字节集且不报错；空字节集编码得到空文本。
    '        @ { const std::vector<unsigned char> decoded = 编码_Base32解码(L""); check(decoded.empty() && std::wstring(编码_取错误()).empty(), "EMPTY-TEXT-NO-ERROR"); }',
    '        @ check(std::wstring(编码_Base32编码(ascii(""))) == L"", "EMPTY-BYTES");',
    // 非法字符：空字节集 + 中文原因；位置按原文本从 1 计（空白也占位：J B S W 空格 Y 3 D P * → 第 10 个）。
    '        @ check(编码_Base32解码(L"JBSWY3DP*BLW").empty() && std::wstring(编码_取错误()).rfind(L"Base32 文本含非法字符“*”", 0) == 0, "ILLEGAL-CHAR");',
    '        @ check(std::wstring(编码_取错误()) == L"Base32 文本含非法字符“*”（第 9 个字符）；只允许 A-Z、a-z、2-7，以及空白、连字符和末尾等号。", "ILLEGAL-CHAR-MESSAGE");',
    '        @ check(编码_Base32解码(L"JBSW Y3DP*BLW").empty() && std::wstring(编码_取错误()).find(L"（第 10 个字符）") != std::wstring::npos, "ILLEGAL-CHAR-POSITION-COUNTS-ORIGINAL-TEXT");',
    // 等号在中间。
    '        @ check(编码_Base32解码(L"JBS==WY3D").empty() && std::wstring(编码_取错误()) == L"Base32 文本的等号只能出现在末尾。", "EQUALS-IN-MIDDLE");',
    // 长度无效：去掉空白、连字符和等号后余 1、3、6 都拒绝，余 5 合法。
    '        @ check(编码_Base32解码(L"JBS").empty() && std::wstring(编码_取错误()) == L"Base32 文本长度无效：去掉空白、连字符和等号后为 3 个字符，除以 8 的余数不能是 1、3 或 6。", "INVALID-LENGTH-REMAINDER-3");',
    '        @ check(编码_Base32解码(L"J").empty() && std::wstring(编码_取错误()).rfind(L"Base32 文本长度无效", 0) == 0, "INVALID-LENGTH-REMAINDER-1");',
    '        @ check(编码_Base32解码(L"JBSWY3").empty() && std::wstring(编码_取错误()).rfind(L"Base32 文本长度无效", 0) == 0, "INVALID-LENGTH-REMAINDER-6");',
    '        @ check(编码_Base32解码(L"JBSWY") == ascii("Hel") && std::wstring(编码_取错误()).empty(), "LENGTH-REMAINDER-5-ACCEPTED");',
    // 每次解码先清空旧错误：上一次失败后，成功解码让 编码_取错误 回到空。
    '        @ check(编码_Base32解码(L"JBSWY3DPEBLW64TMMQ======") == ascii("Hello World") && std::wstring(编码_取错误()).empty(), "SUCCESS-CLEARS-ERROR");',
    // 编码_是否Base32：与解码同一套规则，只做校验，不读写字节集也不改动 编码_取错误。
    '        @ { const bool failed = 编码_Base32解码(L"JBS").empty(); const std::wstring before(编码_取错误()); const bool invalid = 编码_是否Base32(L"JBSWY3DP*"); const bool valid = 编码_是否Base32(L"JBSWY3DPEBLW64TMMQ======"); check(failed && !before.empty() && !invalid && valid && std::wstring(编码_取错误()) == before, "IS-BASE32-KEEPS-ERROR-STATE"); }',
    '        @ check(编码_是否Base32(L"JBSWY3DPEBLW64TMMQ======") && 编码_是否Base32(L"jbswy3dpeblw64tmmq") && 编码_是否Base32(L"JBSW Y3DP-EBLW64TM MQ"), "IS-BASE32-TRUE");',
    '        @ check(!编码_是否Base32(L"JBSWY3DP*") && !编码_是否Base32(L""), "IS-BASE32-FALSE");',
    '        @ check(!编码_是否Base32(L"   - ") && !编码_是否Base32(L"=====") && !编码_是否Base32(L"JBS") && !编码_是否Base32(L"JBS==WY3D"), "IS-BASE32-FALSE-RULES");',
    '        @ std::ofstream report("base32-native-smoke.txt", std::ios::binary | std::ios::trunc);',
    '        @ if (failures.empty()) report << "OK\\n"; else { report << "FAIL\\n"; for (const auto& failure : failures) report << failure << "\\n"; report << LB_WideToUtf8(编码_取错误()) << "\\n"; }',
    '        @ report.close();',
    '        @ ExitProcess(failures.empty() ? 0 : 2);',
    '    结束',
    '结束类'
  );
  return lines.join('\n');
}

async function main() {
  if (!projectDir.startsWith(`${repoRoot}${path.sep}`)) throw new Error('Base32 冒烟测试目录越出工作区。');
  const enabledModules = [builtin('lingbuilder.win32.basic'), builtin('lingbuilder.std.encoding')];
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'base32-native-smoke',
    name: 'Base32 编码模块原生冒烟测试',
    windows: [{ id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: 'Base32 编码模块原生冒烟测试', width: 420, height: 240, background: '#202028', description: '验证真实 Base32 运行时', controls: [] }]
  };
  const generated = generateLingCppNativeWin32Project(project, { enabledModules, lingCppSourceCode: buildSource() });
  const unexpectedDiagnostics = generated.blockingDiagnostics.filter(diagnostic => !diagnostic.includes('找不到功能库'));
  if (unexpectedDiagnostics.length) throw new Error(unexpectedDiagnostics.join('\n'));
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
  const msbuild = await findMsBuild();
  const builds: { platform: string; warnings: string[] }[] = [];
  for (const platform of platforms) {
    let stdout = '';
    let stderr = '';
    try {
      const build = await execFileAsync(msbuild, [exported.solutionPath, '/m', '/t:Build', '/p:Configuration=Release', `/p:Platform=${platform}`, '/v:minimal'], { cwd: projectDir, windowsHide: true, timeout: 10 * 60 * 1000, maxBuffer: 32 * 1024 * 1024 });
      stdout = build.stdout;
      stderr = build.stderr;
    } catch (error) {
      const failure = error as { stdout?: string; stderr?: string; message?: string };
      throw new Error(`[${platform}] MSBuild 编译失败：\n${failure.stdout || ''}\n${failure.stderr || ''}\n${failure.message || ''}`);
    }
    builds.push({ platform, warnings: Array.from(new Set((`${stdout}\n${stderr}`).split(/\r?\n/u).filter(line => /warning [A-Z]+\d+/u.test(line)))) });
  }
  const runs: { platform: string; exitCode: number; report: string }[] = [];
  for (const platform of platforms) {
    const executable = path.join(projectDir, platform, 'Release', 'bin', `${exported.projectName}.exe`);
    const outputDir = path.dirname(executable);
    let exitCode = 0;
    let stderr = '';
    try {
      const run = await execFileAsync(executable, [], { cwd: outputDir, windowsHide: true, timeout: 3 * 60 * 1000, maxBuffer: 1024 * 1024 });
      stderr = run.stderr;
    } catch (error) {
      const failure = error as { code?: number | string; stderr?: string; message?: string };
      exitCode = typeof failure.code === 'number' ? failure.code : -1;
      stderr = String(failure.stderr || failure.message || '');
    }
    const report = (await fs.readFile(path.join(outputDir, reportFileName), 'utf8').catch(() => '')).trim();
    runs.push({ platform, exitCode, report });
    if (exitCode !== 0 || report !== 'OK') {
      throw new Error(`[${platform}] Base32 原生验证失败（退出码 ${exitCode}）：\n${report || '（未生成报告文件）'}\n${stderr}`.trimEnd());
    }
  }
  console.log(JSON.stringify({ ok: true, projectDir, executable: path.join(projectDir, 'x64', 'Release', 'bin', `${exported.projectName}.exe`), platforms, builds, runs }, null, 2));
}

main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
