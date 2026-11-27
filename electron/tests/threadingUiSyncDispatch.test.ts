import test from 'node:test';
import assert from 'node:assert/strict';

import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import { THREADING_COMMAND_SPECS, THREADING_MODULE } from '../src/services/modules/threadingModule';
import type { InstalledModule } from '../src/services/modules/types';
import { getLingCppCompletions, getLingCppSemanticDiagnostics } from '../src/services/lingCpp/languageService';
import { generateThreadingRuntime } from '../src/services/windowDesigner/threadingRuntime';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { LingWindowProject } from '../src/services/windowDesigner/types';

// 中文标识符按码点书写：断言不依赖手写汉字，命令名/参数名漂移会在这里直接失败。
const COMMAND = '\u754c\u9762_\u6267\u884c\u5e76\u7b49\u5f85'; // 界面_执行并等待
const HANDLER = '\u5904\u7406\u5668'; // 处理器
const TIMEOUT = '\u8d85\u65f6\u6beb\u79d2'; // 超时毫秒
const BOOL_LABEL = '\u903b\u8f91\u578b'; // 逻辑型
const SYNC_CATEGORY = '\u540c\u6b65'; // 同步
const SUBMIT = '\u7ebf\u7a0b_\u63d0\u4ea4'; // 线程_提交
const WORKER_HANDLER = '\u5de5\u4f5c\u5904\u7406\u5668'; // 工作处理器
const UI_HANDLER = '\u754c\u9762\u4fa7\u5199\u5165'; // 界面侧写入
const REFERENCE_SYNTAX = '\u5f15\u7528\u8bed\u6cd5'; // 引用语法
const PARAMETER_COUNT = '\u4e2a\u53c2\u6570'; // 个参数
const MISSING_FIXED = '\u7f3a\u5c11\u5904\u7406\u5668\u6216\u56fa\u5b9a\u53c2\u6570'; // 缺少处理器或固定参数
const NOT_FOUND = '\u627e\u4e0d\u5230'; // 找不到
const UI_CALL_BLOCKED = '\u4e0d\u80fd\u8c03\u7528 UI/controlRef'; // 不能调用 UI/controlRef
const DIRECT_RESULT = '\u76f4\u8c03\u7ed3\u679c'; // 直调结果
const RESULT = '\u7ed3\u679c'; // 结果

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

const threading = builtin('lingbuilder.threading');
const basic = builtin('lingbuilder.win32.basic');
const enabledModules = [basic, threading];

const project: LingWindowProject = {
  schemaVersion: 2,
  id: 'threading-ui-sync-dispatch-test',
  name: '界面线程同步投递测试',
  windows: [{
    id: 'main-window', fileName: 'MainWindow.xml', className: 'MainWindow', title: '界面线程同步投递测试',
    width: 480, height: 240, background: '#202028', description: '',
    controls: [{
      id: 'status-label', type: 'Label', name: '状态标签', content: '', width: 240, height: 24,
      x: 20, y: 20, fontSize: 12, background: '#202028', foreground: '#ffffff', isEnabled: true, visibility: 'Visible'
    }]
  }]
};

// 界面线程直调（局部变量声明形态）+ 工作线程调用：两种位置都用 &处理器名。
function program(workerCall: string, uiCall = `${COMMAND}(&${UI_HANDLER}, 1000)`): string {
  return [
    '类 MainWindow',
    '    文本型 界面标记',
    '    事件 _MainWindow_创建完毕()',
    `        逻辑型 ${DIRECT_RESULT} = ${uiCall}`,
    '        线程_提交完成(&后台工作, &后台完成)',
    '    结束',
    '    空 后台工作()',
    `        逻辑型 ${RESULT} = ${workerCall}`,
    '    结束',
    `    空 ${UI_HANDLER}()`,
    '        界面标记 = "界面线程已写入"',
    '        控件_设置文本(状态标签, "界面线程已写入")',
    '    结束',
    '    空 后台完成(线程任务 任务)',
    '        调试输出("完成")',
    '    结束',
    '结束类'
  ].join('\n');
}

