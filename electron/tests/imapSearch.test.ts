import test from 'node:test';
import assert from 'node:assert/strict';

import { MAIL_CLIENT_RUNTIME } from '../src/services/windowDesigner/mailClientRuntime';
import { NETWORK_LIBRARY_MODULES } from '../src/services/modules/networkLibraryModules';
import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import { validateModuleManifest } from '../src/services/modules/manifest';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import { InstalledModule, ModuleCommandBinding } from '../src/services/modules/types';
import { LingWindowProject } from '../src/services/windowDesigner/types';

// 真机行为（假 IMAP 服务器 + MSBuild + 运行 exe）由 scripts/smoke-imap-search-native.ts 覆盖；
// 本文件只钉住命令表形态与生成物里的关键分支，纯 Node、不依赖编译器。

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

const imap = NETWORK_LIBRARY_MODULES.find(item => item.id === 'lingbuilder.net.imap');
const pop3 = NETWORK_LIBRARY_MODULES.find(item => item.id === 'lingbuilder.net.pop3');
const imapBindings = imap?.bindings?.commands ?? [];
const imapCommand = (name: string): ModuleCommandBinding | undefined => imapBindings.find(item => item.command === name);

/** 事件型命令的完成处理器以 handler 形参出现；既没有 handler 形参、返回类型又不是 void 的就是同步返回命令。 */
function isSynchronous(binding: ModuleCommandBinding): boolean {
  return binding.returnType !== 'void' && !(binding.parameters ?? []).some(parameter => parameter.type === 'handler');
}

/** 截取 C++ 源码里从 signature 开始到函数体结束的源码（按花括号配对，跳过注释与字符串/字符字面量），让断言只落在这个函数里。 */
function cppFunction(source: string, signature: string): string {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, `运行时缺少函数：${signature}`);
  let depth = 0;
  let quote: '"' | "'" | null = null;
  for (let index = source.indexOf('{', start); index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === '\\') index += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '/' && source[index + 1] === '/') { index = source.indexOf('\n', index); continue; }
    if (char === '"' || char === "'") quote = char;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  throw new Error(`函数体没有闭合：${signature}`);
}

const search = (): ModuleCommandBinding => {
  const binding = imapCommand('IMAP_搜索');
  assert.ok(binding, '缺少 IMAP_搜索 命令绑定');
  return binding;
};

test('lingbuilder.net.imap 升到 1.1.0，POP3 版本与命令面不受影响', () => {
  assert.ok(imap, '缺少 lingbuilder.net.imap 模块清单');
  assert.equal(imap.version, '1.1.0');
  assert.deepEqual(validateModuleManifest(imap).diagnostics, []);
  assert.ok(pop3, '缺少 lingbuilder.net.pop3 模块清单');
  assert.equal(pop3.version, '1.0.1');
  assert.equal(pop3.bindings?.commands.length, 18);
  assert.equal(pop3.bindings?.commands.some(item => item.command.includes('搜索')), false);
});

test('IMAP_搜索 命令表条目与 IMAP_取邮件数量 同为同步返回形态：一个文本型条件参数、返回文本型', () => {
  const count = imapCommand('IMAP_取邮件数量');
  assert.ok(count, '缺少 IMAP_取邮件数量 命令绑定');
  const binding = search();
  assert.equal(isSynchronous(binding), isSynchronous(count));
  assert.equal(binding.returnType, 'wideString');
  assert.equal(binding.runtimeName, 'IMAP_搜索');
  assert.deepEqual(
    binding.parameters?.map(parameter => [parameter.name, parameter.type, (parameter.description || '').trim().length > 0]),
    [['条件', 'wideString', true]]
  );
  const contributed = imap?.contributes?.commands?.find(item => item.name === 'IMAP_搜索');
  assert.ok(contributed, 'contributes.commands 缺少 IMAP_搜索');
  assert.equal(contributed.signature, 'IMAP_搜索(条件)');
  assert.equal(contributed.returnType, '文本型');
  assert.equal(contributed.insertText, 'IMAP_搜索("$1")');
  assert.equal(contributed.insertText.includes('&'), false, '同步命令的补全片段不应带 &处理器 占位');
  // 参数说明里写明条件不含 SEARCH 关键字，且含非 ASCII 时自动声明字符集
  assert.ok(binding.parameters?.[0].description?.includes('不含 SEARCH 关键字'));
  assert.ok(binding.parameters?.[0].description?.includes('UTF-8'));
});

