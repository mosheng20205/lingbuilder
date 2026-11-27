# 六项能力补全变更记录（CHANGELOG）

- 日期：2026-11-27
- 仓库：`T:\electron\lingbuilder`（工作区 `lingbuilder-electron` 0.8.48，Windows 11 + MSVC 18 / VS 18 Community）
- 施工依据：`T:\Rust\cloak\tools\tuite\lingma\docs\zcode-灵码六项能力补全提示词.md`
- 组织方式：主控先勘察、定契约并拆分文件域，4 个执行子 agent 并行落地（A=IMAP、B=HMAC、C=Base32、D=CDP 三项），主控逐个复核 diff 并亲自跑验证矩阵。

## 总览

| # | 能力 | 模块与版本 | 新增/修复 | 状态 |
| --- | --- | --- | --- | --- |
| 1 | IMAP 启用即编译失败 | `lingbuilder.net.imap` 1.0.0 → 1.0.1（`lingbuilder.net.pop3` 同批 1.0.1） | 修复 1 处 SChannel 调用 | 已修 |
| 2 | HMAC | `lingbuilder.crypto.hash` 1.1.0 → 1.2.0 | 新增 6 条命令 | 已交付 |
| 3 | Base32 | `lingbuilder.std.encoding` 1.0.0 → 1.1.0 | 新增 4 条命令 | 已交付 |
| 4 | CDP 等待类命令 | `lingbuilder.cdp.client` 3.1.0 → 3.2.0 | 新增 3 条命令 | 已交付 |
| 5 | 导航前注入脚本 | `lingbuilder.cdp.client` 3.2.0 | 新增 3 条命令 | 已交付 |
| 6 | Cookie 完整属性 | `lingbuilder.cdp.client` 3.2.0 | 新增 2 条命令（旧 `CDP_置Cookie` 内部转发） | 已交付 |

合计新增 18 条中文命令、37 个参数；内置模块命令总数 4632 → 4650。

## 1. IMAP 启用即编译失败（P0）

**改了什么**

- `electron/src/services/windowDesigner/mailClientRuntime.ts`：`LB_MailTlsHandshake` 内 `AcquireCredentialsHandleW(nullptr, UNISP_NAME_W, …)` 改为 `AcquireCredentialsHandleW(nullptr, const_cast<LPWSTR>(UNISP_NAME_W), …)`，上方加一行中文注释。`UNISP_NAME_W` 是 `const wchar_t[45]` 字面量，而 SDK 把该形参声明为 `LPWSTR`（非 const），MSVC 报 `C2664`。其余 SChannel 调用（`InitializeSecurityContextW`/`QueryContextAttributesW`/`EncryptMessage`/`DecryptMessage`/`FreeContextBuffer`/`FreeCredentialsHandle`）逐一核对无误，未动。
- `electron/src/services/modules/networkLibraryModules.ts`：`pop3`/`imap` 版本号 1.0.0 → 1.0.1 并注明修复原因；命令面不变。
- 新增 `electron/tests/mailClientRuntime.test.ts`（3 条用例：运行时片段含修复、`IMAP_连接` 命令表条目仍在、启用 IMAP 生成的 `lingbuilder_runtime.h` 带修复且可生成）。

**验收方式**

- 修复前用源码态 CLI 构建 IMAP 验证副本 `T:\tmp\lm-imap-verify`（用户工程副本 + 加回 `lingbuilder.net.imap 1.0.0`）：`ok=false`，`lingbuilder_runtime.h(5469): error C2664 … AcquireCredentialsHandleW … 无法将参数 2 从“const wchar_t [45]”转换为“LPWSTR”`，与提示词证据逐字一致。
- 修复后同一副本构建 `ok=true`、`compilerDiagnostics=[]`。
- 补充验证：POP3、IMAP、两者同启用 × Win32/x64 六组真实编译 0 error（POP3 与 IMAP 共用同一运行时，修复前同样编不过）。
- 运行期探针：对 `outlook.office365.com` 的 993/995 端口做一次 SSL 连接（故意用无效账号），IMAP 与 POP3 都拿到服务器的应用层应答（`A1 NO Basic authentication is disabled.` / `-ERR Basic authentication is disabled.`），说明 Schannel 握手与问候读取在真实网络下走通。

**已知限制**

- `IMAP_选择文件夹` 里 `std::string(folder.begin(), folder.end())` 把 `wchar_t` 截成 `char`，非 ASCII 文件夹名会丢字符（既有 `C4244` 告警，非 const 问题，本次未动）。
- 运行期探针约 1/4 的次数报「连接后未收到服务端问候」，IMAP 与 POP3 都出现过；属既有的运行时健壮性或网络波动问题，未定位，不在本次范围。
- 邮件运行时仍然「不校验服务器证书」（模块描述既有口径），本次未改。

## 2. HMAC（P0）

**改了什么**

- `electron/src/services/windowDesigner/cryptoRuntime.ts`：`HASH_RUNTIME` 末尾新增 Windows CNG 实现的 HMAC（`LB_CryptoHmacAlgorithm`、`LB_CryptoDigest`、`LB_CryptoHmac`、`LB_CryptoUtf8Bytes` 与 6 个命令入口）。
- `electron/src/services/modules/dataMediaModules.ts`：`lingbuilder.crypto.hash` 升 1.2.0，追加 6 条命令并补全逐参数中文说明。
- 新增 `electron/tests/cryptoHmac.test.ts`（6 条用例）与 `electron/scripts/smoke-crypto-hmac-native.ts`。

**新增命令**

```
字节集 哈希_HMAC_SHA1(字节集 密钥, 字节集 数据)          // 返回 20 字节原始 MAC
字节集 哈希_HMAC_SHA256(字节集 密钥, 字节集 数据)        // 返回 32 字节原始 MAC
文本型 哈希_HMAC_SHA1文本(文本型 密钥, 文本型 数据)      // UTF-8 入参，返回大写十六进制
文本型 哈希_HMAC_SHA256文本(文本型 密钥, 文本型 数据)
字节集 哈希_HMAC(文本型 算法, 字节集 密钥, 字节集 数据)   // SHA1/SHA256/SHA384/SHA512/MD5
文本型 哈希_取错误()                                      // 契约要求空密钥报中文错误，新增的错误出口
```

**验收方式**

