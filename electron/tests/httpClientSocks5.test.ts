import test from 'node:test';
import assert from 'node:assert/strict';

import { HTTP_CLIENT_COMMAND_SPECS, HTTP_CLIENT_MODULE } from '../src/services/modules/httpClientModule';
import { validateModuleManifest } from '../src/services/modules/manifest';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import { InstalledModule } from '../src/services/modules/types';
import { LingWindowProject } from '../src/services/windowDesigner/types';

const httpModule: InstalledModule = {
  manifest: HTTP_CLIENT_MODULE,
  installPath: 'builtin://lingbuilder.net.http-client',
  isBuiltin: true,
  isInstalled: true,
  isEnabledForProject: true,
  diagnostics: []
};

const project: LingWindowProject = {
  id: 'http-client-socks5-test',
  name: 'HTTP 客户端 SOCKS5 测试',
  windows: [{
    id: 'main-window',
    fileName: 'MainWindow.xml',
    className: 'MainWindow',
    title: 'HTTP 客户端 SOCKS5 测试',
    width: 640,
    height: 480,
    background: '#202020',
    description: 'HTTP 客户端纯 WinHTTP 路径 SOCKS5 中继生成测试。',
    controls: []
  }]
};

const source = [
  '类 MainWindow',
  '    事件 _MainWindow_创建完毕()',
  '        局部 HTTP客户端 客户端 = HTTP客户端_创建客户端()',
  '        HTTP客户端_设置代理(客户端, 2, "socks5://127.0.0.1:1080", "")',
  '        HTTP客户端_设置代理凭据(客户端, "用户", "密码")',
  '        HTTP客户端请求 请求 = HTTP客户端_创建请求(客户端, "GET", "http://example.com/api")',
  '        HTTP客户端请求_设置代理(请求, "socks5h://用户:密码@127.0.0.1:1080")',
  '        HTTP客户端请求_设置代理凭据(请求, "用户", "密码")',
  '        局部 逻辑型 已执行 = HTTP客户端_执行同步(请求)',
  '        调试输出(HTTP客户端_取请求错误(请求))',
  '    结束',
  '结束类'
].join('\n');

function generateMainCpp() {
  const generated = generateLingCppNativeWin32Project(project, {
    activeWindowId: 'main-window',
    lingCppSourceCode: source,
    enabledModules: [httpModule]
  });
  assert.deepEqual(generated.blockingDiagnostics, []);
  return generated.files.reduce((acc, file) => file.relativePath === 'lingbuilder_runtime.h' || file.relativePath === 'main.cpp' ? acc + file.content + '\n' : acc, '');
}

test('HTTP 客户端模块 2.4.0：清单合法且四条代理命令描述说明纯 WinHTTP 路径 SOCKS5 可用', () => {
  assert.equal(HTTP_CLIENT_MODULE.version, '2.4.0');
  assert.equal(validateModuleManifest(HTTP_CLIENT_MODULE).diagnostics.length, 0);
  assert.equal(HTTP_CLIENT_COMMAND_SPECS.length, 84);
  for (const name of ['HTTP客户端_设置代理', 'HTTP客户端请求_设置代理', 'HTTP客户端_设置代理凭据', 'HTTP客户端请求_设置代理凭据']) {
    const spec = HTTP_CLIENT_COMMAND_SPECS.find(item => item.name === name);
    assert.ok(spec, `缺少命令 ${name}`);
    assert.ok(spec.description.includes('socks5://'), `${name} 描述缺少 socks5:// 说明`);
    assert.ok(spec.description.includes('socks5h://'), `${name} 描述缺少 socks5h:// 说明`);
    assert.ok(spec.description.includes('纯 WinHTTP 路径'), `${name} 描述缺少纯 WinHTTP 路径说明`);
    assert.ok(spec.description.includes('主机名交给代理解析'), `${name} 描述缺少主机名由代理解析说明`);
  }
  const setProxy = HTTP_CLIENT_COMMAND_SPECS.find(item => item.name === 'HTTP客户端_设置代理');
  assert.ok(setProxy?.description.includes('回环目标'), '设置代理描述缺少回环目标直连说明');
  assert.ok(setProxy?.description.includes('绕过列表对 SOCKS5 不生效'), '设置代理描述缺少绕过列表说明');
});

