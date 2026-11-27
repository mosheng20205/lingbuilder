// Node | ≥ 20.11（用到 import.meta.dirname）+ tsx | TypeScript
// 运行：cd electron && npx tsx scripts/smoke-threading-ui-sync-native.ts
// 依赖：本机 Visual Studio（MSBuild + x86/x64 构建工具）
//
// lingbuilder.threading 的 界面_执行并等待 真机冒烟：生成 Win32 窗口工程 → MSBuild 编译 Win32 与 x64 →
// 运行两个平台的 exe → exe 把每个场景的结果写进报告文件 → 脚本逐场景硬断言。
// 场景：
//   s3  界面线程直接调用返回真；处理器内再嵌套调用（超时 -1）同样原地执行返回真。
//   s1  工作线程调用返回真；界面线程侧写的成员与控件文本对醒来后的工作线程可见。
//   s2  超时：处理器在界面线程阻塞 1200ms、超时 300ms → 工作线程约 300ms 拿到假。
//   s2b 超时且请求尚未开始（界面线程被占住）：返回假，界面线程恢复后该处理器不再执行。
//   s5  8 个工作线程同时等待：全部返回真，界面线程恰好执行 8 次。
//   s4  关窗消息已排进队列后，3 个工作线程以 -1 无限等待：窗口销毁时全部被置假释放，进程正常退出（退出码 0）。
// 工作目录默认是仓库内 .lingbuilder-build/threading-ui-sync-native-smoke，可用环境变量
// LINGBUILDER_SMOKE_WORK_DIR 指到别处（目录已存在且不是本脚本的工作目录时拒绝清空）。

import { execFile, type ExecFileException } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import type { InstalledModule } from '../src/services/modules/types';
import { exportModuleNativeDependencies } from '../src/services/modules/nativeDependencyService';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { LingWindowProject } from '../src/services/windowDesigner/types';
import { exportVisualStudioProject } from '../src/services/windowDesigner/visualStudioProjectExporter';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const REPORT_FILE_NAME = 'threading-ui-sync-smoke.txt';
// s4 的工作线程在窗口销毁后被释放，各自写一份 threading-ui-sync-smoke-s4-<序号>.txt（界面线程已经不写报告）。
const RELEASED_FILE_PREFIX = 'threading-ui-sync-smoke-s4-';
const WORK_DIR_MARKER = '.lingbuilder-smoke-threading-ui-sync-native';
const PLATFORMS = ['Win32', 'x64'] as const;
const CONCURRENT_WAITERS = 8;
const DESTROY_WAITERS = 3;
const TIMEOUT_MS = 300;
// 源码里 界面_执行并等待(超时毫秒, lambda) 调用点的个数：s3 直调 1、嵌套 1、s1 1、s2 1、s2b 1、s5 1、s4 1。
const EXPECTED_CALL_SITES = 7;
const UI_HANDLER_NAME = '界面侧写入';
const STATUS_LABEL = '状态标签';
const UI_WRITTEN_TEXT = '界面线程已写入';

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

function resolveProjectDir(): string {
  const override = process.env['LINGBUILDER_SMOKE_WORK_DIR']?.trim();
  if (override) {
    const dir = path.resolve(override);
    if (dir === path.parse(dir).root) throw new Error(`工作目录不能是盘符根目录：${dir}`);
    if (dir === repoRoot || repoRoot.startsWith(`${dir}${path.sep}`)) throw new Error(`工作目录不能是仓库本身或仓库的上级目录：${dir}`);
    return dir;
  }
  const dir = path.resolve(repoRoot, '.lingbuilder-build', 'threading-ui-sync-native-smoke');
  if (!dir.startsWith(`${repoRoot}${path.sep}`)) throw new Error('threading 界面同步投递冒烟目录越出工作区。');
  return dir;
}