- `node --import tsx --test tests/cryptoHmac.test.ts`：6/6。
- `npx tsx scripts/smoke-crypto-hmac-native.ts`：Win32 + x64 编译通过，两个平台的 exe 各 96 条断言全过；期望值由 Node `node:crypto` 的 `createHmac` 现算，覆盖 RFC 4231 测试向量、五种算法、131 字节长密钥、空数据、空密钥与未知算法的中文错误。
- 与 Base32 联合：`npx tsx scripts/smoke-totp-native.ts` 用纯 `.lcpp` 写法算 RFC 6238 附录 B 六个时间点的动态口令，Win32 + x64 全部命中（T=59 → `94287082`）。

**已知限制**

- `哈希_取错误` 是进程级静态文本（与 `密码_取错误`/`对称_取错误` 同一模式），多线程并发调用后读取可能被其它线程覆盖。
- CNG 的 HMAC 句柄自身也会对超长密钥做摘要，运行时里的显式预处理在行为上是冗余的（保留是为了不依赖该实现细节）。
- MD5/SHA-1 仅用于兼容，命令说明已写明不得用于新的安全协议。

## 3. Base32（P0）

**改了什么**

- `electron/src/services/windowDesigner/standardLibraryRuntime.ts`：`ENCODING_RUNTIME` 内 `编码_Base64解码` 之后新增 Base32 编解码（与 Base64 同处一个片段；提示词写的 `textCodecsRuntime.ts` 是代码页内核，不是 Base64 所在位置，按实况落在这里）。
- `electron/src/services/modules/standardLibraryModules.ts`：`lingbuilder.std.encoding` 升 1.1.0，追加 4 条命令，模块描述与标签补 Base32。
- 新增 `electron/tests/base32.test.ts`（5 条用例）与 `electron/scripts/smoke-base32-native.ts`。

**新增命令**

```
字节集 编码_Base32解码(文本型 Base32文本)   // 容忍空格/换行/制表/'-'、大小写不敏感、'=' 可省；非法返回空字节集
文本型 编码_Base32编码(字节集 数据)         // 大写、带 '=' 补齐
逻辑型 编码_是否Base32(文本型 文本)
文本型 编码_取错误()                        // 契约点名要用它报错，但全仓原本不存在，新增
```

**验收方式**

- `node --import tsx --test tests/base32.test.ts`：5/5。
- `npx tsx scripts/smoke-base32-native.ts`：Win32 + x64，39 条断言全过——`"JBSWY3DPEBLW64TMMQ======" ↔ "Hello World"`、RFC 4648 七个向量、小写/带空白/无补齐三种写法、空文本、非法字符、等号在中间、长度非法、`编码_是否Base32` 真假。

**已知限制**

- 宽松解码：末尾不足 8 比特的残余位直接忽略，不做规范化校验。
- 只支持 RFC 4648 标准字母表，不支持 Extended Hex（Base32hex）变体。
- `编码_取错误` 同样是进程级静态文本。

## 4. CDP 等待类命令（P1）

**改了什么**

- `electron/src/services/windowDesigner/cdpClientRuntime.ts`：新增 `PollWait` 状态表、`PendingKind::WaitPoll`、`StartPollWait`/`CheckPollWaits`/`HandlePollResponse`/`FailPollWaitsForPage`；看门狗在有等待时按 100 毫秒节拍推进（无等待时仍是原来的 500 毫秒）；`PageSession` 记录主帧 `loaderId` 用于识别跨文档导航（附加的已加载页面在登记首个等待时经 `Page.getFrameTree` 播种，`PendingKind::MainFrameLoader`）；导航命令、`Page.frameNavigated`、`ReleasePage` 三处打断未决等待。
- `electron/src/services/modules/cdpClientModule.ts`：登记 3 条命令。
- 新增 `electron/tests/cdpWaitCommands.test.ts`。

**新增命令**

```
逻辑型 CDP_等待选择器(页面, 选择器, 超时秒, &完成)     // 命中「命令完成」事件文本=元素数量；超时「命令失败」事件文本=「等待选择器超时：<选择器>」
逻辑型 CDP_等待脚本为真(页面, 脚本, 超时秒, &完成)     // 脚本返回真值即完成，事件文本=返回值文本
逻辑型 CDP_等待元素可用(元素, 超时秒, &完成)           // 可见且未 disabled，事件文本=选择器
```

**验收方式**

- `tests/cdpWaitCommands.test.ts`：命令契约（名称/参数顺序与类型/返回类型/处理器签名/类别）、运行时片段（文案、探测脚本、150 毫秒轮询、看门狗节拍、三处导航打断点、页面关闭打断）、`.lcpp` 调用生成、new_emoji 后端静态包装。
- 真机：`npx tsx scripts/smoke-cdp-wait-inject-cookie-native.ts`（无头 Edge 事件链）覆盖超时文案、延后命中、脚本为真、元素可用（disabled 解除与重新可见）、恒假超时、脚本异常容忍到超时、同文档导航不打断、页面脚本跨文档导航打断、模块导航命令打断、页面关闭打断、附加已有页面后首次跨文档导航打断（负向对照：关掉懒播种后该场景失败在「等待选择器超时」）。

**已知限制**

- 页面发生跨文档导航或被关闭时等待立即失败（按提示词的「避免悬挂」口径），所以等待必须放在 `CDP_打开网址` 的完成处理器里发起。
- `CDP_等待脚本为真` 的脚本必须同步返回值，不支持 Promise（探测不带 `awaitPromise`）。
- 轮询靠 `Runtime.evaluate`，页面正在导航时脚本会抛异常，按「尚未就绪」继续轮询。
- 同一页面可以同时挂多个等待，没有去重或取消命令。

## 5. 导航前注入脚本（P1）

**改了什么**

- `electron/src/services/windowDesigner/cdpClientRuntime.ts`：`PendingKind::NewDocumentScript`、同步形态的安装等待块 `NewDocumentScriptInstall`、`AddNewDocumentScriptSync`/`AddNewDocumentScriptAsync`/`RemoveNewDocumentScripts`；`PageSession.newDocumentScripts` 按页面保存标识。
- `electron/src/services/modules/cdpClientModule.ts`：登记 3 条命令。
- 新增 `electron/tests/cdpInject.test.ts`。

**新增命令**

```
文本型 CDP_注入新文档脚本(页面, 脚本)                 // 同步返回脚本标识（失败/超时返回空文本）
逻辑型 CDP_清除新文档脚本(页面)                       // 清掉该页面全部注入
逻辑型 CDP_注入新文档脚本完成(页面, 脚本, &完成)       // 事件文本=脚本标识
```

**验收方式**

