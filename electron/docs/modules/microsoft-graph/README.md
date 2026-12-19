<!-- 本文档由 electron/scripts/generate-builtin-module-docs.ts 从模块清单自动生成（npm run module:builtin-docs）。手工编辑会被覆盖；要接管维护，请把 contributes.docs 写回模块清单并从 builtinModuleDocuments.ts 移除该模块，再改写本文档。 -->

# Microsoft Graph 邮箱模块使用说明

| 项目 | 内容 |
| --- | --- |
| 模块 ID | `lingbuilder.net.microsoft-graph` |
| 版本 | 1.0.0 |
| 分类 | 网络 |
| 命令数 | 21 |

通过 Microsoft Graph v1.0 访问 Outlook.com / Microsoft 365 邮箱：OAuth 2.0 授权码 + PKCE 登录、DPAPI 加密令牌持久化与自动刷新，以及文件夹、邮件、附件读取、发送、回复、转发、标记、移动和删除。需要 Microsoft Entra 公共客户端应用；同步调用会阻塞当前线程。

## 启用方式

本模块为 LingBuilder 内置模块，随 IDE 一起分发，无需单独安装。在「模块」面板或解决方案树的模块节点确认其处于「已启用」状态后，即可在当前项目的 `.lcpp` 代码中直接调用下列命令；未启用时语言服务会给出带启用路径的中文诊断。

## 命令参考（共 21 条）

### 全部命令

#### Graph_设置令牌文件

- 签名：`Graph_设置令牌文件(文件路径)`
- 返回值：逻辑型
- 说明：设置令牌文件路径并卸载当前内存会话；下次登录或访问时从新文件加载。
- 参数：
  - 文件路径（文本型）：DPAPI 加密令牌文件的完整路径；空文本恢复默认 %LOCALAPPDATA%\LingBuilder\MicrosoftGraph\session.bin。
- 示例：

```
Graph_设置令牌文件("C:/Temp/lingbuilder-graph.bin")
```


#### Graph_登录

- 签名：`Graph_登录(客户端ID, 租户, 监听端口)`
- 返回值：逻辑型
- 说明：启动系统默认浏览器完成 OAuth 2.0 授权码 + PKCE 登录并等待回调（最长 300 秒），成功后用 DPAPI 保存令牌。默认权限为 offline_access User.Read Mail.ReadWrite Mail.Send；需要在 Microsoft Entra 注册公共客户端应用，并在“移动和桌面应用程序”平台登记 http://localhost 重定向 URI。租户可填 common、consumers、organizations、租户域名或租户 ID。
- 参数：
  - 客户端ID（文本型）：Microsoft Entra 应用（客户端）ID，必须是非空 GUID。
  - 租户（文本型）：租户标识；空文本按 common 处理。
  - 监听端口（整数型）：本地 OAuth 回调监听端口，0 表示自动分配空闲端口；范围 0 到 65535。
- 示例：

```
Graph_登录("你的应用客户端ID", "common", 0)
```


#### Graph_登出

- 签名：`Graph_登出()`
- 返回值：逻辑型
- 说明：清除内存会话并删除当前 DPAPI 令牌文件。

#### Graph_是否已登录

- 签名：`Graph_是否已登录()`
- 返回值：逻辑型
- 说明：加载持久化令牌并判断当前是否已有可用登录会话。

#### Graph_刷新令牌

- 签名：`Graph_刷新令牌()`
- 返回值：逻辑型
- 说明：使用保存的 Refresh Token 立即换取新 Access Token 并更新令牌文件；失败时写入中文错误。

#### Graph_取当前用户

- 签名：`Graph_取当前用户()`
- 返回值：文本型
- 说明：调用 GET /me 返回当前登录用户的 JSON 文本（id、displayName、userPrincipalName、mail）；失败返回空文本。

#### Graph_列出文件夹

- 签名：`Graph_列出文件夹()`
- 返回值：文本型
- 说明：调用 GET /me/mailFolders 返回最多 100 个邮件文件夹的 JSON 文本（id、displayName、父文件夹、总数、未读数）；失败返回空文本。

#### Graph_列出邮件

- 签名：`Graph_列出邮件(文件夹, 数量, 跳过)`
- 返回值：文本型
- 说明：按接收时间倒序列出指定文件夹邮件，返回 Graph JSON 文本（含 id、主题、发件人、收件人、时间、是否已读、是否有附件、摘要等）；失败返回空文本。
- 参数：
  - 文件夹（文本型）：文件夹 ID 或 well-known 名称（如 inbox、archive、deleteditems）；空文本表示 inbox。
  - 数量（整数型）：最多返回的邮件数；小于等于 0 按 20 处理，最大 100。
  - 跳过（整数型）：跳过的邮件条数，用于分页；负数按 0 处理。