/** 工作目录只清空本脚本自己建的：目录已存在、非空且没有标记文件时拒绝删除。 */
async function prepareProjectDir(projectDir: string): Promise<void> {
  const existing = await fs.readdir(projectDir).catch(() => null);
  if (existing && existing.length > 0 && !existing.includes(WORK_DIR_MARKER)) {
    throw new Error(`目录已存在且不是本脚本的工作目录，拒绝清空：${projectDir}`);
  }
  await fs.rm(projectDir, { recursive: true, force: true });
  await fs.mkdir(projectDir, { recursive: true });
  await fs.writeFile(path.join(projectDir, WORK_DIR_MARKER), 'lingbuilder smoke-threading-ui-sync-native 的工作目录，可整目录删除。\n', 'utf8');
}

/**
 * 组装 .lcpp 源码：界面线程在 创建完毕 里顺序驱动各场景。
 * 带初始化的局部声明会被生成器提升到方法最前，依赖时序的局部变量一律先声明、后赋值。
 */
function buildSource(): string {
  const lines: string[] = [];
  const statement = (text: string) => lines.push(`        ${text}`);
  const inlineCpp = (text: string) => lines.push(`        @ ${text}`);
  const method = (signature: string, body: string[]) => {
    lines.push(`    ${signature}`);
    for (const item of body) lines.push(`        ${item}`);
    lines.push('    结束', '');
  };
  const elapsedSince = (name: string) => `const long long ${name} = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - started).count();`;
  const onUiThread = () => '@ 处理器在界面线程 = GetCurrentThreadId() == GetWindowThreadProcessId(hwnd_, nullptr);';
  // 超时场景的工作处理器：调用返回假、耗时落在 [250, 1100) 毫秒才算通过，结果码与耗时交给界面线程读。
  const timedOutWorker = (uiHandler: string) => [
    '逻辑型 已执行',
    '@ const auto started = std::chrono::steady_clock::now();',
    `已执行 = 界面_执行并等待(&${uiHandler}, ${TIMEOUT_MS})`,
    `@ ${elapsedSince('elapsed')}`,
    '@ 原子整数_写入(耗时原子, elapsed);',
    '@ if (!已执行 && elapsed >= 250 && elapsed < 1100) { 原子整数_写入(结果原子, 1); return 1; }',
    '@ 原子整数_写入(结果原子, 2);',
    '@ return 0;'
  ];

  lines.push(
    '类 MainWindow',
    '    文本型 界面标记',
    '    逻辑型 处理器在界面线程',
    '    逻辑型 嵌套结果有效',
    '    逻辑型 不应执行标记',
    '    整数型 并发执行次数 = 0',
    '    线程原子整数 结果原子',
    '    线程原子整数 耗时原子',
    '    线程原子整数 已进入原子',
    '    线程池 并发池',
    '',
    '    事件 _MainWindow_创建完毕()'
  );
  inlineCpp('FILE* report = nullptr;');
  inlineCpp(`fopen_s(&report, "${REPORT_FILE_NAME}", "wb");`);
  inlineCpp('auto record = [&report](const std::string& line) { if (report) { fprintf(report, "%s\\n", line.c_str()); fflush(report); } };');
  // 嵌套泵送：界面线程保持可应答，工作线程投递过来的同步请求靠它执行；约 30 秒仍不满足条件就放弃。
  inlineCpp('auto pumpUntil = [this](const std::function<bool()>& done) { MSG message; for (int spin = 0; spin < 30000 && !done(); ++spin) { while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) { if (message.message == WM_QUIT) { PostQuitMessage(static_cast<int>(message.wParam)); return false; } TranslateMessage(&message); DispatchMessageW(&message); } Sleep(1); } return done(); };');
  inlineCpp('auto terminal = [this](long long task) { const int state = 线程_取状态(task); return state == 2 || state == 3 || state == 5; };');
  statement('结果原子 = 原子整数_创建(0)');
  statement('耗时原子 = 原子整数_创建(0)');
  statement('已进入原子 = 原子整数_创建(0)');
  statement('并发池 = 线程池_创建(8, 100)');
  statement('处理器在界面线程 = 假');
  statement('嵌套结果有效 = 假');
  statement('不应执行标记 = 假');

  // ---- s3：界面线程直接调用 + 处理器内嵌套调用 ----
  statement('逻辑型 直调结果');
  statement('直调结果 = 界面_执行并等待(&界面直调处理器, 1000)');
  inlineCpp('record(std::string("s3 ") + (直调结果 ? "1" : "0") + (嵌套结果有效 ? " 1" : " 0") + (处理器在界面线程 ? " 1" : " 0"));');

  // ---- s1：工作线程调用返回真，界面线程副作用可见 ----
  statement('原子整数_写入(结果原子, 0)');
  statement('线程任务 任务一');
  statement('任务一 = 线程_提交(&场景一工作)');
  inlineCpp('const bool pumpedOne = pumpUntil([&]() { return terminal(任务一); });');
  inlineCpp(`const bool labelUpdated = 控件_取文本(L"${STATUS_LABEL}") == L"${UI_WRITTEN_TEXT}";`);
  inlineCpp('record(std::string("s1 ") + std::to_string(原子整数_读取(结果原子)) + (pumpedOne ? " 1" : " 0") + (labelUpdated ? " 1" : " 0"));');

  // ---- s2：处理器在界面线程阻塞 1200ms，超时 300ms ----
  statement('原子整数_写入(结果原子, 0)');
  statement('线程任务 任务二');
  statement('任务二 = 线程_提交(&场景二工作)');
  inlineCpp('pumpUntil([&]() { return terminal(任务二); });');
  inlineCpp('record(std::string("s2 ") + std::to_string(原子整数_读取(结果原子)) + " " + std::to_string(原子整数_读取(耗时原子)));');

  // ---- s2b：界面线程被占住、请求尚未开始就超时；恢复后处理器不得再执行 ----
  statement('原子整数_写入(结果原子, 0)');
  statement('不应执行标记 = 假');
  statement('线程任务 阻塞任务');
  statement('线程任务 超时任务');
  statement('阻塞任务 = 线程_提交(&自旋工作)');
  statement('超时任务 = 线程_提交(&场景二b工作)');
  statement('线程_等待(阻塞任务, 3000)');
  inlineCpp('pumpUntil([&]() { return terminal(超时任务); });');
  inlineCpp('MSG flushMessage; const ULONGLONG flushUntil = GetTickCount64() + 150; while (GetTickCount64() < flushUntil) { while (PeekMessageW(&flushMessage, nullptr, 0, 0, PM_REMOVE)) { TranslateMessage(&flushMessage); DispatchMessageW(&flushMessage); } Sleep(1); }');
  inlineCpp('record(std::string("s2b ") + std::to_string(原子整数_读取(结果原子)) + " " + std::to_string(原子整数_读取(耗时原子)) + (不应执行标记 ? " 1" : " 0"));');

  // ---- s5：多个工作线程同时等待 ----
  statement('原子整数_写入(结果原子, 0)');
  statement('并发执行次数 = 0');
  const concurrentTasks = Array.from({ length: CONCURRENT_WAITERS }, (_, index) => `并发任务${index + 1}`);
  for (const task of concurrentTasks) statement(`线程任务 ${task}`);
  for (const task of concurrentTasks) statement(`${task} = 线程池_提交(并发池, &并发工作)`);
  inlineCpp(`const bool pumpedMany = pumpUntil([&]() { return ${concurrentTasks.map(task => `terminal(${task})`).join(' && ')}; });`);
  inlineCpp('record(std::string("s5 ") + std::to_string(原子整数_读取(结果原子)) + " " + std::to_string(并发执行次数) + (pumpedMany ? " 1" : " 0"));');

  // ---- s4：3 个工作线程以 -1 无限等待时关闭窗口 ----
  // 先 结束() 把 WM_CLOSE 排进消息队列，再提交工作任务：工作线程的同步请求排在关窗消息之后，
  // 界面线程回到消息循环时先销毁窗口（挂起的请求被全部置假），不会先执行它们。
  // 提交与自旋期间界面线程不泵送消息，所以请求一直挂起到窗口销毁。
  statement('结束()');
  statement('原子整数_写入(已进入原子, 0)');
  const destroyTasks = Array.from({ length: DESTROY_WAITERS }, (_, index) => `销毁任务${index + 1}`);
  for (const task of destroyTasks) statement(`线程任务 ${task}`);
  for (const [index, task] of destroyTasks.entries()) statement(`${task} = 线程池_提交(并发池, &场景四工作, ${index + 1})`);
  inlineCpp(`for (int spin = 0; spin < 5000 && 原子整数_读取(已进入原子) < ${DESTROY_WAITERS}; ++spin) Sleep(1);`);
  inlineCpp('Sleep(300);');
  inlineCpp('record("armed 1");');
  inlineCpp('if (report) { fclose(report); report = nullptr; }');
  lines.push('    结束', '');

  // ---- 投递到界面线程执行的处理器（可以直接操作控件）----
  method('空 界面直调处理器()', [
    onUiThread(),
    '逻辑型 嵌套结果',
    '嵌套结果 = 界面_执行并等待(&嵌套处理器, -1)',
    '嵌套结果有效 = 嵌套结果'
  ]);
  method('空 嵌套处理器()', [
    '@ 嵌套结果有效 = 嵌套结果有效 && GetCurrentThreadId() == GetWindowThreadProcessId(hwnd_, nullptr);'
  ]);
  method(`空 ${UI_HANDLER_NAME}()`, [
    onUiThread(),
    `界面标记 = "${UI_WRITTEN_TEXT}"`,
    `控件_设置文本(${STATUS_LABEL}, "${UI_WRITTEN_TEXT}")`
  ]);
  method('空 界面阻塞处理器()', ['@ Sleep(1200);']);
  method('空 不应执行处理器()', ['不应执行标记 = 真']);
  method('空 并发界面处理器()', ['并发执行次数 = 并发执行次数 + 1', '@ Sleep(15);']);
  method('空 永不执行处理器()', ['不应执行标记 = 真']);

  // ---- 工作处理器 ----
  method('整数型 场景一工作()', [
    '逻辑型 已执行',
    `已执行 = 界面_执行并等待(&${UI_HANDLER_NAME}, 5000)`,
    `@ if (已执行 && 处理器在界面线程 && 界面标记 == L"${UI_WRITTEN_TEXT}") { 原子整数_写入(结果原子, 1); return 1; }`,
    '@ 原子整数_写入(结果原子, 2);',
    '@ return 0;'
  ]);
  method('整数型 场景二工作()', timedOutWorker('界面阻塞处理器'));
  method('整数型 场景二b工作()', timedOutWorker('不应执行处理器'));
  method('空 自旋工作()', ['线程_协作等待(700)']);
  method('整数型 并发工作()', [
    '逻辑型 已执行',
    '已执行 = 界面_执行并等待(&并发界面处理器, 5000)',
    '@ if (已执行) { 原子整数_增加(结果原子, 1); return 1; }',
    '@ return 0;'
  ]);
  // 窗口关闭后界面线程不再写报告：被释放的工作线程各自把结果写进自己的报告文件（互不覆盖）。
  // 序号用 长整数型：生成器会为单数值形参方法顺带生成 cron 派发分支并传 long long，整型形参会触发 C4244。
  method('长整数型 场景四工作(长整数型 序号)', [
    '逻辑型 已执行',
    '原子整数_增加(已进入原子, 1)',
    '已执行 = 界面_执行并等待(&永不执行处理器, -1)',
    `@ { const std::string path = std::string("${RELEASED_FILE_PREFIX}") + std::to_string(序号) + ".txt"; FILE* file = nullptr; fopen_s(&file, path.c_str(), "wb"); if (file) { fprintf(file, "s4 %lld %s\\n", 序号, 已执行 ? "true" : "false"); fclose(file); } }`,
    '@ if (已执行) return 0;',
    '@ return 1;'
  ]);
  lines.push('结束类');
  return lines.join('\n');
}