- `tests/cdpInject.test.ts`：命令契约、运行时片段含 `addScriptToEvaluateOnNewDocument`/`removeScriptToEvaluateOnNewDocument`、`.lcpp` 调用生成。
- 真机：同步形态返回非空标识；导航到新页面后，页面自身的内联脚本读到了注入脚本写入的标记（证明注入早于页面脚本执行，`document.readyState` 为 `loading`）；`CDP_清除新文档脚本` 后再导航标记消失；异步形态的事件文本是标识且注入生效、清除后失效。

**已知限制**

- 同步形态在调用线程阻塞等待浏览器确认，上限 `min(CDP_设置命令超时, 5000)` 毫秒；在界面线程调用会短暂冻结窗口。
- 注入只作用于该页面的主会话，OOPIF 子 frame 会话不会重放。
- 注入脚本不会在当前已加载的文档里执行，只对之后的新文档生效。
- 用户代码直接 `ExitProcess` 退出时不走 C++ 析构，`CDP_启动浏览器` 拉起的无头浏览器会残留；退出前应先 `CDP_停止浏览器` 或 `CDP_停止全部浏览器`。

## 6. Cookie 完整属性（P1）

**改了什么**

- `electron/src/services/windowDesigner/cdpClientRuntime.ts`：`SetCookiesFromJson`（解析 CookieJSON、逐条归一化、串行发送 `Network.setCookie`、汇总完成事件）、ISO8601→Unix 秒的纯算术解析、`PendingKind::CookieBatchItem` 与 `CookieBatch` 状态；旧 `SetCookie` 改为内部转发（`legacyEvent=真` 时事件文案与旧行为逐字一致）。
- `electron/src/services/modules/cdpClientModule.ts`：登记 2 条命令。
- 新增 `electron/tests/cdpCookie.test.ts`。

**新增命令**

```
逻辑型 CDP_置Cookie完整(连接, CookieJSON, &完成)
逻辑型 CDP_批量置Cookie(连接, CookieJSON, &完成)     // 语义同上，明确多条
```

**验收方式**

- `tests/cdpCookie.test.ts`：命令契约、运行时片段含四类入口文案与分支标记、`.lcpp` 调用生成、旧 `CDP_置Cookie` 规格原样保留。
- 真机：一次写入 4 条（url 版带 `expires`/`secure`/`httpOnly`/`sameSite`、domain+path+ISO8601 版、url 与 domain 同给、缺 `name`），完成事件文本为 `{"成功":3,"失败":1,"错误":["第 4 条缺少 name 或 value 字段（都必须是文本）。"]}`；`CDP_取Cookie` 读回后逐项核对 `expires`/`httpOnly`/`secure`/`sameSite`/`path`；url 与 domain 同给时按 domain+path 落盘；单对象批次摘要；非法 JSON 同步返回假且不触发处理器；全部失败为「命令失败」；旧 `CDP_置Cookie` 仍是「命令完成」且事件文本为空。

**已知限制**

- CookieJSON 为空、不是合法 JSON、不是对象/数组、数组为空时命令同步返回假，不触发完成处理器。
- 依赖该连接上有活动页面会话（与 `CDP_置Cookie` 相同）。
- 其它 `Network.setCookie` 字段原样透传，由浏览器校验，运行时不做预检。
- Chromium 会把 Cookie 过期时间钳制在「当前时间 + 400 天」以内：真机写 `2030-01-01T00:00:00Z`，`CDP_取Cookie` 读回的是「当前 + 400 天」（ISO8601 解析本身正确）。

## 额外修复（提示词六项之外，真机冒烟与复核发现）

**1. 关闭最新页面后连接级 Cookie/Storage 命令全部失败。** `RecentPageSessionForConnection` 选「最新且仍附加」的页面会话，但 `CDP_关闭页面` 释放页面后，该会话要等浏览器的 `Target.detachedFromTarget` 事件到达才标记分离；这段时间它看起来仍是 attached，`Network.setCookie` 被发到已关闭的页面（真机报 `CDP 目标会话已分离` / `Session with given id not found`）。旧的 `CDP_置Cookie`/`CDP_取Cookie` 同样受影响。修法：路由时跳过所属页面已释放的会话（`electron/src/services/windowDesigner/cdpClientRuntime.ts` 的 `RecentPageSessionForConnection`；新增 `tests/cdpSessionRouting.test.ts`）。主控补丁。

**2. `CDP_附加页面` 之后第一次跨文档导航不打断等待。** 跨文档导航靠「主帧 `loaderId` 与上次 `Page.frameNavigated` 记录不同」判别；`CDP_附加页面` 附加的是已加载完的页面，之后第一次导航时还没有记录，等待要等第二次导航才会被打断（`CDP_新建页面` 不受影响）。修法：登记等待时若主帧 loader 未知，先发一次 `Page.getFrameTree` 播种（`PendingKind::MainFrameLoader`），响应只在仍未观察到 `frameNavigated` 时写入。执行子 agent 在复核时发现并修复，主控补了真机场景与负向对照（关掉懒播种后该场景按预期失败）。

## 与施工提示词的偏差

1. Base32 落在 `standardLibraryRuntime.ts` + `standardLibraryModules.ts`，不是提示词写的 `textCodecsRuntime.ts`（`编码_Base64编码` 实际在这里）。
2. 提示词第 5 章的源码态 CLI 命令直接跑会报「LingBuilder 默认窗口图标资源缺失」；本次验证都带 `LINGBUILDER_RESOURCE_ROOT` 指向安装目录 `resources`（只读引用，不改安装目录）。
3. 契约里的 `编码_取错误()` 与「密钥为空报中文错误」在全仓没有现成出口，分别新增了 `编码_取错误` 与 `哈希_取错误` 两条命令。
4. CDP 三项落在同两个文件，无法拆给多个子 agent，由一个子 agent 承担。
5. 模块版本号按仓库惯例随能力推进（提示词未要求）。
6. 子 agent 模型档位无法通过工具指定，实际使用的模型以运行环境为准。
7. demo 没有按提示词全量重跑生成器，而是按模块重生成（`--module lingbuilder.cdp.client` 等五个）。全量 `--verify-only` 当时在本机有两处与本次无关的既有漂移（见「验证结果」第 1 步），全量重跑会把无关模块的 demo 一起改写、混进本次 diff；两处漂移在交付后按用户要求单独修掉（见文末「交付后追加」）。
8. CDP 子 agent 中途因 5 小时用量上限中断，没有出完整回报；它最后一次写入的代码由主控复核 diff、跑单测（12/12）、既有 `smoke-cdp-native` 与新增真机场景后收下。
9. 提示词规定的用户工程回归构建（在工程原目录执行）会给工程目录的 `.lingbuilder/ai-bridge-log.jsonl` 追加审计记录（CLI 构建走 AI Bridge 通道）；源码、配置、设计器模型等其余 30 个文件逐字节未变（见「验证结果」第 2 步）。

