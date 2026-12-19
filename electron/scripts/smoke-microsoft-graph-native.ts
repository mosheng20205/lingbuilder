// 运行：cd electron && npm run smoke:microsoft-graph-native
// 依赖：本机 Visual Studio（MSBuild + x86/x64 构建工具）。
// 本冒烟不联外网：Node 在本机 127.0.0.1 起假 OAuth + Microsoft Graph 服务，验证：
// 1) 过期令牌自动刷新 + 401 重试；2) DPAPI 令牌文件保存/重载/登出删除；
// 3) 文件夹/邮件/搜索/正文/附件读取与保存；4) 普通发信、小附件直传、大附件上传会话、回复/回复全部/转发/标记/移动/删除。
import assert from 'node:assert/strict';
import { execFile, type ExecFileException } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import type { InstalledModule } from '../src/services/modules/types';
import { exportModuleNativeDependencies } from '../src/services/modules/nativeDependencyService';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { LingWindowProject } from '../src/services/windowDesigner/types';
import { exportVisualStudioProject } from '../src/services/windowDesigner/visualStudioProjectExporter';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');
const defaultProjectDir = path.resolve(repoRoot, '.lingbuilder-build', 'microsoft-graph-native-smoke');
const REPORT_FILE_NAME = 'microsoft-graph-native-smoke.txt';
const PLATFORMS = ['Win32', 'x64'] as const;
const EXPECTED_CHECKS = 24;
const SMALL_ATTACHMENT_TEXT = '小附件内容-small';
const LARGE_ATTACHMENT_BYTES = Buffer.alloc(3 * 1024 * 1024 + 12345, 0x41);
const SAVED_ATTACHMENT_TEXT = '附件内容';

interface RecordedRequest {
  method: string;
  pathname: string;
  search: string;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

interface FakeGraphServer {
  port: number;
  requests: RecordedRequest[];
  close: () => Promise<void>;
}

const REFRESH_CHAIN: Record<string, { access: string; refresh: string }> = {
  'refresh-1': { access: 'token-2', refresh: 'refresh-2' },
  'refresh-2': { access: 'token-3', refresh: 'refresh-3' },
  'refresh-3': { access: 'token-4', refresh: 'refresh-4' }
};

async function readRequestBody(request: http.IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

function sendJson(response: http.ServerResponse, status: number, payload: unknown): void {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length });
  response.end(body);
}

function sendEmpty(response: http.ServerResponse, status: number): void {
  response.writeHead(status, { 'content-length': 0 });
  response.end();
}

