# Microsoft Graph 邮箱模块完整演示

- 模块 ID：`lingbuilder.net.microsoft-graph`
- 版本：`1.0.0`
- 类型：LingBuilder 内置模块
- 命令数：21
- 设计器控件数：0
- 分组数：2

## 使用方式

打开项目后按标签页查看命令分组。源码默认只展示并记录，不执行有副作用的调用；确认演示参数和运行环境后，勾选“允许实际执行”再点击对应分组按钮。

每条命令在 `MainWindow.lcpp` 中包含签名、功能、参数、返回类型和真实调用；结构化清单位于 `模块命令清单.json`。

## 模块说明

通过 Microsoft Graph v1.0 访问 Outlook.com / Microsoft 365 邮箱：OAuth 2.0 授权码 + PKCE 登录、DPAPI 加密令牌持久化与自动刷新，以及文件夹、邮件、附件读取、发送、回复、转发、标记、移动和删除。需要 Microsoft Entra 公共客户端应用；同步调用会阻塞当前线程。

## 命令清单

| # | 命令 | 签名 | 返回 | 说明 |
|---:|---|---|---|---|
| 1 | `Graph_设置令牌文件` | `Graph_设置令牌文件(文件路径)` | bool | 设置令牌文件路径并卸载当前内存会话；下次登录或访问时从新文件加载。 |
| 2 | `Graph_登录` | `Graph_登录(客户端ID, 租户, 监听端口)` | bool | 启动系统默认浏览器完成 OAuth 2.0 授权码 + PKCE 登录并等待回调（最长 300 秒），成功后用 DPAPI 保存令牌。默认权限为 offline_access User.Read Mail.ReadWrite Mail.Send；需要在 Microsoft Entra 注册公共客户端应用，并在“移动和桌面应用程序”平台登记 http://localhost 重定向 URI。租户可填 common、consumers、organizations、租户域名或租户 ID。 |
| 3 | `Graph_登出` | `Graph_登出()` | bool | 清除内存会话并删除当前 DPAPI 令牌文件。 |
| 4 | `Graph_是否已登录` | `Graph_是否已登录()` | bool | 加载持久化令牌并判断当前是否已有可用登录会话。 |
| 5 | `Graph_刷新令牌` | `Graph_刷新令牌()` | bool | 使用保存的 Refresh Token 立即换取新 Access Token 并更新令牌文件；失败时写入中文错误。 |
| 6 | `Graph_取当前用户` | `Graph_取当前用户()` | wideString | 调用 GET /me 返回当前登录用户的 JSON 文本（id、displayName、userPrincipalName、mail）；失败返回空文本。 |
| 7 | `Graph_列出文件夹` | `Graph_列出文件夹()` | wideString | 调用 GET /me/mailFolders 返回最多 100 个邮件文件夹的 JSON 文本（id、displayName、父文件夹、总数、未读数）；失败返回空文本。 |
| 8 | `Graph_列出邮件` | `Graph_列出邮件(文件夹, 数量, 跳过)` | wideString | 按接收时间倒序列出指定文件夹邮件，返回 Graph JSON 文本（含 id、主题、发件人、收件人、时间、是否已读、是否有附件、摘要等）；失败返回空文本。 |
| 9 | `Graph_搜索邮件` | `Graph_搜索邮件(关键词, 数量)` | wideString | 在整个邮箱中调用 Graph $search 搜索邮件并返回 JSON 文本；失败返回空文本。 |
| 10 | `Graph_取邮件` | `Graph_取邮件(邮件ID)` | wideString | 调用 GET /me/messages/{id} 取回邮件详情 JSON（包含正文、收件人、时间、附件标记和网页链接）；失败返回空文本。 |
| 11 | `Graph_取邮件正文` | `Graph_取邮件正文(邮件ID, 是否HTML)` | wideString | 按指定格式读取邮件正文并解码为可直接显示的文本；失败返回空文本，原因用 Graph_取错误 查看。 |
| 12 | `Graph_列出附件` | `Graph_列出附件(邮件ID)` | wideString | 返回指定邮件附件的 JSON 列表（id、名称、类型、大小、是否内联）；失败返回空文本。 |
| 13 | `Graph_保存附件` | `Graph_保存附件(邮件ID, 附件ID, 保存路径)` | bool | 下载文件附件并写入本地保存路径；只支持 fileAttachment，内嵌邮件项附件会返回中文错误。 |
| 14 | `Graph_发送邮件` | `Graph_发送邮件(收件人, 抄送, 主题, 正文, 是否HTML)` | bool | 调用 POST /me/sendMail 发送普通邮件；至少需要一个有效收件人。 |
| 15 | `Graph_发送附件邮件` | `Graph_发送附件邮件(收件人, 抄送, 主题, 正文, 是否HTML, 附件列表)` | bool | 创建草稿并上传附件后发送邮件：小附件走直接附件接口，大附件走上传会话，全部成功后发送草稿；任一步失败会清理草稿并返回假。附件列表须先在代码中声明为文本型数组变量再传入。 |
| 16 | `Graph_回复邮件` | `Graph_回复邮件(邮件ID, 正文, 是否HTML, 是否全部回复)` | bool | 回复指定邮件或回复全部；正文为空时返回假。 |
| 17 | `Graph_转发邮件` | `Graph_转发邮件(邮件ID, 收件人, 备注, 是否HTML)` | bool | 转发指定邮件给一个或多个收件人，至少需要一个有效收件人。 |
| 18 | `Graph_标记已读` | `Graph_标记已读(邮件ID, 是否已读)` | bool | 通过 PATCH /me/messages/{id} 修改邮件的 isRead 状态。 |
| 19 | `Graph_移动邮件` | `Graph_移动邮件(邮件ID, 目标文件夹)` | bool | 通过 POST /me/messages/{id}/move 把邮件移动到指定文件夹。 |
| 20 | `Graph_删除邮件` | `Graph_删除邮件(邮件ID)` | bool | 通过 DELETE /me/messages/{id} 把邮件移入“已删除邮件”（Graph 语义）。 |
| 21 | `Graph_取错误` | `Graph_取错误()` | wideString | 返回当前线程最近一次 Microsoft Graph 操作的中文错误信息；成功调用后清空。 |