/** 逐场景断言报告内容；released 是 s4 各工作线程在窗口销毁后写出的「s4 <序号> <结果>」行。 */
function assertReport(platform: string, report: string, released: string[]): string[] {
  const results = new Map<string, string>();
  for (const line of report.split(/\r?\n/u).map(item => item.trim()).filter(Boolean)) {
    const [key, ...rest] = line.split(' ');
    if (results.has(key)) throw new Error(`${platform} 报告出现重复的 ${key} 行：\n${report}`);
    results.set(key, rest.join(' '));
  }
  const expect = (key: string, value: string) => {
    if (results.get(key) !== value) throw new Error(`${platform} ${key} 应为「${value}」，实际「${results.get(key) ?? '<缺失>'}」：\n${report}`);
  };
  const elapsedOf = (key: string): number => {
    const fields = (results.get(key) || '').split(' ');
    if (fields[0] !== '1') throw new Error(`${platform} ${key} 的工作线程应按超时返回假（结果码 1），实际「${results.get(key) ?? '<缺失>'}」：\n${report}`);
    const elapsed = Number(fields[1]);
    if (!(elapsed >= 250 && elapsed < 1100)) throw new Error(`${platform} ${key} 工作线程应在约 ${TIMEOUT_MS}ms 超时返回（250～1100ms），实际 ${fields[1]}ms：\n${report}`);
    return elapsed;
  };

  expect('s3', '1 1 1');
  expect('s1', '1 1 1');
  const s2 = elapsedOf('s2');
  const s2b = elapsedOf('s2b');
  if (!(results.get('s2b') || '').endsWith(' 0')) throw new Error(`${platform} s2b 超时放弃的处理器不应在界面线程恢复后执行：\n${report}`);
  expect('s5', `${CONCURRENT_WAITERS} ${CONCURRENT_WAITERS} 1`);
  expect('armed', '1');
  // 每个工作线程一份「s4 <序号> <结果>」；缺一份、多一份或出现 true 都算失败。
  const sortedReleased = released
    .flatMap(item => item.split('|').map(entry => entry.trim()).filter(Boolean))
    .map(entry => entry.replace(/^s4\s+/u, ''))
    .sort();
  const expectedReleased = Array.from({ length: DESTROY_WAITERS }, (_, index) => `${index + 1} false`).sort();
  if (sortedReleased.length !== DESTROY_WAITERS || sortedReleased.some((item, index) => item !== expectedReleased[index])) {
    throw new Error(`${platform} 窗口关闭时 ${DESTROY_WAITERS} 个等待的工作线程都应被置假释放（s4 <序号> false），实际：${sortedReleased.length ? sortedReleased.map(item => `s4 ${item}`).join(' | ') : '<缺失>'}\n${report}`);
  }
  for (const key of results.keys()) {
    if (!['s3', 's1', 's2', 's2b', 's5', 'armed'].includes(key)) throw new Error(`${platform} 报告出现未登记的 ${key} 行：\n${report}`);
  }
  return [
    's3 界面线程直调 true / 嵌套直调 true',
    's1 工作线程调用 true / 界面副作用可见',
    `s2 超时 false / 耗时 ${s2}ms`,
    `s2b 未开始即超时 false / 耗时 ${s2b}ms / 处理器未补执行`,
    `s5 并发 ${CONCURRENT_WAITERS}/${CONCURRENT_WAITERS} true`,
    ...sortedReleased.map(item => {
      const [index, value] = item.split(' ');
      return `s4 ${index} 号工作线程关窗后返回 ${value}`;
    }),
    '进程退出码 0'
  ];
}

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

