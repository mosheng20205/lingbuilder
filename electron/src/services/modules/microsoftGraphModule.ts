import { LingBuilderModuleManifest, ModuleBindingValueType } from './types';
import { createStandardModule, StandardCommandSpec } from './standardLibraryModules';
import { createModuleBindingSnippetArgument } from './bindingValueType';

type Parameter = { name: string; type: ModuleBindingValueType; description: string };

const graphLoginNote = '默认权限为 offline_access User.Read Mail.ReadWrite Mail.Send；需要在 Microsoft Entra 注册公共客户端应用，并在“移动和桌面应用程序”平台登记 http://localhost 重定向 URI。租户可填 common、consumers、organizations、租户域名或租户 ID。';
const graphMessageIdArg = 'Microsoft Graph 返回的邮件 ID，通常来自 Graph_列出邮件 或 Graph_搜索邮件 的结果 JSON。';
const graphFolderArg = '文件夹 ID 或 well-known 名称（如 inbox、archive、deleteditems）；空文本表示 inbox。';
const graphFileArg = '本地完整保存路径；目标目录必须已存在，同名文件会被覆盖。';

function command(name: string, parameters: Parameter[], returnType: ModuleBindingValueType, description: string, example?: string): StandardCommandSpec {
  const args = parameters.map((parameter, index) => parameter.type === 'controlRef' || parameter.type === 'handler'
    ? createModuleBindingSnippetArgument(parameter, index)
    : parameter.type === 'wideString' || parameter.type === 'utf8String' ? `"$${index + 1}"`
      : parameter.type === 'bool' ? '假' : '0');
  return {
    name,
    signature: `${name}(${parameters.map(parameter => parameter.name).join(', ')})`,
    description,
    insertText: `${name}(${args.join(', ')})`,
    parameters,
    returnType,
    example
  };
}

