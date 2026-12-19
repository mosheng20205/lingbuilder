import { LingBuilderModuleManifest, ModuleBindingValueType } from './types';
import { createStandardModule, StandardCommandSpec } from './standardLibraryModules';
import { createModuleBindingSnippetArgument } from './bindingValueType';
import { HTTP_CLIENT_MODULE } from './httpClientModule';
import { CDP_CLIENT_MODULE } from './cdpClientModule';
import { WEB_HTTP_MODULE } from './webHttpModule';
import { NOTIFY_MODULE } from './notifyModule';
import { MICROSOFT_GRAPH_MODULE } from './microsoftGraphModule';
import { CAPTCHA_PLATFORM_MODULE } from './captchaPlatformModule';

type Parameter = { name: string; type: ModuleBindingValueType; description: string };

// 以下说明按 src/services/windowDesigner/networkLibraryRuntime.ts 的实际校验逻辑核实，
// 重复语义（Cookie 请求头文本、Cookie 名、URL 地址）提取为共享常量。
const cookieHeaderArg = '请求头形式的 Cookie 文本，形如 a=1; b=2；按分号拆分并去掉每项两端空白，不含等号的片段会被忽略。';
const cookieNameArg = '要操作的 Cookie 名称，区分大小写。';
const urlArg = '要解析的完整 URL，必须带协议名；由 WinHTTP 解析，解析失败时文本项返回空文本、端口返回 0。';
// Cookie 导出命令的字段口径同时兼容 Chromium 表列名和浏览器扩展键名，说明必须与 networkLibraryRuntime.ts 的实际取值顺序一致。
const cookieRecordsArg = [
  '由扁平 Cookie 对象组成的 JSON 数组文本，一次传入全部记录；也接受单个对象。值只能是字符串、数字、逻辑值或 null，出现嵌套对象/数组视为格式错误。',
  '字段名两套写法自动识别：域名取 domain / host_key / host；名称取 name；值取 value；路径取 path（缺省 "/"）；',
  '安全位取 secure / is_secure、HttpOnly 位取 httpOnly / is_httponly（数字按 ≠0 为真，字符串 "1"/"true" 也为真）；',
  '过期时间优先取 expirationDate（已是 Unix 秒，可为小数，原样保留），否则取 expires_utc（Chromium 自 1601-01-01 起的微秒整数，按整数换算为 Unix 秒，不经过双精度以免丢失小数位）；两者都缺省、为 0 或换算结果不晚于 1601 年视为会话 Cookie。',
  'hostOnly 显式给出则照用，否则按域名不以英文句点开头推导；',
  'sameSite 为字符串时原样输出（no_restriction / lax / strict / unspecified），为数字时按 Chromium 枚举映射：-1 输出 null、0 输出 no_restriction、1 输出 lax、2 输出 strict；',
  'storeId 是 Firefox 专有字段，导出时固定为 null；Netscape 格式的 includeSubDomains 列由域名是否以句点开头写成 TRUE/FALSE。'
].join('');
const cookieExportTail = (target: string) => `把 Cookie 记录集导出为${target}；按字段别名自动归一 Chromium 与浏览器扩展两种写法，域名或名称缺失、JSON 语法错误时返回空文本并用 Cookie_取错误 读取中文原因。`;
const cookieExportExample = (suffix: string) => `Cookie_导出${suffix}(Cookie数组JSON)`;

function command(name: string, parameters: Parameter[], returnType: ModuleBindingValueType, description: string, example?: string): StandardCommandSpec {
  const argumentsText = parameters.map((parameter, index) => parameter.type === 'controlRef' || parameter.type === 'handler'
    ? createModuleBindingSnippetArgument(parameter, index)
    : parameter.type === 'wideString' || parameter.type === 'utf8String' ? `"$${index + 1}"` : parameter.type === 'bool' ? '假' : '0');
  return { name, signature: `${name}(${parameters.map(parameter => parameter.name).join(', ')})`, description, insertText: `${name}(${argumentsText.join(', ')})`, parameters, returnType, example };
}