- 示例：

```
Graph_列出邮件("inbox", 20, 0)
```


#### Graph_搜索邮件

- 签名：`Graph_搜索邮件(关键词, 数量)`
- 返回值：文本型
- 说明：在整个邮箱中调用 Graph $search 搜索邮件并返回 JSON 文本；失败返回空文本。
- 参数：
  - 关键词（文本型）：Graph 邮件搜索关键词，不能为空；按 Graph $search 语义匹配主题、发件人和正文等内容，支持 from:、subject: 等 KQL 语法。
  - 数量（整数型）：最多返回的邮件数；小于等于 0 按 20 处理，最大 100。
- 示例：

```
Graph_搜索邮件("subject:周报", 20)
```


#### Graph_取邮件

- 签名：`Graph_取邮件(邮件ID)`
- 返回值：文本型
- 说明：调用 GET /me/messages/{id} 取回邮件详情 JSON（包含正文、收件人、时间、附件标记和网页链接）；失败返回空文本。
- 参数：
  - 邮件ID（文本型）：Microsoft Graph 返回的邮件 ID，通常来自 Graph_列出邮件 或 Graph_搜索邮件 的结果 JSON。

#### Graph_取邮件正文

- 签名：`Graph_取邮件正文(邮件ID, 是否HTML)`
- 返回值：文本型
- 说明：按指定格式读取邮件正文并解码为可直接显示的文本；失败返回空文本，原因用 Graph_取错误 查看。
- 参数：
  - 邮件ID（文本型）：Microsoft Graph 返回的邮件 ID，通常来自 Graph_列出邮件 或 Graph_搜索邮件 的结果 JSON。
  - 是否HTML（逻辑型）：传真时请求并返回 HTML 正文；传假时请求纯文本正文。

#### Graph_列出附件

- 签名：`Graph_列出附件(邮件ID)`
- 返回值：文本型
- 说明：返回指定邮件附件的 JSON 列表（id、名称、类型、大小、是否内联）；失败返回空文本。
- 参数：
  - 邮件ID（文本型）：Microsoft Graph 返回的邮件 ID，通常来自 Graph_列出邮件 或 Graph_搜索邮件 的结果 JSON。

#### Graph_保存附件

- 签名：`Graph_保存附件(邮件ID, 附件ID, 保存路径)`
- 返回值：逻辑型
- 说明：下载文件附件并写入本地保存路径；只支持 fileAttachment，内嵌邮件项附件会返回中文错误。
- 参数：
  - 邮件ID（文本型）：Microsoft Graph 返回的邮件 ID，通常来自 Graph_列出邮件 或 Graph_搜索邮件 的结果 JSON。
  - 附件ID（文本型）：由 Graph_列出附件 返回的文件附件 ID。
  - 保存路径（文本型）：本地完整保存路径；目标目录必须已存在，同名文件会被覆盖。
- 示例：

```
Graph_保存附件("邮件ID", "附件ID", "C:/Temp/附件.bin")
```


#### Graph_发送邮件

- 签名：`Graph_发送邮件(收件人, 抄送, 主题, 正文, 是否HTML)`
- 返回值：逻辑型
- 说明：调用 POST /me/sendMail 发送普通邮件；至少需要一个有效收件人。
- 参数：
  - 收件人（文本型）：收件人邮箱地址列表，多个地址用分号、逗号或换行分隔；支持“显示名 <地址>”写法。
  - 抄送（文本型）：抄送地址列表，格式同收件人；可传空文本。
  - 主题（文本型）：邮件主题。
  - 正文（文本型）：邮件正文；按 是否HTML 决定按纯文本或 HTML 发送。
  - 是否HTML（逻辑型）：真按 HTML 正文发送，假按纯文本发送。
- 示例：

```
Graph_发送邮件("user@example.com", "", "测试主题", "你好，这是一封通过 Microsoft Graph 发送的测试邮件。", 假)
```


#### Graph_发送附件邮件