const microsoftGraph = createStandardModule({
  id: 'lingbuilder.net.microsoft-graph',
  name: 'Microsoft Graph 邮箱模块',
  version: '1.0.0',
  category: '网络',
  description: '通过 Microsoft Graph v1.0 访问 Outlook.com / Microsoft 365 邮箱：OAuth 2.0 授权码 + PKCE 登录、DPAPI 加密令牌持久化与自动刷新，以及文件夹、邮件、附件读取、发送、回复、转发、标记、移动和删除。需要 Microsoft Entra 公共客户端应用；同步调用会阻塞当前线程。',
  tags: ['邮件', '邮箱', 'Microsoft Graph', 'Outlook', 'Microsoft 365', 'OAuth'],
  commands: [
    command('Graph_设置令牌文件', [
      { name: '文件路径', type: 'wideString', description: 'DPAPI 加密令牌文件的完整路径；空文本恢复默认 %LOCALAPPDATA%\\LingBuilder\\MicrosoftGraph\\session.bin。' }
    ], 'bool', '设置令牌文件路径并卸载当前内存会话；下次登录或访问时从新文件加载。', 'Graph_设置令牌文件("C:/Temp/lingbuilder-graph.bin")'),
    command('Graph_登录', [
      { name: '客户端ID', type: 'wideString', description: 'Microsoft Entra 应用（客户端）ID，必须是非空 GUID。' },
      { name: '租户', type: 'wideString', description: '租户标识；空文本按 common 处理。' },
      { name: '监听端口', type: 'int', description: '本地 OAuth 回调监听端口，0 表示自动分配空闲端口；范围 0 到 65535。' }
    ], 'bool', `启动系统默认浏览器完成 OAuth 2.0 授权码 + PKCE 登录并等待回调（最长 300 秒），成功后用 DPAPI 保存令牌。${graphLoginNote}`, 'Graph_登录("你的应用客户端ID", "common", 0)'),
    command('Graph_登出', [], 'bool', '清除内存会话并删除当前 DPAPI 令牌文件。'),
    command('Graph_是否已登录', [], 'bool', '加载持久化令牌并判断当前是否已有可用登录会话。'),
    command('Graph_刷新令牌', [], 'bool', '使用保存的 Refresh Token 立即换取新 Access Token 并更新令牌文件；失败时写入中文错误。'),
    command('Graph_取当前用户', [], 'wideString', '调用 GET /me 返回当前登录用户的 JSON 文本（id、displayName、userPrincipalName、mail）；失败返回空文本。'),
    command('Graph_列出文件夹', [], 'wideString', '调用 GET /me/mailFolders 返回最多 100 个邮件文件夹的 JSON 文本（id、displayName、父文件夹、总数、未读数）；失败返回空文本。'),
    command('Graph_列出邮件', [
      { name: '文件夹', type: 'wideString', description: graphFolderArg },
      { name: '数量', type: 'int', description: '最多返回的邮件数；小于等于 0 按 20 处理，最大 100。' },
      { name: '跳过', type: 'int', description: '跳过的邮件条数，用于分页；负数按 0 处理。' }
    ], 'wideString', '按接收时间倒序列出指定文件夹邮件，返回 Graph JSON 文本（含 id、主题、发件人、收件人、时间、是否已读、是否有附件、摘要等）；失败返回空文本。', 'Graph_列出邮件("inbox", 20, 0)'),
    command('Graph_搜索邮件', [
      { name: '关键词', type: 'wideString', description: 'Graph 邮件搜索关键词，不能为空；按 Graph $search 语义匹配主题、发件人和正文等内容，支持 from:、subject: 等 KQL 语法。' },
      { name: '数量', type: 'int', description: '最多返回的邮件数；小于等于 0 按 20 处理，最大 100。' }
    ], 'wideString', '在整个邮箱中调用 Graph $search 搜索邮件并返回 JSON 文本；失败返回空文本。', 'Graph_搜索邮件("subject:周报", 20)'),
    command('Graph_取邮件', [
      { name: '邮件ID', type: 'wideString', description: graphMessageIdArg }
    ], 'wideString', '调用 GET /me/messages/{id} 取回邮件详情 JSON（包含正文、收件人、时间、附件标记和网页链接）；失败返回空文本。'),
    command('Graph_取邮件正文', [
      { name: '邮件ID', type: 'wideString', description: graphMessageIdArg },
      { name: '是否HTML', type: 'bool', description: '传真时请求并返回 HTML 正文；传假时请求纯文本正文。' }
    ], 'wideString', '按指定格式读取邮件正文并解码为可直接显示的文本；失败返回空文本，原因用 Graph_取错误 查看。'),
    command('Graph_列出附件', [
      { name: '邮件ID', type: 'wideString', description: graphMessageIdArg }
    ], 'wideString', '返回指定邮件附件的 JSON 列表（id、名称、类型、大小、是否内联）；失败返回空文本。'),
    command('Graph_保存附件', [
      { name: '邮件ID', type: 'wideString', description: graphMessageIdArg },
      { name: '附件ID', type: 'wideString', description: '由 Graph_列出附件 返回的文件附件 ID。' },
      { name: '保存路径', type: 'wideString', description: graphFileArg }
    ], 'bool', '下载文件附件并写入本地保存路径；只支持 fileAttachment，内嵌邮件项附件会返回中文错误。', 'Graph_保存附件("邮件ID", "附件ID", "C:/Temp/附件.bin")'),
    command('Graph_发送邮件', [
      { name: '收件人', type: 'wideString', description: '收件人邮箱地址列表，多个地址用分号、逗号或换行分隔；支持“显示名 <地址>”写法。' },
      { name: '抄送', type: 'wideString', description: '抄送地址列表，格式同收件人；可传空文本。' },
      { name: '主题', type: 'wideString', description: '邮件主题。' },
      { name: '正文', type: 'wideString', description: '邮件正文；按 是否HTML 决定按纯文本或 HTML 发送。' },
      { name: '是否HTML', type: 'bool', description: '真按 HTML 正文发送，假按纯文本发送。' }
    ], 'bool', '调用 POST /me/sendMail 发送普通邮件；至少需要一个有效收件人。', 'Graph_发送邮件("user@example.com", "", "测试主题", "你好，这是一封通过 Microsoft Graph 发送的测试邮件。", 假)'),
    command('Graph_发送附件邮件', [
      { name: '收件人', type: 'wideString', description: '收件人邮箱地址列表，多个地址用分号、逗号或换行分隔。' },
      { name: '抄送', type: 'wideString', description: '抄送地址列表，格式同收件人；可传空文本。' },
      { name: '主题', type: 'wideString', description: '邮件主题。' },
      { name: '正文', type: 'wideString', description: '邮件正文；按 是否HTML 决定按纯文本或 HTML 发送。' },
      { name: '是否HTML', type: 'bool', description: '真按 HTML 正文发送，假按纯文本发送。' },
      { name: '附件列表', type: 'array', description: '附件完整路径的文本型数组；单个文件最大 100 MiB，大于 3 MiB 自动走 Graph 上传会话。' }
    ], 'bool', '创建草稿并上传附件后发送邮件：小附件走直接附件接口，大附件走上传会话，全部成功后发送草稿；任一步失败会清理草稿并返回假。附件列表须先在代码中声明为文本型数组变量再传入。'),
    command('Graph_回复邮件', [
      { name: '邮件ID', type: 'wideString', description: graphMessageIdArg },
      { name: '正文', type: 'wideString', description: '回复内容；按 是否HTML 决定按纯文本或 HTML 发送。' },
      { name: '是否HTML', type: 'bool', description: '真按 HTML 回复，假按纯文本回复。' },
      { name: '是否全部回复', type: 'bool', description: '假回复发件人；真执行 replyAll 回复全部收件人。' }
    ], 'bool', '回复指定邮件或回复全部；正文为空时返回假。'),
    command('Graph_转发邮件', [
      { name: '邮件ID', type: 'wideString', description: graphMessageIdArg },
      { name: '收件人', type: 'wideString', description: '转发目标邮箱地址列表，多个地址用分号、逗号或换行分隔。' },
      { name: '备注', type: 'wideString', description: '转发时附加的说明文本；可传空文本。' },
      { name: '是否HTML', type: 'bool', description: '真按 HTML 解释备注，假按纯文本转换后发送。' }
    ], 'bool', '转发指定邮件给一个或多个收件人，至少需要一个有效收件人。'),
    command('Graph_标记已读', [
      { name: '邮件ID', type: 'wideString', description: graphMessageIdArg },
      { name: '是否已读', type: 'bool', description: '真标记为已读，假标记为未读。' }
    ], 'bool', '通过 PATCH /me/messages/{id} 修改邮件的 isRead 状态。'),
    command('Graph_移动邮件', [
      { name: '邮件ID', type: 'wideString', description: graphMessageIdArg },
      { name: '目标文件夹', type: 'wideString', description: '目标文件夹 ID 或 well-known 名称（如 archive、deleteditems、inbox）。' }
    ], 'bool', '通过 POST /me/messages/{id}/move 把邮件移动到指定文件夹。'),
    command('Graph_删除邮件', [
      { name: '邮件ID', type: 'wideString', description: graphMessageIdArg }
    ], 'bool', '通过 DELETE /me/messages/{id} 把邮件移入“已删除邮件”（Graph 语义）。'),
    command('Graph_取错误', [], 'wideString', '返回当前线程最近一次 Microsoft Graph 操作的中文错误信息；成功调用后清空。')
  ]
});

export const MICROSOFT_GRAPH_MODULE: LingBuilderModuleManifest = microsoftGraph;