import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import { LIST_VIEW_ADVANCED_API } from '../src/services/modules/listViewApiCatalog';
import type { InstalledModule } from '../src/services/modules/types';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { LingWindowProject } from '../src/services/windowDesigner/types';

// ListView 的「清空」与「删列」命令（2026-11-27 用户定案补 列表视图_清空 专用命令）：
// - 清空数据行：win32.common-controls 的 列表视图_清空（专用，只收 ListView，普通/虚拟模式都适用），
//   以及 win32.basic 的通用命令 控件_清空项目（ListBox / ComboBox / ListView / TreeView / TabControl 共用）。
//   普通模式发 ListView_DeleteAllItems（LVM_DELETEALLITEMS），虚拟模式清空行仓并把行数置 0。
// - 删除列：win32.common-controls 的 列表视图_删除列（LIST_VIEW_ADVANCED_API 成员），
//   发 ListView_DeleteColumn（LVM_DELETECOLUMN），零基列索引，越界返回假并同步虚拟行数据。
// 运行时统一用 commctl.h 的 ListView_* 宏，生成物里不出现 LVM_* 字面量。真机行为见
// scripts/smoke-win32-topmost-listview-native.ts。

const WIN32_BASIC_MODULE_ID = 'lingbuilder.win32.basic';
const COMMON_CONTROLS_MODULE_ID = 'lingbuilder.win32.common-controls';
const LIST_VIEW_CLEAR_COMMAND = '控件_清空项目';
const LIST_VIEW_DEDICATED_CLEAR_COMMAND = '列表视图_清空';
const LIST_VIEW_DELETE_COLUMN_COMMAND = '列表视图_删除列';

