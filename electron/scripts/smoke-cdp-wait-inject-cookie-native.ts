// CDP 等待类命令 / 导航前注入 / Cookie 完整属性的原生冒烟：
// 本地 HTTP 服务提供三个测试页 → 生成 Win32 工程 → MSBuild 编译 x64 → 运行 exe，
// exe 用 CDP_启动浏览器 拉起无头 Edge 走完整事件链，失败即以不同退出码退出并写调试文件；
// Node 侧再对 exe 落盘的 Cookie JSON 与完成摘要做结构化断言。
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import { exportModuleNativeDependencies } from '../src/services/modules/nativeDependencyService';
import type { InstalledModule } from '../src/services/modules/types';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { LingWindowProject } from '../src/services/windowDesigner/types';
import { exportVisualStudioProject } from '../src/services/windowDesigner/visualStudioProjectExporter';

const execFileAsync = promisify(execFile);
const projectDir = path.join(os.tmpdir(), 'lingbuilder-cdp-wait-inject-cookie-smoke');

// 页面 A：900 毫秒后追加 #late 并解除 #btn 的 disabled；页面 B/C 的内联脚本在文档开头读取注入脚本留下的标记。
const PAGE_A = "<!doctype html><html><head><title>WAIT-A</title></head><body><div id=a>A</div><input id=btn disabled><script>setTimeout(function(){var d=document.createElement('div');d.id='late';document.body.appendChild(d);document.getElementById('btn').disabled=false;},900);</script></body></html>";
const PAGE_B = "<!doctype html><html><head><script>window.__seen=typeof window.__lbMarker==='string'?window.__lbMarker:'none';</script></head><body>inj</body></html>";
const PAGE_C = "<!doctype html><html><head><script>window.__seenC=window.__lbAsync||'none';</script></head><body>inj2</body></html>";
// 第二个页面必须用真实网址：CDP_新建页面 内部先建 about:blank 再导航到目标，目标也是 about:blank 时是同文档空导航、不触发 load。
const PAGE_BLANK = '<!doctype html><html><head><title>BLANK</title></head><body>blank</body></html>';

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

interface SmokeContext {
  pageA: string;
  pageB: string;
  pageC: string;
  pageBlank: string;
  debugFile: string;
  cookieRootFile: string;
  cookieBothFile: string;
  summaryFile: string;
  tomorrowUnix: number;
  isoExpiresUnix: number;
  batchJson: string;
  batchSummary: string;
  singleJson: string;
  singleSummary: string;
  noUrlJson: string;
  noUrlSummary: string;
}

const eventType = 'std::wstring(CDP_取当前事件类型())';
const eventText = 'std::wstring(CDP_取当前事件文本())';
const eventError = 'std::wstring(CDP_取当前错误())';
const startsWith = (value: string, prefix: string) => `${value}.rfind(L"${prefix}", 0) == 0`;
const toLiteralPath = (value: string) => value.replace(/\\/gu, '\\\\');

// 断言失败即写调试文件（事件类型/文本/错误/最后错误）并以指定退出码退出；
// ExitProcess 不走 C++ 析构，退出前必须显式回收 CDP_启动浏览器 拉起的无头浏览器，否则留下孤儿进程。
function fail(context: SmokeContext, code: number, stage: string): string {
  return `{ std::wstring t(CDP_取当前事件类型()), x(CDP_取当前事件文本()), e(CDP_取当前错误()); FILE* f = nullptr; if (_wfopen_s(&f, L"${toLiteralPath(context.debugFile)}", L"a, ccs=UTF-8") == 0 && f) { fwprintf(f, L"FAIL stage=${stage} code=${code} type=[%s] text=[%s] err=[%s] last=[%s]\\n", t.c_str(), x.c_str(), e.c_str(), CDP_取最后错误()); fclose(f); } CDP_停止全部浏览器(); ExitProcess(${code}); }`;
}

