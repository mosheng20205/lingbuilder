import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import type { InstalledModule } from '../src/services/modules/types';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { LingWindowProject } from '../src/services/windowDesigner/types';

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  assert.ok(manifest, `缺少内置模块：${id}`);
  return {
    manifest,
    installPath: `builtin://${id}`,
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
}

function makeMinimalProject(): LingWindowProject {
  return {
    id: 'fbro-new-emoji-regression',
    name: 'FBro new_emoji 回归测试',
    windows: [
      {
        id: 'main-window',
        fileName: 'MainWindow.xml',
        className: 'MainWindow',
        title: 'FBro new_emoji 回归测试',
        width: 640,
        height: 480,
        background: '#1e1e1e',
        description: '回归测试',
        controls: []
      }
    ]
  };
}

const MINIMAL_SOURCE = [
  '类 MainWindow',
  '公开',
  '  整数型 启动()',
  '    返回 (0)',
  '  结束',
  '结束类'
].join('\n');

test('new_emoji 后端启用 lingbuilder.fbro.browser 时，JSON 宽字符串不得出现双重转义', () => {
  const project = makeMinimalProject();
  (project.windows[0] as { designerBackend?: string }).designerBackend = 'new-emoji';
  const newEmojiModule: InstalledModule = {
    manifest: {
      schemaVersion: 2,
      id: 'lingbuilder.new_emoji.ui',
      name: 'New Emoji UI',
      version: '2.1.0',
      category: '界面',
      description: 'test fixture'
    },
    installPath: 'fixture://lingbuilder.new_emoji.ui',
    isBuiltin: false,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  };
  const generated = generateLingCppNativeWin32Project(project, {
    enabledModules: [
      newEmojiModule,
      builtin('lingbuilder.fbro.browser'),
      builtin('lingbuilder.fbro.events')
    ],
    lingCppSourceCode: MINIMAL_SOURCE,
    lingCppSourceFilePath: 'src/MainWindow.lcpp'
  });

  assert.deepEqual(generated.blockingDiagnostics, []);
  const mainCpp = generated.files.find(file => file.relativePath === 'main.cpp')?.content || '';
  assert.ok(mainCpp.length > 0, '必须生成 main.cpp');

  // 1. FBro_实例取窗口边界JSON 不能把 \" 二次转义为 \\"
  assert.ok(mainCpp.includes('std::wstring json = L"{\\"x\\":";'), 'FBro_实例取窗口边界JSON 必须生成合法的 L"{\\"x\\":"');
  assert.ok(mainCpp.includes('json += L",\\"y\\":";'), 'FBro_实例取窗口边界JSON 必须生成合法的 L",\\"y\\":"');
  assert.ok(mainCpp.includes('json += L",\\"width\\":";'), 'FBro_实例取窗口边界JSON 必须生成合法的 L",\\"width\\":"');
  assert.ok(mainCpp.includes('json += L",\\"height\\":";'), 'FBro_实例取窗口边界JSON 必须生成合法的 L",\\"height\\":"');
  assert.ok(!mainCpp.includes('L"{\\\\"x\\\\":'), '禁止出现双重转义 L"{\\\\"x\\\\":');

  // 2. LB_NE_ReadFbroJsonField 同样位于 String.raw 块内，不得生成 L"\\\""
  assert.ok(
    mainCpp.includes('const std::wstring needle = L"\\"" + std::wstring(fieldName) + L"\\":";'),
    'LB_NE_ReadFbroJsonField 必须按标准 JSON 引号匹配字段'
  );
  assert.ok(!mainCpp.includes('L"\\\\\\"" + std::wstring(fieldName)'), 'LB_NE_ReadFbroJsonField 禁止双重转义引号');

  // 3. FBro_实例打开原生UI 内置后台实例存活轮询等待
  assert.ok(
    mainCpp.includes('bool alive = LB_FBro_IsInstanceAlive(owner) != 0;'),
    'new_emoji 后端 FBro_实例打开原生UI 必须内置后台实例存活等待循环'
  );
});

test('标准 Win32 后端 FBro_实例打开原生UI 内置后台实例存活等待循环', () => {
  const generated = generateLingCppNativeWin32Project(makeMinimalProject(), {
    enabledModules: [
      builtin('lingbuilder.win32.basic'),
      builtin('lingbuilder.fbro.browser'),
      builtin('lingbuilder.fbro.events')
    ],
    lingCppSourceCode: MINIMAL_SOURCE,
    lingCppSourceFilePath: 'src/MainWindow.lcpp',
    outputKind: 'console-application'
  });

  assert.deepEqual(generated.blockingDiagnostics, []);
  const runtimeHeader = generated.files.find(file => file.relativePath === 'lingbuilder_runtime.h')?.content
    || generated.files.find(file => file.relativePath === 'main.cpp')?.content
    || '';
  assert.ok(
    runtimeHeader.includes('bool alive = LB_FBro_IsInstanceAlive(owner) != 0;'),
    '标准 Win32 后端 FBro_实例打开原生UI 必须内置后台实例存活等待循环'
  );
});

test('LingBuilderFbroBridge.cpp 中 LB_FBro_GetCookies 空 URL 分支走 VisitAllCookies', () => {
  const bridgePath = path.resolve(import.meta.dirname, '..', 'native', 'fbro-bridge', 'LingBuilderFbroBridge.cpp');
  const source = fs.readFileSync(bridgePath, 'utf8');
  const start = source.indexOf('int __stdcall LB_FBro_GetCookies(');
  assert.ok(start >= 0, '必须存在 LB_FBro_GetCookies 实现');
  const snippet = source.slice(start, start + 1000);
  assert.ok(snippet.includes('manager->VisitUrlCookies('), '非空 URL 必须走 VisitUrlCookies');
  assert.ok(snippet.includes('manager->VisitAllCookies(visitor)'), '空 URL 必须走 VisitAllCookies');
});