## 公共同步

- 测试挂载：`electron/package.json` 的 `test:lingcpp` 追加 7 个新测试文件，并把原本未挂载的 `tests/cdpClientRuntime.test.ts` 一并挂上（命令数断言 161→169、版本 3.2.0）；新增 4 个 `smoke:*` 脚本入口。
- 规则手册：`LingBuilder AI 规则手册.md` 新增 11.12 节并更新 CDP 模块条目。
- MCP：`electron/src/services/aiBridge/mcpServer.ts` 的 `MCP_INSTRUCTIONS` 第 20 条新增 ㉕；`tests/aiBridge.test.ts` 追加关键词断言。
- demo：`examples/module-demos/{crypto.hash,std.encoding,cdp.client,net.imap,net.pop3}` 的清单、示例源码与 README 重新生成；`scripts/generate-module-demos.ts` 给 crypto.hash 与 std.encoding 各加一个「一键演示」按钮（沿用 archive 的先例）；`win32.common-controls` 的 demo 在交付后按用户要求补齐三条表格勾选命令（见文末「交付后追加」），校验器对行尾归一。
- 文档：`electron/docs/modules/{crypto-hash,std-encoding,imap,pop3}/README.md` 重新生成；`electron/docs/modules/cdp-client/README.md`（手工维护）补三节；`electron/README.md` 追加批次条目；`docs/MODULE_ENCAPSULATION_CHECKLIST.md` 计数与模块行；`docs/FUTURE_OPTIMIZATIONS.md` 登记遗留项；`AGENTS.md` 追加批次条目。
- 审计基线：`tests/modules.test.ts` 两组基线按 `auditControlReferenceManifests` 实算写回（内置 108/4650/8672，摘要 `49aae72d`/`bf0c7769`；全量 122/8788/21044，摘要 `8faed19c`/`4e90befa`）。这是本机工作区的数字（含其它会话在途的 CEF3 +10 参数）；提交进库的基线按「HEAD + 仅本次改动」的副本实算，是内置 4650/8662（`3ea3d7f7`/`41758a49`）、全量 8788/21034（`4a479f7e`/`ac8c418a`），见文末「交付后追加」第 3 条。
- 混合归属提醒：`electron/package.json`、`tests/aiBridge.test.ts`、`tests/modules.test.ts`、`src/services/aiBridge/mcpServer.ts`、`docs/FUTURE_OPTIMIZATIONS.md`、`electron/README.md` 在本次开工前就带着其它会话的未提交改动，本次只做了追加；提交时已按 hunk 挑选，没有整文件提交（见文末「交付后追加」第 3 条）。

## 验证结果（主控亲自跑，原始输出摘要）

最终状态下完整跑了一遍（20:02:24 → 20:07:06，15 步全部 exit=0）；此前 19:48:59 → 19:55:00 跑过第一遍，差异处单独注明。原始日志属于临时产物，已按用户要求清理，本节保留的是输出摘要。

**0) 类型与单测**

- `npm run lint -w lingbuilder-electron`：exit=0。
- `npm run test:lingcpp -w lingbuilder-electron`：exit=0；pretest 257/257，主套件 1639/1639（改动前基线 1605/1605，新增 34 条用例：邮件 3、HMAC 6、Base32 5、CDP 等待 4、注入 3、Cookie 4、会话路由 1、既有 `cdpClientRuntime` 8）。

**1) 生成器/命令表一致性**

- `npx tsx scripts/generate-builtin-module-docs.ts --check`：`--check 通过：64 篇生成文档与清单同步，全部登记文件存在。`
- demo 按模块 `--verify-only`：cdp.client 169 条、crypto.hash 28 条、std.encoding 36 条、net.imap 15 条、net.pop3 18 条，全部「模块演示验证通过」。
- **全量 `npx tsx scripts/generate-module-demos.ts --verify-only`：交付时失败（exit=1），与本次无关；交付后已修，现在通过。** 当时原文：`Error: lingbuilder.new_emoji.ui 演示缺少命令：NE_创建窗口、NE_创建深色窗口、…`。原因一：`examples/module-demos/lingbuilder.new_emoji.ui/src/MainWindow.lcpp` 在本机工作区是 CRLF（112 个 demo 里唯一一个，git 检出所致），校验器按「`// 命令ID：xxx` + LF」匹配，4025 条被整批判缺少。用一个只读内存垫片把这个文件的行尾异常排除后，全量对拍越过 new_emoji，停在 `lingbuilder.win32.common-controls 演示缺少命令：表格_取勾选行数、表格_取勾选行键、表格_删除勾选行`——原因二：这三条是 2026-10-31 批次加的，HEAD 的 demo 里就没有。修法见文末「交付后追加」。

**2) 用户工程回归构建（只读验证）**

- `node electron/dist/cli.cjs project build --request C:\tmp\req.json --workspace T:\Rust\cloak\tools\tuite\lingma --yes --json`（带 `LINGBUILDER_RESOURCE_ROOT`）：`ok=true`、`stage=build`、`compilerDiagnostics=[]`，exit=0。
- 工程文件对拍：构建前后对 31 个文件做 SHA-256，30 个逐字节一致（源码、配置、设计器模型、文档）；唯一变化的是 `.lingbuilder/ai-bridge-log.jsonl`，被追加了 2 条 `build.run` 审计记录（19:54:15 与 20:06:53，两轮各一条），是该命令自身走 AI Bridge 审计通道的副作用。验证前的内容就是该文件现在的第 1～7 行（逐字节核对过）；验证后已按用户要求还原（见文末「交付后追加」第 3 条）。

**3) IMAP 验证副本构建（`T:\tmp\lm-imap-verify`）**

- 修复前（改动前构建的 CLI）：`ok=false`，`lingbuilder_runtime.h(5469): error C2664: “SECURITY_STATUS AcquireCredentialsHandleW(LPWSTR,LPWSTR,…)”: 无法将参数 2 从“const wchar_t [45]”转换为“LPWSTR”`。
- 修复后（清空构建目录的干净构建）：`ok=true`、exit=0，`compilerDiagnostics` 里只有 1 条 warning：`C4244 “=”: 从“const wchar_t”转换到“char”，可能丢失数据`（来自既有的 `IMAP_选择文件夹`，不是错误，非本次范围）。

**4) 生成物抽查**