const tcp = createStandardModule({
  id: 'lingbuilder.net.tcp', name: 'TCP通信模块', category: '网络',
  description: '提供单连接 TCP 客户端的连接、UTF-8 文本收发、超时和关闭能力。', tags: ['TCP', 'Socket'],
  commands: [
    command('TCP_连接', [{ name: '主机', type: 'wideString', description: '目标主机名或 IP 文本；同时按 IPv4 和 IPv6 尝试，逐个地址直到连上为止。'}, { name: '端口', type: 'int', description: '服务端端口，1 到 65535；超范围直接判为参数无效。'}, { name: '超时毫秒', type: 'int', description: '连接以及后续收发的超时毫秒数；小于 1 时按 1 毫秒处理。'}], 'bool', '连接 TCP 服务端。', 'TCP_连接("127.0.0.1", 9000, 5000)'),
    command('TCP_发送文本', [{ name: '内容', type: 'wideString', description: '要发送的文本，按 UTF-8 编码后循环发送直到全部发出；未连接或发送中断返回 -1。'}], 'int', '发送完整 UTF-8 文本，返回字节数，失败返回 -1。'),
    command('TCP_接收文本', [{ name: '最大字节数', type: 'int', description: '单次最多接收的字节数，上限 16 MiB；小于 1 时按 1 处理，收到的字节按 UTF-8 严格解码。'}], 'wideString', '接收一批 UTF-8 文本。'),
    command('TCP_是否已连接', [], 'bool', '判断当前 TCP 句柄是否处于连接状态。'),
    command('TCP_取错误', [], 'wideString', '返回最近 TCP 中文错误。'),
    command('TCP_关闭', [], 'void', '关闭当前 TCP 连接。')
  ]
});

const udp = createStandardModule({
  id: 'lingbuilder.net.udp', name: 'UDP通信模块', category: '网络',
  description: '提供 UDP 绑定、广播开关、端口复用、UTF-8 数据报发送接收和关闭能力，可支撑局域网自动发现与局域网文本消息。', tags: ['UDP', 'Socket', '广播'],
  commands: [
    command('UDP_绑定', [{ name: '端口', type: 'int', description: '要绑定的本机 UDP 端口，0 到 65535；0 表示由系统分配端口，绑定在本机全部接口上。绑定是 IPv4/IPv6 双栈，同一端口可同时接收两族数据报。'}], 'bool', '在本机全部接口绑定 UDP 端口（IPv4/IPv6 双栈，同一端口同时收两族数据报）。'),
    command('UDP_允许广播', [{ name: '允许', type: 'bool', description: '传真开启 SO_BROADCAST；发送到 255.255.255.255 等广播地址前必须先开启，否则 Windows 直接拒绝发送。默认关闭。'}], 'bool', '允许 UDP 套接字发送广播数据报（局域网自动发现的前提）；绑定前后调用均可。'),
    command('UDP_允许端口复用', [{ name: '允许', type: 'bool', description: '传真开启 SO_REUSEADDR；必须在 UDP_绑定 之前调用才生效。开启后同一台机器的多个程序可以绑定同一 UDP 端口，广播包每个套接字都能收到，适合本机多开联调。默认关闭。'}], 'bool', '允许多个程序绑定同一 UDP 端口（本机多开联调必需）。'),
    command('UDP_发送文本', [{ name: '主机', type: 'wideString', description: '目标主机名或 IP 地址；按 IPv4 和 IPv6 双栈解析，域名同时有 A 和 AAAA 记录时优先 IPv4，只有 IPv6 字面量（如 ::1）或 AAAA-only 域名才走 IPv6，解析失败返回 -1。'}, { name: '端口', type: 'int', description: '目标端口，1 到 65535；超范围返回 -1。'}, { name: '内容', type: 'wideString', description: '数据报正文，按 UTF-8 编码为一条数据报发出，不保证到达也不自动分片重发。'}], 'int', '发送一条 UTF-8 UDP 数据报（支持 IPv4 与 IPv6 目标）。'),
    command('UDP_接收文本', [{ name: '最大字节数', type: 'int', description: '单个数据报最多接收的字节数，上限 65507；小于 1 时按 1 处理，超出部分会被丢弃。'}, { name: '超时毫秒', type: 'int', description: '等待数据报的超时毫秒数；小于 1 时按 1 处理，超时返回空文本。'}], 'wideString', '接收一条 UDP 数据报，超时返回空文本。'),
    command('UDP_取来源地址', [], 'wideString', '返回最近数据报来源 IP。'),
    command('UDP_取来源端口', [], 'int', '返回最近数据报来源端口。'),
    command('UDP_取错误', [], 'wideString', '返回最近 UDP 中文错误。'),
    command('UDP_关闭', [], 'void', '关闭当前 UDP 套接字。')
  ]
});

