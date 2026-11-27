// Node | ≥ 20.11（用到 import.meta.dirname）+ tsx | TypeScript
// 运行：cd electron && npx tsx scripts/smoke-win32-topmost-listview-native.ts
// 依赖：本机 Visual Studio（MSBuild + x86/x64 构建工具）
//
// 窗口_置顶 与 ListView 清空/删列的真机冒烟：生成带两个 ListView 的窗口工程 → MSBuild 编译 Win32 与 x64 →
// 运行两个平台的 exe → 断言退出码 0 且报告全部通过。
// - 窗口_置顶（lingbuilder.win32.window-utils）：WS_EX_TOPMOST 置位 / 清除，不移动、不改大小、不激活。
// - ListView 清空走 控件_清空项目（win32.basic 的通用命令，普通模式与 LVS_OWNERDATA 虚拟模式各验一遍）。
// - ListView 删列走 列表视图_删除列（win32.common-controls）；表头列数用 LVM_GETHEADER + HDM_GETITEMCOUNT 直读，
//   不经运行时自己的 列表视图_取列数。
// 构建目录建在系统临时目录下（前缀 lb-p2-C-）：成功即删除；失败保留现场，路径写在报错里，排查后可整目录删除。

import assert from 'node:assert/strict';
import { execFile, type ExecFileException } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import type { InstalledModule } from '../src/services/modules/types';
import { exportModuleNativeDependencies } from '../src/services/modules/nativeDependencyService';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { LingControl, LingWindowProject } from '../src/services/windowDesigner/types';
import { exportVisualStudioProject } from '../src/services/windowDesigner/visualStudioProjectExporter';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const BUILD_DIR_PREFIX = 'lb-p2-C-win32-topmost-listview-';
const REPORT_FILE_NAME = 'win32-topmost-listview-native-smoke.txt';
const PLATFORMS = ['Win32', 'x64'] as const;

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

const listView = (id: string, name: string, x: number, properties: NonNullable<LingControl['properties']>): LingControl => ({
  id, parentId: undefined, type: 'ListView', name, content: id, x, y: 12, width: 300, height: 200,
  fontSize: 12, background: 'transparent', foreground: '#ffffff', isEnabled: true, visibility: 'Visible', properties
});

function createProject(): LingWindowProject {
  return {
    schemaVersion: 2,
    id: 'win32-topmost-listview-smoke',
    name: '窗口置顶与列表视图冒烟',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '窗口置顶与列表视图冒烟',
      width: 640, height: 260, background: '#202028', description: '',
      controls: [
        // 设计器未配置列：运行时补默认的「内容」单列（普通模式）。
        listView('data-list', '数据列表', 12, { columns: [], items: [], virtualMode: false }),
        // 虚拟列表（LVS_OWNERDATA）：行数据保存在运行时行仓里。
        listView('virtual-list', '虚拟列表', 324, { columns: [{ title: '序号', width: 80 }, { title: '名称', width: 100 }, { title: '备注', width: 100 }], items: [], virtualMode: true })
      ]
    }]
  };
}