- IMAP 副本 `lingbuilder_runtime.h` 第 5548 行：`if (AcquireCredentialsHandleW(nullptr, const_cast<LPWSTR>(UNISP_NAME_W), SECPKG_CRED_OUTBOUND, …`；未修复形态 `AcquireCredentialsHandleW(nullptr, UNISP_NAME_W` 0 行。（提示词记的 5469 是修复前的行号，前面多出 HMAC/Base32 片段后下移。）
- 用户工程 `lingbuilder_runtime.h`：`HMAC` 13 行（首行 5566）、`Base32` 14 行（首行 3085）、`addScriptToEvaluateOnNewDocument` 5 行（首行 9254）；`const_cast<LPWSTR>(UNISP_NAME_W)` 0 行——用户工程没有启用 imap，属正常。

**原生冒烟（真实 MSVC 编译 + 运行，最终状态）**

| 冒烟 | 结果 |
| --- | --- |
| `smoke:crypto-hmac-native` | Win32 + x64 编译成功，两平台各 `checks=96 / OK` |
| `smoke:base32-native` | Win32 + x64 编译成功（零警告），两平台 `OK` |
| `smoke:totp-native` | Win32 + x64 退出码 0；六向量 `59→94287082`、`1111111109→07081804`、`1111111111→14050471`、`1234567890→89005924`、`2000000000→69279037`、`20000000000→65353130` |
| `smoke:cdp-wait-inject-cookie-native` | x64 退出码 0，22 项检查；摘要 `命令完成｜{"成功":3,"失败":1,"错误":["第 4 条缺少 name 或 value 字段（都必须是文本）。"]}`、单对象 `{"成功":1,"失败":0,"错误":[]}`、全失败 `命令失败｜{"成功":0,"失败":1,"错误":["第 1 条必须提供 url 或 domain。"]}`、旧命令 `命令完成｜`（空文本） |
| `smoke:cdp-native`（既有） | `ok=true`，Win32 + x64，22 项检查。第一轮退出码为 1：冒烟本体已打印 `"ok": true`，挂在脚本末尾删除无头 Edge 临时 profile 的 EBUSY（`Functional SAN Data` 仍被占用），属既有脚本清理逻辑的偶发问题 |
| `smoke:crypto-native`（既有） | `ok=true`，Win32 + x64，`OK` |

**CLI 与 MCP**

- `npm run build:cli -w lingbuilder-electron` 后 `node electron/dist/cli.cjs --version`：`LingBuilder CLI 0.8.48`。
- `dist/cli.cjs` 含 `哈希_HMAC_SHA1文本`、`编码_Base32解码`、`CDP_等待选择器`、`CDP_注入新文档脚本`、`CDP_置Cookie完整`、`const_cast<LPWSTR>(UNISP_NAME_W)` 六个标记。
- stdio 握手（`npx tsx scripts/smoke-module-access-instructions.ts`）：`SMOKE_OK`，21 项 PASS。

**邮件运行期探针（额外）**

用修复后的代码对 `outlook.office365.com` 的 993/995 端口各做一次 SSL 连接（无效账号）：IMAP 得到 `IMAP 服务端拒绝：A1 NO Basic authentication is disabled.`，POP3 得到 `POP3 服务端拒绝：-ERR Basic authentication is disabled.`，说明 Schannel 握手与问候读取在真实网络下走通。四次探针里有一次报「连接后未收到服务端问候」（IMAP、POP3 都出现过），原因未定位。

## 遗留与风险

- 提示词 README 第 7~12 项（P2 备选）没有做：工作线程→界面线程同步投递、`IMAP_搜索`、`窗口_置顶`、纯 WinHTTP 路径的 SOCKS5、`列表视图_清空`/`列表视图_删除列`、CLI `project diagnose` 的 `WorkspacePathPolicyError`。
- 全量 demo 对拍的两处既有漂移已按用户要求修掉（见文末「交付后追加」）。
- IMAP/POP3 运行期问候读取偶发失败、`IMAP_选择文件夹` 的 `wchar_t→char` 截断、邮件运行时不校验服务器证书，都是既有问题。
- 内置文档门禁有一个既有的换行缺陷（提交前验证时发现，提交后已按用户要求修掉，见文末「交付后追加」第 4 条）：`scripts/generate-builtin-module-docs.ts` 的 `auditBuiltinModuleDocs` 用 `actual !== expected` 逐字节比对，不归一行尾；`core.autocrlf=true` 下任何干净检出（或拉取后改写过这些文档）都会让 `内置模块文档门禁` 转红，重跑 `npm run module:builtin-docs` 即恢复。修法是比对前把 `actual` 的 `\r\n` 归一成 `\n`，与 demo 校验器本次的修法相同。

**4. 修掉内置文档门禁的换行缺陷**（提交 `cd8d31c` 之后，按用户要求）

- `electron/scripts/generate-builtin-module-docs.ts`：新增 `isBuiltinModuleDocInSync(actualText, expectedText)`，两边行尾归一到 LF 再比较；`auditBuiltinModuleDocs` 的 `--check` 比对与生成模式里「内容是否需要重写」的判断都改用它（CRLF 检出的文档内容同步时不再被重写）。
- `electron/tests/modules.test.ts`：新增用例「内置模块文档门禁对 CRLF 检出不误报：比对前归一行尾，真实内容漂移仍然报错」——把 64 篇生成文档全部写成 CRLF 放进临时目录，审计应当通过；再给第一篇追加一行真实内容，审计应当恰好只报那一篇。临时目录在 `finally` 里删除。
- 验证：修复后两条门禁用例都通过（`tests 2 | pass 2 | fail 0`）；主工作区 `npx tsx scripts/generate-builtin-module-docs.ts --check` → `--check 通过：64 篇生成文档与清单同步，全部登记文件存在。`。负向对照：把 `isBuiltinModuleDocInSync` 临时改回逐字节比对，新用例失败、原门禁用例通过（`tests 2 | pass 1 | fail 1`），随后逐字节恢复源文件。

## P2 备选六项（2026-11-27 同日晚追加，未提交）

施工提示词第 4 章的「P2 备选」六项，按与 P0/P1 相同的「契约 + 测试 + demo + 文档」标准收口。主控定契约并划分文件域，五个执行子 agent 并行落地（A 线程同步投递、B IMAP 搜索、C Win32 两条、D HTTP 代理、E CLI 诊断），主控逐个复核 diff、补跨文件缺口，并亲自重跑它们的测试与冒烟。逐项的用户视角说明见 `docs/受限能力补全交付文档.md` 第四节。

