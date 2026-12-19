import test from 'node:test';
import assert from 'node:assert/strict';

import { MAIL_CLIENT_RUNTIME } from '../src/services/windowDesigner/mailClientRuntime';
import { NETWORK_LIBRARY_MODULES } from '../src/services/modules/networkLibraryModules';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import { InstalledModule } from '../src/services/modules/types';
import { LingWindowProject } from '../src/services/windowDesigner/types';

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

const project: LingWindowProject = {
  id: 'mail-client-runtime-test',
  name: '邮件客户端运行时测试',
  windows: [{
    id: 'main-window',
    fileName: 'MainWindow.xml',
    className: 'MainWindow',
    title: '邮件客户端运行时测试',
    width: 640,
    height: 480,
    background: '#202020',
    description: '邮件客户端运行时生成测试。',
    controls: []
  }]
};

const source = [
  '类 MainWindow',
  '    事件 _MainWindow_创建完毕()',
  '        调试输出(IMAP_取错误())',
  '    结束',
  '结束类'
].join('\n');

test('生成物包含 UNISP_NAME_W 的 const_cast 修复', () => {
  assert.ok(MAIL_CLIENT_RUNTIME.includes('const_cast<LPWSTR>(UNISP_NAME_W)'));
  assert.equal(MAIL_CLIENT_RUNTIME.includes('AcquireCredentialsHandleW(nullptr, UNISP_NAME_W'), false);
});

test('IMAP_连接 命令表条目仍存在', () => {
  const manifest = NETWORK_LIBRARY_MODULES.find(item => item.id === 'lingbuilder.net.imap');
  assert.ok(manifest, '缺少 lingbuilder.net.imap 模块清单');
  const commands = manifest.bindings?.commands ?? [];
  const connect = commands.find(item => item.command === 'IMAP_连接');
  assert.ok(connect, '缺少 IMAP_连接 命令绑定');
  assert.equal(connect.returnType, 'bool');
  assert.deepEqual(connect.parameters?.map(item => item.name), ['服务器', '端口', '用户名', '密码', '是否SSL', '认证方式', '访问令牌', '校验证书']);
  assert.ok(manifest.contributes?.commands?.some(item => item.name === 'IMAP_连接'));
  assert.ok(commands.some(item => item.command === 'IMAP_取错误'));
});

test('启用 IMAP 模块生成的 lingbuilder_runtime.h 带修复且命令可生成', () => {
  const generated = generateLingCppNativeWin32Project(project, {
    activeWindowId: 'main-window',
    lingCppSourceCode: source,
    lingCppSourceFilePath: 'MainWindow.lcpp',
    enabledModules: [
      builtin('lingbuilder.win32.basic'),
      builtin('lingbuilder.win32.common-controls'),
      builtin('lingbuilder.net.imap')
    ]
  });
  assert.deepEqual(generated.blockingDiagnostics, []);
  const runtimeHeader = generated.files.find(file => file.relativePath === 'lingbuilder_runtime.h');
  assert.ok(runtimeHeader, '缺少 lingbuilder_runtime.h');
  assert.ok(runtimeHeader.content.includes('const_cast<LPWSTR>(UNISP_NAME_W)'));
  assert.ok(runtimeHeader.content.includes('IMAP_连接('));
});