test('运行时含 IMAP_搜索 定义：SEARCH 发送、CHARSET UTF-8 与同步字面量 {字节数}', () => {
  const command = cppFunction(MAIL_CLIENT_RUNTIME, 'const wchar_t* IMAP_搜索(const wchar_t* criteria)');
  assert.ok(command.includes('s.error.clear();'), '每次搜索先清空错误，成功后 IMAP_取错误 为空');
  // 失败走模块现有错误通道 IMAP_取错误：未连接 / 未选文件夹 / 条件非法都先本地拦截
  assert.ok(command.includes('s.error = L"尚未连接 IMAP 服务器。"'));
  assert.ok(command.includes('s.error = L"请先选择文件夹。"'));
  assert.ok(command.includes('s.error = L"搜索条件不能为空。"'));
  assert.ok(command.includes('s.error = L"搜索条件不能包含回车或换行符。"'));
  assert.ok(command.includes('字面量标记'), '条件里自带 {N} 字面量标记必须拒绝发送');
  // 纯 ASCII 条件单行原样发送；含非 ASCII 片段时带 CHARSET UTF-8，并把字面量片段交给命令收发循环
  assert.ok(command.includes('pieces.empty() ? std::string() : std::string(" CHARSET UTF-8")'));
  assert.ok(command.includes('"SEARCH" + charset + " " + head, response, &pieces'));

  const split = cppFunction(MAIL_CLIENT_RUNTIME, 'static bool LB_ImapSplitSearchCriteria(');
  assert.ok(split.includes('"{" + std::to_string(bytes.size()) + "}"'), '非 ASCII 片段改写成 {字节数} 同步字面量');
  assert.ok(split.includes("if (LB_ImapIsAscii(content)) { *pending += criteria.substr(begin, position - begin); continue; }"), 'ASCII 引号串原样保留');
  assert.ok(split.includes("atom.front() == '{' && atom.back() == '}'"));

  // 命令收发循环复用同一套 tag 配对与读写，只为它加了一个可选的字面量参数；既有命令的三参调用不受影响
  const runner = cppFunction(MAIL_CLIENT_RUNTIME, 'static bool LB_ImapCommand(LbImapSession& s, const std::string& command, std::string& response');
  assert.ok(MAIL_CLIENT_RUNTIME.includes('const std::vector<LbImapLiteralPiece>* literalPieces = nullptr)'));
  assert.ok(runner.includes("if (!line.empty() && line[0] == '+' && literalPieces)"), '等服务器续行（+ 开头）后才发字面量');
  assert.ok(runner.includes('LB_MailSendAll(s, piece.bytes + piece.tail + "\\r\\n")'), '每个字面量连同其后的命令余文都以 CRLF 收尾，多段字面量才能拿到下一个续行');
  assert.ok(runner.includes('连接已错位，请重新连接。'), '没有待发字面量却收到续行时立即失败，而不是等到收包超时');
});

test('运行时对 * SEARCH、空结果、CHARSET 后缀三种响应形态都有处理分支', () => {
  const collector = cppFunction(MAIL_CLIENT_RUNTIME, 'static std::vector<unsigned long long> LB_ImapCollectSearchSequenceNumbers(');
  // ① * SEARCH 3 5 9：只认 * 之后的关键字 search，逐词收纯数字；其它未标记行（* 12 EXISTS 等）不是 search 行，跳过
  assert.ok(collector.includes("if (cursor >= line.size() || line[cursor] != '*') continue;"));
  assert.ok(collector.includes('LB_ImapEqualsIgnoreCase(line.substr(cursor, keywordSize), "search")'));
  assert.ok(collector.includes('if (!LB_ImapEqualsIgnoreCase(line.substr(cursor, keywordSize), "search")) continue;'));
  assert.ok(collector.includes('token.find_first_not_of("0123456789") != std::string::npos'));
  // ② 空结果 * SEARCH：关键字后面没有词，一个序号都不收；空列表格式化为 []
  assert.ok(collector.includes('keywordEnd == std::string::npos ? line.size()'));
  const formatter = cppFunction(MAIL_CLIENT_RUNTIME, 'static std::wstring LB_ImapFormatSequenceNumbers(');
  assert.ok(formatter.includes('std::wstring json = L"[";'));
  assert.ok(formatter.includes('if (index) json += L",";'));
  assert.ok(formatter.includes('json += L"]";'));
  // ③ * SEARCH CHARSET (UTF-8) 3 5：跳过 charset 与其后的括号词组（括号内可能有空格）或单个词
  assert.ok(collector.includes('LB_ImapEqualsIgnoreCase(token, "charset")'));
  assert.ok(collector.includes("if (!inGroup && line[groupBegin] != '(') break;"));
  assert.ok(collector.includes("if (line[cursor - 1] == ')') break;"));
  // CONDSTORE 尾部的 MODSEQ <数> 是修改序号，不是邮件序号
  assert.ok(collector.includes('LB_ImapEqualsIgnoreCase(token, "modseq")'));
  // 升序去重
  assert.ok(collector.includes('std::sort(numbers.begin(), numbers.end())'));
  assert.ok(collector.includes('numbers.erase(std::unique(numbers.begin(), numbers.end()), numbers.end())'));
});