test('生成物包含本地 SOCKS5 中继类的完整关键标记', () => {
  const mainCpp = generateMainCpp();
  assert.ok(mainCpp.includes('#pragma comment(lib, "ws2_32.lib")'), '缺少 ws2_32.lib 链接指令');
  assert.ok(mainCpp.includes('class LingHttpClientSocks5Relay'), '缺少 SOCKS5 中继类');
  assert.ok(mainCpp.includes('static bool IsSocksAddress(const std::wstring& address)'), '缺少 socks 地址识别');
  assert.ok(mainCpp.includes('static bool ParseAddress(const std::wstring& address, LingHttpClientSocks5Relay::Config& config, std::wstring& error)') || mainCpp.includes('ParseAddress(const std::wstring& address'), '缺少 socks 地址解析');
  assert.ok(mainCpp.includes('static bool Start(const Config& config, std::shared_ptr<LingHttpClientSocks5Relay>& relay, std::wstring& error)'), '缺少中继启动入口');
  assert.ok(mainCpp.includes('FailuresAfter(long long sequence)'), '缺少失败游标查询');
  assert.ok(mainCpp.includes('ReportSocksFailureIfMatched'), '缺少请求侧失败匹配');
  assert.ok(mainCpp.includes('EnsureClientSocksRelay'), '缺少中继按配置复用');
  assert.ok(mainCpp.includes('StopClientSocksRelays'), '缺少中继停止时机');
  assert.ok(mainCpp.includes('client->socksRelays'), '缺少客户端中继列表字段');
  assert.ok(mainCpp.includes('L"127.0.0.1:" + std::to_wstring(relay->Port())') || mainCpp.includes('L"127.0.0.1:" + std::to_wstring(socksRelay->Port())'), '缺少中继回环会话地址');
  assert.ok(mainCpp.includes('HTTP/1.1 200 Connection established'), '缺少 CONNECT 隧道应答');
  assert.ok(mainCpp.includes('socks5h://'), '缺少 socks5h:// 语义标记');
  assert.ok(mainCpp.includes('SOCKS5 代理拒绝连接（REP='), '缺少 REP 中文错误');
  assert.ok(mainCpp.includes('SOCKS5 代理认证失败（用户名或密码错误）。'), '缺少认证失败中文错误');
  assert.ok(mainCpp.includes('SOCKS5 代理握手失败：对端应答的是 HTTP 而不是 SOCKS5'), '缺少 HTTP 误配诊断');
  assert.ok(mainCpp.includes('SOCKS5 代理要求用户名密码认证'), '缺少凭据缺失诊断');
  assert.ok(mainCpp.includes('SOCKS5 代理连接超时（'), '缺少代理连接超时诊断');
  assert.ok(mainCpp.includes('；目标 " + failure.target + L"；代理 "'), '缺少失败全文格式');
  assert.ok(mainCpp.includes('Connection: close\\r\\n'), '缺少连接复用兜底的 Connection: close 改写');
});

test('SOCKS5 接入点：客户端级与请求级分支都在，非 SOCKS 分支逐字保留', () => {
  const mainCpp = generateMainCpp();
  // EnsureSession：socks 分支先解析地址，再用 127.0.0.1:端口 开会话；非 socks 的 WinHttpOpen 参数逐字不变。
  assert.ok(mainCpp.includes('const bool clientSocks = client->proxyMode == 2 && LingHttpClientSocks5Relay::IsSocksAddress(client->proxy);'));
  assert.ok(mainCpp.includes("WinHttpOpen(client->userAgent.c_str(), client->proxyMode == 1 ? WINHTTP_ACCESS_TYPE_NO_PROXY : client->proxyMode == 2 ? WINHTTP_ACCESS_TYPE_NAMED_PROXY : WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, client->proxyMode == 2 ? client->proxy.c_str() : WINHTTP_NO_PROXY_NAME, client->proxyMode == 2 ? client->proxyBypass.c_str() : WINHTTP_NO_PROXY_BYPASS, 0)"));
  // Execute：请求级 socks 分支 + 凭据优先级 + 跳过 WinHTTP 代理 Basic 凭据。
  assert.ok(mainCpp.includes('std::shared_ptr<LingHttpClientSocks5Relay> socksRelay;'));
  assert.ok(mainCpp.includes('if (LingHttpClientSocks5Relay::IsSocksAddress(requestProxy))'));
  assert.ok(mainCpp.includes('if (!socksRelay && !proxyUser.empty() && !WinHttpSetCredentials(nativeRequest, WINHTTP_AUTH_TARGET_PROXY'));
  // 失败匹配：发送失败分支与 502 状态分支都走 ReportSocksFailureIfMatched。
  assert.ok(mainCpp.includes('if (ReportSocksFailureIfMatched(request, client, socksRelay, socksCursor, host, parts.nPort)) return;'));
  assert.ok(mainCpp.includes('const long long socksCursor = socksRelay ? socksRelay->LastFailureSequence() : 0;'));
  // 生成的 DSL 调用原样翻译，证明四条命令在窗口工程可用。
  assert.ok(mainCpp.includes('HTTP客户端_设置代理(客户端, 2, L"socks5://127.0.0.1:1080", L"")'));
  assert.ok(mainCpp.includes('HTTP客户端_设置代理凭据(客户端, L"用户", L"密码")'));
  assert.ok(mainCpp.includes('HTTP客户端请求_设置代理(请求, L"socks5h://用户:密码@127.0.0.1:1080")'));
  assert.ok(mainCpp.includes('HTTP客户端请求_设置代理凭据(请求, L"用户", L"密码")'));
});
