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

const newEmojiModule: InstalledModule = {
  manifest: {
    schemaVersion: 2,
    id: 'lingbuilder.new_emoji.ui',
    name: 'new_emoji 原生界面库',
    version: '1.0.0',
    category: '界面',
    description: 'CDP 等待命令双后端测试模块。',
    targets: [{ id: 'windows-msvc-x64', platform: 'windows', arch: 'x64', toolchain: 'msvc' }]
  },
  installPath: 'builtin://lingbuilder.new_emoji.ui',
  isBuiltin: true,
  isInstalled: true,
  isEnabledForProject: true,
  diagnostics: []
};

const project: LingWindowProject = {
  id: 'cdp-wait-commands-test',
  name: 'CDP 等待命令测试',
  windows: [{
    id: 'main-window',
    fileName: 'MainWindow.xml',
    className: 'MainWindow',
    title: 'CDP 等待命令测试',
    width: 640,
    height: 480,
    background: '#202020',
    description: 'CDP 等待类命令生成测试。',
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
  '        局部 CDP元素 元素 = CDP_查询元素(页面, "#btn")',
  '        CDP_等待选择器(页面, "#x", 5, &等待完成)',
  '        CDP_等待脚本为真(页面, "document.readyState === \'complete\'", 5, &等待完成)',
  '        CDP_等待元素可用(元素, 5, &等待完成)',
  '    结束',
  '    事件 等待完成()',
  '        如果 (CDP_取当前事件类型() == "命令失败")',
  '            调试输出(CDP_取当前错误())',
  '        如果结束',
  '    结束',
  '结束类'
].join('\n');

function generate(enabledModules: InstalledModule[], designerBackend?: 'new-emoji') {
  const currentProject = designerBackend
    ? { ...project, id: `${project.id}-new-emoji`, windows: project.windows.map(window => ({ ...window, designerBackend })) }
    : project;
  return generateLingCppNativeWin32Project(currentProject, {
    activeWindowId: 'main-window',
    lingCppSourceCode: source,
    enabledModules
  });
}

function collectGeneratedCpp(enabledModules: InstalledModule[], designerBackend?: 'new-emoji'): string {
  const generated = generate(enabledModules, designerBackend);
  assert.deepEqual(generated.blockingDiagnostics, []);
  return generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
}

test('等待类命令登记：名称、参数顺序与类型、返回类型、处理器签名符合契约', () => {
  assert.equal(validateModuleManifest(CDP_CLIENT_MODULE).diagnostics.length, 0);
  const bindings = new Map((CDP_CLIENT_MODULE.bindings?.commands ?? []).map(item => [item.command, item]));
  const contributions = new Map((CDP_CLIENT_MODULE.contributes?.commands ?? []).map(item => [item.name, item]));
  const contract: Array<[string, string[], string[], string]> = [
    ['CDP_等待选择器', ['页面', '选择器', '超时秒', '完成处理器'], ['CDP页面', 'wideString', 'int', 'handler'], '元素'],
    ['CDP_等待脚本为真', ['页面', '脚本', '超时秒', '完成处理器'], ['CDP页面', 'wideString', 'int', 'handler'], '脚本'],
    ['CDP_等待元素可用', ['元素', '超时秒', '完成处理器'], ['CDP元素', 'int', 'handler'], '元素']
  ];
  for (const [name, parameterNames, parameterTypes, category] of contract) {
    const spec = CDP_CLIENT_COMMAND_SPECS.find(item => item.name === name);
    assert.ok(spec, `缺少命令 ${name}`);
    const binding = bindings.get(name);
    assert.ok(binding, `缺少绑定 ${name}`);
    const parameters = binding.parameters ?? [];
    assert.deepEqual(parameters.map(item => item.name), parameterNames, `${name} 参数名或顺序不符`);
    assert.deepEqual(parameters.map(item => item.type), parameterTypes, `${name} 参数类型不符`);
    assert.equal(binding.returnType, 'bool', `${name} 返回类型不符`);
    for (const parameter of parameters) assert.ok((parameter.description || '').trim(), `${name} 的 ${parameter.name} 缺少中文说明`);
    const handler = parameters.find(item => item.type === 'handler');
    assert.ok(handler, `${name} 缺少完成处理器参数`);
    assert.deepEqual(handler.handlerSignature?.parameterTypes, [], `${name} 的处理器必须无参数`);
    assert.equal(handler.handlerSignature?.returnType, '空', `${name} 的处理器返回类型不符`);
    assert.equal(spec.signature, `${name}(${parameterNames.join(', ')})`, `${name} 签名不符`);
    assert.equal(spec.returnType, 'bool');
    assert.equal(spec.returnLabel, '逻辑型');
    assert.equal(spec.category, category, `${name} 类别不符`);
    assert.equal(contributions.get(name)?.category, category, `${name} 贡献点类别不符`);
    assert.equal(contributions.get(name)?.returnType, '逻辑型', `${name} 贡献点返回类型不符`);
  }
  const insertTexts = Object.fromEntries(CDP_CLIENT_COMMAND_SPECS
    .filter(item => contract.some(([name]) => name === item.name))
    .map(item => [item.name, item.insertText]));
  assert.deepEqual(insertTexts, {
    CDP_等待选择器: 'CDP_等待选择器($1, "${2:#submit}", 10, &${3:等待完成})',
    CDP_等待脚本为真: 'CDP_等待脚本为真($1, "${2:document.readyState === \\"complete\\"}", 10, &${3:等待完成})',
    CDP_等待元素可用: 'CDP_等待元素可用($1, 10, &${2:等待完成})'
  });
  assert.equal(bindings.get('CDP_等待选择器')?.example, 'CDP_等待选择器(示例值, "#submit", 10, &等待完成)');
  assert.equal(bindings.get('CDP_等待脚本为真')?.example, 'CDP_等待脚本为真(示例值, "document.readyState === \\"complete\\"", 10, &等待完成)');
  assert.equal(bindings.get('CDP_等待元素可用')?.example, 'CDP_等待元素可用(示例值, 10, &等待完成)');
});

test('等待类运行时：轮询探测、看门狗节拍、超时文案与跨文档导航打断', () => {
  const runtime = generateCdpClientRuntime([cdpModule]);
  assert.ok(runtime.includes('class LingCdpRuntime'));
  // 事件文案：命中走通用「命令完成」，超时/被打断走「命令失败」。
  for (const marker of ['等待选择器超时：', '等待脚本为真超时', '等待元素可用超时：', '页面已导航，等待已中断：', '页面已关闭，等待已中断：']) {
    assert.ok(runtime.includes(marker), `运行时缺少事件文案：${marker}`);
  }
  assert.ok(runtime.includes('CDP 等待超时必须在 1 到 600 秒之间。'), '等待超时范围校验缺失');
  assert.ok(runtime.includes('（最后一次执行异常：'), '脚本类超时未附带最后一次异常');
  // 探测脚本与 PendingKind。
  assert.ok(runtime.includes('PendingKind::WaitPoll'));
  assert.match(runtime, /WaitPoll = 32,/u);
  assert.ok(runtime.includes('document.querySelectorAll('));
  assert.ok(runtime.includes('getComputedStyle'));
  assert.ok(runtime.includes("e.getAttribute('aria-disabled')!=='true'"), '元素可用探测未检查 aria-disabled');
  // 响应分流：WaitPoll 在 HandleResponse 最前（先于通用 errorField 处理）。
  const dispatchAt = runtime.indexOf('if (pending.kind == PendingKind::WaitPoll) { HandlePollResponse(connection, pending, root); return; }');
  const errorFieldAt = runtime.indexOf('const auto errorField = root->Find(L"error");', runtime.indexOf('void HandleResponse('));
  assert.ok(dispatchAt > 0, 'HandleResponse 缺少 WaitPoll 分流');
  assert.ok(errorFieldAt > dispatchAt, 'WaitPoll 分流必须先于通用协议错误处理');
  // 探测参数只带 expression 与 returnByValue，不带 awaitPromise。
  const probeAt = runtime.indexOf('void SendPollWaitProbe(');
  assert.ok(probeAt > 0);
  const probeBody = runtime.slice(probeAt, runtime.indexOf('void FailPollWait(', probeAt));
  assert.ok(probeBody.includes('L",\\"returnByValue\\":true}"'), '等待探测未带 returnByValue');
  assert.equal(probeBody.includes('awaitPromise'), false, '等待探测不得带 awaitPromise');
  assert.ok(probeBody.includes('PendingKind::WaitPoll, L"", std::to_wstring(wait->id), page->sessionId)'), '等待探测未按等待 ID 登记 aux');
  // 轮询节奏 150 毫秒；有等待时看门狗 100 毫秒节拍，无等待保持 500 毫秒。
  assert.ok(runtime.includes('found->second->nextPoll = now + std::chrono::milliseconds(150);'), '等待未按 150 毫秒轮询');
  assert.ok(runtime.includes('std::chrono::milliseconds(activePollWaits_.load() > 0 ? 100 : 500)'), '看门狗节拍未随等待切换');
  // CheckTimeouts 开头推进等待；超时收尾 text/detail/error 同文案；命中只发一次命令完成。
  assert.match(runtime, /void CheckTimeouts\(\) \{\s+const auto now = std::chrono::steady_clock::now\(\);\s+\/\/[^\n]*\n\s+CheckPollWaits\(now\);/u, 'CheckTimeouts 未在开头推进等待');
  assert.ok(runtime.includes('EmitEvent(connection, page, tick.wait->handler, L"命令失败", tick.reason, tick.reason, tick.reason);'), '等待超时事件形态不符');
  assert.ok(runtime.includes('EmitEvent(connection, page, wait->handler, L"命令完成", text, L"");'), '等待命中事件形态不符');
  // 命令超时/断线/会话分离丢弃 WaitPoll 时复位 inFlight，等待继续轮询而不是卡到 deadline。
  assert.ok(runtime.includes('ResetPollWaitInFlight(_wtoi64(pending.aux.c_str()));'));
  assert.ok(runtime.includes('if (DropDependentPending(connection, pending, timeoutText)) continue;'), '命令超时未收口等待探测');
  assert.ok(runtime.includes('if (DropDependentPending(connection, pending, message)) continue;'), '断线未收口等待探测');
  assert.ok(runtime.includes('if(DropDependentPending(connection,p,reason))continue;'), '会话分离未收口等待探测');
  // 模块发起导航三处（打开网址 NavigateInternal / 刷新 SimpleNavigation / 历史导航 HistoryNavigation）
  // 与页面自发的主帧跨文档导航（frameNavigated）共四处打断；页面关闭单独收尾。
  assert.equal(runtime.split('FailPollWaitsForPage(page->id, L"页面已导航，等待已中断：");').length - 1, 4, '跨文档导航的打断点数量不符');
  assert.ok(runtime.includes('FailPollWaitsForPageObject(page, L"页面已关闭，等待已中断：");'), '页面关闭未打断等待');
  assert.ok(runtime.includes('if (page->mainLoaderKnown && loaderField->text != page->mainLoaderId) crossDocument = true;'), '主帧跨文档导航判别缺失');
  // CDP_停止加载 不是导航，不得打断等待。
  assert.ok(runtime.includes('if (method != L"Page.stopLoading") FailPollWaitsForPage(page->id, L"页面已导航，等待已中断：");'), '停止加载不得打断等待');
  // CDP_附加页面 附加的是已加载页面、之后未必收到过 frameNavigated：主帧 loader 未知时在首个等待登记处
  // 用 Page.getFrameTree 播种一次，保证之后第一次跨文档导航也能判别；已有导航记录时不得被过期快照覆盖。
  assert.match(runtime, /MainFrameLoader = 35/u);
  assert.ok(runtime.includes('SendCommand(connection, L"Page.getFrameTree", L"{}", PendingKind::MainFrameLoader, L"", std::to_wstring(pageId), page->sessionId);'), '主帧 loader 懒播种缺失');
  assert.ok(runtime.includes('case PendingKind::MainFrameLoader:'), 'Page.getFrameTree 响应未登记主帧 loader');
  assert.ok(runtime.includes('if (!loaderKnown && !page->sessionId.empty())'), 'loader 已知或会话未附加时不得发送播种命令');
  assert.match(runtime, /case PendingKind::MainFrameLoader: \{[\s\S]{0,900}?if \(!page->mainLoaderKnown\) \{[\s\S]{0,200}?page->mainLoaderKnown = true;/u, 'loader 播种不得覆盖已观察到的导航事件');
});

test('等待类命令可从 .lcpp 调用并生成三条包装调用', () => {
  const mainCpp = collectGeneratedCpp([cdpModule]);
  assert.ok(mainCpp.includes('CDP_等待选择器(页面, L"#x", 5, L"等待完成");'));
  assert.ok(mainCpp.includes('CDP_等待脚本为真(页面, L"document.readyState === \'complete\'", 5, L"等待完成");'));
  assert.ok(mainCpp.includes('CDP_等待元素可用(元素, 5, L"等待完成");'));
  assert.ok(mainCpp.includes('if (callback == L"等待完成") { 等待完成(); return; }'));
  assert.ok(mainCpp.includes('bool CDP_等待选择器(long long page, const wchar_t* selector, int timeoutSeconds, const wchar_t* handler) { return cdpClientRuntime_.WaitForSelector(page, selector, timeoutSeconds, handler); }'));
  assert.ok(mainCpp.includes('bool CDP_等待脚本为真(long long page, const wchar_t* script, int timeoutSeconds, const wchar_t* handler) { return cdpClientRuntime_.WaitForScriptTrue(page, script, timeoutSeconds, handler); }'));
  assert.ok(mainCpp.includes('bool CDP_等待元素可用(long long element, int timeoutSeconds, const wchar_t* handler) { return cdpClientRuntime_.WaitForElementEnabled(element, timeoutSeconds, handler); }'));
});

test('new_emoji 后端复用同一等待运行时并生成静态包装方法', () => {
  const mainCpp = collectGeneratedCpp([newEmojiModule, cdpModule], 'new-emoji');
  assert.ok(mainCpp.includes('static LingCdpRuntime g_cdpClientRuntime'));
  assert.ok(mainCpp.includes('static bool CDP_等待选择器(long long page, const wchar_t* selector, int timeoutSeconds, const wchar_t* handler)'));
  assert.ok(mainCpp.includes('static bool CDP_等待脚本为真(long long page, const wchar_t* script, int timeoutSeconds, const wchar_t* handler)'));
  assert.ok(mainCpp.includes('static bool CDP_等待元素可用(long long element, int timeoutSeconds, const wchar_t* handler);'));
  assert.ok(mainCpp.includes('return g_cdpClientRuntime.WaitForSelector(page, selector, timeoutSeconds, handler);'));
  assert.ok(mainCpp.includes('return g_cdpClientRuntime.WaitForScriptTrue(page, script, timeoutSeconds, handler);'));
  assert.ok(mainCpp.includes('return g_cdpClientRuntime.WaitForElementEnabled(element, timeoutSeconds, handler);'));
});