test('既有 IMAP 命令仍走不带字面量的三参调用，POP3 命令实现未被改动', () => {
  // LOGIN / LOGOUT / SELECT / FETCH 四处既有调用保持原样，只有 IMAP_搜索 一处传入字面量片段
  const callSites = MAIL_CLIENT_RUNTIME.match(/LB_ImapCommand\((?:g_lbImapSession|s), [^\n]+/g) ?? [];
  assert.equal(callSites.length, 5);
  const searchCalls = callSites.filter(call => call.includes('&pieces'));
  assert.equal(searchCalls.length, 1);
  assert.ok(searchCalls[0].includes('"SEARCH" + charset + " " + head'));
  for (const legacy of ['LB_ImapCommand(g_lbImapSession, loginCommand, response)', 'LB_ImapCommand(g_lbImapSession, "LOGOUT", response)', 'LB_ImapCommand(g_lbImapSession, "SELECT \\"', 'LB_ImapCommand(g_lbImapSession, "FETCH "']) {
    const call = callSites.find(item => item.startsWith(legacy));
    assert.ok(call, `既有调用被改动：${legacy}`);
    assert.equal(call.includes('&pieces'), false);
  }
  // POP3 命令只经 LB_Pop3Command 收发，不碰 IMAP 的命令循环
  for (const name of ['POP3_连接', 'POP3_接收邮件', 'POP3_取邮件数量']) {
    assert.equal(cppFunction(MAIL_CLIENT_RUNTIME, `${name}(`).includes('LB_ImapCommand'), false, `${name} 不应引用 IMAP 命令循环`);
  }
});

test('启用 IMAP 模块生成的 lingbuilder_runtime.h 带 IMAP_搜索，且 .lcpp 调用可生成', () => {
  const project: LingWindowProject = {
    id: 'imap-search-test',
    name: 'IMAP 搜索生成测试',
    windows: [{
      id: 'main-window',
      fileName: 'MainWindow.xml',
      className: 'MainWindow',
      title: 'IMAP 搜索生成测试',
      width: 640,
      height: 480,
      background: '#202020',
      description: 'IMAP 搜索生成测试。',
      controls: []
    }]
  };
  const source = [
    '类 MainWindow',
    '    事件 _MainWindow_创建完毕()',
    '        局部 文本型 未读序号 = IMAP_搜索("UNSEEN")',
    '        局部 文本型 中文序号 = IMAP_搜索("SUBJECT \\"报表\\" UNSEEN")',
    '        调试输出(未读序号)',
    '        调试输出(中文序号)',
    '        调试输出(IMAP_取错误())',
    '    结束',
    '结束类'
  ].join('\n');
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
  const mainCpp = generated.files.find(file => file.relativePath === 'main.cpp');
  assert.ok(runtimeHeader, '缺少 lingbuilder_runtime.h');
  assert.ok(mainCpp, '缺少 main.cpp');
  assert.ok(runtimeHeader.content.includes('const wchar_t* IMAP_搜索(const wchar_t* criteria)'));
  assert.ok(runtimeHeader.content.includes('static std::vector<unsigned long long> LB_ImapCollectSearchSequenceNumbers('));
  assert.ok(mainCpp.content.includes('IMAP_搜索(L"UNSEEN")'), '生成代码缺少 IMAP_搜索(L"UNSEEN") 调用');
  // .lcpp 的 \\" 解释成引号：服务器收到的是 SUBJECT "报表" UNSEEN
  assert.ok(mainCpp.content.includes('IMAP_搜索(L"SUBJECT \\"报表\\" UNSEEN")'), '生成代码缺少带转义引号与中文的条件调用');
});