async function startFakeGraphServer(): Promise<FakeGraphServer> {
  const requests: RecordedRequest[] = [];
  let port = 0;
  const server = http.createServer(async (request, response) => {
    try {
      const body = await readRequestBody(request);
      const url = new URL(request.url || '/', 'http://127.0.0.1');
      requests.push({ method: request.method || '', pathname: url.pathname, search: url.search, headers: request.headers, body });
      const pathname = url.pathname;
      const method = request.method || '';
      const bearer = String(request.headers.authorization || '').startsWith('Bearer ')
        ? String(request.headers.authorization).slice(7)
        : '';
      const acceptGraphToken = () => bearer === 'token-3' || bearer === 'token-4';

      if (pathname === '/auth/common/oauth2/v2.0/token' && method === 'POST') {
        const form = new URLSearchParams(body.toString('utf8'));
        if (form.get('grant_type') === 'refresh_token') {
          const next = REFRESH_CHAIN[form.get('refresh_token') || ''];
          if (!next) {
            sendJson(response, 400, { error: 'invalid_grant', error_description: `unknown refresh token: ${form.get('refresh_token')}` });
            return;
          }
          sendJson(response, 200, {
            access_token: next.access, refresh_token: next.refresh, expires_in: 3600,
            token_type: 'Bearer', scope: 'offline_access User.Read Mail.ReadWrite Mail.Send'
          });
          return;
        }
        sendJson(response, 400, { error: 'unsupported_grant_type', error_description: '本冒烟只测试 Refresh Token 交换。' });
        return;
      }

      if (pathname === '/upload/session-1' && method === 'PUT') {
        const range = String(request.headers['content-range'] || '');
        const match = /^bytes (\d+)-(\d+)\/(\d+)$/u.exec(range);
        const total = match ? Number(match[3]) : 0;
        const end = match ? Number(match[2]) : -1;
        if (end + 1 >= total) sendJson(response, 201, { id: 'large-attachment-1' });
        else sendEmpty(response, 202);
        return;
      }

      if (pathname.startsWith('/v1.0/')) {
        if (pathname === '/v1.0/me' && method === 'GET') {
          if (bearer === 'token-2') {
            sendJson(response, 401, { error: { code: 'InvalidAuthenticationToken', message: 'Access token has expired or is not yet valid.' } });
            return;
          }
          if (!acceptGraphToken()) {
            sendJson(response, 401, { error: { code: 'InvalidAuthenticationToken', message: `unexpected bearer: ${bearer}` } });
            return;
          }
          sendJson(response, 200, { id: 'user-1', displayName: '测试用户', userPrincipalName: 'test@example.com', mail: 'test@example.com' });
          return;
        }
        if (!acceptGraphToken()) {
          sendJson(response, 401, { error: { code: 'InvalidAuthenticationToken', message: `unexpected bearer: ${bearer}` } });
          return;
        }
        if (pathname === '/v1.0/me/mailFolders' && method === 'GET') {
          sendJson(response, 200, { value: [{ id: 'inbox', displayName: 'Inbox', parentFolderId: null, totalItemCount: 2, unreadItemCount: 1 }] });
          return;
        }
        if (pathname === '/v1.0/me/mailFolders/inbox/messages' && method === 'GET') {
          sendJson(response, 200, { value: [{ id: 'msg-1', subject: '测试邮件', isRead: false, hasAttachments: true, bodyPreview: '摘要' }], '@odata.nextLink': null });
          return;
        }
        if (pathname === '/v1.0/me/messages' && method === 'GET') {
          assert.ok(url.searchParams.get('$search')?.includes('周报'), `搜索结果应按关键词检索：${url.search}`);
          sendJson(response, 200, { value: [{ id: 'msg-1', subject: '周报：测试邮件', isRead: false, hasAttachments: true }] });
          return;
        }
        if (pathname === '/v1.0/me/messages' && method === 'POST') {
          sendJson(response, 201, { id: 'draft-1' });
          return;
        }
        if (pathname === '/v1.0/me/messages/draft-1/attachments/createUploadSession' && method === 'POST') {
          sendJson(response, 200, { uploadUrl: `http://127.0.0.1:${port}/upload/session-1`, expirationDateTime: '2099-01-01T00:00:00Z' });
          return;
        }
        if (pathname === '/v1.0/me/messages/draft-1/attachments' && method === 'POST') {
          sendJson(response, 201, { id: 'small-attachment-1' });
          return;
        }
        if (pathname === '/v1.0/me/messages/draft-1/send' && method === 'POST') {
          sendEmpty(response, 202);
          return;
        }
        if (pathname === '/v1.0/me/messages/draft-1' && method === 'DELETE') {
          sendEmpty(response, 204);
          return;
        }
        if (pathname === '/v1.0/me/messages/msg-1' && method === 'GET') {
          if (url.searchParams.get('$select') === 'body') {
            const prefer = String(request.headers.prefer || '');
            const content = prefer.includes('html') ? '<p>网页正文</p>' : '纯文本正文\n第二行';
            sendJson(response, 200, { body: { contentType: prefer.includes('html') ? 'html' : 'text', content } });
            return;
          }
          sendJson(response, 200, {
            id: 'msg-1', subject: '测试邮件', isRead: false, hasAttachments: true,
            body: { contentType: 'html', content: '<p>测试邮件</p>' },
            webLink: 'https://outlook.office.com/mail/msg-1'
          });
          return;
        }
        if (pathname === '/v1.0/me/messages/msg-1/attachments' && method === 'GET') {
          sendJson(response, 200, { value: [{ id: 'att-1', name: '附件.txt', contentType: 'text/plain', size: Buffer.byteLength(SAVED_ATTACHMENT_TEXT), isInline: false }] });
          return;
        }
        if (pathname === '/v1.0/me/messages/msg-1/attachments/att-1' && method === 'GET') {
          sendJson(response, 200, {
            '@odata.type': '#microsoft.graph.fileAttachment', id: 'att-1', name: '附件.txt', contentType: 'text/plain',
            contentBytes: Buffer.from(SAVED_ATTACHMENT_TEXT, 'utf8').toString('base64')
          });
          return;
        }
        if (pathname === '/v1.0/me/sendMail' && method === 'POST') {
          sendEmpty(response, 202);
          return;
        }
        if (pathname === '/v1.0/me/messages/msg-1/reply' && method === 'POST') {
          sendEmpty(response, 202);
          return;
        }
        if (pathname === '/v1.0/me/messages/msg-1/replyAll' && method === 'POST') {
          sendEmpty(response, 202);
          return;
        }
        if (pathname === '/v1.0/me/messages/msg-1/forward' && method === 'POST') {
          sendEmpty(response, 202);
          return;
        }
        if (pathname === '/v1.0/me/messages/msg-1/move' && method === 'POST') {
          sendJson(response, 201, { id: 'msg-1-moved' });
          return;
        }
        if (pathname === '/v1.0/me/messages/msg-1' && method === 'PATCH') {
          sendJson(response, 200, { id: 'msg-1', isRead: true });
          return;
        }
        if (pathname === '/v1.0/me/messages/msg-1' && method === 'DELETE') {
          sendEmpty(response, 204);
          return;
        }
      }
      sendJson(response, 404, { error: { code: 'NotFound', message: `未模拟的路由：${method} ${pathname}` } });
    } catch (error) {
      sendJson(response, 500, { error: { code: 'SmokeServerError', message: error instanceof Error ? error.message : String(error) } });
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  port = typeof address === 'object' && address ? address.port : 0;
  if (!port) throw new Error('假 Graph 服务没有取得监听端口。');
  return {
    port,
    requests,
    close: () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  };
}
interface ProcessResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  error?: ExecFileException;
}

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const GBK_DECODER = (() => { try { return new TextDecoder('gbk'); } catch { return new TextDecoder('utf-8'); } })();

function decodeOutput(chunk: string | Buffer): string {
  if (typeof chunk === 'string') return chunk;
  try { return UTF8_DECODER.decode(chunk); } catch { return GBK_DECODER.decode(chunk); }
}

function runProcess(command: string, args: string[], options: { cwd: string; timeout: number; env?: NodeJS.ProcessEnv }): Promise<ProcessResult> {
  return new Promise(resolve => {
    execFile(command, args, { cwd: options.cwd, env: options.env, windowsHide: true, timeout: options.timeout, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      const result: ProcessResult = { exitCode: null, stdout: decodeOutput(stdout), stderr: decodeOutput(stderr), error: error || undefined };
      if (!error) result.exitCode = 0;
      else if (typeof error.code === 'number') result.exitCode = error.code;
      resolve(result);
    });
  });
}

async function findMsBuild(): Promise<string> {
  const vswhere = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  const lookup = await runProcess(vswhere, ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'], { cwd: repoRoot, timeout: 60 * 1000 });
  if (lookup.exitCode !== 0 || !lookup.stdout.trim()) throw new Error(`找不到 Visual Studio C++ 构建工具（vswhere 退出码 ${lookup.exitCode}）：\n${lookup.stdout}\n${lookup.stderr}`);
  return path.join(lookup.stdout.trim(), 'MSBuild', 'Current', 'Bin', 'MSBuild.exe');
}

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

function cppWide(value: string): string {
  return `L${JSON.stringify(value)}`;
}

function buildSource(options: { tokenFile: string; savePath: string; smallAttachment: string; largeAttachment: string; reportPath: string }): string {
  const lines = [
    '包 微软邮箱Graph冒烟',
    '',
    '类 程序',
    '公开',
    '  整数型 启动()',
    '    局部 文本型 附件路径[]',
    '    @ int lbGraphChecks = 0; std::vector<std::string> lbGraphFailures;',
    '    @ auto lbGraphCheck = [&](bool ok, const char* name) { ++lbGraphChecks; if (!ok) lbGraphFailures.push_back(name); };',
    '    @ LB_GraphRuntime::ClearError();',
    '    @ auto& lbGraphSession = LB_GraphRuntime::State();',
    `    @ lbGraphSession.tokenFile = ${cppWide(options.tokenFile)};`,
    '    @ lbGraphSession.clientId = L"client-1";',
    '    @ lbGraphSession.tenant = L"common";',
    '    @ lbGraphSession.scope = L"offline_access User.Read Mail.ReadWrite Mail.Send";',
    '    @ lbGraphSession.accessToken = L"old-token";',
    '    @ lbGraphSession.refreshToken = L"refresh-1";',
    '    @ lbGraphSession.expiresAt = 0; lbGraphSession.loaded = true;',
    '    @ const wchar_t* lbGraphUser = Graph_取当前用户();',
    '    @ lbGraphCheck(lbGraphUser && std::wstring(lbGraphUser).find(L"测试用户") != std::wstring::npos, "user-json");',
    '    @ lbGraphCheck(std::wstring(Graph_取错误()).empty(), "user-no-error");',
    `    @ lbGraphCheck(Graph_设置令牌文件(${cppWide(options.tokenFile)}), "set-token-file");`,
    '    @ lbGraphCheck(Graph_是否已登录(), "logged-in-after-load");',
    '    @ lbGraphCheck(Graph_刷新令牌(), "refresh-token");',
    '    @ const wchar_t* lbGraphFolders = Graph_列出文件夹();',
    '    @ lbGraphCheck(lbGraphFolders && std::wstring(lbGraphFolders).find(L"Inbox") != std::wstring::npos, "folders-json");',
    '    @ const wchar_t* lbGraphMessages = Graph_列出邮件(L"inbox", 5, 0);',
    '    @ lbGraphCheck(lbGraphMessages && std::wstring(lbGraphMessages).find(L"msg-1") != std::wstring::npos, "list-messages");',
    '    @ const wchar_t* lbGraphSearch = Graph_搜索邮件(L"周报", 3);',
    '    @ lbGraphCheck(lbGraphSearch && std::wstring(lbGraphSearch).find(L"msg-1") != std::wstring::npos, "search-messages");',
    '    @ const wchar_t* lbGraphDetail = Graph_取邮件(L"msg-1");',
    '    @ lbGraphCheck(lbGraphDetail && std::wstring(lbGraphDetail).find(L"测试邮件") != std::wstring::npos, "get-message");',
    '    @ const wchar_t* lbGraphText = Graph_取邮件正文(L"msg-1", false);',
    '    @ lbGraphCheck(lbGraphText && std::wstring(lbGraphText).find(L"纯文本正文\\n第二行") != std::wstring::npos, "body-text");',
    '    @ const wchar_t* lbGraphHtml = Graph_取邮件正文(L"msg-1", true);',
    '    @ lbGraphCheck(lbGraphHtml && std::wstring(lbGraphHtml).find(L"<p>网页正文</p>") != std::wstring::npos, "body-html");',
    '    @ const wchar_t* lbGraphAttachments = Graph_列出附件(L"msg-1");',
    '    @ lbGraphCheck(lbGraphAttachments && std::wstring(lbGraphAttachments).find(L"att-1") != std::wstring::npos, "list-attachments");',
    `    @ lbGraphCheck(Graph_保存附件(L"msg-1", L"att-1", ${cppWide(options.savePath)}), "save-attachment");`,
    '    @ lbGraphCheck(Graph_发送邮件(L"张三 <a@example.com>; b@example.com", L"cc@example.com", L"主题", L"正文", false), "send-mail");',
    `    @ 附件路径 = std::vector<std::wstring>{ ${cppWide(options.smallAttachment)}, ${cppWide(options.largeAttachment)} };`,
    '    @ lbGraphCheck(Graph_发送附件邮件(L"a@example.com", L"", L"附件测试", L"请查收", true, 附件路径), "send-attachments");',
    '    @ lbGraphCheck(Graph_回复邮件(L"msg-1", L"第一行\\n第二行", false, false), "reply");',
    '    @ lbGraphCheck(Graph_回复邮件(L"msg-1", L"<b>全部回复</b>", true, true), "reply-all");',
    '    @ lbGraphCheck(Graph_转发邮件(L"msg-1", L"f@example.com", L"转发说明", false), "forward");',
    '    @ lbGraphCheck(Graph_标记已读(L"msg-1", true), "mark-read");',
    '    @ lbGraphCheck(Graph_移动邮件(L"msg-1", L"archive"), "move");',
    '    @ lbGraphCheck(Graph_删除邮件(L"msg-1"), "delete");',
    '    @ lbGraphCheck(Graph_登出(), "logout");',
    '    @ lbGraphCheck(!Graph_是否已登录(), "not-logged-in-after-logout");',
    `    @ lbGraphCheck(GetFileAttributesW(${cppWide(options.tokenFile)}) == INVALID_FILE_ATTRIBUTES, "token-file-removed");`,
    `    @ std::ofstream lbGraphReport(${cppWide(options.reportPath)}, std::ios::binary | std::ios::trunc);`,
    '    @ lbGraphReport << "checks=" << lbGraphChecks << "\\n" << (lbGraphFailures.empty() ? "OK" : "FAIL") << "\\n";',
    '    @ for (const auto& failure : lbGraphFailures) lbGraphReport << failure << "\\n";',
    '    @ lbGraphReport.close();',
    '    @ if (!lbGraphFailures.empty()) return 1;',
    '    返回 (0)',
    '  结束',
    '结束类'
  ];
  return lines.join('\r\n');
}

function parseJsonBody(request: RecordedRequest): any {
  return JSON.parse(request.body.toString('utf8'));
}

function verifyServerRequests(requests: RecordedRequest[], expectedRuns: number): void {
  const tokenRequests = requests.filter(item => item.pathname === '/auth/common/oauth2/v2.0/token');
  const userIdRequests = requests.filter(item => item.pathname === '/v1.0/me');
  const sendMailRequests = requests.filter(item => item.pathname === '/v1.0/me/sendMail');
  const smallAttachmentRequests = requests.filter(item => item.pathname === '/v1.0/me/messages/draft-1/attachments');
  const uploadSessionRequests = requests.filter(item => item.pathname === '/v1.0/me/messages/draft-1/attachments/createUploadSession');
  const uploadChunkRequests = requests.filter(item => item.pathname === '/upload/session-1');
  const draftSendRequests = requests.filter(item => item.pathname === '/v1.0/me/messages/draft-1/send');
  const replyRequests = requests.filter(item => item.pathname === '/v1.0/me/messages/msg-1/reply');
  const replyAllRequests = requests.filter(item => item.pathname === '/v1.0/me/messages/msg-1/replyAll');
  const forwardRequests = requests.filter(item => item.pathname === '/v1.0/me/messages/msg-1/forward');
  const patchRequests = requests.filter(item => item.pathname === '/v1.0/me/messages/msg-1' && item.method === 'PATCH');
  const moveRequests = requests.filter(item => item.pathname === '/v1.0/me/messages/msg-1/move');
  const deleteRequests = requests.filter(item => item.pathname === '/v1.0/me/messages/msg-1' && item.method === 'DELETE');

  assert.equal(tokenRequests.length, expectedRuns * 3, '每次运行应完成过期自动刷新、401 重试刷新与显式刷新共 3 次令牌交换');
  assert.equal(userIdRequests.length, expectedRuns * 2, '每次运行应出现 token-2 的 401 与 token-3 的重试成功两次 /me 请求');
  assert.equal(sendMailRequests.length, expectedRuns, '每次运行应调用一次 sendMail');
  assert.equal(smallAttachmentRequests.length, expectedRuns, '每次运行应直传一个小附件');
  assert.equal(uploadSessionRequests.length, expectedRuns, '每次运行应为大附件创建一次上传会话');
  assert.equal(uploadChunkRequests.length, expectedRuns, '每次运行的大附件 10 MiB 分块应在一个 PUT 内完成');
  assert.equal(draftSendRequests.length, expectedRuns, '每次运行上传附件后应发送草稿');
  assert.equal(replyRequests.length, expectedRuns, '每次运行应调用一次 reply');
  assert.equal(replyAllRequests.length, expectedRuns, '每次运行应调用一次 replyAll');
  assert.equal(forwardRequests.length, expectedRuns, '每次运行应调用一次 forward');
  assert.equal(patchRequests.length, expectedRuns, '每次运行应标记一次已读');
  assert.equal(moveRequests.length, expectedRuns, '每次运行应移动一次邮件');
  assert.equal(deleteRequests.length, expectedRuns, '每次运行应删除一次邮件');

  for (const request of requests.filter(item => item.pathname.startsWith('/v1.0/'))) {
    const bearer = String(request.headers.authorization || '');
    if (request.pathname === '/v1.0/me' && bearer === 'Bearer token-2') continue;
    assert.ok(bearer === 'Bearer token-3' || bearer === 'Bearer token-4', `Graph 请求未携带预期令牌：${request.method} ${request.pathname} -> ${bearer}`);
  }
  const userIdTokens = userIdRequests.map(item => String(item.headers.authorization || ''));
  assert.equal(userIdTokens.filter(value => value === 'Bearer token-2').length, expectedRuns, '应验证过期 token-2 触发 401');
  assert.equal(userIdTokens.filter(value => value === 'Bearer token-3').length, expectedRuns, '应验证 401 后自动以 token-3 重试成功');

  const sent = parseJsonBody(sendMailRequests[0]);
  assert.equal(sent.saveToSentItems, true);
  assert.equal(sent.message.subject, '主题');
  assert.equal(sent.message.body.contentType, 'Text');
  assert.equal(sent.message.toRecipients[0].emailAddress.name, '张三');
  assert.equal(sent.message.toRecipients[0].emailAddress.address, 'a@example.com');
  assert.equal(sent.message.toRecipients[1].emailAddress.address, 'b@example.com');
  assert.equal(sent.message.ccRecipients[0].emailAddress.address, 'cc@example.com');

  const smallAttachment = parseJsonBody(smallAttachmentRequests[0]);
  assert.equal(smallAttachment['@odata.type'], '#microsoft.graph.fileAttachment');
  assert.match(smallAttachment.name, /small\.txt$/u);
  assert.equal(Buffer.from(smallAttachment.contentBytes, 'base64').toString('utf8'), SMALL_ATTACHMENT_TEXT);

  const uploadSession = parseJsonBody(uploadSessionRequests[0]);
  assert.equal(uploadSession.AttachmentItem.attachmentType, 'file');
  assert.match(uploadSession.AttachmentItem.name, /large\.bin$/u);
  assert.equal(uploadSession.AttachmentItem.size, LARGE_ATTACHMENT_BYTES.length);
  for (const request of uploadChunkRequests) {
    assert.equal(request.body.length, LARGE_ATTACHMENT_BYTES.length, '大附件上传字节长度应与源文件一致');
    assert.equal(request.body.equals(LARGE_ATTACHMENT_BYTES), true, '大附件上传字节应与源文件完全一致');
  }
  const range = String(uploadChunkRequests[0].headers['content-range'] || '');
  assert.equal(range, `bytes 0-${LARGE_ATTACHMENT_BYTES.length - 1}/${LARGE_ATTACHMENT_BYTES.length}`);

  const reply = parseJsonBody(replyRequests[0]);
  assert.ok(reply.comment.includes('第一行<br>第二行'), `纯文本回复应转换为换行 HTML：${reply.comment}`);
  const replyAll = parseJsonBody(replyAllRequests[0]);
  assert.equal(replyAll.comment, '<b>全部回复</b>');
  const forward = parseJsonBody(forwardRequests[0]);
  assert.equal(forward.comment, '转发说明');
  assert.equal(forward.toRecipients[0].emailAddress.address, 'f@example.com');
  assert.deepEqual(parseJsonBody(patchRequests[0]), { isRead: true });
  assert.deepEqual(parseJsonBody(moveRequests[0]), { destinationId: 'archive' });
}

async function main(): Promise<void> {
  const projectDir = defaultProjectDir;
  await fs.rm(projectDir, { recursive: true, force: true });
  await fs.mkdir(projectDir, { recursive: true });
  const tokenFile = path.join(projectDir, 'graph-token.bin');
  const savePath = path.join(projectDir, 'saved-attachment.txt');
  const smallAttachment = path.join(projectDir, 'small.txt');
  const largeAttachment = path.join(projectDir, 'large.bin');
  const reportPath = path.join(projectDir, REPORT_FILE_NAME);
  await fs.writeFile(smallAttachment, SMALL_ATTACHMENT_TEXT, 'utf8');
  await fs.writeFile(largeAttachment, LARGE_ATTACHMENT_BYTES);

  const project: LingWindowProject = {
    schemaVersion: 2,
    id: 'microsoft-graph-native-smoke',
    name: 'Microsoft Graph 邮箱模块原生冒烟',
    resources: [],
    windows: [{
      id: 'main-window', fileName: 'MainWindow.xml', className: '程序', title: 'Microsoft Graph 邮箱模块原生冒烟',
      width: 640, height: 420, background: '#1e1e1e', description: '控制台模板宿主窗口（不创建）', designerBackend: 'win32', controls: []
    }]
  };
  const enabledModules = [builtin('lingbuilder.net.microsoft-graph')];
  const source = buildSource({ tokenFile, savePath, smallAttachment, largeAttachment, reportPath });
  const generated = generateLingCppNativeWin32Project(project, {
    activeWindowId: 'main-window',
    lingCppSourceCode: source,
    lingCppSourceFilePath: 'MainWindow.lcpp',
    outputKind: 'console-application',
    enabledModules
  });
  if (generated.blockingDiagnostics.length) throw new Error(`Microsoft Graph 冒烟源码生成被阻断：\n${generated.blockingDiagnostics.join('\n')}`);
  for (const file of generated.files) {
    const target = path.resolve(projectDir, file.relativePath);
    if (!target.startsWith(`${projectDir}${path.sep}`)) throw new Error(`生成文件越界：${file.relativePath}`);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, file.content, 'utf8');
  }
  const dependencyDiagnostics = await exportModuleNativeDependencies(enabledModules, projectDir);
  if (dependencyDiagnostics.length) throw new Error(dependencyDiagnostics.join('\n'));
  await fs.mkdir(path.join(projectDir, 'resources'), { recursive: true });
  await fs.copyFile(path.join(repoRoot, 'image', 'lingbuilder-ide-icon-v1.ico'), path.join(projectDir, 'resources', 'lingbuilder-app.ico'));
  const exported = await exportVisualStudioProject({ projectDir, projectId: project.id, generatedFiles: generated.files, enabledModules, projectKind: 'console-application' });
  const msbuild = await findMsBuild();

  const server = await startFakeGraphServer();
  try {
    for (const platform of PLATFORMS) {
      const build = await runProcess(msbuild, [exported.solutionPath, '/m', '/t:Build', '/p:Configuration=Release', `/p:Platform=${platform}`, '/v:minimal'], { cwd: projectDir, timeout: 10 * 60 * 1000 });
      if (build.exitCode !== 0) throw new Error(`MSBuild ${platform} 编译失败（退出码 ${build.exitCode}）：\n${build.stdout}\n${build.stderr}`);
      console.log(`[${platform}] 编译成功。`);
    }
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      LINGBUILDER_GRAPH_AUTH_BASE: `http://127.0.0.1:${server.port}/auth`,
      LINGBUILDER_GRAPH_API_BASE: `http://127.0.0.1:${server.port}/v1.0`
    };
    const reports: Record<string, string> = {};
    for (const platform of PLATFORMS) {
      const executable = path.join(projectDir, platform, 'Release', 'bin', `${exported.projectName}.exe`);
      const run = await runProcess(executable, [], { cwd: path.dirname(executable), timeout: 3 * 60 * 1000, env });
      const report = await fs.readFile(reportPath, 'utf8').catch(() => '');
      const reportLines = report.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
      const executedChecks = Number(/checks=(\d+)/u.exec(reportLines[0] || '')?.[1]);
      if (run.exitCode === null) throw new Error(`${platform} exe 未能正常结束：${run.error?.message || '未知错误'}`);
      if (run.exitCode !== 0) throw new Error(`${platform} exe 退出码 ${run.exitCode}，Microsoft Graph 验证失败：\n${report || run.stdout || run.stderr}`);
      if (reportLines[1] !== 'OK') throw new Error(`${platform} exe 报告异常：\n${report}`);
      if (!Number.isInteger(executedChecks) || executedChecks !== EXPECTED_CHECKS) throw new Error(`${platform} 执行断言数 ${executedChecks} 与预期 ${EXPECTED_CHECKS} 不一致。\n${report}`);
      assert.equal(await fs.readFile(savePath, 'utf8'), SAVED_ATTACHMENT_TEXT, '保存附件内容应与服务端 contentBytes 一致');
      assert.equal(await fs.access(tokenFile).then(() => true).catch(() => false), false, '登出后令牌文件必须删除');
      reports[platform] = reportLines.join(' / ');
    }
    verifyServerRequests(server.requests, PLATFORMS.length);
    console.log(JSON.stringify({ ok: true, projectDir, port: server.port, platforms: [...PLATFORMS], checks: EXPECTED_CHECKS, reports }, null, 2));
  } finally {
    await server.close();
  }
}

main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
