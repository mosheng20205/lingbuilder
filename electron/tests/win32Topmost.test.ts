import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import { SYSTEM_LIBRARY_MODULES } from '../src/services/modules/systemLibraryModules';
import type { InstalledModule } from '../src/services/modules/types';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import { generateSystemLibraryRuntime } from '../src/services/windowDesigner/systemLibraryRuntime';
import type { LingWindowProject } from '../src/services/windowDesigner/types';

// 窗口_置顶（lingbuilder.win32.window-utils）与 窗口_置前台 同族：对给定句柄的窗口置顶 / 取消置顶，
// 只改 Z 序层级，不激活、不移动、不改大小。真机行为见 scripts/smoke-win32-topmost-listview-native.ts。

const WINDOW_UTILS_MODULE_ID = 'lingbuilder.win32.window-utils';
const WIN32_BASIC_MODULE_ID = 'lingbuilder.win32.basic';
const NEW_EMOJI_MODULE_ID = 'lingbuilder.new_emoji.ui';
const TOPMOST_RUNTIME_SIGNATURE = 'bool 窗口_置顶(long long handle, bool topmost)';
const SELF_TOPMOST_CALL = '窗口_置顶(窗口_取自身句柄(), 真)';

function builtinModule(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(module => module.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

function createProject(window: Partial<LingWindowProject['windows'][number]> = {}): LingWindowProject {
  return {
    schemaVersion: 2,
    id: 'win32-topmost',
    name: '窗口置顶测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '窗口置顶测试',
      width: 480, height: 320, background: '#202028', description: '', controls: [], ...window
    }]
  };
}

function generatedSources(project: LingWindowProject, enabledModules: InstalledModule[], lingCppSourceCode: string) {
  const generated = generateLingCppNativeWin32Project(project, { enabledModules, lingCppSourceCode });
  const content = (relativePath: string) => generated.files.find(file => file.relativePath === relativePath)?.content || '';
  return { generated, runtime: content('lingbuilder_runtime.h'), mainCpp: content('main.cpp') };
}

/** 取出单行运行时函数本身（不含函数前的说明注释）。 */
function runtimeFunctionLine(runtime: string, signature: string): string {
  const start = runtime.indexOf(signature);
  assert.ok(start >= 0, `运行时缺少 ${signature}`);
  return runtime.slice(start, runtime.indexOf('\n', start));
}

test('窗口_置顶 命令条目与 窗口_置前台 同族：句柄参数 + 逻辑开关，返回逻辑型', () => {
  const declared = SYSTEM_LIBRARY_MODULES.find(module => module.id === WINDOW_UTILS_MODULE_ID);
  const effective = BUILTIN_MODULES.find(module => module.id === WINDOW_UTILS_MODULE_ID);
  assert.ok(declared && effective, 'window-utils 必须同时出现在声明表与聚合后的内置模块表');
  for (const manifest of [declared, effective]) {
    const contribution = manifest.contributes?.commands?.find(command => command.name === '窗口_置顶');
    const binding = manifest.bindings?.commands?.find(command => command.command === '窗口_置顶');
    assert.ok(contribution, '窗口_置顶 必须提供补全贡献');
    assert.ok(binding, '窗口_置顶 必须提供确定性 C++ binding');
    assert.equal(contribution.signature, '窗口_置顶(窗口句柄, 是否置顶)');
    assert.equal(contribution.returnType, '逻辑型');
    assert.equal(binding.runtimeName, '窗口_置顶');
    assert.deepEqual((binding.parameters ?? []).map(parameter => [parameter.name, parameter.type]), [['窗口句柄', 'handle'], ['是否置顶', 'bool']]);
    assert.equal(binding.returnType, 'bool');
    for (const parameter of binding.parameters ?? []) assert.ok(parameter.description?.trim(), `窗口_置顶 的参数「${parameter.name}」必须带中文说明`);
  }

  // 参数名、参数类型、返回类型与 窗口_置前台 保持同一写法。
  const frontContribution = effective.contributes!.commands!.find(command => command.name === '窗口_置前台');
  const frontBinding = effective.bindings!.commands!.find(command => command.command === '窗口_置前台');
  const topmostBinding = effective.bindings!.commands!.find(command => command.command === '窗口_置顶')!;
  assert.ok(frontContribution && frontBinding, '同族的 窗口_置前台 必须存在');
  const frontHandle = frontBinding.parameters?.[0];
  const topmostHandle = topmostBinding.parameters?.[0];
  assert.deepEqual([frontHandle?.name, frontHandle?.type], ['窗口句柄', 'handle']);
  assert.ok(topmostHandle?.name === frontHandle?.name && topmostHandle?.type === frontHandle?.type, '窗口_置顶 的首参必须与 窗口_置前台 同名同类型（窗口句柄 / handle）');
  assert.equal(topmostBinding.returnType, frontBinding.returnType);
  assert.equal(frontContribution.returnType, '逻辑型');
});