// 语句形态的单次调用：语言服务的受管调用门禁按语句扫描，负例一律用这种形态。
function bareProgram(call: string, handlerDefinition = `    空 ${UI_HANDLER}()\n    结束`): string {
  return ['类 MainWindow', '    事件 _MainWindow_创建完毕()', `        ${call}`, '    结束', handlerDefinition, '结束类'].join('\n');
}

function semanticDiagnostics(source: string) {
  return getLingCppSemanticDiagnostics(source, project, 'MainWindow.lcpp', { enabledModules, availableModules: enabledModules });
}

function errorMessages(source: string): string[] {
  return semanticDiagnostics(source).filter(item => item.level === 'error').map(item => `L${item.line}: ${item.message}`);
}

function generate(source: string) {
  const generated = generateLingCppNativeWin32Project(project, { activeWindowId: 'main-window', lingCppSourceCode: source, enabledModules });
  const mainCpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  return { generated, mainCpp };
}

test('界面_执行并等待 登记在多线程模块 2.2.0：签名、参数顺序与类型、返回类型', () => {
  const spec = THREADING_COMMAND_SPECS.find(item => item.name === COMMAND);
  assert.ok(spec, `命令表必须登记 ${COMMAND}`);
  assert.equal(spec.signature, `${COMMAND}(&${HANDLER}, ${TIMEOUT})`);
  assert.equal(spec.returnType, 'bool');
  assert.equal(spec.returnLabel, BOOL_LABEL);
  assert.equal(spec.category, SYNC_CATEGORY);
  assert.deepEqual(spec.parameters.map(item => [item.name, item.type]), [[HANDLER, 'handler'], [TIMEOUT, 'int']]);
  assert.equal(spec.parameters.length, 2, '命令只有 处理器 与 超时毫秒 两个参数');
  assert.equal(spec.insertText, `${COMMAND}(&$1, $2)`);
  assert.ok(spec.parameters[1].description.includes('0'), '超时参数说明必须写清 ≤ 0 的无限等待语义');

  assert.equal(THREADING_MODULE.version, '2.2.0');
  assert.ok(THREADING_MODULE.description.includes(COMMAND), '模块描述要提到这条命令');

  const contribution = THREADING_MODULE.contributes?.commands?.find(item => item.name === COMMAND);
  const binding = THREADING_MODULE.bindings?.commands?.find(item => item.command === COMMAND);
  assert.ok(contribution && binding, 'contributes.commands 与 bindings.commands 必须成对登记');
  assert.equal(contribution.signature, spec.signature);
  assert.equal(contribution.returnType, BOOL_LABEL);
  assert.equal(contribution.insertText, `${COMMAND}(&$1, $2)`);
  assert.equal(contribution.capabilityKind, 'managed');
  assert.equal(binding.returnType, 'bool');
  assert.deepEqual(binding.parameters?.map(item => item.type), ['handler', 'int']);
  assert.deepEqual(binding.parameters?.map(item => item.name), [HANDLER, TIMEOUT]);
  // 与 互斥锁_执行 同为 synchronized 展开处理器 lambda；命令没有可变参数，variadicParameterIndex 取参数个数。
  assert.equal(binding.invocation?.kind, 'managedTask');
  assert.equal(binding.invocation?.operation, 'synchronized');
  assert.equal(binding.invocation?.workerParameterIndex, 0);
  assert.equal(binding.invocation?.variadicParameterIndex, 2);
  assert.equal(binding.invocation?.poolParameterIndex, undefined);
  assert.equal(binding.invocation?.completionParameterIndex, undefined);
  assert.equal(binding.invocation?.progressParameterIndex, undefined);
  assert.ok(binding.example?.startsWith(`${COMMAND}(&`), '示例必须保持 &处理器名 写法');

  // 内置模块聚合链带出同一份清单。
  const aggregated = BUILTIN_MODULES.find(item => item.id === 'lingbuilder.threading');
  assert.equal(aggregated?.version, '2.2.0');
  assert.ok(aggregated?.contributes?.commands?.some(item => item.name === COMMAND));
  assert.ok(aggregated?.bindings?.commands?.some(item => item.command === COMMAND && item.invocation?.kind === 'managedTask'));
});