const dns = createStandardModule({
  id: 'lingbuilder.net.dns', name: 'DNS与IP模块', category: '网络',
  description: '提供域名解析、本机名、IP 格式检查和反向查询。', tags: ['DNS', 'IP'],
  commands: [
    command('DNS_解析首个地址', [{ name: '主机名', type: 'wideString', description: '要解析的域名或 IP 文本；解析失败返回空文本。'}], 'wideString', '解析并返回首个 IPv4 或 IPv6 地址。', 'DNS_解析首个地址("example.com")'),
    command('DNS_反向查询', [{ name: 'IP地址', type: 'wideString', description: '点分 IPv4 或标准 IPv6 文本；传入域名等非法地址直接返回空文本，没有 PTR 记录同样返回空文本。'}], 'wideString', '对 IP 地址执行反向名称查询。'),
    command('网络_取本机名', [], 'wideString', '返回 Winsock 本机主机名。'),
    command('网络_是否IPv4', [{ name: '地址', type: 'wideString', description: '待检查的地址文本，必须是点分十进制 IPv4，不接受前导零之外的空格或端口写法。'}], 'bool', '检查是否为合法 IPv4 文本。'),
    command('网络_是否IPv6', [{ name: '地址', type: 'wideString', description: '待检查的地址文本，必须是冒号分隔的 IPv6，允许双冒号缩写形式。'}], 'bool', '检查是否为合法 IPv6 文本。'),
    command('网络_取MAC地址', [], 'wideString', '返回首个非环回网卡的物理地址，格式如 00-1A-2B-3C-4D-5E；读取失败返回空文本。', '网络_取MAC地址()'),
    command('网络_取网卡名称列表', [{ name: '结果数组', type: 'array', description: '接收网卡友好名称的文本型数组变量，调用前会先清空原有内容。'}], 'int', '把本机全部网卡的名称写入文本数组，返回网卡数量。'),
    command('网络_取IP地址列表', [{ name: '结果数组', type: 'array', description: '接收 IP 地址的文本型数组变量，调用前会先清空原有内容。'}], 'int', '把本机全部网卡的 IPv4 与 IPv6 地址写入文本数组，返回地址数量。'),
    command('网络_取DNS后缀', [], 'wideString', '返回首个配置了主 DNS 后缀的网卡后缀文本；没有配置返回空文本。')
  ]
});

const url = createStandardModule({
  id: 'lingbuilder.net.url', name: 'URL解析模块', category: '网络',
  description: '使用 WinHTTP 解析 URL 的协议、主机、端口和路径。', tags: ['URL'],
  commands: [
    command('URL_是否有效', [{ name: '地址', type: 'wideString', description: urlArg}], 'bool', '判断 URL 是否可被 WinHTTP 解析。'),
    command('URL_取协议', [{ name: '地址', type: 'wideString', description: urlArg}], 'wideString', '返回 http 或 https 等协议名。'),
    command('URL_取主机', [{ name: '地址', type: 'wideString', description: urlArg}], 'wideString', '返回 URL 主机名。'),
    command('URL_取端口', [{ name: '地址', type: 'wideString', description: `${urlArg}未显式写端口时返回该协议的默认端口。`}], 'int', '返回 URL 端口。'),
    command('URL_取路径', [{ name: '地址', type: 'wideString', description: `${urlArg}返回值含问号后的查询串和锚点等附加信息。`}], 'wideString', '返回 URL 路径和附加信息。'),
    command('URL_是否HTTPS', [{ name: '地址', type: 'wideString', description: urlArg}], 'bool', '判断 URL 是否使用 HTTPS。')
  ]
});