| # | 能力 | 模块与版本 | 结果 |
| --- | --- | --- | --- |
| 7 | 工作线程 → 界面线程同步投递 | `lingbuilder.threading` 2.1.0 → 2.2.0 | 新增 `界面_执行并等待` |
| 8 | IMAP SEARCH | `lingbuilder.net.imap` 1.0.1 → 1.1.0 | 新增 `IMAP_搜索` |
| 9 | 窗口置顶 | `lingbuilder.win32.window-utils` | 新增 `窗口_置顶` |
| 10 | 纯 WinHTTP 路径 SOCKS5 | `lingbuilder.net.http-client` 2.3.0 → 2.4.0 | 内置本地中继 |
| 11 | 列表视图清空 / 删列 | `lingbuilder.win32.common-controls` | 新增 `列表视图_清空`（用户定案）；`列表视图_删除列` 早已存在 |
| 12 | CLI `project diagnose` 只传 projectId | `AiBridgeService` | 改做项目级诊断 |

### 7. `界面_执行并等待`

- **改了什么**：`electron/src/services/modules/threadingModule.ts` 追加一条命令（`synchronized` 调用形态，处理器展开为捕获窗口 `this` 的 lambda）；`electron/src/services/windowDesigner/threadingRuntime.ts` 新增同步投递请求的状态机（`LingThreadUiSyncRequest`），请求进入 owner 的界面回调队列、仍由 `WM_LINGBUILDER_THREAD_UI_UPDATE` 排空执行，没有新增消息号；`RegisterOwner` 记录界面线程 id 用来判断「调用方是不是界面线程」，`ExecuteTask` 维护 `currentOwner_`，`ShutdownOwner` 把未执行的请求置假并唤醒。
- **跨文件缺口**：`electron/src/services/modules/manifest.ts` 的清单校验原本要求 `variadicParameterIndex` 指向真实变参，这条命令没有变参尾会被判非法；放行「synchronized + 索引等于参数个数 + 无变参」这一种形态，既有负向用例仍按预期报错。
- **验收**：`tests/threadingUiSyncDispatch.test.ts` 4/4；`smoke-threading-ui-sync-native` Win32 + x64——界面线程直调与嵌套直调、工作线程调用且界面副作用可见、超时返回假（约 312 毫秒）、未开始即超时的处理器没有补执行、8 线程并发 8/8、关窗时 3 个等待线程全部返回假且进程退出码 0。
- **已知限制**：见交付文档第 7 条（只在受管工作处理器或界面线程里可用；界面事件里阻塞等待会调用本命令的任务会互相卡死到超时；处理器的返回值被丢弃）。

### 8. `IMAP_搜索`

- **改了什么**：`networkLibraryModules.ts` 的 IMAP 模块升 1.1.0 并追加命令；`mailClientRuntime.ts` 给 `LB_ImapCommand` 加可选的字面量片段（同步字面量 + 续行处理），新增条件切分、序号收集与 JSON 输出三个函数。`IMAP_搜索(条件)` 同步返回序号数组的 JSON 文本；含非 ASCII 的条件自动 `CHARSET UTF-8` 并按同步字面量发送；空条件、含回车换行、自带 `{N}` 标记在本地拒绝。
- **验收**：`tests/imapSearch.test.ts` 6/6、`tests/mailClientRuntime.test.ts` 3/3；`smoke-imap-search-native` 用 Node 起的假 IMAP 明文服务器，Win32 + x64 各 35 条断言。
- **顺带发现、没改**：`IMAP_连接` 不清读缓冲与 TLS 缓冲，可能是「连接后未收到服务端问候」偶发失败的来源之一。

### 9. `窗口_置顶`

- **改了什么**：`systemLibraryModules.ts` 与 `systemLibraryRuntime.ts` 各加一行，与 `窗口_置前台(窗口句柄)` 同族；不做免句柄形态（「当前窗口自身命令」族在 new_emoji 后端另有契约白名单）。
- **验收**：`tests/win32Topmost.test.ts` 7/7；冒烟 Win32 + x64 各 33 条断言里的 11 条置顶断言。

### 10. 纯 WinHTTP 路径的 SOCKS5

- **改了什么**：`httpClientRuntime.ts` 的运行时片段开头新增 `LingHttpClientSocks5Relay`（本地 SOCKS5→HTTP 中继）与三处接入（`EnsureSession` 的客户端级 socks 分支、`Execute` 的请求级 socks 分支、`ReportSocksFailureIfMatched` 失败回填）；`httpClientModule.ts` 升 2.4.0 并改四条代理命令的说明。命令面不变。
- **实测前提（探针验证）**：WinHTTP 对回环目标无条件直连；明文请求经代理是绝对 URI 请求行，同一会话会复用代理连接（3 请求 1 连接）；`socks5://` 原样传入报 12029 且代理零连接；CONNECT 被回 502 时 WinHTTP 当成请求响应。中继对明文请求与响应两侧都加 `Connection: close` 后实测 3 请求 3 连接。
- **主控复核时加固**：套接字「先摘出在途表再关闭、全程只关闭一次」；正常 EOF 只向对端传播半关闭；泵的 `send` 按已发送字节数循环发完。
- **验收**：`tests/httpClientSocks5.test.ts` 3/3、`tests/httpClientRuntime.test.ts` 5/5；`smoke-http-socks5-native` Win32 + x64 各 15 条断言（含经 CONNECT 隧道访问公网 HTTPS 与入站连接数等于明文请求数）；既有 `smoke-http-client-native` 在改动后通过——它的标记检查原本在 `main.cpp` 里找运行时类，运行时片段早已落到 `lingbuilder_runtime.h`，一跑就报「缺少 class LingHttpClientRuntime」，已改为两处合起来找。
- **取舍**：中继不做代理鉴权——2026-11-27 用户定案以体验为先，不加令牌握手；回环目标在该路径下直连；绕过列表对 SOCKS5 不生效；`socks5://` 与 `socks5h://` 都交给代理解析；代理主机名只支持 ASCII。

### 11. 列表视图清空 / 删列

