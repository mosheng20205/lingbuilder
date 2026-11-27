import test from 'node:test';
import assert from 'node:assert/strict';

import { CDP_CLIENT_COMMAND_SPECS, CDP_CLIENT_MODULE } from '../src/services/modules/cdpClientModule';
import { validateModuleManifest } from '../src/services/modules/manifest';
import { generateCdpClientRuntime } from '../src/services/windowDesigner/cdpClientRuntime';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { InstalledModule } from '../src/services/modules/types';
import type { LingWindowProject } from '../src/services/windowDesigner/types';

const cdpModule: InstalledModule = {
  manifest: CDP_CLIENT_MODULE,
  installPath: 'builtin://lingbuilder.cdp.client',
  isBuiltin: true,
  isInstalled: true,
  isEnabledForProject: true,
  diagnostics: []
};

const project: LingWindowProject = {
  id: 'cdp-inject-test',
  name: 'CDP 导航前注入测试',
  windows: [{
    id: 'main-window',
    fileName: 'MainWindow.xml',
    className: 'MainWindow',
    title: 'CDP 导航前注入测试',
    width: 640,
    height: 480,
    background: '#202020',
    description: 'CDP 导航前脚本注入命令生成测试。',
    controls: []
  }]
};

const source = [
  '类 MainWindow',
  '    事件 _MainWindow_创建完毕()',
  '        局部 CDP连接 浏览器 = CDP_连接("http://127.0.0.1:9222", &连接就绪)',
  '    结束',
  '    事件 连接就绪()',
  '        局部 CDP页面 页面 = CDP_新建页面(CDP_取当前连接(), "https://example.com", &页面就绪)',
  '    结束',
  '    事件 页面就绪()',
  '        局部 CDP页面 页面 = CDP_取当前页面()',
  '        调试输出(CDP_注入新文档脚本(页面, "window.__lingbuilderInjected = true;"))',
  '        CDP_清除新文档脚本(页面)',
  '        CDP_注入新文档脚本完成(页面, "window.__x = 1", &注入完成)',
  '    结束',
  '    事件 注入完成()',
  '        调试输出(CDP_取当前事件文本())',
  '    结束',
  '结束类'
].join('\n');

test('导航前注入命令登记：参数顺序与类型、返回类型符合契约', () => {
  assert.equal(validateModuleManifest(CDP_CLIENT_MODULE).diagnostics.length, 0);
  const bindings = new Map((CDP_CLIENT_MODULE.bindings?.commands ?? []).map(item => [item.command, item]));
  const contract: Array<[string, string[], string[], string, string]> = [
    ['CDP_注入新文档脚本', ['页面', '脚本'], ['CDP页面', 'wideString'], 'wideString', '文本型'],
    ['CDP_清除新文档脚本', ['页面'], ['CDP页面'], 'bool', '逻辑型'],
    ['CDP_注入新文档脚本完成', ['页面', '脚本', '完成处理器'], ['CDP页面', 'wideString', 'handler'], 'bool', '逻辑型']
  ];
  for (const [name, parameterNames, parameterTypes, returnType, returnLabel] of contract) {
    const spec = CDP_CLIENT_COMMAND_SPECS.find(item => item.name === name);
    assert.ok(spec, `缺少命令 ${name}`);
    const binding = bindings.get(name);
    assert.ok(binding, `缺少绑定 ${name}`);
    const parameters = binding.parameters ?? [];
    assert.deepEqual(parameters.map(item => item.name), parameterNames, `${name} 参数名或顺序不符`);
    assert.deepEqual(parameters.map(item => item.type), parameterTypes, `${name} 参数类型不符`);
    assert.equal(binding.returnType, returnType, `${name} 返回类型不符`);
    for (const parameter of parameters) assert.ok((parameter.description || '').trim(), `${name} 的 ${parameter.name} 缺少中文说明`);
    const handler = parameters.find(item => item.type === 'handler');
    if (handler) {
      assert.deepEqual(handler.handlerSignature?.parameterTypes, [], `${name} 的处理器必须无参数`);
      assert.equal(handler.handlerSignature?.returnType, '空', `${name} 的处理器返回类型不符`);
    }
    assert.equal(spec.signature, `${name}(${parameterNames.join(', ')})`, `${name} 签名不符`);
    assert.equal(spec.returnType, returnType);
    assert.equal(spec.returnLabel, returnLabel, `${name} 返回类型标签不符`);
    assert.equal(spec.category, '脚本', `${name} 类别不符`);
  }
  // CDP_清除新文档脚本 没有补全片段（只有页面参数），示例回落为「命令名()」。
  assert.equal(CDP_CLIENT_COMMAND_SPECS.find(item => item.name === 'CDP_清除新文档脚本')?.insertText, undefined);
  assert.equal(bindings.get('CDP_清除新文档脚本')?.example, 'CDP_清除新文档脚本()');
  const insertTexts = Object.fromEntries(CDP_CLIENT_COMMAND_SPECS
    .filter(item => contract.some(([name]) => name === item.name) && item.insertText !== undefined)
    .map(item => [item.name, item.insertText]));
  assert.deepEqual(insertTexts, {
    CDP_注入新文档脚本: 'CDP_注入新文档脚本($1, "${2:window.__lingbuilderInjected = true;}")',
    CDP_注入新文档脚本完成: 'CDP_注入新文档脚本完成($1, "${2:window.__lingbuilderInjected = true;}", &${3:注入完成})'
  });
  // 示例由补全片段派生：占位符默认值含分号时必须完整保留、不多出花括号。
  assert.equal(bindings.get('CDP_注入新文档脚本')?.example, 'CDP_注入新文档脚本(示例值, "window.__lingbuilderInjected = true;")');
  assert.equal(bindings.get('CDP_注入新文档脚本完成')?.example, 'CDP_注入新文档脚本完成(示例值, "window.__lingbuilderInjected = true;", &注入完成)');
});

