import test from 'node:test';
import assert from 'node:assert/strict';

import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import { MICROSOFT_GRAPH_MODULE } from '../src/services/modules/microsoftGraphModule';
import { validateModuleManifest } from '../src/services/modules/manifest';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { InstalledModule } from '../src/services/modules/types';
import type { LingWindowProject } from '../src/services/windowDesigner/types';

const GRAPH_MODULE_ID = 'lingbuilder.net.microsoft-graph';
const EXPECTED_COMMANDS = [
  'Graph_设置令牌文件', 'Graph_登录', 'Graph_登出', 'Graph_是否已登录', 'Graph_刷新令牌',
  'Graph_取当前用户', 'Graph_列出文件夹', 'Graph_列出邮件', 'Graph_搜索邮件', 'Graph_取邮件',
  'Graph_取邮件正文', 'Graph_列出附件', 'Graph_保存附件', 'Graph_发送邮件', 'Graph_发送附件邮件',
  'Graph_回复邮件', 'Graph_转发邮件', 'Graph_标记已读', 'Graph_移动邮件', 'Graph_删除邮件', 'Graph_取错误'
];

const project: LingWindowProject = {
  schemaVersion: 2,
  id: 'microsoft-graph-module-test',
  name: 'Microsoft Graph 模块生成测试',
  windows: [{
    id: 'main-window', fileName: 'MainWindow.xml', className: 'MainWindow', title: 'Microsoft Graph 模块测试',
    width: 720, height: 480, background: '#202020', description: 'Microsoft Graph 模块生成测试。', controls: []
  }]
};

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

const source = [
  '类 MainWindow',
  '    事件 _MainWindow_创建完毕()',
  '        局部 文本型 附件路径[]',
  '        Graph_设置令牌文件("C:/Temp/graph-token.bin")',
  '        Graph_登录("client-id", "common", 0)',
  '        Graph_登出()',
  '        Graph_是否已登录()',
  '        Graph_刷新令牌()',
  '        调试输出(Graph_取当前用户())',
  '        调试输出(Graph_列出文件夹())',
  '        调试输出(Graph_列出邮件("inbox", 20, 0))',
  '        调试输出(Graph_搜索邮件("周报", 20))',
  '        调试输出(Graph_取邮件("msg-1"))',
  '        调试输出(Graph_取邮件正文("msg-1", 假))',
  '        调试输出(Graph_列出附件("msg-1"))',
  '        Graph_保存附件("msg-1", "att-1", "C:/Temp/附件.bin")',
  '        Graph_发送邮件("user@example.com", "", "主题", "正文", 假)',
  '        Graph_发送附件邮件("user@example.com", "", "主题", "正文", 假, 附件路径)',
  '        Graph_回复邮件("msg-1", "回复正文", 假, 假)',
  '        Graph_转发邮件("msg-1", "user@example.com", "转发说明", 假)',
  '        Graph_标记已读("msg-1", 真)',
  '        Graph_移动邮件("msg-1", "archive")',
  '        Graph_删除邮件("msg-1")',
  '        调试输出(Graph_取错误())',
  '    结束',
  '结束类'
].join('\n');

test('Microsoft Graph 邮箱模块清单、命令与 target 完整', () => {
  assert.equal(MICROSOFT_GRAPH_MODULE.id, GRAPH_MODULE_ID);
  assert.equal(MICROSOFT_GRAPH_MODULE.category, '网络');
  assert.ok(BUILTIN_MODULES.some(module => module.id === GRAPH_MODULE_ID));
  assert.deepEqual(validateModuleManifest(MICROSOFT_GRAPH_MODULE).diagnostics, []);
  assert.deepEqual(MICROSOFT_GRAPH_MODULE.bindings?.commands?.map(item => item.command), EXPECTED_COMMANDS);
  assert.deepEqual(MICROSOFT_GRAPH_MODULE.contributes?.commands?.map(item => item.name), EXPECTED_COMMANDS);
  assert.deepEqual(MICROSOFT_GRAPH_MODULE.targets?.map(target => target.id), ['windows-msvc-win32', 'windows-msvc-x64']);
  for (const binding of MICROSOFT_GRAPH_MODULE.bindings?.commands ?? []) {
    assert.ok(binding.parameters?.every(parameter => parameter.type !== 'controlRef'), `${binding.command} 不应声明 controlRef`);
    assert.ok((binding.parameters ?? []).length >= 0);
  }
  const sendAttachments = MICROSOFT_GRAPH_MODULE.bindings?.commands?.find(item => item.command === 'Graph_发送附件邮件');
  assert.equal(sendAttachments?.parameters?.at(-1)?.type, 'array');
});

test('启用 Microsoft Graph 模块时生成 OAuth/PKCE、DPAPI 与 Graph 运行时', () => {
  const generated = generateLingCppNativeWin32Project(project, {
    activeWindowId: 'main-window',
    lingCppSourceCode: source,
    enabledModules: [
      builtin('lingbuilder.win32.basic'),
      builtin('lingbuilder.win32.common-controls'),
      builtin(GRAPH_MODULE_ID)
    ]
  });
  assert.deepEqual(generated.blockingDiagnostics, []);
  const header = generated.files.find(file => file.relativePath === 'lingbuilder_runtime.h')?.content || '';
  const main = generated.files.find(file => file.relativePath === 'main.cpp')?.content || '';
  for (const marker of [
    'LB_GraphRuntime', 'code_challenge_method=S256', 'BCryptGenRandom', 'CryptProtectData',
    'WinHttpOpenRequest', 'createUploadSession', 'Graph_发送附件邮件('
  ]) {
    assert.ok(header.includes(marker), `运行时缺少 ${marker}`);
  }
  assert.ok(main.includes('Graph_登录(L"client-id", L"common", 0)'));
  assert.ok(main.includes('Graph_发送附件邮件(L"user@example.com", L"", L"主题", L"正文", false, 附件路径)'));
});

test('未启用 Microsoft Graph 模块时不注入 Graph 运行时', () => {
  const generated = generateLingCppNativeWin32Project(project, {
    activeWindowId: 'main-window',
    lingCppSourceCode: [
      '类 MainWindow',
      '    事件 _MainWindow_创建完毕()',
      '        调试输出("无 Graph")',
      '    结束',
      '结束类'
    ].join('\n'),
    enabledModules: [builtin('lingbuilder.win32.basic')]
  });
  assert.deepEqual(generated.blockingDiagnostics, []);
  const all = generated.files.map(file => file.content).join('\n');
  assert.ok(!all.includes('LB_GraphRuntime'));
  assert.ok(!all.includes('Graph_登录('));
});