- **实情**：`列表视图_删除列(控件名, 列索引)` 一直在 `win32.common-controls`（`listViewApiCatalog.ts`），默认的「内容」列可以删；清空有通用的 `控件_清空项目(控件名)`（win32.basic，五种集合控件通吃）。主控最初按硬红线「不许编造已在别处存在的同义命令」没有新增 `列表视图_清空`；用户定案要加，遂补上专用命令。
- **改了什么**：`electron/src/services/modules/builtinModules.ts` 的 common-controls 命令表与 binding 各加一条 `列表视图_清空(控件名)`（controlRef / ListView，与 `列表视图_删除行` 的控件声明逐字段一致）；`electron/src/services/windowDesigner/lingCppWin32Project.ts` 新增运行时（非 ListView 返回假；普通模式 `ListView_DeleteAllItems`，虚拟模式清行仓并把行数置 0，与 `控件_清空项目` 的 ListView 分支同语义）；`builtinModules.ts` 里 `控件_清空项目` 与 `listViewApiCatalog.ts` 里 `列表视图_删除列` 的说明写清用途；`electron/docs/modules/win32-common-controls/README.md` 加一节说明两条清空命令并存、按需选用。
- **验收**：`tests/win32ListViewClearDeleteColumn.test.ts` 新增「列表视图_清空」用例（5 条测试），钉住命令表、binding、controlRef 声明、两种模式的运行时与裸名 DSL 翻译；冒烟 `smoke-win32-topmost-listview-native` 新增 5 条断言（普通模式加 2 行清空归 0、空表清空返回真、虚拟模式行仓清空），Win32 + x64 全过。
- **顺带发现、没改**：删到 0 列后 `列表视图_取列数` 仍返回 1。

### 12. CLI `project diagnose`

- **根因**：不是校验没对齐——diagnose 对应的服务是单文件接口，无条件读请求体里的 `filePath`，只传 projectId 时 `readFile(undefined)` 落到路径策略的「路径不能为空」。
- **改了什么**：`electron/src/services/aiBridge/aiBridgeService.ts` 的 `getLingCppDiagnostics` 入口分派——请求体没给 `filePath` 时走新增的 `getProjectLingCppDiagnostics`（源码集合与构建同源，逐文件跑语义诊断并带 `filePath`），同时接受 `project build` 的同名字段；`cli.ts` 不需要改。
- **验收**：`tests/cliProjectDiagnose.test.ts` 11/11（含与 `project build` 的报错对拍）；主控用当前源码重建 `cli.cjs` 后在临时工作区亲跑：只传 projectId 退出码 0、`ok=true`，同一工程 `project build` `ok=true`，空请求体与越界 `filePath` 仍被拒。修复前同一命令退出码 1、`WorkspacePathPolicyError: 路径不能为空或包含非法字符。`
- **连带变化与限制**：`POST /api/ai-bridge/diagnostics/lingcpp` 只传 `projectId` 时从 400 变成返回项目级诊断；MCP 工具 `lingbuilder.lingcpp.diagnostics` 的 schema 仍要求 `filePath`；这处改动和另一个会话未提交的 AI Bridge 改动在同一文件里互相依赖，不能单独提交。

### 公共同步

- 测试与冒烟登记：`electron/package.json` 的 `test:lingcpp` 追加 6 个测试文件，新增 4 个 `smoke:*` 入口。
- 审计基线：`tests/modules.test.ts` 两组基线按工作区实算写回（内置 4654/8678/1503，摘要 `d1f4e48f`/`0e807bf5`；全量 8792/21050/5285，摘要 `6c966da4`/`37287016`；全量比「HEAD + 仅本批」多出的 10 个参数是其它会话在途的 CEF3 改动）；线程模块版本断言改 2.2.0；封装清单的 win32.basic / common-controls 两行正则按实算改为 293 / 637。
- 清单与文档：`docs/MODULE_ENCAPSULATION_CHECKLIST.md`（总数 4654，模块行按实算校准：window-utils 13、imap 16、threading 67、http-client 84、win32.basic 293、common-controls 637）；`electron/docs/modules/{threading,win32-window-utils,http-client,win32-common-controls,imap}/README.md`；`docs/AI_BRIDGE_CLI_USAGE.md` 新增 diagnose 条目；`electron/README.md`；`docs/FUTURE_OPTIMIZATIONS.md`。
- 规则手册：`LingBuilder AI 规则手册.md` 新增 11.13 节，「当前窗口自身句柄与标题」一节补 `窗口_置顶`。
- MCP：`MCP_INSTRUCTIONS` 第 20 条新增 ㉖，第 17 条补 `窗口_置顶`，第 21 条「未设指纹的 WinHTTP 路径不支持 SOCKS」改为已支持；`tests/aiBridge.test.ts` 追加 13 条关键词断言；重建 `dist/cli.cjs` 后 stdio 握手 `SMOKE_OK`（21 项 PASS）。
- demo：`lingbuilder.{threading,net.imap,net.http-client,win32.window-utils,win32.basic,win32.common-controls}` 按模块重生成；全量 `--verify-only` → `模块演示验证通过：112 个项目，8679 条命令。`

### 验证矩阵（最终状态，主控亲跑）

| 验证项 | 结果 |
| --- | --- |
| `npm run lint -w lingbuilder-electron` | 通过，0 个错误 |
| `npm run test:lingcpp -w lingbuilder-electron` | pretest 257/257，主套件 1676/1676（比上一批多 37 条） |
| 内置文档 `--check` | `--check 通过：64 篇生成文档与清单同步，全部登记文件存在。` |
| 用户工程 `lingma` 构建（原目录） | `ok=true`、`stage=build`、`compilerDiagnostics=[]`；31 个源码配置文件里 30 个 SHA-256 不变，只有审计日志被追加了 1 条 `build.run` 记录，已截回原长度并核对 |
| IMAP 验证副本 `T:\tmp\lm-imap-verify` 构建 | `ok=true`，只剩 1 条既有 `C4244` 警告 |
| 生成物抽查 | 用户工程 `lingbuilder_runtime.h`：`HMAC` 13 行、`Base32` 14 行、`addScriptToEvaluateOnNewDocument` 5 行、`LingHttpClientSocks5Relay` 26 行、`界面_执行并等待` 15 行；IMAP 副本另有 `const_cast<LPWSTR>(UNISP_NAME_W)` 1 行、`IMAP_搜索` 1 行 |
| 新增原生冒烟 | `smoke:threading-ui-sync-native`、`smoke:imap-search-native`（35×2）、`smoke:win32-topmost-listview-native`（38×2，含 `列表视图_清空` 的普通与虚拟场景）、`smoke:http-socks5-native`（15×2）全过 |
| 既有与上一批原生冒烟 | `smoke-http-client-native`、`smoke:crypto-hmac-native`、`smoke:base32-native`、`smoke:totp-native`、`smoke:cdp-wait-inject-cookie-native`、`smoke:cdp-native`、`smoke:crypto-native` 全过 |
| stdio MCP 握手 | `SMOKE_OK`，21 项 PASS |

### 子 agent 与模型