test('处理器参数声明与 线程_提交 的处理器参数同形：handler 类型、&引用补全、managedTask 展开', () => {
  const uiSync = THREADING_MODULE.bindings?.commands?.find(item => item.command === COMMAND)?.parameters?.[0];
  const submitBinding = THREADING_MODULE.bindings?.commands?.find(item => item.command === SUBMIT);
  const submit = submitBinding?.parameters?.[0];
  assert.equal(submit?.name, WORKER_HANDLER);
  assert.ok(uiSync && submit && submitBinding);
  assert.equal(uiSync.name, HANDLER);
  assert.equal(uiSync.type, 'handler');
  // 同一套声明：键集合与 线程_提交 的 工作处理器 完全一致，不另立 handlerSignature 之类的第二套契约。
  assert.deepEqual(Object.keys(uiSync).sort(), Object.keys(submit).sort());
  assert.equal(typeof uiSync.description, 'string');
  assert.ok(uiSync.description.includes('&'), '参数说明必须要求 &处理器名 写法');
  assert.equal(submitBinding.invocation?.kind, 'managedTask');
  assert.equal(submitBinding.invocation?.workerParameterIndex, 0, '线程_提交 的处理器同样在第 1 位');

  const completions = getLingCppCompletions({ source: '', line: 1, column: 1 }, { enabledModules: [threading], availableModules: [threading] });
  const commandCompletion = completions.find(item => item.label === COMMAND);
  assert.ok(commandCompletion, '补全必须出现这条命令');
  assert.equal(commandCompletion.insertText, `${COMMAND}(&$1, $2)`);
  const snippet = THREADING_MODULE.contributes?.snippets?.find(item => item.insertText.includes(COMMAND));
  assert.ok(snippet, '模块要带一条可直接上屏的用法片段');
  assert.ok(snippet.insertText.includes(`${COMMAND}(&`), '片段里的处理器必须是 &处理器名 写法');
  assert.ok(completions.some(item => item.label === snippet.label));
});

test('运行时片段与生成物包含同步投递实现，并复用 WM_LINGBUILDER_THREAD_UI_UPDATE 界面回调通道', () => {
  const runtime = generateThreadingRuntime([threading]);
  assert.ok(runtime.length > 0);
  assert.equal(generateThreadingRuntime([basic]), '', '未启用多线程模块时不发射运行时');

  const { generated, mainCpp } = generate(program(`${COMMAND}(&${UI_HANDLER}, 5000)`));
  assert.deepEqual(generated.blockingDiagnostics, []);
  for (const marker of [
    'enum LingThreadUiSyncState',
    'struct LingThreadUiSyncRequest',
    'LingThreadUiSyncPending',
    'LingThreadUiSyncRunning',
    'LingThreadUiSyncSucceeded',
    'LingThreadUiSyncFailed',
    'LingThreadUiSyncAbandoned',
    'LingThreadUiSyncTimedOut',
    'bool InvokeOnOwnerThread(unsigned long callerThreadId, int timeoutMs, Work&& work)',
    'bool InvokeOwnerSync(',
    'void RunSyncRequest(',
    'LingThreadUiSyncState WaitSyncRequest(',
    'void AbortSyncRequests(',
    'bool IsUiThread(unsigned long threadId) const',
    'inline static thread_local long long currentOwner_ = 0;',
    'unsigned long uiThreadId = 0;',
    'std::vector<std::shared_ptr<LingThreadUiSyncRequest>> syncRequests;',
    'AbortSyncRequests(syncRequests);',
    'currentOwner_ = task->ownerId;',
    `template<class Work>\nstatic bool ${COMMAND}(int timeoutMs, Work&& work)`,
    'static_cast<unsigned long>(GetCurrentThreadId()));'
  ]) {
    assert.ok(mainCpp.includes(marker), `生成物缺少关键实现标记：${marker}`);
  }
  assert.ok(mainCpp.includes('long long RegisterOwner(std::function<void(long long)> notify)'), '无通知 owner 的单参登记入口必须保留');
  assert.ok(mainCpp.includes('long long RegisterOwner(std::function<void(long long)> notify, unsigned long uiThreadId)'));

  // 调用点：处理器展开为捕获窗口 this 的 lambda，超时毫秒在前，与 互斥锁_执行 的 synchronized 展开同形。
  assert.ok(mainCpp.includes(`bool ${DIRECT_RESULT} = ${COMMAND}(1000, [this]() mutable { return this->${UI_HANDLER}(); });`));
  assert.ok(mainCpp.includes(`bool ${RESULT} = ${COMMAND}(5000, [this]() mutable { return this->${UI_HANDLER}(); });`));

  // 同一条界面回调通道：窗口过程收到 WM_LINGBUILDER_THREAD_UI_UPDATE 后排空 owner 回调，同步请求就在其中执行。
  assert.ok(mainCpp.includes('static constexpr UINT WM_LINGBUILDER_THREAD_UI_UPDATE = WM_APP + 0x4D;'));
  assert.ok(mainCpp.includes('PostMessageW(window, WM_LINGBUILDER_THREAD_UI_UPDATE,'));
  assert.ok(mainCpp.includes('case WM_LINGBUILDER_THREAD_UI_UPDATE: {'));
  assert.ok(mainCpp.includes('LingThreadDrainWindowCallbacks(ownerId);'));
  assert.ok(mainCpp.includes('case WM_DESTROY:'), '窗口销毁路径必须存在（ShutdownOwner 在其中作废挂起的同步请求）');
  assert.ok(mainCpp.includes('LingThreadProjectRuntime::Instance().ShutdownOwner(threadOwnerToken_);'));

  // 核心运行时保持平台无关：窗口句柄与消息 API 只出现在 Win32 适配层。
  const core = mainCpp.slice(mainCpp.indexOf('class LingThreadProjectRuntime'), mainCpp.indexOf('// Win32 is only the notification/error adapter'));
  assert.ok(core.length > 0);
  assert.doesNotMatch(core, /\b(?:HWND|HANDLE|PostMessageW|OutputDebugStringW|GetCurrentThreadId)\b/u);
});