test('导航前注入运行时：addScript/removeScript、标识按页面登记、同步等待有上限', () => {
  const runtime = generateCdpClientRuntime([cdpModule]);
  assert.ok(runtime.includes('class LingCdpRuntime'));
  assert.ok(runtime.includes('Page.addScriptToEvaluateOnNewDocument'));
  assert.ok(runtime.includes('Page.removeScriptToEvaluateOnNewDocument'));
  assert.match(runtime, /NewDocumentScript = 34/u);
  assert.ok(runtime.includes('if (pending.kind == PendingKind::NewDocumentScript) { HandleNewDocumentScriptResponse(connection, pending, root); return; }'), 'HandleResponse 缺少 NewDocumentScript 分流');
  // 参数形态：{"source":…} 与 {"identifier":…}。
  assert.ok(runtime.includes('L"{\\"source\\":" + LingCdpJson::Escape(source) + L"}"'));
  assert.ok(runtime.includes('L"{\\"identifier\\":" + LingCdpJson::Escape(identifier) + L"}"'));
  // 标识按页面保存（锁 page->mutex），页面释放时清理。
  assert.ok(runtime.includes('std::vector<std::wstring> newDocumentScripts;'));
  assert.ok(runtime.includes('page->newDocumentScripts.push_back(identifierField->text);'), '注入标识未登记进页面');
  assert.ok(runtime.includes('{ std::lock_guard<std::mutex> lock(page->mutex); page->newDocumentScripts.clear(); }'), '页面释放未清理注入登记');
  // 同步形态：aux=页面ID\t安装序号，等待上限 min(命令超时, 5000) 毫秒，超时写中文原因。
  assert.ok(runtime.includes('std::min(timeoutMs, 5000)'));
  assert.ok(runtime.includes('install->changed.wait_for(lock, std::chrono::milliseconds(waitMs), [&]() { return install->done; })'));
  assert.ok(runtime.includes('CDP 注入新文档脚本未在 '));
  assert.ok(runtime.includes('const long long installId = ScriptAuxInstallId(pending);'), '响应未按安装序号唤醒等待者');
  // 断线/超时丢弃同步注入待处理项时以原因唤醒等待者，避免调用线程卡满等待上限。
  assert.ok(runtime.includes('ResolveScriptInstall(ScriptAuxInstallId(pending), L"", reason);'));
  assert.ok(runtime.includes('ReleaseAllScriptInstalls(L"CDP 运行时已关闭。");'));
  // 异步形态：成功事件文本=脚本标识。
  assert.ok(runtime.includes('else EmitCommand(connection, pending, true, identifierField->text, 0);'));
});

test('导航前注入命令可从 .lcpp 调用并生成三条包装调用', () => {
  const generated = generateLingCppNativeWin32Project(project, {
    activeWindowId: 'main-window',
    lingCppSourceCode: source,
    enabledModules: [cdpModule]
  });
  assert.deepEqual(generated.blockingDiagnostics, []);
  const mainCpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.ok(mainCpp.includes('调试输出(CDP_注入新文档脚本(页面, L"window.__lingbuilderInjected = true;"));'));
  assert.ok(mainCpp.includes('CDP_清除新文档脚本(页面);'));
  assert.ok(mainCpp.includes('CDP_注入新文档脚本完成(页面, L"window.__x = 1", L"注入完成");'));
  assert.ok(mainCpp.includes('if (callback == L"注入完成") { 注入完成(); return; }'));
  assert.ok(mainCpp.includes('const wchar_t* CDP_注入新文档脚本(long long page, const wchar_t* script) { return cdpClientRuntime_.ReturnText(cdpClientRuntime_.AddNewDocumentScriptSync(page, script)); }'));
  assert.ok(mainCpp.includes('bool CDP_清除新文档脚本(long long page) { return cdpClientRuntime_.RemoveNewDocumentScripts(page); }'));
  assert.ok(mainCpp.includes('bool CDP_注入新文档脚本完成(long long page, const wchar_t* script, const wchar_t* handler) { return cdpClientRuntime_.AddNewDocumentScriptAsync(page, script, handler); }'));
});