- 签名：`Graph_发送附件邮件(收件人, 抄送, 主题, 正文, 是否HTML, 附件列表)`
- 返回值：逻辑型
- 说明：创建草稿并上传附件后发送邮件：小附件走直接附件接口，大附件走上传会话，全部成功后发送草稿；任一步失败会清理草稿并返回假。附件列表须先在代码中声明为文本型数组变量再传入。
- 参数：
  - 收件人（文本型）：收件人邮箱地址列表，多个地址用分号、逗号或换行分隔。
  - 抄送（文本型）：抄送地址列表，格式同收件人；可传空文本。
  - 主题（文本型）：邮件主题。
  - 正文（文本型）：邮件正文；按 是否HTML 决定按纯文本或 HTML 发送。
  - 是否HTML（逻辑型）：真按 HTML 正文发送，假按纯文本发送。
  - 附件列表（数组）：附件完整路径的文本型数组；单个文件最大 100 MiB，大于 3 MiB 自动走 Graph 上传会话。

#### Graph_回复邮件

- 签名：`Graph_回复邮件(邮件ID, 正文, 是否HTML, 是否全部回复)`
- 返回值：逻辑型
- 说明：回复指定邮件或回复全部；正文为空时返回假。
- 参数：
  - 邮件ID（文本型）：Microsoft Graph 返回的邮件 ID，通常来自 Graph_列出邮件 或 Graph_搜索邮件 的结果 JSON。
  - 正文（文本型）：回复内容；按 是否HTML 决定按纯文本或 HTML 发送。
  - 是否HTML（逻辑型）：真按 HTML 回复，假按纯文本回复。
  - 是否全部回复（逻辑型）：假回复发件人；真执行 replyAll 回复全部收件人。

#### Graph_转发邮件

- 签名：`Graph_转发邮件(邮件ID, 收件人, 备注, 是否HTML)`
- 返回值：逻辑型
- 说明：转发指定邮件给一个或多个收件人，至少需要一个有效收件人。
- 参数：
  - 邮件ID（文本型）：Microsoft Graph 返回的邮件 ID，通常来自 Graph_列出邮件 或 Graph_搜索邮件 的结果 JSON。
  - 收件人（文本型）：转发目标邮箱地址列表，多个地址用分号、逗号或换行分隔。
  - 备注（文本型）：转发时附加的说明文本；可传空文本。
  - 是否HTML（逻辑型）：真按 HTML 解释备注，假按纯文本转换后发送。

#### Graph_标记已读

- 签名：`Graph_标记已读(邮件ID, 是否已读)`
- 返回值：逻辑型
- 说明：通过 PATCH /me/messages/{id} 修改邮件的 isRead 状态。
- 参数：
  - 邮件ID（文本型）：Microsoft Graph 返回的邮件 ID，通常来自 Graph_列出邮件 或 Graph_搜索邮件 的结果 JSON。
  - 是否已读（逻辑型）：真标记为已读，假标记为未读。

#### Graph_移动邮件

- 签名：`Graph_移动邮件(邮件ID, 目标文件夹)`
- 返回值：逻辑型
- 说明：通过 POST /me/messages/{id}/move 把邮件移动到指定文件夹。
- 参数：
  - 邮件ID（文本型）：Microsoft Graph 返回的邮件 ID，通常来自 Graph_列出邮件 或 Graph_搜索邮件 的结果 JSON。
  - 目标文件夹（文本型）：目标文件夹 ID 或 well-known 名称（如 archive、deleteditems、inbox）。

#### Graph_删除邮件

- 签名：`Graph_删除邮件(邮件ID)`
- 返回值：逻辑型
- 说明：通过 DELETE /me/messages/{id} 把邮件移入“已删除邮件”（Graph 语义）。
- 参数：
  - 邮件ID（文本型）：Microsoft Graph 返回的邮件 ID，通常来自 Graph_列出邮件 或 Graph_搜索邮件 的结果 JSON。

#### Graph_取错误

- 签名：`Graph_取错误()`
- 返回值：文本型
- 说明：返回当前线程最近一次 Microsoft Graph 操作的中文错误信息；成功调用后清空。

## 代码片段（共 1 条）

### Microsoft Graph 邮箱模块快速示例

插入Microsoft Graph 邮箱模块的基础调用示例。

```
Graph_设置令牌文件("C:/Temp/lingbuilder-graph.bin")
Graph_登录("你的应用客户端ID", "common", 0)
```

## 构建与运行依赖

**目标 windows-msvc-win32**


**目标 windows-msvc-x64**


## 更多帮助

- 在 IDE 中打开本模块详情页（模块面板点击模块名称），「接口」页签可搜索全部命令与参数说明。
- 命令行为以 IDE 内补全与悬停提示为准，二者与本文同源于模块清单。