test('窗口_置顶 紧挨 窗口_置前台 登记且全模块唯一，不做免句柄形态', () => {
  const module = BUILTIN_MODULES.find(item => item.id === WINDOW_UTILS_MODULE_ID)!;
  const contributions = module.contributes!.commands!;
  const bindings = module.bindings!.commands!;
  const names = contributions.map(command => command.name);
  const bindingNames = bindings.map(binding => binding.command);
  assert.equal(names.filter(name => name === '窗口_置顶').length, 1, '窗口_置顶 只能登记一次');
  assert.equal(bindings.filter(binding => binding.command === '窗口_置顶').length, 1, '窗口_置顶 只能有一个 binding');
  assert.equal(new Set(names).size, names.length, 'window-utils 内不得出现重名命令');
  assert.equal(names.indexOf('窗口_置顶'), names.indexOf('窗口_置前台') + 1, '窗口_置顶 必须紧跟 窗口_置前台');
  assert.equal(bindingNames.indexOf('窗口_置顶'), bindingNames.indexOf('窗口_置前台') + 1, 'binding 顺序同样紧跟 窗口_置前台');
  // 「当前窗口自身命令」族（免句柄）在 new_emoji 后端另有契约白名单，本期不新增成员。
  const basic = BUILTIN_MODULES.find(item => item.id === WIN32_BASIC_MODULE_ID)!;
  assert.deepEqual(
    [
      ...(basic.contributes?.commands ?? []).filter(command => command.name === '窗口_置顶'),
      ...(basic.bindings?.commands ?? []).filter(binding => binding.command === '窗口_置顶')
    ],
    [],
    'win32.basic 不得出现免句柄的 窗口_置顶'
  );
});