function expect(context: SmokeContext, code: number, stage: string, condition: string): string {
  return `        @ if (!(${condition})) ${fail(context, code, stage)}`;
}

function createSource(context: SmokeContext): string {
  const page = 'CDP_取当前页面()';
  const connection = 'CDP_取当前连接()';
  const summaryLiteral = toLiteralPath(context.summaryFile);
  const summaryLine = (index: number) => `        @ { FILE* f = nullptr; if (_wfopen_s(&f, L"${summaryLiteral}", L"a, ccs=UTF-8") == 0 && f) { fwprintf(f, L"${index}|%s|%s|%s\\n", CDP_取当前事件类型(), CDP_取当前事件文本(), CDP_取当前错误()); fclose(f); } }`;
  const writeEventText = (file: string) => `        @ { FILE* f = nullptr; if (_wfopen_s(&f, L"${toLiteralPath(file)}", L"w, ccs=UTF-8") == 0 && f) { fwprintf(f, L"%s", CDP_取当前事件文本()); fclose(f); } }`;
  const evaluate = (script: string, handler: string) => `        CDP_执行脚本(${page}, "${script}", &${handler})`;
  const literal = (value: string) => value.replace(/"/gu, '\\"');
  return [
    '类 MainWindow',
    '    事件 _MainWindow_创建完毕()',
    '        局部 CDP连接 浏览器 = CDP_启动浏览器("", &连接就绪)',
    `        @ if (浏览器 == 0) ${fail(context, 60, 'launch')}`,
    '    结束',
    '    事件 连接就绪()',
    expect(context, 61, 'ready', `${eventType} == L"已就绪"`),
    `        CDP_新建页面(${connection}, "${context.pageA}", &页面就绪)`,
    '    结束',
    // ===== 等待选择器：超时路径（契约文案）=====
    '    事件 页面就绪()',
    expect(context, 62, 'page-ready', `${eventType} == L"页面就绪"`),
    `        CDP_等待选择器(${page}, "#never", 2, &等待超时)`,
    '    结束',
    '    事件 等待超时()',
    expect(context, 63, 'wait-selector-timeout', `${eventType} == L"命令失败" && ${startsWith(eventText, '等待选择器超时：#never')} && ${startsWith(eventError, '等待选择器超时：#never')}`),
    evaluate("setTimeout(function(){var d=document.createElement('div');d.id='late2';document.body.appendChild(d);},700); 'ok'", '延迟A完成'),
    '    结束',
    '    事件 延迟A完成()',
    expect(context, 64, 'late2-timer', `${eventType} == L"命令完成" && ${eventText} == L"ok"`),
    `        CDP_等待选择器(${page}, "#late2", 10, &选择器等到)`,
    '    结束',
    // ===== 等待选择器：元素延后出现 → 命中，事件文本为数量 =====
    '    事件 选择器等到()',
    expect(context, 70, 'wait-selector-hit', `${eventType} == L"命令完成" && ${eventText} == L"1"`),
    evaluate("setTimeout(function(){window.__ready2=true;},600); 'ok'", '延迟B完成'),
    '    结束',
    '    事件 延迟B完成()',
    expect(context, 65, 'ready2-timer', `${eventType} == L"命令完成" && ${eventText} == L"ok"`),
    `        CDP_等待脚本为真(${page}, "window.__ready2 === true", 10, &脚本为真)`,
    '    结束',
    // ===== 等待脚本为真：命中，事件文本为返回值文本 =====
    '    事件 脚本为真()',
    expect(context, 71, 'wait-script-hit', `${eventType} == L"命令完成" && ${eventText} == L"真"`),
    evaluate("var b=document.getElementById('btn'); b.disabled=true; setTimeout(function(){document.getElementById('btn').disabled=false;},600); 'ok'", '延迟C完成'),
    '    结束',
    '    事件 延迟C完成()',
    expect(context, 66, 'btn-timer', `${eventType} == L"命令完成" && ${eventText} == L"ok"`),
    `        CDP_等待元素可用(CDP_查询元素(${page}, "#btn"), 10, &元素可用)`,
    '    结束',
    // ===== 等待元素可用：disabled 解除后命中，事件文本为选择器 =====
    '    事件 元素可用()',
    expect(context, 72, 'wait-element-hit', `${eventType} == L"命令完成" && ${eventText} == L"#btn"`),
    evaluate("document.getElementById('btn').style.display='none'; setTimeout(function(){document.getElementById('btn').style.display='';},600); 'ok'", '延迟D完成'),
    '    结束',
    '    事件 延迟D完成()',
    expect(context, 67, 'btn-hidden-timer', `${eventType} == L"命令完成" && ${eventText} == L"ok"`),
    `        CDP_等待元素可用(CDP_查询元素(${page}, "#btn"), 10, &元素重新可用)`,
    '    结束',
    '    事件 元素重新可用()',
    expect(context, 73, 'wait-element-visible-hit', `${eventType} == L"命令完成" && ${eventText} == L"#btn"`),
    `        CDP_等待脚本为真(${page}, "false", 1, &脚本超时)`,
    '    结束',
    // ===== 等待脚本为真：恒假超时、脚本抛异常被容忍到超时 =====
    '    事件 脚本超时()',
    expect(context, 74, 'wait-script-timeout', `${eventType} == L"命令失败" && ${startsWith(eventText, '等待脚本为真超时：脚本在规定时间内没有返回真值')}`),
    `        CDP_等待脚本为真(${page}, "window.__neverDefined.x", 1, &脚本异常超时)`,
    '    结束',
    '    事件 脚本异常超时()',
    expect(context, 75, 'wait-script-exception-timeout', `${eventType} == L"命令失败" && ${eventText}.find(L"最后一次执行异常") != std::wstring::npos`),
    `        CDP_等待脚本为真(${page}, "window.__sd === true", 5, &同文档后为真)`,
    evaluate("setTimeout(function(){location.hash='sd1';},100); setTimeout(function(){window.__sd=true;},700); 'ok'", '同文档登记'),
    '    结束',
    '    事件 同文档登记()',
    expect(context, 76, 'same-doc-timer', `${eventType} == L"命令完成" && ${eventText} == L"ok"`),
    '    结束',
    // ===== 同文档导航（改 hash）不打断等待 =====
    '    事件 同文档后为真()',
    expect(context, 87, 'same-doc-survives', `${eventType} == L"命令完成" && ${eventText} == L"真"`),
    evaluate('location.hash', '同文档核对'),
    '    结束',
    '    事件 同文档核对()',
    expect(context, 88, 'same-doc-hash', `${eventType} == L"命令完成" && ${eventText} == L"#sd1"`),
    `        CDP_等待选择器(${page}, "#nope", 10, &被脚本导航打断)`,
    evaluate("setTimeout(function(){location.href='/b';},200); 'ok'", '跨文档登记'),
    '    结束',
    '    事件 跨文档登记()',
    expect(context, 89, 'cross-doc-timer', `${eventType} == L"命令完成" && ${eventText} == L"ok"`),
    '    结束',
    // ===== 页面自身脚本发起的跨文档导航 → 等待立即失败 =====
    '    事件 被脚本导航打断()',
    expect(context, 85, 'js-navigation-interrupts', `${eventType} == L"命令失败" && ${startsWith(eventText, '页面已导航，等待已中断：#nope')}`),
    // ===== 注入：同步形态返回标识；导航后脚本先于页面脚本执行 =====
    `        局部 文本型 标识 = CDP_注入新文档脚本(${page}, "window.__lbMarker = 'sync-' + document.readyState;")`,
    `        @ if (标识.empty()) ${fail(context, 80, 'sync-inject-identifier')}`,
    `        CDP_打开网址(${page}, "${context.pageB}", &注入后加载完成)`,
    '    结束',
    '    事件 注入后加载完成()',
    expect(context, 81, 'inject-load', `${eventType} == L"加载完成"`),
    evaluate('JSON.stringify([window.__lbMarker, window.__seen])', '注入验证'),
    '    结束',
    '    事件 注入验证()',
    expect(context, 82, 'inject-before-page-script', `${eventType} == L"命令完成" && ${eventText} == L"[\\"sync-loading\\",\\"sync-loading\\"]"`),
    `        CDP_清除新文档脚本(${page})`,
    `        CDP_打开网址(${page}, "${context.pageB}", &清除后加载完成)`,
    '    结束',
    '    事件 清除后加载完成()',
    expect(context, 83, 'clear-load', `${eventType} == L"加载完成"`),
    evaluate('JSON.stringify([window.__lbMarker, window.__seen])', '清除验证'),
    '    结束',
    '    事件 清除验证()',
    expect(context, 84, 'clear-removes-injection', `${eventType} == L"命令完成" && ${eventText} == L"[null,\\"none\\"]"`),
    `        CDP_注入新文档脚本完成(${page}, "window.__lbAsync = 'async';", &异步注入完成)`,
    '    结束',
    '    事件 异步注入完成()',
    expect(context, 90, 'async-inject-identifier', `${eventType} == L"命令完成" && ${eventText}.size() > 0`),
    `        CDP_打开网址(${page}, "${context.pageC}", &异步注入后加载完成)`,
    '    结束',
    '    事件 异步注入后加载完成()',
    expect(context, 91, 'async-inject-load', `${eventType} == L"加载完成"`),
    evaluate('window.__seenC', '异步注入验证'),
    '    结束',
    '    事件 异步注入验证()',
    expect(context, 92, 'async-inject-effective', `${eventType} == L"命令完成" && ${eventText} == L"async"`),
    `        CDP_清除新文档脚本(${page})`,
    `        CDP_打开网址(${page}, "${context.pageC}", &再次清除后加载完成)`,
    '    结束',
    '    事件 再次清除后加载完成()',
    expect(context, 93, 'async-clear-load', `${eventType} == L"加载完成"`),
    evaluate('window.__seenC', '再次清除验证'),
    '    结束',
    '    事件 再次清除验证()',
    expect(context, 94, 'async-clear-removes-injection', `${eventType} == L"命令完成" && ${eventText} == L"none"`),
    `        CDP_等待选择器(${page}, "#nope", 10, &被导航打断)`,
    `        CDP_打开网址(${page}, "${context.pageB}", &打断后加载完成)`,
    '    结束',
    // ===== 模块命令发起的导航 → 等待立即失败 =====
    '    事件 被导航打断()',
    expect(context, 86, 'navigation-interrupts', `${eventType} == L"命令失败" && ${startsWith(eventText, '页面已导航，等待已中断：#nope')}`),
    '    结束',
    '    事件 打断后加载完成()',
    expect(context, 95, 'interrupt-load', `${eventType} == L"加载完成"`),
    `        CDP_新建页面(${connection}, "${context.pageBlank}", &第二页就绪)`,
    '    结束',
    // ===== 页面关闭 → 等待立即失败 =====
    '    事件 第二页就绪()',
    expect(context, 96, 'second-page-ready', `${eventType} == L"页面就绪"`),
    `        CDP_等待选择器(${page}, "#gone", 10, &被关闭打断)`,
    `        CDP_关闭页面(${page})`,
    '    结束',
    '    事件 被关闭打断()',
    expect(context, 97, 'close-interrupts', `${eventType} == L"命令失败" && ${startsWith(eventText, '页面已关闭，等待已中断：#gone')}`),
    `        CDP_置Cookie完整(${connection}, "${literal(context.batchJson)}", &Cookie写入完成)`,
    '    结束',
    // ===== Cookie 完整属性：数组 + url 版 / domain+path 版 / 两者同给 / 缺 name =====
    '    事件 Cookie写入完成()',
    expect(context, 100, 'cookie-batch-summary', `${eventType} == L"命令完成" && ${eventText} == L"${literal(context.batchSummary)}"`),
    summaryLine(1),
    `        CDP_取Cookie(${connection}, "https://example.test/prefs/page", &Cookie读回完成)`,
    '    结束',
    '    事件 Cookie读回完成()',
    expect(context, 101, 'cookie-readback', `${eventType} == L"命令完成"`),
    writeEventText(context.cookieRootFile),
    `        CDP_取Cookie(${connection}, "https://example.test/both/page", &Cookie读回完成二)`,
    '    结束',
    '    事件 Cookie读回完成二()',
    expect(context, 102, 'cookie-readback-2', `${eventType} == L"命令完成"`),
    writeEventText(context.cookieBothFile),
    `        CDP_批量置Cookie(${connection}, "${literal(context.singleJson)}", &单条完成)`,
    '    结束',
    '    事件 单条完成()',
    '        局部 逻辑型 已受理 = CDP_置Cookie完整(CDP_取当前连接(), "{bad json", &不应触发)',
    expect(context, 103, 'cookie-single-object', `${eventType} == L"命令完成" && ${eventText} == L"${literal(context.singleSummary)}"`),
    summaryLine(2),
    `        @ if (已受理 || std::wstring(CDP_取最后错误()).find(L"不是合法 JSON") == std::wstring::npos) ${fail(context, 104, 'cookie-invalid-json-rejected')}`,
    `        CDP_批量置Cookie(${connection}, "${literal(context.noUrlJson)}", &全失败)`,
    '    结束',
    '    事件 全失败()',
    expect(context, 105, 'cookie-all-failed', `${eventType} == L"命令失败" && ${eventText} == L"${literal(context.noUrlSummary)}"`),
    summaryLine(3),
    `        CDP_置Cookie(${connection}, "lb_legacy", "lv", "https://example.test/", &旧命令完成)`,
    '    结束',
    // ===== 旧命令兼容：内部转发后事件类型与空文本不变 =====
    '    事件 旧命令完成()',
    expect(context, 106, 'legacy-cookie-event', `${eventType} == L"命令完成" && ${eventText}.empty()`),
    summaryLine(4),
    `        CDP_新建页面(${connection}, "${context.pageC}", &第三页就绪)`,
    '    结束',
    // ===== 附加已有页面后首次跨文档导航即打断等待（登记等待时懒播种主帧 loader）=====
    '    事件 第三页就绪()',
    expect(context, 110, 'third-page-ready', `${eventType} == L"页面就绪"`),
    `        CDP_附加页面(${connection}, "${context.pageC}", &附加就绪)`,
    '    结束',
    '    事件 附加就绪()',
    expect(context, 111, 'attach-ready', `${eventType} == L"页面就绪"`),
    `        CDP_等待选择器(${page}, "#nope", 10, &附加页被导航打断)`,
    evaluate("setTimeout(function(){location.href='/a';},200); 'ok'", '附加页跳转登记'),
    '    结束',
    '    事件 附加页跳转登记()',
    expect(context, 112, 'attach-nav-timer', `${eventType} == L"命令完成" && ${eventText} == L"ok"`),
    '    结束',
    '    事件 附加页被导航打断()',
    expect(context, 113, 'attach-first-navigation-interrupts', `${eventType} == L"命令失败" && ${startsWith(eventText, '页面已导航，等待已中断：#nope')}`),
    `        CDP_关闭页面(${page})`,
    `        CDP_停止浏览器(${connection})`,
    '        @ ExitProcess(0);',
    '    结束',
    '    事件 不应触发()',
    `        @ ${fail(context, 107, 'unexpected-event')}`,
    '    结束',
    '结束类'
  ].join('\n');
}

async function findMsBuild(): Promise<string> {
  const vswhere = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  const installation = (await execFileAsync(vswhere, ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'], { windowsHide: true })).stdout.trim();
  if (!installation) throw new Error('未找到包含 MSVC C++ 工具链的 Visual Studio。');
  return path.join(installation, 'MSBuild', 'Current', 'Bin', 'MSBuild.exe');
}

async function readJsonFile(file: string): Promise<Array<Record<string, unknown>>> {
  const parsed = JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/u, '')) as unknown;
  // CDP_取Cookie 的事件文本是 Network.getCookies 的完整结果对象 {"cookies":[…]}。
  if (Array.isArray(parsed)) return parsed as Array<Record<string, unknown>>;
  const cookies = (parsed as { cookies?: unknown }).cookies;
  if (!Array.isArray(cookies)) throw new Error(`${file} 不是 Cookie 数组也不是 {"cookies":[…]}：${JSON.stringify(parsed).slice(0, 200)}`);
  return cookies as Array<Record<string, unknown>>;
}

async function main(): Promise<void> {
  const server = http.createServer((request, response) => {
    const page = request.url === '/b' ? PAGE_B : request.url === '/c' ? PAGE_C : request.url === '/blank' ? PAGE_BLANK : PAGE_A;
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    response.end(page);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const origin = `http://127.0.0.1:${port}`;
  try {
    const tomorrowUnix = Math.floor(Date.now() / 1000) + 86400;
    const isoExpiresDate = new Date(Date.now() + 30 * 86400 * 1000);
    isoExpiresDate.setUTCHours(12, 0, 0, 0);
    const isoExpiresText = isoExpiresDate.toISOString().replace(/\.\d{3}Z$/u, 'Z');
    const isoExpiresUnix = Math.floor(isoExpiresDate.getTime() / 1000);
    const context: SmokeContext = {
      pageA: `${origin}/a`,
      pageB: `${origin}/b`,
      pageC: `${origin}/c`,
      pageBlank: `${origin}/blank`,
      debugFile: path.join(projectDir, 'cdp-wait-debug.txt').replace(/\\/gu, '/'),
      cookieRootFile: path.join(projectDir, 'cdp-cookies-root.json').replace(/\\/gu, '/'),
      cookieBothFile: path.join(projectDir, 'cdp-cookies-both.json').replace(/\\/gu, '/'),
      summaryFile: path.join(projectDir, 'cdp-summaries.txt').replace(/\\/gu, '/'),
      tomorrowUnix,
      isoExpiresUnix,
      batchJson: JSON.stringify([
        { name: 'lb_full', value: 'v1', url: 'https://example.test/', path: '/', expires: tomorrowUnix, secure: true, httpOnly: true, sameSite: 'Lax' },
        // ISO8601 过期时间取 30 天后的整点：Chromium 会把 Cookie 过期时间钳制在「当前 + 400 天」以内，超过就会被改写。
        { name: 'lb_domain', value: 'v2', domain: 'example.test', path: '/prefs', expires: isoExpiresText },
        { name: 'lb_both', value: 'v3', url: 'https://example.test/', domain: 'example.test', path: '/both' },
        { value: 'v4', domain: 'example.test' }
      ]),
      batchSummary: '{"成功":3,"失败":1,"错误":["第 4 条缺少 name 或 value 字段（都必须是文本）。"]}',
      singleJson: JSON.stringify({ name: 'lb_single', value: 's', url: 'https://example.test/' }),
      singleSummary: '{"成功":1,"失败":0,"错误":[]}',
      noUrlJson: JSON.stringify([{ name: 'lb_no_url', value: 'y' }]),
      noUrlSummary: '{"成功":0,"失败":1,"错误":["第 1 条必须提供 url 或 domain。"]}'
    };

    const enabledModules = [builtin('lingbuilder.win32.basic'), builtin('lingbuilder.cdp.client')];
    const project: LingWindowProject = {
      id: 'cdp-wait-inject-cookie-native-smoke',
      name: 'CDP 等待/注入/Cookie 原生冒烟测试',
      windows: [{ id: 'main-window', fileName: 'MainWindow.xml', className: 'MainWindow', title: 'CDP 等待/注入/Cookie 原生冒烟测试', iconStyle: 'none', width: 460, height: 220, background: '#202028', description: '验证 CDP 等待类命令、导航前注入与 Cookie 完整属性', controls: [] }]
    };
    const generated = generateLingCppNativeWin32Project(project, {
      activeWindowId: 'main-window',
      lingCppSourceCode: createSource(context),
      lingCppSourceFilePath: 'src/MainWindow.lcpp',
      enabledModules
    });
    if (generated.blockingDiagnostics.length) throw new Error(`生成被阻断诊断拦下：\n${generated.blockingDiagnostics.join('\n')}`);
    const mainCpp = generated.files.filter(file => file.relativePath === 'main.cpp' || file.relativePath === 'lingbuilder_runtime.h').map(file => file.content).join('\n');
    for (const required of ['addScriptToEvaluateOnNewDocument', 'removeScriptToEvaluateOnNewDocument', '等待选择器超时：', 'CDP_等待脚本为真(', 'CDP_等待元素可用(', 'CDP_置Cookie完整(', 'CDP_批量置Cookie(']) {
      if (!mainCpp.includes(required)) throw new Error(`生成的 CDP 客户端 C++ 缺少：${required}`);
    }

    await fs.rm(projectDir, { recursive: true, force: true });
    await fs.mkdir(projectDir, { recursive: true });
    for (const file of generated.files) {
      const target = path.resolve(projectDir, file.relativePath);
      if (!target.startsWith(`${projectDir}${path.sep}`)) throw new Error(`生成文件越界：${file.relativePath}`);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.content, 'utf8');
    }
    const dependencyDiagnostics = await exportModuleNativeDependencies(enabledModules, projectDir);
    if (dependencyDiagnostics.length) throw new Error(dependencyDiagnostics.join('\n'));
    const exported = await exportVisualStudioProject({ projectDir, projectId: project.id, generatedFiles: generated.files, enabledModules });
    const msbuild = await findMsBuild();
    await execFileAsync(msbuild, [exported.solutionPath, '/m', '/t:Build', '/p:Configuration=Release', '/p:Platform=x64', '/v:minimal'], {
      cwd: projectDir, windowsHide: true, timeout: 10 * 60 * 1000, maxBuffer: 32 * 1024 * 1024
    }).catch((error: NodeJS.ErrnoException & { stdout?: string; stderr?: string }) => {
      throw new Error(`x64 平台 MSBuild 失败：\n${error?.stdout ?? ''}\n${error?.stderr ?? ''}`);
    });
    const executable = path.join(projectDir, 'x64', 'Release', 'bin', `${exported.projectName}.exe`);
    const child = spawn(executable, [], { cwd: path.dirname(executable), windowsHide: true, stdio: 'ignore' });
    const exitCode = await new Promise<number>((resolve, reject) => {
      const timeout = setTimeout(() => { child.kill(); reject(new Error('CDP 等待/注入/Cookie 冒烟超时（120 秒）。')); }, 120000);
      child.once('error', error => { clearTimeout(timeout); reject(error); });
      child.once('exit', code => { clearTimeout(timeout); resolve(code ?? -1); });
    });
    let debug = '';
    try { debug = await fs.readFile(path.join(projectDir, 'cdp-wait-debug.txt'), 'utf8'); } catch { /* 没有失败记录属正常 */ }
    if (exitCode !== 0) throw new Error(`CDP 等待/注入/Cookie 冒烟退出码异常：${exitCode}\n${debug}`);

    const cookiesRoot = await readJsonFile(path.join(projectDir, 'cdp-cookies-root.json'));
    const cookiesBoth = await readJsonFile(path.join(projectDir, 'cdp-cookies-both.json'));
    const byName = (cookies: Array<Record<string, unknown>>, name: string) => cookies.find(cookie => cookie['name'] === name);
    const full = byName(cookiesRoot, 'lb_full');
    if (!full) throw new Error(`未读回 lb_full Cookie：${JSON.stringify(cookiesRoot)}`);
    if (full['expires'] !== tomorrowUnix) throw new Error(`lb_full 过期时间不符：期望 ${tomorrowUnix}，实际 ${String(full['expires'])}`);
    if (full['httpOnly'] !== true || full['secure'] !== true || full['sameSite'] !== 'Lax' || full['path'] !== '/') {
      throw new Error(`lb_full 属性不符：${JSON.stringify(full)}`);
    }
    if (!String(full['domain']).endsWith('example.test')) throw new Error(`lb_full 域不符：${String(full['domain'])}`);
    const domain = byName(cookiesRoot, 'lb_domain');
    if (!domain || domain['expires'] !== isoExpiresUnix || domain['path'] !== '/prefs' || domain['value'] !== 'v2') {
      throw new Error(`lb_domain（domain+path+ISO8601）不符：${JSON.stringify(domain)}`);
    }
    const both = byName(cookiesBoth, 'lb_both');
    if (!both || both['path'] !== '/both' || both['value'] !== 'v3' || !String(both['domain']).endsWith('example.test')) {
      throw new Error(`lb_both（domain 优先于 url）不符：${JSON.stringify(both)}`);
    }
    if (cookiesRoot.some(cookie => cookie['value'] === 'v4' || !cookie['name'])) throw new Error(`缺 name 的条目不应写入：${JSON.stringify(cookiesRoot)}`);

    const summaries = (await fs.readFile(path.join(projectDir, 'cdp-summaries.txt'), 'utf8')).replace(/^\uFEFF/u, '').split(/\r?\n/u).filter(Boolean);
    const summaryOf = (index: number) => summaries.find(line => line.startsWith(`${index}|`))?.slice(2) ?? '';
    if (summaryOf(1) !== `命令完成|${context.batchSummary}|`) throw new Error(`批次摘要不符：${summaryOf(1)}`);
    if (summaryOf(2) !== `命令完成|${context.singleSummary}|`) throw new Error(`单对象摘要不符：${summaryOf(2)}`);
    if (summaryOf(3) !== `命令失败|${context.noUrlSummary}|${context.noUrlSummary}`) throw new Error(`全失败摘要不符：${summaryOf(3)}`);
    if (summaryOf(4) !== '命令完成||') throw new Error(`旧 CDP_置Cookie 事件形态不符：${summaryOf(4)}`);

    console.log(JSON.stringify({
      ok: true,
      projectDir,
      executable,
      platform: 'x64',
      exitCode,
      cookieCount: cookiesRoot.length + cookiesBoth.length,
      checks: [
        '等待选择器超时文案', '等待选择器延后命中（数量文本）', '等待脚本为真命中（返回值文本）', '等待元素可用命中（disabled 解除 / 重新可见）',
        '等待脚本为真恒假超时', '脚本异常容忍到超时', '同文档导航不打断', '页面脚本跨文档导航打断', '模块导航命令打断', '页面关闭打断', '附加已有页面后首次跨文档导航打断',
        '同步注入返回标识', '注入先于页面脚本执行', '清除注入生效', '异步注入标识与生效', '清除异步注入',
        'Cookie 数组 url/domain+path/两者同给/缺 name', 'expires 秒数与 ISO8601', '单对象批次', '非法 JSON 同步拒绝', '全部失败为命令失败', '旧 CDP_置Cookie 事件形态不变'
      ],
      summary: summaryOf(1), singleSummary: summaryOf(2), noUrlSummary: summaryOf(3), legacy: summaryOf(4)
    }, null, 2));
  } finally {
    server.close();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exitCode = 1;
});