const cookie = createStandardModule({
  id: 'lingbuilder.net.cookie', name: 'Cookie文本模块', category: '网络',
  description: '提供 Cookie 请求头文本的读取、设置、删除和存在性检查，并支持把 Cookie 记录集导出为 Netscape cookies.txt 与 EditThisCookie JSON 两种通用格式。', tags: ['Cookie', 'HTTP'],
  commands: [
    command('Cookie_取值', [{ name: 'Cookie文本', type: 'wideString', description: cookieHeaderArg}, { name: '名称', type: 'wideString', description: `${cookieNameArg}不存在时返回空文本。`}], 'wideString', '读取 Cookie 请求头中的指定值。'),
    command('Cookie_是否存在', [{ name: 'Cookie文本', type: 'wideString', description: cookieHeaderArg}, { name: '名称', type: 'wideString', description: cookieNameArg}], 'bool', '判断 Cookie 名称是否存在。'),
    command('Cookie_设置', [{ name: 'Cookie文本', type: 'wideString', description: cookieHeaderArg}, { name: '名称', type: 'wideString', description: cookieNameArg}, { name: '值', type: 'wideString', description: '新的 Cookie 值；不能包含分号，否则重新解析时会被截断。'}], 'wideString', '添加或替换 Cookie 值。'),
    command('Cookie_删除', [{ name: 'Cookie文本', type: 'wideString', description: cookieHeaderArg}, { name: '名称', type: 'wideString', description: `${cookieNameArg}名称不存在时返回原文本。`}], 'wideString', '删除指定 Cookie。'),
    command('Cookie_生成响应项', [{ name: '名称', type: 'wideString', description: 'Set-Cookie 左侧的 Cookie 名称。'}, { name: '值', type: 'wideString', description: 'Cookie 值，直接拼接不做转义，不能包含分号。'}, { name: '路径', type: 'wideString', description: 'Cookie 的 Path 属性；空文本时不输出 Path。'}, { name: '最大秒数', type: 'int', description: 'Max-Age 秒数；小于 0 时不输出 Max-Age。生成的响应项固定附带 HttpOnly 和 SameSite=Lax。'}], 'wideString', '生成一条 Set-Cookie 响应值。'),
    command('Cookie_导出Netscape', [{ name: 'Cookie数组JSON', type: 'wideString', description: cookieRecordsArg}], 'wideString', cookieExportTail('Netscape cookies.txt（curl / wget / yt-dlp 与 Python MozillaCookieJar 可直接读取）'), cookieExportExample('Netscape')),
    command('Cookie_导出EditThisCookieJSON', [{ name: 'Cookie数组JSON', type: 'wideString', description: cookieRecordsArg}], 'wideString', cookieExportTail('EditThisCookie JSON 数组（可直接粘贴进浏览器 Cookie 导入器）'), cookieExportExample('EditThisCookieJSON')),
    command('Cookie_取错误', [], 'wideString', '返回最近一次 Cookie 导出失败的中文错误；解析成功会清空该错误。')
  ]
});

const ftp = createStandardModule({
  id: 'lingbuilder.net.ftp', name: 'FTP客户端模块', category: '网络',
  description: '基于 WinINet 提供 FTP/FTPS 连接、上传、下载、删除、改名和关闭。', tags: ['FTP', 'FTPS'],
  commands: [
    command('FTP_连接', [{ name: '主机', type: 'wideString', description: 'FTP 服务器主机名或 IP。'}, { name: '端口', type: 'int', description: '控制端口；小于等于 0 时使用 FTP 默认端口 21。'}, { name: '用户名', type: 'wideString', description: '登录账号；空文本按匿名登录处理。'}, { name: '密码', type: 'wideString', description: '登录密码；空文本表示不提交密码。'}, { name: '安全连接', type: 'bool', description: '传真按 FTPS 建立加密控制连接，传假使用明文 FTP。'}], 'bool', '连接 FTP 或 FTPS 服务端。'),
    command('FTP_上传文件', [{ name: '本地文件', type: 'wideString', description: '要上传的本机文件路径，文件必须已存在。'}, { name: '远程文件', type: 'wideString', description: '服务器上的目标路径，相对当前登录目录，以二进制方式传输。'}], 'bool', '以二进制模式上传文件。'),
    command('FTP_下载文件', [{ name: '远程文件', type: 'wideString', description: '服务器上的源文件路径，相对当前登录目录，以二进制方式传输。'}, { name: '本地文件', type: 'wideString', description: '保存到本机的路径；所在目录必须已存在。'}, { name: '允许覆盖', type: 'bool', description: '传真时本地同名文件会被覆盖，传假时本地文件已存在则下载失败。'}], 'bool', '以二进制模式下载文件。'),
    command('FTP_删除文件', [{ name: '远程文件', type: 'wideString', description: '服务器上要删除的文件路径。'}], 'bool', '删除远程文件。'),
    command('FTP_重命名', [{ name: '原名称', type: 'wideString', description: '服务器上的原文件路径。'}, { name: '新名称', type: 'wideString', description: '服务器上的新文件路径，只能在同一台服务器上改名。'}], 'bool', '重命名远程文件。'),
    command('FTP_取错误', [], 'wideString', '返回最近 FTP 中文错误。'),
    command('FTP_关闭', [], 'void', '关闭 FTP 连接和会话。')
  ]
});