test('窗口_置顶 说明写明当前窗口自身置顶写法，补全片段参数不带引号且默认置顶', () => {
  const module = BUILTIN_MODULES.find(item => item.id === WINDOW_UTILS_MODULE_ID)!;
  const contribution = module.contributes!.commands!.find(command => command.name === '窗口_置顶')!;
  const binding = module.bindings!.commands!.find(command => command.command === '窗口_置顶')!;
  assert.ok(contribution.description.includes(SELF_TOPMOST_CALL), '说明必须给出 窗口_置顶(窗口_取自身句柄(), 真) 的自身置顶写法');
  assert.ok(contribution.description.includes('不激活'), '说明必须写明不激活');
  assert.equal(binding.example, SELF_TOPMOST_CALL);
  assert.equal(contribution.insertText, '窗口_置顶(0, 真)');
  assert.doesNotMatch(contribution.insertText, /["“”]/u, '句柄与逻辑参数不是文本，补全片段不得带引号');
});

test('窗口_置顶 运行时用 SetWindowPos 切换 HWND_TOPMOST / HWND_NOTOPMOST，且不激活不移动不改大小', () => {
  const runtime = generateSystemLibraryRuntime([builtinModule(WINDOW_UTILS_MODULE_ID)]);
  const body = runtimeFunctionLine(runtime, TOPMOST_RUNTIME_SIGNATURE);
  assert.match(
    body,
    /SetWindowPos\(reinterpret_cast<HWND>\(handle\), topmost \? HWND_TOPMOST : HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE \| SWP_NOSIZE \| SWP_NOACTIVATE\) == TRUE;/u
  );
  assert.doesNotMatch(body, /SetForegroundWindow|BringWindowToTop|SetActiveWindow|SetFocus|ShowWindow|SWP_SHOWWINDOW|SWP_HIDEWINDOW/u);
  // 运行时按启用模块裁剪：未启用 window-utils 的工程不得带出该函数。
  assert.ok(!generateSystemLibraryRuntime([]).includes('窗口_置顶'));
  assert.ok(!generateSystemLibraryRuntime([builtinModule(WIN32_BASIC_MODULE_ID)]).includes('窗口_置顶'));
});

test('窗口_置顶(窗口_取自身句柄(), 真) 在普通 Win32 后端确定性翻译为 C++ 调用', () => {
  const { generated, runtime, mainCpp } = generatedSources(
    createProject(),
    [builtinModule(WIN32_BASIC_MODULE_ID), builtinModule(WINDOW_UTILS_MODULE_ID)],
    [
      '类 MainWindow',
      '    事件 _MainWindow_创建完毕()',
      '        局部 逻辑型 已置顶 = 窗口_置顶(窗口_取自身句柄(), 真)',
      '        已置顶 = 窗口_置顶(窗口_取自身句柄(), 假)',
      '        已置顶 = 窗口_置顶(0, 真)',
      '    结束',
      '结束类'
    ].join('\n')
  );
  assert.deepEqual(generated.blockingDiagnostics, []);
  assert.ok(runtime.includes(TOPMOST_RUNTIME_SIGNATURE), 'lingbuilder_runtime.h 必须带出 窗口_置顶 运行时');
  assert.match(mainCpp, /bool 已置顶 = 窗口_置顶\(窗口_取自身句柄\(\), true\);/u);
  assert.match(mainCpp, /已置顶 = 窗口_置顶\(窗口_取自身句柄\(\), false\);/u);
  assert.match(mainCpp, /已置顶 = 窗口_置顶\(0, true\);/u);
  assert.doesNotMatch(mainCpp, /窗口_置顶\(L"/u, '句柄参数不得被翻译成宽字符文本');
});

test('window-utils 是后端中立模块：new_emoji 后端的生成物同样带出 窗口_置顶 运行时', () => {
  const newEmojiModule: InstalledModule = {
    manifest: {
      schemaVersion: 2, id: NEW_EMOJI_MODULE_ID, name: 'new_emoji 原生界面库', version: '1.0.0',
      category: '界面', description: '测试模块',
      targets: [
        { id: 'windows-msvc-win32', platform: 'windows', arch: 'win32', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/Win32/new_emoji.lib'] },
        { id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc', includeDirs: ['include'], libs: ['lib/x64/new_emoji.lib'] }
      ]
    },
    installPath: 'builtin://lingbuilder.new_emoji.ui', isInstalled: true, isEnabledForProject: true, diagnostics: []
  };
  const { generated, runtime, mainCpp } = generatedSources(
    createProject({ designerBackend: 'new-emoji', background: '#111627' }),
    [newEmojiModule, builtinModule(WINDOW_UTILS_MODULE_ID)],
    [
      '类 MainWindow',
      '    事件 _MainWindow_创建完毕()',
      '        局部 逻辑型 已置顶 = 窗口_置顶(0, 真)',
      '    结束',
      '结束类'
    ].join('\n')
  );
  assert.deepEqual(generated.blockingDiagnostics, []);
  // new_emoji 走 single 布局：没有 lingbuilder_runtime.h，系统库运行时整段内联在 main.cpp。
  assert.equal(runtime, '', 'new_emoji 是 single 布局，不应产出 lingbuilder_runtime.h');
  assert.ok(mainCpp.includes(TOPMOST_RUNTIME_SIGNATURE), 'new_emoji 生成物必须带出 窗口_置顶 运行时');
  assert.match(mainCpp, /bool 已置顶 = 窗口_置顶\(0, true\);/u);
});

test('未启用 window-utils 时调用 窗口_置顶 被中文阻断诊断拦下，不会漏成 MSVC C3861', () => {
  const { generated } = generatedSources(
    createProject(),
    [builtinModule(WIN32_BASIC_MODULE_ID)],
    [
      '类 MainWindow',
      '    事件 _MainWindow_创建完毕()',
      '        窗口_置顶(窗口_取自身句柄(), 真)',
      '    结束',
      '结束类'
    ].join('\n')
  );
  assert.ok(
    generated.blockingDiagnostics.some(diagnostic => diagnostic.includes('未知的命令「窗口_置顶」')),
    '缺少 window-utils 时必须给出指向 窗口_置顶 的中文阻断诊断'
  );
});
