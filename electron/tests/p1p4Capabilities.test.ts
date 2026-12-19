import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import { validateModuleManifest } from '../src/services/modules/manifest';
import { MAIL_CLIENT_RUNTIME } from '../src/services/windowDesigner/mailClientRuntime';
import { generateCdpClientRuntime } from '../src/services/windowDesigner/cdpClientRuntime';
import { CAPTCHA_PLATFORM_RUNTIME } from '../src/services/windowDesigner/captchaPlatformRuntime';
import { generateHttpServerRuntime } from '../src/services/windowDesigner/httpServerRuntime';

function moduleOf(id: string) {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  assert.ok(manifest, `缺少内置模块 ${id}`);
  return manifest!;
}

test('IMAP 1.2.0 提供 OAuth2、连接句柄、UID 与错误分类', () => {
  const imap = moduleOf('lingbuilder.net.imap');
  assert.equal(imap.version, '1.2.0');
  assert.deepEqual(validateModuleManifest(imap).diagnostics, []);
  const commands = new Map((imap.bindings?.commands || []).map(command => [command.command, command]));
  for (const name of [
    'IMAP_打开连接', 'IMAP_关闭连接', 'IMAP_连接是否可用', 'IMAP_取UID有效性',
    'IMAP_取邮件UID', 'IMAP_搜索UID', 'IMAP_接收邮件UID', 'IMAP_取错误类别'
  ]) {
    assert.ok(commands.has(name), `缺少命令 ${name}`);
  }
  const connect = commands.get('IMAP_连接')!;
  assert.deepEqual(connect.parameters.map(parameter => parameter.name), ['服务器', '端口', '用户名', '密码', '是否SSL', '认证方式', '访问令牌', '校验证书']);
  const open = commands.get('IMAP_打开连接')!;
  assert.equal(open.returnType, 'longLong');
  // 连接句柄是尾部可选参数，旧调用保持兼容。
  assert.equal(commands.get('IMAP_选择文件夹')!.parameters.at(-1)!.name, '连接');
  assert.equal(commands.get('IMAP_取错误')!.parameters.at(-1)!.name, '连接');
  for (const marker of ['AUTHENTICATE XOAUTH2', 'LB_MailBase64Encode', 'CertVerifyCertificateChainPolicy', 'UID SEARCH', 'LB_ImapClassifyError', 'std::recursive_mutex']) {
    assert.ok(MAIL_CLIENT_RUNTIME.includes(marker), `IMAP 运行时缺少 ${marker}`);
  }
  assert.ok(MAIL_CLIENT_RUNTIME.includes('IMAP_保存附件(int attachmentIndex, const wchar_t* path, long long connection = 0)'));
});

test('CDP 纯协议模式提供白名单、拒绝日志与 Runtime 拦截', () => {
  const cdp = moduleOf('lingbuilder.cdp.client');
  const commands = new Map((cdp.bindings?.commands || []).map(command => [command.command, command]));
  for (const name of ['CDP_设置纯协议模式', 'CDP_是否纯协议模式', 'CDP_纯协议调用', 'CDP_取纯协议拒绝日志', 'CDP_清空纯协议拒绝日志']) {
    assert.ok(commands.has(name), `缺少命令 ${name}`);
  }
  assert.deepEqual(commands.get('CDP_纯协议调用')!.parameters.map(parameter => parameter.name), ['页面', '方法', '参数JSON', '完成处理器']);
  const runtime = generateCdpClientRuntime([{
    manifest: cdp,
    installPath: `builtin://${cdp.id}`,
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  }]);
  for (const marker of [
    'bool PureMethodAllowed', 'RecordPureRejection', 'PendingKind::RawResult',
    'method.rfind(L"Runtime.", 0) == 0', 'Page.addScriptToEvaluateOnNewDocument',
    'Network.setUserAgentOverride', 'if (!connection->pureProtocol) SendCommand(connection, L"Runtime.enable"'
  ]) {
    assert.ok(runtime.includes(marker), `CDP 运行时缺少 ${marker}`);
  }
});

test('打码平台模块覆盖图片、Turnstile、cf_clearance 与 Arkose', () => {
  const captcha = moduleOf('lingbuilder.captcha.platform');
  assert.equal(captcha.version, '1.0.0');
  assert.deepEqual(validateModuleManifest(captcha).diagnostics, []);
  assert.equal(captcha.bindings?.commands?.length, 13);
  for (const name of ['打码_识别图片', '打码_识别图片字节集', '打码_过Turnstile', '打码_过Cloudflare', '打码_过Arkose', '打码_取余额', '打码_取最近费用', '打码_取请求次数', '打码_设置脱敏']) {
    assert.ok(captcha.bindings?.commands?.some(command => command.command === name), `缺少命令 ${name}`);
  }
  for (const marker of ['/in.php', '/res.php', '/createTask', '/getTaskResult', 'AntiTurnstileTask', 'AntiCloudflareTask', 'FunCaptchaTask', '打码_取错误']) {
    assert.ok(CAPTCHA_PLATFORM_RUNTIME.includes(marker), `打码运行时缺少 ${marker}`);
  }
  const doc = path.resolve(process.cwd(), 'docs/modules/captcha-platform/README.md');
  assert.ok(fs.existsSync(doc), '打码平台文档必须随包登记');
});

test('HTTP 服务端安全选项覆盖令牌、CORS、严格 Host 与一次性停服', () => {
  const server = moduleOf('lingbuilder.http.server');
  const commands = new Map((server.bindings?.commands || []).map(command => [command.command, command]));
  for (const name of ['HTTP_设置访问令牌', 'HTTP_设置允许来源', 'HTTP_设置严格Host校验', 'HTTP_设置一次性请求上限', 'HTTP_取安全配置']) {
    assert.ok(commands.has(name), `缺少命令 ${name}`);
  }
  const runtime = generateHttpServerRuntime([{
    manifest: server,
    installPath: `builtin://${server.id}`,
    isBuiltin: true,
    isInstalled: true,
    isEnabledForProject: true,
    diagnostics: []
  }]);
  for (const marker of ['SetAccessToken', 'SetAllowedOrigins', 'SetStrictHost', 'SetAutoStopAfter', 'TokenAccepted', 'HostAccepted', 'MaybeAutoStop', 'SendSecurityError']) {
    assert.ok(runtime.includes(marker), `HTTP 运行时缺少 ${marker}`);
  }
});