/** 组装 .lcpp 源码：动作走 DSL 命令，观测用 `@` 内联 C++；`expect` 每调用一次对应 exe 报告里的一条 PASS/FAIL。 */
function buildSource(): { source: string; expectedChecks: number } {
  const lines: string[] = [];
  let expectedChecks = 0;
  const lcpp = (statement: string) => lines.push(`        ${statement}`);
  const inline = (statement: string) => lines.push(`        @ ${statement}`);
  const note = (text: string) => inline(`// ${text}`);
  const expect = (condition: string, name: string) => { expectedChecks += 1; inline(`check(${condition}, "${name}");`); };

  lines.push('类 MainWindow', '    事件 _MainWindow_创建完毕()');
  lcpp('局部 逻辑型 结果 = 假');
  lcpp('局部 整数型 行数 = 0');
  lcpp('局部 文本型 单元格 = ""');

  inline(`std::ofstream report("${REPORT_FILE_NAME}", std::ios::binary | std::ios::trunc);`);
  inline('int checkCount = 0, failedCount = 0;');
  inline('auto check = [&](bool value, const char* name) { ++checkCount; if (value) report << "PASS " << name << std::endl; else { ++failedCount; report << "FAIL " << name << std::endl; } };');
  // FindRuntimeControlByName 是 LingWindowBase 的 private 成员；处理器只能走 protected 的 ResolveListView 取控件 HWND。
  inline('auto controlWindow = [&](const wchar_t* controlName) { RuntimeControl* runtime = nullptr; const ControlSpec* control = nullptr; return ResolveListView(controlName, runtime, control) && runtime ? runtime->hwnd : nullptr; };');
  inline('auto headerColumnCount = [&](const wchar_t* controlName) { HWND list = controlWindow(controlName); HWND header = list ? reinterpret_cast<HWND>(SendMessageW(list, LVM_GETHEADER, 0, 0)) : nullptr; return header ? static_cast<int>(SendMessageW(header, HDM_GETITEMCOUNT, 0, 0)) : -1; };');
  inline('auto nativeRowCount = [&](const wchar_t* controlName) { HWND list = controlWindow(controlName); return list ? static_cast<int>(SendMessageW(list, LVM_GETITEMCOUNT, 0, 0)) : -1; };');
  inline('auto isTopmost = [&](long long handle) { return (GetWindowLongPtrW(reinterpret_cast<HWND>(handle), GWL_EXSTYLE) & WS_EX_TOPMOST) != 0; };');
  const selfHandle = () => 'reinterpret_cast<long long>(selfWindow)';

  // ---------- ListView 清空：普通模式 ----------
  note('ListView 清空（普通模式）：加 3 行 -> 控件_清空项目 -> 行数归 0');
  lcpp('列表视图_添加行(数据列表, 列表视图_创建行("甲"))');
  lcpp('列表视图_添加行(数据列表, 列表视图_创建行("乙"))');
  lcpp('列表视图_添加行(数据列表, 列表视图_创建行("丙"))');
  lcpp('行数 = 列表视图_取行数(数据列表)');
  expect('行数 == 3 && nativeRowCount(L"数据列表") == 3', 'CLEAR/NORMAL/THREE-ROWS');
  lcpp('结果 = 控件_清空项目(数据列表)');
  lcpp('行数 = 列表视图_取行数(数据列表)');
  expect('结果 && 行数 == 0 && nativeRowCount(L"数据列表") == 0', 'CLEAR/NORMAL/CLEARED');
  note('再次加入后重复清空仍然有效；空表清空返回真');
  lcpp('列表视图_添加行(数据列表, 列表视图_创建行("丁"))');
  lcpp('结果 = 控件_清空项目(数据列表)');
  expect('结果 && 列表视图_取行数(L"数据列表") == 0 && nativeRowCount(L"数据列表") == 0', 'CLEAR/NORMAL/REPEATABLE');
  lcpp('结果 = 控件_清空项目(数据列表)');
  expect('结果 && 列表视图_取行数(L"数据列表") == 0', 'CLEAR/NORMAL/ALREADY-EMPTY');

  // ---------- ListView 清空：专用命令 列表视图_清空 ----------
  note('列表视图_清空（普通模式）：加 2 行 -> 专用清空 -> 行数归 0');
  lcpp('列表视图_添加行(数据列表, 列表视图_创建行("戊"))');
  lcpp('列表视图_添加行(数据列表, 列表视图_创建行("己"))');
  expect('列表视图_取行数(L"数据列表") == 2 && nativeRowCount(L"数据列表") == 2', 'DEDICATED-CLEAR/NORMAL/TWO-ROWS');
  lcpp('结果 = 列表视图_清空(数据列表)');
  expect('结果 && 列表视图_取行数(L"数据列表") == 0 && nativeRowCount(L"数据列表") == 0', 'DEDICATED-CLEAR/NORMAL/CLEARED');
  lcpp('结果 = 列表视图_清空(数据列表)');
  expect('结果 && 列表视图_取行数(L"数据列表") == 0', 'DEDICATED-CLEAR/NORMAL/ALREADY-EMPTY');
  note('列表视图_清空（虚拟模式）：行数置 2 -> 专用清空 -> 行仓清空、行数归 0');
  lcpp('结果 = 列表视图_设置虚拟行数(虚拟列表, 2)');
  lcpp('列表视图_设置虚拟行(虚拟列表, 0, 列表视图_创建行("1", "甲", "备注甲"))');
  lcpp('列表视图_设置虚拟行(虚拟列表, 1, 列表视图_创建行("2", "乙", "备注乙"))');
  expect('结果 && 列表视图_取行数(L"虚拟列表") == 2 && nativeRowCount(L"虚拟列表") == 2', 'DEDICATED-CLEAR/VIRTUAL/TWO-ROWS');
  lcpp('结果 = 列表视图_清空(虚拟列表)');
  lcpp('单元格 = 列表视图_取单元格(虚拟列表, 0, 0)');
  expect('结果 && 列表视图_取行数(L"虚拟列表") == 0 && nativeRowCount(L"虚拟列表") == 0 && 单元格.empty()', 'DEDICATED-CLEAR/VIRTUAL/CLEARED-AND-ROW-STORE-DROPPED');

  // ---------- ListView 清空：虚拟模式 ----------
  note('ListView 清空（虚拟模式）：行数置 3 -> 控件_清空项目 -> 行仓清空、行数归 0');
  lcpp('结果 = 列表视图_设置虚拟行数(虚拟列表, 3)');
  lcpp('列表视图_设置虚拟行(虚拟列表, 0, 列表视图_创建行("1", "甲", "备注甲"))');
  lcpp('行数 = 列表视图_取行数(虚拟列表)');
  expect('结果 && 行数 == 3 && nativeRowCount(L"虚拟列表") == 3', 'CLEAR/VIRTUAL/THREE-ROWS');
  lcpp('结果 = 控件_清空项目(虚拟列表)');
  lcpp('行数 = 列表视图_取行数(虚拟列表)');
  lcpp('单元格 = 列表视图_取单元格(虚拟列表, 0, 0)');
  expect('结果 && 行数 == 0 && nativeRowCount(L"虚拟列表") == 0 && 单元格.empty()', 'CLEAR/VIRTUAL/CLEARED-AND-ROW-STORE-DROPPED');

  // ---------- ListView 删列：普通模式 ----------
  note('ListView 删列（普通模式）：默认「内容」列 + 运行时加 2 列 = 3 列 -> 删除索引 1 -> 表头剩 2 列');
  lcpp('列表视图_添加列(数据列表, "第二列", 120, "left")');
  lcpp('列表视图_添加列(数据列表, "第三列", 120, "left")');
  expect('headerColumnCount(L"数据列表") == 3 && 列表视图_取列数(L"数据列表") == 3', 'COLUMN/NORMAL/THREE-COLUMNS');
  lcpp('列表视图_添加行(数据列表, 列表视图_创建行("a0", "a1", "a2"))');
  lcpp('结果 = 列表视图_删除列(数据列表, 1)');
  expect('结果 && headerColumnCount(L"数据列表") == 2', 'COLUMN/NORMAL/DELETE-INDEX-1-LEAVES-2');
  lcpp('单元格 = 列表视图_取列标题(数据列表, 0)');
  expect('单元格 == L"内容"', 'COLUMN/NORMAL/DEFAULT-CONTENT-COLUMN-KEPT');
  lcpp('单元格 = 列表视图_取列标题(数据列表, 1)');
  expect('单元格 == L"第三列"', 'COLUMN/NORMAL/FOLLOWING-COLUMN-SHIFTED');
  lcpp('单元格 = 列表视图_取单元格(数据列表, 0, 1)');
  expect('单元格 == L"a2"', 'COLUMN/NORMAL/ROW-CELLS-SHIFTED');
  note('越界与负索引返回假，表头不变');
  lcpp('结果 = 列表视图_删除列(数据列表, 2)');
  expect('!结果 && headerColumnCount(L"数据列表") == 2', 'COLUMN/NORMAL/OUT-OF-RANGE-HIGH');
  lcpp('结果 = 列表视图_删除列(数据列表, -1)');
  expect('!结果 && headerColumnCount(L"数据列表") == 2', 'COLUMN/NORMAL/OUT-OF-RANGE-NEGATIVE');
  note('默认「内容」列可以删除；删到 0 列后再删返回假');
  lcpp('结果 = 列表视图_删除列(数据列表, 0)');
  expect('结果 && headerColumnCount(L"数据列表") == 1', 'COLUMN/NORMAL/DEFAULT-CONTENT-COLUMN-DELETABLE');
  lcpp('单元格 = 列表视图_取列标题(数据列表, 0)');
  expect('单元格 == L"第三列"', 'COLUMN/NORMAL/ONLY-THIRD-COLUMN-LEFT');
  lcpp('结果 = 列表视图_删除列(数据列表, 0)');
  expect('结果 && headerColumnCount(L"数据列表") == 0', 'COLUMN/NORMAL/LAST-COLUMN-DELETABLE');
  lcpp('结果 = 列表视图_删除列(数据列表, 0)');
  expect('!结果 && headerColumnCount(L"数据列表") == 0', 'COLUMN/NORMAL/OUT-OF-RANGE-WHEN-EMPTY');

  // ---------- ListView 删列：虚拟模式同步行仓 ----------
  note('ListView 删列（虚拟模式）：删列后行仓里的单元格同步左移');
  lcpp('结果 = 列表视图_设置虚拟行数(虚拟列表, 2)');
  lcpp('列表视图_设置虚拟行(虚拟列表, 0, 列表视图_创建行("10", "甲", "备注甲"))');
  lcpp('列表视图_设置虚拟行(虚拟列表, 1, 列表视图_创建行("20", "乙", "备注乙"))');
  lcpp('结果 = 列表视图_删除列(虚拟列表, 1)');
  expect('结果 && headerColumnCount(L"虚拟列表") == 2', 'COLUMN/VIRTUAL/HEADER-COUNT-2');
  lcpp('单元格 = 列表视图_取列标题(虚拟列表, 1)');
  expect('单元格 == L"备注"', 'COLUMN/VIRTUAL/FOLLOWING-COLUMN-SHIFTED');
  lcpp('单元格 = 列表视图_取单元格(虚拟列表, 0, 1)');
  expect('单元格 == L"备注甲"', 'COLUMN/VIRTUAL/ROW-0-CELLS-SYNCED');
  lcpp('单元格 = 列表视图_取单元格(虚拟列表, 1, 1)');
  expect('单元格 == L"备注乙"', 'COLUMN/VIRTUAL/ROW-1-CELLS-SYNCED');
  lcpp('结果 = 列表视图_删除列(虚拟列表, 2)');
  expect('!结果 && headerColumnCount(L"虚拟列表") == 2', 'COLUMN/VIRTUAL/OUT-OF-RANGE-HIGH');

  // ---------- 窗口置顶 ----------
  note('窗口置顶：窗口_置顶(窗口_取自身句柄(), 真) 置 WS_EX_TOPMOST，假清除；不移动、不改大小、不激活');
  inline('HWND selfWindow = reinterpret_cast<HWND>(窗口_取自身句柄());');
  inline('RECT rectBefore = {}; GetWindowRect(selfWindow, &rectBefore);');
  inline('HWND foregroundBefore = GetForegroundWindow();');
  expect(`selfWindow != nullptr && !isTopmost(${selfHandle()})`, 'TOPMOST/NOT-TOPMOST-BEFORE');
  lcpp('结果 = 窗口_置顶(窗口_取自身句柄(), 真)');
  expect(`结果 && isTopmost(${selfHandle()})`, 'TOPMOST/SET-WS-EX-TOPMOST');
  inline('RECT rectAfter = {}; GetWindowRect(selfWindow, &rectAfter);');
  expect('rectAfter.left == rectBefore.left && rectAfter.top == rectBefore.top && rectAfter.right == rectBefore.right && rectAfter.bottom == rectBefore.bottom && GetForegroundWindow() == foregroundBefore', 'TOPMOST/NO-MOVE-NO-RESIZE-NO-ACTIVATE');
  lcpp('结果 = 窗口_置顶(窗口_取自身句柄(), 真)');
  expect(`结果 && isTopmost(${selfHandle()})`, 'TOPMOST/SET-IS-IDEMPOTENT');
  lcpp('结果 = 窗口_置顶(窗口_取自身句柄(), 假)');
  expect(`结果 && !isTopmost(${selfHandle()})`, 'TOPMOST/CLEAR-WS-EX-TOPMOST');
  lcpp('结果 = 窗口_置顶(窗口_取自身句柄(), 假)');
  expect(`结果 && !isTopmost(${selfHandle()})`, 'TOPMOST/CLEAR-IS-IDEMPOTENT');
  note('作用于给定句柄的窗口，不限于当前窗口；无效句柄返回假');
  inline('HWND probeWindow = CreateWindowExW(0, L"STATIC", L"", WS_POPUP, 0, 0, 64, 48, nullptr, nullptr, g_instance, nullptr);');
  expect('probeWindow != nullptr', 'TOPMOST/PROBE-WINDOW-CREATED');
  expect('窗口_置顶(reinterpret_cast<long long>(probeWindow), true) && isTopmost(reinterpret_cast<long long>(probeWindow))', 'TOPMOST/OTHER-WINDOW-SET');
  expect('窗口_置顶(reinterpret_cast<long long>(probeWindow), false) && !isTopmost(reinterpret_cast<long long>(probeWindow))', 'TOPMOST/OTHER-WINDOW-CLEARED');
  inline('if (probeWindow) DestroyWindow(probeWindow);');
  lcpp('结果 = 窗口_置顶(0, 真)');
  expect('!结果', 'TOPMOST/INVALID-HANDLE-SET');
  lcpp('结果 = 窗口_置顶(0, 假)');
  expect('!结果', 'TOPMOST/INVALID-HANDLE-CLEAR');

  // ---------- 报告 ----------
  // info 行只做观测记录，不计入断言：删到 0 列后 列表视图_取列数 仍按「至少 1 列」的口径返回 1。
  inline('report << "checks=" << checkCount << std::endl;');
  inline(`report << "info: header columns after deleting every column = " << headerColumnCount(L"数据列表") << ", 列表视图_取列数 = " << 列表视图_取列数(L"数据列表") << std::endl;`);
  inline('report << "result=" << (failedCount == 0 ? "OK" : "FAIL") << std::endl;');
  inline('report.close();');
  inline('ExitProcess(failedCount == 0 ? 0 : 9);');
  lines.push('    结束', '结束类');
  return { source: lines.join('\n'), expectedChecks };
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

function runProcess(command: string, args: string[], options: { cwd: string; timeout: number; windowsHide: boolean }): Promise<ProcessResult> {
  return new Promise(resolve => {
    // 启动失败（如 ENOENT）、超时与被终止都走同一个回调：exitCode = null，由调用方决定如何报错。
    execFile(command, args, { cwd: options.cwd, windowsHide: options.windowsHide, timeout: options.timeout, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      const result: ProcessResult = { exitCode: null, stdout: decodeOutput(stdout), stderr: decodeOutput(stderr), error: error || undefined };
      if (!error) result.exitCode = 0;
      else if (typeof error.code === 'number') result.exitCode = error.code;
      resolve(result);
    });
  });
}

async function findMsBuild(): Promise<string> {
  const vswhere = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  const lookup = await runProcess(vswhere, ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'], { cwd: repoRoot, timeout: 60 * 1000, windowsHide: true });
  if (lookup.exitCode !== 0 || !lookup.stdout.trim()) throw new Error(`找不到 Visual Studio C++ 构建工具（vswhere 退出码 ${lookup.exitCode}）：\n${lookup.stdout}\n${lookup.stderr}`);
  return path.join(lookup.stdout.trim(), 'MSBuild', 'Current', 'Bin', 'MSBuild.exe');
}

async function removeBuildDir(projectDir: string): Promise<void> {
  try {
    await fs.rm(projectDir, { recursive: true, force: true });
  } catch (error) {
    console.warn(`临时构建目录未能删除（可手动删除）：${projectDir}\n${error instanceof Error ? error.message : error}`);
  }
}

async function main() {
  const tempRoot = os.tmpdir();
  const projectDir = await fs.mkdtemp(path.join(tempRoot, BUILD_DIR_PREFIX));
  let keepBuildDir = true;
  try {
    if (!projectDir.startsWith(`${path.resolve(tempRoot)}${path.sep}${BUILD_DIR_PREFIX}`)) throw new Error(`临时构建目录不在预期位置：${projectDir}`);

    // ---- 1. 组装源码并生成工程 ----
    const { source, expectedChecks } = buildSource();
    const enabledModules = ['lingbuilder.win32.basic', 'lingbuilder.win32.common-controls', 'lingbuilder.win32.window-utils'].map(builtin);
    const project = createProject();
    const generated = generateLingCppNativeWin32Project(project, { enabledModules, lingCppSourceCode: source });
    if (generated.blockingDiagnostics.length) throw new Error(`冒烟源码生成被阻断：\n${generated.blockingDiagnostics.join('\n')}`);
    const mainCpp = generated.files.find(file => file.relativePath === 'main.cpp')?.content || '';
    const runtimeHeader = generated.files.find(file => file.relativePath === 'lingbuilder_runtime.h')?.content || '';
    for (const call of ['控件_清空项目(L"数据列表");', '列表视图_删除列(L"数据列表", 1);', '窗口_置顶(窗口_取自身句柄(), true);']) {
      if (!mainCpp.includes(call)) throw new Error(`生成的 main.cpp 缺少调用 ${call}`);
    }
    for (const definition of ['bool 窗口_置顶(long long handle, bool topmost)', 'bool 列表视图_清空(const wchar_t* controlName)', 'bool 列表视图_删除列(const wchar_t* controlName, int columnIndex)', 'bool 控件_清空项目(const wchar_t* controlName)']) {
      if (!runtimeHeader.includes(definition)) throw new Error(`生成的 lingbuilder_runtime.h 缺少运行时 ${definition}`);
    }
    console.log(`源码就绪：${expectedChecks} 条断言，main.cpp ${mainCpp.length} 字符。`);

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
      const build = await runProcess(msbuild, [exported.solutionPath, '/m', '/t:Build', '/p:Configuration=Release', `/p:Platform=${platform}`, '/v:minimal'], { cwd: projectDir, timeout: 10 * 60 * 1000, windowsHide: true });
      if (build.exitCode !== 0) throw new Error(`MSBuild ${platform} 编译失败（退出码 ${build.exitCode}）：\n${build.stdout}\n${build.stderr}`);
      console.log(`[${platform}] 编译成功。`);
      if (build.stdout.trim()) console.log(build.stdout.trim());
    }

    // ---- 3. 运行两个平台的 exe ----
    // exe 写出的报告：每个场景一行 PASS/FAIL + 名称，随后 checks=<断言数>、可选 info 行、result=OK|FAIL。
    // windowsHide 必须为假：它会经 STARTUPINFO 压住 GUI 进程的首个 ShowWindow，窗口将不会真正显示。
    const reports: Record<string, string[]> = {};
    for (const platform of PLATFORMS) {
      const executable = path.join(projectDir, platform, 'Release', 'bin', `${exported.projectName}.exe`);
      const cwd = path.dirname(executable);
      const run = await runProcess(executable, [], { cwd, timeout: 3 * 60 * 1000, windowsHide: false });
      const report = await fs.readFile(path.join(cwd, REPORT_FILE_NAME), 'utf8').catch(() => '');
      const reportLines = report.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      const executedChecks = Number(/checks=(\d+)/.exec(reportLines.find(line => line.startsWith('checks=')) || '')?.[1]);
      const passed = reportLines.filter(line => line.startsWith('PASS '));
      const failed = reportLines.filter(line => line.startsWith('FAIL '));
      const infos = reportLines.filter(line => line.startsWith('info:'));
      if (run.exitCode === null) throw new Error(`${platform} exe 未能正常结束（启动失败或超时）：${run.error?.message || '未知错误'}`);
      if (run.exitCode !== 0) throw new Error(`${platform} exe 退出码 ${run.exitCode}，原生验证失败：\n${failed.length ? failed.join('\n') : report || '（exe 没有写出报告）'}`);
      if (reportLines.find(line => line.startsWith('result=')) !== 'result=OK') throw new Error(`${platform} exe 报告异常：\n${report || '（exe 没有写出报告）'}`);
      if (!Number.isInteger(executedChecks) || executedChecks !== expectedChecks) throw new Error(`${platform} exe 执行的断言数 ${Number.isInteger(executedChecks) ? executedChecks : '未知'} 与脚本登记的 ${expectedChecks} 不一致。\n${report}`);
      if (passed.length !== expectedChecks || failed.length) throw new Error(`${platform} exe 报告的通过数 ${passed.length} / 失败数 ${failed.length} 与登记的 ${expectedChecks} 条不一致。\n${report}`);
      assert.equal(passed.length + failed.length, executedChecks, `${platform} 报告的逐条断言数必须等于 checks`);
      reports[platform] = [...passed.map(line => line.slice('PASS '.length)), ...infos];
      console.log(`[${platform}] 运行通过：${passed.length} 条断言全部 PASS。`);
      for (const line of reports[platform]!) console.log(`  ${line.startsWith('info:') ? line : `PASS ${line}`}`);
    }

    keepBuildDir = false;
    console.log(JSON.stringify({ ok: true, platforms: [...PLATFORMS], checks: expectedChecks }, null, 2));
  } finally {
    if (keepBuildDir) console.error(`构建目录已保留供排查（可整目录删除）：${projectDir}`);
    else await removeBuildDir(projectDir);
  }
}

main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