- 五个执行子 agent 是在 `flash-executor` 被环境认出来之前派出的，实际都跑在主模型 GLM-5.4 上（单个任务 1100 万到 2400 万 token）。发现后主控给还在跑的四个发了立即收尾的指令，不再开新改动。
- 之后新建的子 agent 定义 `C:\Users\Administrator\.zcode\agents\flash-executor.md`（`model: account:bigmodel-individual-coding-plan/GLM-5.3-Flash`，`thoughtLevel: high`）生效；文档同步与 SOCKS5 实现两个任务用它完成（实测模型名 GLM-5.3-Flash）。
- D（SOCKS5）在主模型上只做了勘察与探针实测、没有落代码；实现由 flash 子 agent 按它的交接完成，主控复核后加固三处。
- 本次改动已提交到本地 `main`，未推送（见文末「交付后追加」第 3 条）；没有打包，没有替换安装目录的 `app.asar`。安装版 IDE 要等下一次打包才会带上这些能力；在那之前，已安装 IDE 的 F5 构建仍是旧行为。
- 临时产物已按用户要求清理（见文末「交付后追加」）。

## 交付后追加（2026-11-27 同日，按用户要求）

**1. 修掉全量 demo 对拍的两处既有漂移**

- `lingbuilder.win32.common-controls` 的 demo 缺三条命令：`npx tsx scripts/generate-module-demos.ts --module lingbuilder.win32.common-controls` 重新生成，636 条命令齐了。改动是预期的同步：三条新调用（`表格_取勾选行数`、`表格_取勾选行键`、`表格_删除勾选行`）、其后命令的序号注释顺延、分组范围文案与设计器模型里的命令数 633→636。
- `lingbuilder.new_emoji.ui` 的 demo 源文件是 CRLF 导致整模块误判：改的是校验器而不是文件。`scripts/generate-module-demos.ts` 的 `verifyGeneratedDemos` 读入 demo 源码后先把行尾归一成 LF 再做「命令ID + 换行」匹配。原因：`core.autocrlf=true` 下生成器写出 LF、从 git 检出是 CRLF，任何一次 fresh checkout 都会让全部 112 个 demo 被判成缺命令；把那一个文件归一成 LF 只能治到下次检出，而且会让 `git status` 把它误报成已修改（字节数和索引记录不一致时 git 不比内容直接标 M，`git diff` 却是空的）。该文件保持 git 检出的原样，没有动。
- 验证：全量 `npx tsx scripts/generate-module-demos.ts --verify-only` → `模块演示验证通过：112 个项目，8675 条命令。`（不带任何垫片）；`npm run lint` 通过；`npm run test:lingcpp` pretest 257/257、主套件 1639/1639，与交付时相同。

**2. 清理临时产物**（逐个核对归属后删除）

- `T:\tmp`：`lb-six-cap`（主控的日志与工具脚本）、`lm-baseline-copy`、`lm-imap-verify`（用户工程的两份副本）；`T:\tmp` 本身是既有目录，其余内容没动。
- `C:\tmp\req.json` 及空目录 `C:\tmp`（本次 `mkdir -p` 创建的）。
- `%TEMP%`：子 agent 留下的 `tmp.segcFhYNZV`、`lb32probe`、`lb_base32_probe{,2,3}.cjs`、`base32_block.txt`、`lb-scratch`、`lb-stage4-project`、`lb-stage4-profile-nVS85S`、`lb-stage4-source.lcpp`、`cdp-smoke-baseline.log`；主控的 `lingbuilder-mail-compile-*`（三个）、`lingbuilder-mail-runtime-probe-*`、`lingbuilder-cdp-wait-inject-cookie-smoke`、`lingbuilder-cdp-smoke-project`、`lingbuilder-cdp-smoke-nwevAt`（第一轮清理阶段 EBUSY 留下的 profile）、`lb-smoke-module-access-*`（两个）、`demo-drift-check.ts`。
- 仓库 `.lingbuilder-build`：本次冒烟产生的 `totp-native-smoke`、`crypto-hmac-native-smoke`、`base32-native-smoke`、`crypto-native-smoke`。
- 没有动的：`%TEMP%` 下其它程序或其它会话的文件（QQ 截图、`Importer_0_4 (*)`、`dd_BackgroundDownload_*` 等）；`npm run test:lingcpp` 自己每次运行都会留下的 `lingbuilder-<套件>-xxxx` / `cppsrc-*` 通用临时目录（测试套件既有行为，不只本次产生）；`.lingbuilder-build` 里历次会话的其它 161 个目录；用户工程目录下验证构建留下的 `.lingbuilder-build/`、`generated/`。

**3. 还原用户工程审计日志并提交**

- 用户工程 `.lingbuilder/ai-bridge-log.jsonl` 去掉本次回归构建写入的两条 `build.run` 记录，回到 7 条，保留内容逐字节一致。
- 提交只包含本次改动。六个与其它会话混合归属的文件（`electron/package.json`、`tests/aiBridge.test.ts`、`tests/modules.test.ts`、`src/services/aiBridge/mcpServer.ts`、`docs/FUTURE_OPTIMIZATIONS.md`、`electron/README.md`）在独立工作副本里按「HEAD + 仅本次改动」构造：`modules.test.ts` 的两组审计基线用该副本实算的数字（内置 4650/8662，全量 8788/21034），与工作区数字相差的正是其它会话在途的 CEF3 +10 参数。
- 副本里的验证结果：
  - `npm run lint -w lingbuilder-electron`：通过（exit=0，没有 `error TS`）。
  - 定向测试（9 个既有文件加本次 8 个测试文件）：782 条，774 通过，8 失败。纯 HEAD 基线是 748 条，740 通过，8 失败；失败用例逐条相同，没有新增失败。
  - 全量 demo `npx tsx scripts/generate-module-demos.ts --verify-only`：`模块演示验证通过：112 个项目，8675 条命令。`
  - 内置文档 `npx tsx scripts/generate-builtin-module-docs.ts --check`：副本里第一次是失败的，原文 `--check 失败：共 60 个问题。`，60 条都是「xxx 的文档与清单不同步」。查实与内容无关：副本是新检出，`core.autocrlf=true` 把文档换成了 CRLF，而门禁逐字节比对（见上面「遗留与风险」）。把这 60 篇换成 HEAD 在本机工作区的 LF 字节（内容与 HEAD 相同）后，`--check 通过：64 篇生成文档与清单同步，全部登记文件存在。`，`内置模块文档门禁` 用例转绿。
- 纯 HEAD 在干净检出里本来有 8 条失败：7 条依赖未入库的本地文件或原生资产，1 条是上面的文档门禁换行问题，都与本次无关。
