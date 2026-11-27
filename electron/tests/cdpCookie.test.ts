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
  id: 'cdp-cookie-test',
  name: 'CDP Cookie 写入测试',
  windows: [{
    id: 'main-window',
    fileName: 'MainWindow.xml',
    className: 'MainWindow',
    title: 'CDP Cookie 写入测试',
    width: 640,
    height: 480,
    background: '#202020',
    description: 'CDP Cookie 完整属性写入命令生成测试。',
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
  '        局部 CDP连接 连接 = CDP_取当前连接()',
  '        CDP_置Cookie完整(连接, "[{\\"name\\":\\"k\\",\\"value\\":\\"v\\",\\"url\\":\\"https://example.com/\\"}]", &Cookie写入完成)',
  '        CDP_批量置Cookie(连接, "[{\\"name\\":\\"k\\",\\"value\\":\\"v\\",\\"domain\\":\\"example.com\\",\\"path\\":\\"/\\"}]", &Cookie写入完成)',
  '    结束',
  '    事件 Cookie写入完成()',
  '        调试输出(CDP_取当前事件文本())',
  '    结束',
  '结束类'
].join('\n');

test('Cookie 完整属性命令登记：连接/CookieJSON/完成处理器三参与契约一致', () => {
  assert.equal(validateModuleManifest(CDP_CLIENT_MODULE).diagnostics.length, 0);
  const bindings = new Map((CDP_CLIENT_MODULE.bindings?.commands ?? []).map(item => [item.command, item]));
  const contributions = new Map((CDP_CLIENT_MODULE.contributes?.commands ?? []).map(item => [item.name, item]));
  for (const name of ['CDP_置Cookie完整', 'CDP_批量置Cookie']) {
    const spec = CDP_CLIENT_COMMAND_SPECS.find(item => item.name === name);
    assert.ok(spec, `缺少命令 ${name}`);
    const binding = bindings.get(name);
    assert.ok(binding, `缺少绑定 ${name}`);
    const parameters = binding.parameters ?? [];
    assert.deepEqual(parameters.map(item => item.name), ['连接', 'CookieJSON', '完成处理器'], `${name} 参数名或顺序不符`);
    assert.deepEqual(parameters.map(item => item.type), ['CDP连接', 'wideString', 'handler'], `${name} 参数类型不符`);
    assert.equal(binding.returnType, 'bool', `${name} 返回类型不符`);
    assert.equal(binding.encoding, 'wide');
    for (const parameter of parameters) assert.ok((parameter.description || '').trim(), `${name} 的 ${parameter.name} 缺少中文说明`);
    const handler = parameters.find(item => item.type === 'handler');
    assert.ok(handler, `${name} 缺少完成处理器参数`);
    assert.deepEqual(handler.handlerSignature?.parameterTypes, [], `${name} 的处理器必须无参数`);
    assert.equal(handler.handlerSignature?.returnType, '空', `${name} 的处理器返回类型不符`);
    assert.equal(spec.signature, `${name}(连接, CookieJSON, 完成处理器)`, `${name} 签名不符`);
    assert.equal(spec.returnType, 'bool');
    assert.equal(spec.returnLabel, '逻辑型');
    assert.equal(spec.category, '网络', `${name} 类别不符`);
    assert.equal(contributions.get(name)?.category, '网络', `${name} 贡献点类别不符`);
    // 描述必须写清事件语义：摘要形态、全部失败的事件类型、url/domain 互斥、expires 两种写法、单条失败不影响其它。
    for (const keyword of ['{"成功":n,"失败":m,"错误":[…]}', '命令完成', '命令失败', 'url 或 domain', 'expires', 'ISO8601', 'name', 'value']) {
      assert.ok(spec.description.includes(keyword), `${name} 描述缺少：${keyword}`);
    }
  }
  assert.ok(CDP_CLIENT_COMMAND_SPECS.find(item => item.name === 'CDP_置Cookie完整')?.description.includes('domain+path'), 'CDP_置Cookie完整 描述未说明 domain+path 优先');
  assert.ok(CDP_CLIENT_COMMAND_SPECS.find(item => item.name === 'CDP_批量置Cookie')?.description.includes('单条失败不影响其它条目'), 'CDP_批量置Cookie 描述未说明单条失败不影响其它');
  const insertTexts = Object.fromEntries(CDP_CLIENT_COMMAND_SPECS
    .filter(item => item.name === 'CDP_置Cookie完整' || item.name === 'CDP_批量置Cookie')
    .map(item => [item.name, item.insertText]));
  assert.deepEqual(insertTexts, {
    CDP_置Cookie完整: 'CDP_置Cookie完整($1, "${2:[{\\"name\\":\\"k\\",\\"value\\":\\"v\\",\\"domain\\":\\"example.com\\",\\"path\\":\\"/\\",\\"secure\\":true}]}", &${3:Cookie写入完成})',
    CDP_批量置Cookie: 'CDP_批量置Cookie($1, "${2:[{\\"name\\":\\"k1\\",\\"value\\":\\"v1\\",\\"domain\\":\\"example.com\\"},{\\"name\\":\\"k2\\",\\"value\\":\\"v2\\",\\"url\\":\\"https://example.com/\\"}]}", &${3:Cookie写入完成})'
  });
  // 占位符默认值含 JSON 花括号时，派生示例必须完整（不得在第一个 "}" 处截断）。
  assert.equal(bindings.get('CDP_置Cookie完整')?.example, 'CDP_置Cookie完整(示例值, "[{\\"name\\":\\"k\\",\\"value\\":\\"v\\",\\"domain\\":\\"example.com\\",\\"path\\":\\"/\\",\\"secure\\":true}]", &Cookie写入完成)');
  assert.equal(bindings.get('CDP_批量置Cookie')?.example, 'CDP_批量置Cookie(示例值, "[{\\"name\\":\\"k1\\",\\"value\\":\\"v1\\",\\"domain\\":\\"example.com\\"},{\\"name\\":\\"k2\\",\\"value\\":\\"v2\\",\\"url\\":\\"https://example.com/\\"}]", &Cookie写入完成)');
});

test('Cookie 完整属性运行时：入口文案、字段归一化分支、逐条 Network.setCookie 与摘要事件', () => {
  const runtime = generateCdpClientRuntime([cdpModule]);
  assert.ok(runtime.includes('class LingCdpRuntime'));
  // 入口校验四类文案。
  for (const marker of ['CDP CookieJSON 不能为空。', 'CDP CookieJSON 不是合法 JSON：', 'CDP CookieJSON 必须是单个 Cookie 对象或对象数组。', 'CDP CookieJSON 数组不能为空。']) {
    assert.ok(runtime.includes(marker), `运行时缺少入口文案：${marker}`);
  }
  // 逐条归一化错误文案（「第 N 条…」整段字面量）。
  for (const marker of ['条不是 JSON 对象。', '条缺少 name 或 value 字段', '条必须提供 url 或 domain。', '条 expires 不是合法的 ISO8601 时间：', '条写入被浏览器拒绝（success=false）。', '条写入失败：']) {
    assert.ok(runtime.includes(marker), `运行时缺少逐条错误文案：${marker}`);
  }
  // 字段分支标记与 ISO8601 → Unix 秒的纯算术实现。
  for (const marker of ['L"url"', 'L"domain"', 'L"expires"', 'L"secure"', 'L"httpOnly"', 'L"sameSite"', 'DaysFromCivil', 'ParseIso8601ToUnixSeconds']) {
    assert.ok(runtime.includes(marker), `运行时缺少字段分支：${marker}`);
  }
  // domain+path 优先：同时给出 domain 与 url 时去掉 url。
  assert.ok(runtime.includes('if (hasDomain && std::wcscmp(key, L"url") == 0) continue;'));
  // 数字 expires 原样透传、字符串按 ISO8601 转换。
  assert.ok(runtime.includes('if (field->kind == LingCdpJson::Value::Kind::Number) {'));
  assert.ok(runtime.includes('normalized->object.emplace_back(std::wstring(key), JsonNumber(static_cast<double>(seconds)));'));
  // 摘要键与事件形态。
  assert.ok(runtime.includes('summary->object.push_back({ L"成功", JsonNumber(batch->succeeded) });'));
  assert.ok(runtime.includes('summary->object.push_back({ L"失败", JsonNumber(static_cast<double>(batch->total - batch->succeeded)) });'));
  assert.ok(runtime.includes('summary->object.push_back({ L"错误", errors });'));
  assert.ok(runtime.includes('if (batch->succeeded > 0) EmitEvent(connection, page, batch->handler, L"命令完成", text, L"");'));
  assert.ok(runtime.includes('else EmitEvent(connection, page, batch->handler, L"命令失败", text, text, text);'));
  assert.ok(runtime.includes('const std::shared_ptr<PageSession> page = FindPageBySession(connection->id, batch->sessionId);'), 'Cookie 完成事件未归属到页面会话');
  // 逐条串行 Network.setCookie，PendingKind::CookieBatchItem，aux=批次ID。
  assert.ok(runtime.includes('Network.setCookie'));
  assert.match(runtime, /CookieBatchItem = 33,/u);
  assert.ok(runtime.includes('batch->items[itemIndex], PendingKind::CookieBatchItem, L"",'));
  assert.ok(runtime.includes('if (pending.kind == PendingKind::CookieBatchItem) { HandleCookieBatchResponse(connection, pending, root); return; }'), 'HandleResponse 缺少 CookieBatchItem 分流');
  // 单条失败不影响其它条目：发送失败记入错误后继续推进。
  assert.ok(runtime.includes('if (!NormalizeCookieItem(item, params, failure)) {'), '归一化失败的条目未跳过继续');
  // 断线/超时丢弃在途条目时推进批次并收尾，完成处理器不会悬挂。
  assert.ok(runtime.includes('if (DropDependentPending(connection, pending, message)) continue;'));
  assert.ok(runtime.includes('FailCookieBatchItem(connection, batch, batch->index - 1, reason, 0, connection->connected.load());'));
  // 清理：Disconnect 与 CloseConnection 释放该连接的批次。
  assert.match(runtime, /bool Disconnect\(long long connectionId\) \{[\s\S]{0,900}?ReleaseCookieBatches\(connectionId\);/u);
  assert.match(runtime, /void CloseConnection\(const std::shared_ptr<Connection>& connection, bool manual\) \{[\s\S]{0,1200}?ReleaseCookieBatches\(connection->id\);/u);
});

test('Cookie 完整属性命令可从 .lcpp 调用并生成包装调用', () => {
  const generated = generateLingCppNativeWin32Project(project, {
    activeWindowId: 'main-window',
    lingCppSourceCode: source,
    enabledModules: [cdpModule]
  });
  assert.deepEqual(generated.blockingDiagnostics, []);
  const mainCpp = generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
  assert.ok(mainCpp.includes('CDP_置Cookie完整(连接, L"[{\\"name\\":\\"k\\",\\"value\\":\\"v\\",\\"url\\":\\"https://example.com/\\"}]", L"Cookie写入完成");'));
  assert.ok(mainCpp.includes('CDP_批量置Cookie(连接, L"[{\\"name\\":\\"k\\",\\"value\\":\\"v\\",\\"domain\\":\\"example.com\\",\\"path\\":\\"/\\"}]", L"Cookie写入完成");'));
  assert.ok(mainCpp.includes('if (callback == L"Cookie写入完成") { Cookie写入完成(); return; }'));
  assert.ok(mainCpp.includes('bool CDP_置Cookie完整(long long connection, const wchar_t* cookiesJson, const wchar_t* handler) { return cdpClientRuntime_.SetCookiesFromJson(connection, cookiesJson, handler, false); }'));
  assert.ok(mainCpp.includes('bool CDP_批量置Cookie(long long connection, const wchar_t* cookiesJson, const wchar_t* handler) { return cdpClientRuntime_.SetCookiesFromJson(connection, cookiesJson, handler, false); }'));
});

test('旧 CDP_置Cookie 的 spec、binding 与运行时转发保持不变', () => {
  const spec = CDP_CLIENT_COMMAND_SPECS.find(item => item.name === 'CDP_置Cookie');
  assert.ok(spec);
  assert.equal(spec.signature, 'CDP_置Cookie(连接, 名称, 值, 网址, 完成处理器)');
  assert.equal(spec.description, '为指定网址写入一个 Cookie。');
  assert.equal(spec.returnType, 'bool');
  assert.equal(spec.category, '网络');
  assert.equal(spec.insertText, undefined);
  const binding = (CDP_CLIENT_MODULE.bindings?.commands ?? []).find(item => item.command === 'CDP_置Cookie');
  assert.ok(binding);
  assert.deepEqual((binding.parameters ?? []).map(item => item.name), ['连接', '名称', '值', '网址', '完成处理器']);
  assert.deepEqual((binding.parameters ?? []).map(item => item.type), ['CDP连接', 'wideString', 'wideString', 'wideString', 'handler']);
  assert.equal(binding.returnType, 'bool');
  const runtime = generateCdpClientRuntime([cdpModule]);
  // 旧命令只做内部转发：保留名称/值/网址三参校验与原有失败文案，事件文案与旧行为逐字一致。
  assert.ok(runtime.includes('bool SetCookie(long long connectionId, const wchar_t* name, const wchar_t* value, const wchar_t* url, const wchar_t* handler) {'));
  assert.ok(runtime.includes('if (cookieName.empty()) return Fail(L"CDP Cookie 名称不能为空。");'), '旧置Cookie 名称校验缺失');
  assert.ok(runtime.includes('return SetCookiesFromJson(connectionId, params.c_str(), handler, true);'), '旧置Cookie 未内部转发到批量实现');
  assert.ok(runtime.includes('if (batch->succeeded > 0 && batch->errors.empty()) {'), '旧置Cookie 成功分支缺失');
  assert.ok(runtime.includes('EmitEvent(connection, page, batch->handler, L"命令完成", L"", L"");'), '旧置Cookie 成功事件文本必须为空');
  assert.ok(runtime.includes('batch->legacyFailure = L"浏览器拒绝了该操作（success=false）。";'), '旧置Cookie 拒绝文案缺失');
  assert.equal(runtime.includes('PendingKind::SuccessOnly, handler ? handler : L"", L"", sessionId);'), true, '其它既有命令的 SuccessOnly 发送形态不得受影响');
});