function builtinModule(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(module => module.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

function createProject(): LingWindowProject {
  return {
    schemaVersion: 2,
    id: 'listview-clear-delete-column',
    name: '列表视图清空删列测试',
    windows: [{
      id: 'main', fileName: 'MainWindow.xml', className: 'MainWindow', title: '列表视图清空删列测试',
      width: 640, height: 420, background: '#202028', description: '', controls: [
        // 设计器未配置列：运行时补默认「内容」单列（普通模式）。
        {
          id: 'data-list', parentId: undefined, type: 'ListView', name: '数据列表', content: 'data-list',
          x: 12, y: 12, width: 480, height: 220, fontSize: 12, background: 'transparent', foreground: '#ffffff',
          isEnabled: true, visibility: 'Visible', properties: { columns: [], items: [], virtualMode: false }
        }
      ]
    }]
  };
}

function generate(lingCppSourceCode: string) {
  const generated = generateLingCppNativeWin32Project(createProject(), {
    lingCppSourceCode,
    enabledModules: [builtinModule(WIN32_BASIC_MODULE_ID), builtinModule(COMMON_CONTROLS_MODULE_ID)]
  });
  const runtime = generated.files.find(file => file.relativePath === 'lingbuilder_runtime.h')?.content || '';
  const mainCpp = generated.files.find(file => file.relativePath === 'main.cpp')?.content || '';
  return { generated, runtime, mainCpp };
}

/** 取出运行时类里一个成员函数的函数体（从签名起到行首四空格的右花括号）。 */
function runtimeFunctionBody(runtime: string, signature: string): string {
  const start = runtime.indexOf(signature);
  assert.ok(start >= 0, `运行时缺少 ${signature}`);
  const end = runtime.indexOf('\n    }', start);
  assert.ok(end > start, `运行时的 ${signature} 没有正常闭合`);
  return runtime.slice(start, end);
}

test('控件_清空项目 是 ListView 的清空命令：命令表条目与两种模式的运行时', () => {
  const module = BUILTIN_MODULES.find(item => item.id === WIN32_BASIC_MODULE_ID)!;
  const contribution = module.contributes!.commands!.find(command => command.name === LIST_VIEW_CLEAR_COMMAND);
  const binding = module.bindings!.commands!.find(command => command.command === LIST_VIEW_CLEAR_COMMAND);
  assert.ok(contribution, '控件_清空项目 必须提供补全贡献');
  assert.ok(binding, '控件_清空项目 必须提供确定性 C++ binding');
  assert.equal(contribution.signature, '控件_清空项目(控件名)');
  assert.equal(contribution.returnType, '逻辑型');
  assert.equal(contribution.insertText, '控件_清空项目($1)');
  assert.equal(binding.runtimeName, LIST_VIEW_CLEAR_COMMAND);
  assert.deepEqual(binding.parameters.map(parameter => [parameter.name, parameter.type]), [['控件名', 'controlRef']]);
  assert.equal(binding.returnType, 'bool');

  const { runtime } = generate('类 MainWindow\n结束类');
  const body = runtimeFunctionBody(runtime, 'bool 控件_清空项目(const wchar_t* controlName) {');
  assert.ok(body.includes('IsType(*control, L"ListView")'), '控件_清空项目 必须有 ListView 分支');
  // 普通模式：ListView_DeleteAllItems 即 LVM_DELETEALLITEMS，删除全部数据行。
  assert.ok(body.includes('else ListView_DeleteAllItems(runtime->hwnd);'), '普通 ListView 必须整表清空');
  // 虚拟模式（LVS_OWNERDATA）：行数据在行仓里，必须清空行仓并把行数置 0。
  assert.ok(
    body.includes('runtime->listViewRows.clear(); ListView_SetItemCountEx(runtime->hwnd, 0, LVSICF_NOINVALIDATEALL | LVSICF_NOSCROLL);'),
    '虚拟 ListView 必须清空行仓并把行数置 0'
  );
});

test('列表视图_清空 是 common-controls 的专用清空命令：签名、controlRef 声明与两种模式的运行时', () => {
  const module = BUILTIN_MODULES.find(item => item.id === COMMON_CONTROLS_MODULE_ID)!;
  const contributions = module.contributes!.commands!.filter(command => command.name === LIST_VIEW_DEDICATED_CLEAR_COMMAND);
  const bindings = module.bindings!.commands!.filter(binding => binding.command === LIST_VIEW_DEDICATED_CLEAR_COMMAND);
  assert.equal(contributions.length, 1, '列表视图_清空 只能登记一次');
  assert.equal(bindings.length, 1, '列表视图_清空 只能有一个 binding');
  const [contribution] = contributions;
  const [binding] = bindings;
  assert.equal(contribution!.signature, '列表视图_清空(控件名)');
  assert.equal(contribution!.returnType, '逻辑型');
  assert.equal(contribution!.insertText, '列表视图_清空($1)');
  assert.doesNotMatch(contribution!.insertText, /["“”]/u, '控件名是 controlRef，补全片段必须是裸控件名');
  assert.ok(contribution!.description.includes('不需要循环 列表视图_删除行'), '说明必须点名不要循环删行');
  assert.equal(binding!.runtimeName, LIST_VIEW_DEDICATED_CLEAR_COMMAND);
  assert.deepEqual(binding!.parameters.map(parameter => [parameter.name, parameter.type]), [['控件名', 'controlRef']]);
  assert.equal(binding!.returnType, 'bool');

  // controlRef 声明（允许的控件类型、作用域、对象种类、运行时表示）与 列表视图_删除行 逐字段一致。
  const deleteRow = module.bindings!.commands!.find(command => command.command === '列表视图_删除行')!;
  const deleteRowRef = deleteRow.parameters!.find(parameter => parameter.type === 'controlRef')!;
  const clearRef = binding!.parameters!.find(parameter => parameter.type === 'controlRef')!;
  for (const key of ['type', 'controlTypes', 'scope', 'controlKinds', 'runtimeRepresentation'] as const) {
    assert.deepEqual(clearRef[key], deleteRowRef[key], `列表视图_清空 的控件名声明「${key}」必须与 列表视图_删除行 一致`);
  }
  assert.deepEqual(clearRef.controlTypes, ['ListView']);

  const { runtime } = generate('类 MainWindow\n结束类');
  const body = runtimeFunctionBody(runtime, 'bool 列表视图_清空(const wchar_t* controlName) {');
  assert.ok(body.includes('!IsType(*control, L"ListView")'), '非 ListView 控件必须返回假（专用命令不做类型通吃）');
  assert.ok(body.includes('else ListView_DeleteAllItems(runtime->hwnd);'), '普通 ListView 必须整表清空');
  assert.ok(
    body.includes('runtime->listViewRows.clear(); ListView_SetItemCountEx(runtime->hwnd, 0, LVSICF_NOINVALIDATEALL | LVSICF_NOSCROLL);'),
    '虚拟 ListView 必须清空行仓并把行数置 0'
  );
});

test('列表视图_删除列 已在 common-controls 登记：签名、controlRef 声明与 列表视图_删除行 一致', () => {
  const module = BUILTIN_MODULES.find(item => item.id === COMMON_CONTROLS_MODULE_ID)!;
  const contributions = module.contributes!.commands!.filter(command => command.name === LIST_VIEW_DELETE_COLUMN_COMMAND);
  const bindings = module.bindings!.commands!.filter(binding => binding.command === LIST_VIEW_DELETE_COLUMN_COMMAND);
  assert.equal(contributions.length, 1, '列表视图_删除列 只能登记一次');
  assert.equal(bindings.length, 1, '列表视图_删除列 只能有一个 binding');
  const [contribution] = contributions;
  const [binding] = bindings;
  assert.equal(contribution!.signature, '列表视图_删除列(控件名, 列索引)');
  assert.equal(contribution!.returnType, '逻辑型');
  assert.equal(contribution!.insertText, '列表视图_删除列($1, 0)');
  assert.doesNotMatch(contribution!.insertText, /["“”]/u, '控件名是 controlRef，补全片段必须是裸控件名');
  assert.equal(binding!.runtimeName, LIST_VIEW_DELETE_COLUMN_COMMAND);
  assert.deepEqual(binding!.parameters.map(parameter => [parameter.name, parameter.type]), [['控件名', 'controlRef'], ['列索引', 'int']]);
  assert.equal(binding!.returnType, 'bool');
  assert.ok(LIST_VIEW_ADVANCED_API.some(item => item.name === LIST_VIEW_DELETE_COLUMN_COMMAND), '列表视图_删除列 的唯一来源是 LIST_VIEW_ADVANCED_API');

  // controlRef 声明（允许的控件类型、作用域、对象种类、运行时表示）与 列表视图_删除行 逐字段一致。
  const deleteRow = module.bindings!.commands!.find(command => command.command === '列表视图_删除行')!;
  const deleteRowRef = deleteRow.parameters!.find(parameter => parameter.type === 'controlRef')!;
  const deleteColumnRef = binding!.parameters!.find(parameter => parameter.type === 'controlRef')!;
  for (const key of ['type', 'controlTypes', 'scope', 'controlKinds', 'runtimeRepresentation'] as const) {
    assert.deepEqual(deleteColumnRef[key], deleteRowRef[key], `列表视图_删除列 的控件名声明「${key}」必须与 列表视图_删除行 一致`);
  }
  assert.deepEqual(deleteColumnRef.controlTypes, ['ListView']);
  assert.deepEqual(deleteColumnRef.scope, 'currentWindow');
  assert.equal(deleteColumnRef.name, '控件名');
});

test('列表视图_删除列 运行时发 ListView_DeleteColumn（LVM_DELETECOLUMN），越界返回假并同步虚拟行数据', () => {
  const { runtime } = generate('类 MainWindow\n结束类');
  const body = runtimeFunctionBody(runtime, 'bool 列表视图_删除列(const wchar_t* controlName, int columnIndex) {');
  assert.ok(
    body.includes('!ResolveListView(controlName, runtime, control) || columnIndex < 0 || columnIndex >= ListViewColumnCount(runtime->hwnd)) return false;'),
    '非 ListView 控件、负索引或越界列索引必须返回假'
  );
  assert.ok(body.includes('if (!ListView_DeleteColumn(runtime->hwnd, columnIndex)) return false;'), '必须经 ListView_DeleteColumn（LVM_DELETECOLUMN）删列');
  assert.ok(
    body.includes('row.erase(row.begin() + columnIndex);'),
    '虚拟 ListView 删列后必须同步删除各行对应下标的单元格'
  );
});

test('DSL 调用确定性翻译：控件名按裸名传宽字符，带引号控件名被中文阻断诊断拦下', () => {
  const bare = generate([
    '类 MainWindow',
    '    事件 _MainWindow_创建完毕()',
    '        局部 逻辑型 结果 = 假',
    `        结果 = ${LIST_VIEW_CLEAR_COMMAND}(数据列表)`,
    `        结果 = ${LIST_VIEW_DEDICATED_CLEAR_COMMAND}(数据列表)`,
    `        结果 = ${LIST_VIEW_DELETE_COLUMN_COMMAND}(数据列表, 1)`,
    '    结束',
    '结束类'
  ].join('\n'));
  assert.deepEqual(bare.generated.blockingDiagnostics, []);
  assert.match(bare.mainCpp, /结果 = 控件_清空项目\(L"数据列表"\);/u);
  assert.match(bare.mainCpp, /结果 = 列表视图_清空\(L"数据列表"\);/u);
  assert.match(bare.mainCpp, /结果 = 列表视图_删除列\(L"数据列表", 1\);/u);

  for (const [command, quoted] of [
    [LIST_VIEW_CLEAR_COMMAND, '控件_清空项目("数据列表")'],
    [LIST_VIEW_DEDICATED_CLEAR_COMMAND, '列表视图_清空("数据列表")'],
    [LIST_VIEW_DELETE_COLUMN_COMMAND, '列表视图_删除列("数据列表", 1)']
  ] as const) {
    const generated = generate(['类 MainWindow', '    事件 _MainWindow_创建完毕()', `        ${quoted}`, '    结束', '结束类'].join('\n'));
    assert.ok(
      generated.generated.blockingDiagnostics.some(diagnostic => diagnostic.includes(`命令 ${command} 的第 1 个参数是控件引用，不能写成文本。`)),
      `${command} 的控件名写成带引号文本时必须给出中文阻断诊断`
    );
  }
});