// POP3 / IMAP 共用 mailClientRuntime.ts 的邮件运行时；1.0.1 修复该运行时启用即编译失败
//（Schannel AcquireCredentialsHandleW 第 2 参需要 LPWSTR，UNISP_NAME_W 是 const 字面量，MSVC 报 C2664），命令面不变。
const pop3 = createStandardModule({
  id: 'lingbuilder.net.pop3', name: '邮件接收模块', version: '1.0.1', category: '网络',
  description: '通过 POP3 协议接收邮件：连接后取回邮件并解析主题、发件人、日期、正文与附件，支持 SSL(TLS) 加密连接（不校验服务器证书）。',
  tags: ['邮件', 'POP3', '接收'],
  commands: [
    command('POP3_连接', [{ name: '服务器', type: 'wideString', description: 'POP3 服务器主机名或 IP。'}, { name: '端口', type: 'int', description: '服务端口：明文 110、SSL 995；1 到 65535。'}, { name: '用户名', type: 'wideString', description: '登录账号。'}, { name: '密码', type: 'wideString', description: '登录密码。'}, { name: '是否SSL', type: 'bool', description: '真使用 SSL/TLS 加密连接（不校验服务器证书），假使用明文。'}], 'bool', '连接 POP3 收信服务器并完成登录；失败返回假，用 POP3_取错误 查看原因。', 'POP3_连接("pop.example.com", 995, "user@example.com", "密码", 真)'),
    command('POP3_断开', [], 'void', '断开与收信服务器的连接。'),
    command('POP3_是否已连接', [], 'bool', '判断当前是否已连接收信服务器。'),
    command('POP3_取邮件数量', [], 'int', '返回邮箱中的邮件数量；未连接返回 -1。'),
    command('POP3_取邮箱总大小', [], 'int', '返回邮箱中全部邮件的总字节数；未连接返回 -1。'),
    command('POP3_取邮件大小', [{ name: '序号', type: 'int', description: '邮件序号，从 1 起。'}], 'int', '返回指定邮件的字节数。'),
    command('POP3_接收邮件', [{ name: '序号', type: 'int', description: '邮件序号，从 1 起。'}], 'bool', '取回指定邮件的完整内容并解析为当前邮件上下文，之后用 取主题/取发件人/取正文文本/附件族 命令读取。'),
    command('POP3_删除邮件', [{ name: '序号', type: 'int', description: '要删除的邮件序号，从 1 起。'}], 'bool', '把指定邮件标记为删除；真正删除发生在 QUIT 时，可用 POP3_复位删除 撤销。'),
    command('POP3_复位删除', [], 'bool', '撤销本次连接中所有删除标记。'),
    command('POP3_取主题', [], 'wideString', '返回已接收邮件的主题（自动解码编码字）。'),
    command('POP3_取发件人', [], 'wideString', '返回已接收邮件的发件人。'),
    command('POP3_取日期', [], 'wideString', '返回已接收邮件的日期头。'),
    command('POP3_取正文文本', [], 'wideString', '返回已接收邮件的纯文本正文。'),
    command('POP3_取网页正文', [], 'wideString', '返回已接收邮件的 HTML 正文。'),
    command('POP3_取附件个数', [], 'int', '返回已接收邮件的附件数量。'),
    command('POP3_取附件名称', [{ name: '附件序号', type: 'int', description: '附件序号，从 0 起。'}], 'wideString', '返回指定附件的文件名。'),
    command('POP3_保存附件', [{ name: '附件序号', type: 'int', description: '附件序号，从 0 起。'}, { name: '保存路径', type: 'wideString', description: '保存的完整文件路径，所在目录必须已存在。'}], 'bool', '把指定附件内容写入目标文件。'),
    command('POP3_取错误', [], 'wideString', '返回最近一次 POP3 错误或服务端响应。')
  ]
});