test('语言服务按线程模块同一套门禁校验 &处理器名、处理器存在且无参数，界面处理器内允许操作控件', () => {
  const valid = program(`${COMMAND}(&${UI_HANDLER}, 5000)`);
  assert.deepEqual(errorMessages(valid), [], '合法调用不应产生 error 诊断');
  assert.ok(!semanticDiagnostics(valid).some(item => item.message.includes(UI_CALL_BLOCKED)), '投递到界面线程的处理器不是工作处理器，可以直接调用控件命令');
  assert.deepEqual(errorMessages(bareProgram(`${COMMAND}(&${UI_HANDLER}, 0)`)), []);
  assert.deepEqual(errorMessages(bareProgram(`${COMMAND}(&${UI_HANDLER}, -1)`)), []);

  // 处理器写成带引号的文本：阻断在生成前，不把 L"名字" 吐给 C++ 编译器。
  const quoted = errorMessages(bareProgram(`${COMMAND}("${UI_HANDLER}", 5000)`));
  assert.ok(quoted.some(message => message.includes(COMMAND) && message.includes(REFERENCE_SYNTAX)), quoted.join('\n'));

  const missingHandler = errorMessages(bareProgram(`${COMMAND}(&${UI_HANDLER}\u4e0d\u5b58\u5728, 5000)`)); // 界面侧写入不存在
  assert.ok(missingHandler.some(message => message.includes(NOT_FOUND)), missingHandler.join('\n'));

  const missingTimeout = errorMessages(bareProgram(`${COMMAND}(&${UI_HANDLER})`));
  assert.ok(missingTimeout.some(message => message.includes(MISSING_FIXED)), missingTimeout.join('\n'));

  // 处理器带参数：签名契约是无参数子程序，生成前阻断而不是吐出坏 C++。
  const parameterized = errorMessages(bareProgram(`${COMMAND}(&${UI_HANDLER}, 5000)`, `    空 ${UI_HANDLER}(\u6574\u6570\u578b \u503c)\n    结束`)); // 整数型 值
  assert.ok(parameterized.some(message => message.includes(PARAMETER_COUNT)), parameterized.join('\n'));
});