async function main() {
  const projectDir = resolveProjectDir();
  const enabledModules = [builtin('lingbuilder.win32.basic'), builtin('lingbuilder.threading')];
  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'threading-ui-sync-native-smoke',
    name: '界面线程同步投递原生冒烟测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '界面线程同步投递原生冒烟测试', width: 420, height: 240, background: '#202028',
      description: '界面_执行并等待 工作线程→界面线程同步投递', controls: [{
        id: 'status-label', type: 'Label', name: STATUS_LABEL, content: '', width: 360, height: 24,
        x: 20, y: 20, fontSize: 12, background: '#202028', foreground: '#ffffff', isEnabled: true, visibility: 'Visible'
      }]
    }]
  };

  // ---- 1. 生成工程：阻断诊断必须为空，调用点必须是编译期 lambda 形态 ----
  const generated = generateLingCppNativeWin32Project(project, { enabledModules, lingCppSourceCode: buildSource() });
  if (generated.blockingDiagnostics.length) throw new Error(`界面同步投递冒烟源码生成被阻断：\n${generated.blockingDiagnostics.join('\n')}`);
  const mainCpp = generated.files.find(file => file.relativePath === 'main.cpp')?.content || '';
  const callSites = mainCpp.split(/\r?\n/u).filter(line => line.includes('界面_执行并等待(') && line.includes('[this]() mutable'));
  if (callSites.length !== EXPECTED_CALL_SITES) throw new Error(`生成的 main.cpp 应有 ${EXPECTED_CALL_SITES} 处 界面_执行并等待(超时毫秒, lambda) 调用，实际 ${callSites.length} 处。`);
  console.log(`源码就绪：${callSites.length} 处 界面_执行并等待 调用点，main.cpp ${mainCpp.length} 字符。`);

  // ---- 2. 落盘并导出 Visual Studio 工程 ----
  await prepareProjectDir(projectDir);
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

  // ---- 4. 运行两个平台的 exe：必须正常退出且退出码 0，报告逐场景断言 ----
  const scenarios: Record<string, string[]> = {};
  for (const platform of PLATFORMS) {
    const executable = path.join(projectDir, platform, 'Release', 'bin', `${exported.projectName}.exe`);
    const cwd = path.dirname(executable);
    const reportPath = path.join(cwd, REPORT_FILE_NAME);
    const releasedPaths = Array.from({ length: DESTROY_WAITERS }, (_, index) => path.join(cwd, `${RELEASED_FILE_PREFIX}${index + 1}.txt`));
    for (const stale of [reportPath, ...releasedPaths]) await fs.rm(stale, { force: true });
    const run = await runProcess(executable, [], { cwd, timeout: 60 * 1000 });
    const report = await fs.readFile(reportPath, 'utf8').catch(() => '');
    // s4 的结论只认工作线程自己在窗口销毁后写出的文件。
    const released = (await Promise.all(releasedPaths.map(file => fs.readFile(file, 'utf8').catch(() => ''))))
      .map(content => content.split(/\r?\n/u).map(item => item.trim()).filter(Boolean).join(' | '));
    if (run.exitCode === null) throw new Error(`${platform} exe 未能正常结束（启动失败或超时，等待中的工作线程可能没被释放）：${run.error?.message || '未知错误'}\n${report}`);
    if (run.exitCode !== 0) throw new Error(`${platform} exe 退出码 ${run.exitCode}，界面线程同步投递验证失败：\n${report || '（exe 没有写出报告）'}`);
    scenarios[platform] = assertReport(platform, report, released);
    console.log(`[${platform}] 原始报告：${report.split(/\r?\n/u).map(item => item.trim()).filter(Boolean).join(' / ')}`);
    for (const [index, line] of released.entries()) console.log(`[${platform}] s4 原始报告 ${index + 1}：${line || '<缺失>'}`);
    for (const line of scenarios[platform]) console.log(`[${platform}] ${line}`);
    console.log(`[${platform}] threading-ui-sync 原生冒烟 PASS`);
  }
  console.log(JSON.stringify({ ok: true, projectDir, platforms: [...PLATFORMS], scenarios }, null, 2));
}

main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