// IMAP 1.1.0：新增 IMAP_搜索（同步返回，匹配邮件序号列表的 JSON 数组文本）。条件含非 ASCII 字符时自动带
// CHARSET UTF-8，非 ASCII 片段按同步字面量 {字节数} 发送；纯 ASCII 条件原样单行发送。
const imap = createStandardModule({
  id: 'lingbuilder.net.imap', name: 'IMAP邮件接收模块', version: '1.2.0', category: '网络',
  description: '通过 IMAP 协议接收邮件：支持账号密码 LOGIN 与 OAuth2（AUTHENTICATE XOAUTH2）两种登录、严格证书校验、连接句柄多账号并发、UIDVALIDITY/UID 增量取信，以及文件夹选择、条件/BY UID 搜索、正文与附件解析。',
  tags: ['邮件', 'IMAP', '接收', '搜索', 'OAuth2', 'XOAUTH2', 'UID'],
  commands: [
    command('IMAP_连接', [{ name: '服务器', type: 'wideString', description: 'IMAP 服务器主机名或 IP。'}, { name: '端口', type: 'int', description: '服务端口：明文 143、SSL 993；1 到 65535。'}, { name: '用户名', type: 'wideString', description: '登录账号。'}, { name: '密码', type: 'wideString', description: '登录密码；认证方式为 1 时忽略，可传空文本。'}, { name: '是否SSL', type: 'bool', description: '真使用 SSL/TLS 加密连接，假使用明文。'}, { name: '认证方式', type: 'int', description: '0=账号密码 LOGIN（省略时默认）；1=OAuth2 AUTHENTICATE XOAUTH2，需同时传 访问令牌。'}, { name: '访问令牌', type: 'wideString', description: '认证方式为 1 时的 OAuth2 Access Token，scope 需含 IMAP.AccessAsUser.All 与 offline_access。'}, { name: '校验证书', type: 'bool', description: '为真时严格校验服务器证书链与主机名（默认假，保持旧行为）；自签名内网邮箱可保持假。'}], 'bool', '连接默认 IMAP 连接并完成登录；失败返回假，用 IMAP_取错误 查看原因。需要多账号并发时改用 IMAP_打开连接。', 'IMAP_连接("imap.example.com", 993, "user@example.com", "密码", 真)'),
    command('IMAP_打开连接', [{ name: '服务器', type: 'wideString', description: 'IMAP 服务器主机名或 IP。'}, { name: '端口', type: 'int', description: '服务端口：明文 143、SSL 993；1 到 65535。'}, { name: '用户名', type: 'wideString', description: '登录账号。'}, { name: '密码', type: 'wideString', description: '登录密码；认证方式为 1 时忽略，可传空文本。'}, { name: '认证方式', type: 'int', description: '0=账号密码 LOGIN；1=OAuth2 AUTHENTICATE XOAUTH2。'}, { name: '访问令牌', type: 'wideString', description: '认证方式为 1 时的 OAuth2 Access Token。'}, { name: '是否SSL', type: 'bool', description: '真使用 SSL/TLS 加密连接，假使用明文。'}, { name: '校验证书', type: 'bool', description: '为真时严格校验服务器证书链与主机名。'}], 'longLong', '新建独立 IMAP 连接并登录，成功返回大于 0 的连接 ID，失败返回 0（原因用 IMAP_取错误 读取）。不同连接可在不同线程并发使用；后续命令把连接 ID 传给末尾的 连接 参数。', '局部 长整数型 连接 = IMAP_打开连接("outlook.office365.com", 993, "me@contoso.com", "", 1, 访问令牌, 真, 真)'),
    command('IMAP_关闭连接', [{ name: '连接', type: 'longLong', description: 'IMAP_打开连接 返回的连接 ID；0 表示默认连接。' }], 'void', '注销并关闭指定连接，释放句柄；关闭后该连接 ID 立即失效。'),
    command('IMAP_断开', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。' }], 'void', '断开与收信服务器的连接；默认连接仍可用 IMAP_连接 重新建立。'),
    command('IMAP_是否已连接', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。' }], 'bool', '判断指定连接当前是否已连接收信服务器。'),
    command('IMAP_连接是否可用', [{ name: '连接', type: 'longLong', description: 'IMAP_打开连接 返回的连接 ID。' }], 'bool', '判断连接句柄是否仍然有效且处于已连接状态；已关闭或不存在的句柄返回假。'),
    command('IMAP_选择文件夹', [{ name: '文件夹名称', type: 'wideString', description: '要打开的文件夹名称，例如 INBOX。'}, { name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'bool', '打开指定邮件文件夹；之后的取件命令都作用于该连接上的该文件夹，同时记录 UIDVALIDITY。'),
    command('IMAP_取邮件数量', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'int', '返回当前文件夹中的邮件数量；未连接或未选择文件夹返回 -1。'),
    command('IMAP_取UID有效性', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'longLong', '返回当前文件夹的 UIDVALIDITY（SELECT 响应中的值）；未选择文件夹或服务器未提供时返回 0。跨会话增量取信应以 UIDVALIDITY + UID 为基线。'),
    command('IMAP_搜索', [{ name: '条件', type: 'wideString', description: 'IMAP SEARCH 搜索条件，不含 SEARCH 关键字，例如 UNSEEN、FROM "alice" SINCE 1-Feb-2026、SUBJECT "报表" UNSEEN；按原样发送，含中文等非 ASCII 字符时自动声明 UTF-8 字符集。'}, { name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'wideString', '在当前已选文件夹里按条件搜索，返回匹配邮件的序号列表（JSON 数组文本，序号从 1 起、升序，如 [3,5,9]，无匹配为 []）；未连接、未选择文件夹或服务器拒绝时返回空文本，用 IMAP_取错误 查看原因。', 'IMAP_搜索("UNSEEN")'),
    command('IMAP_搜索UID', [{ name: '条件', type: 'wideString', description: 'IMAP SEARCH 条件，语义同 IMAP_搜索；本命令发送 UID SEARCH。'}, { name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'wideString', '在已选文件夹里按条件做 UID SEARCH，返回匹配邮件的 UID 列表（JSON 数组文本，升序，如 [105,108]，无匹配为 []）；UID 在文件夹内稳定，适合跨会话增量取信。', 'IMAP_搜索UID("UID 100:*")'),
    command('IMAP_接收邮件', [{ name: '序号', type: 'int', description: '邮件序号，从 1 起。'}, { name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'bool', '取回指定序号的邮件完整内容并解析为当前邮件上下文，同时记录该邮件的 UID，之后用 取主题/取发件人/取正文文本/附件族 命令读取。'),
    command('IMAP_接收邮件UID', [{ name: 'UID', type: 'longLong', description: '邮件 UID，必须大于 0；来自 IMAP_搜索UID。'}, { name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'bool', '按 UID 取回邮件完整内容并解析；UID 跨会话稳定，推荐配合 IMAP_搜索UID 做增量取信。'),
    command('IMAP_取邮件UID', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'longLong', '返回最近一次 IMAP_接收邮件 / IMAP_接收邮件UID 取到的邮件 UID；尚未取件时返回 0。'),
    command('IMAP_取主题', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'wideString', '返回已接收邮件的主题（自动解码编码字）。'),
    command('IMAP_取发件人', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'wideString', '返回已接收邮件的发件人。'),
    command('IMAP_取日期', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'wideString', '返回已接收邮件的日期头。'),
    command('IMAP_取正文文本', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'wideString', '返回已接收邮件的纯文本正文。'),
    command('IMAP_取网页正文', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'wideString', '返回已接收邮件的 HTML 正文。'),
    command('IMAP_取附件个数', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'int', '返回已接收邮件的附件数量。'),
    command('IMAP_取附件名称', [{ name: '附件序号', type: 'int', description: '附件序号，从 0 起。'}, { name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'wideString', '返回指定附件的文件名。'),
    command('IMAP_保存附件', [{ name: '附件序号', type: 'int', description: '附件序号，从 0 起。'}, { name: '保存路径', type: 'wideString', description: '保存的完整文件路径，所在目录必须已存在。'}, { name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'bool', '把指定附件内容写入目标文件。'),
    command('IMAP_取错误', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'wideString', '返回指定连接最近一次 IMAP 错误或服务端响应。'),
    command('IMAP_取错误类别', [{ name: '连接', type: 'longLong', description: '连接 ID；0 表示默认连接（可省略）。'}], 'wideString', '把最近一次错误归入稳定类别：认证失败、令牌过期、证书错误、超时、限流、其它；无错误时返回「无错误」。')
  ]
});

export const NETWORK_LIBRARY_MODULES: LingBuilderModuleManifest[] = [HTTP_CLIENT_MODULE, CDP_CLIENT_MODULE, WEB_HTTP_MODULE, NOTIFY_MODULE, tcp, udp, dns, url, cookie, ftp, pop3, imap, MICROSOFT_GRAPH_MODULE, CAPTCHA_PLATFORM_MODULE];
