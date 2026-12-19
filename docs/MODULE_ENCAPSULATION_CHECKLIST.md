# LingBuilder 模块封装清单

更新时间：2026-12-19

本清单以 `electron/src/services/modules/builtinModules.ts` 的实际注册结果为准。（门禁总表与基线写回规则见 `docs/QUALITY_GATES.md`；本清单计数行由 `tests/modules.test.ts` 的「模块封装清单覆盖实际内置模块注册表」用例按 `BUILTIN_MODULES` 实算校验。）当前共注册 **110 个内置模块、4715 条中文命令**；其中参考精易模块分类新增 **51 个模块、336 条命令**。所有新增模块均满足：

- `schemaVersion: 2`。
- `contributes.commands` 与 `bindings.commands` 一一对应。
- 按真实原生资产声明精确 target；CEF3 150 与 FBro 当前只声明已验证的 `windows-msvc-x64`。
- 只有项目明确启用模块后才进入 Monaco 补全、诊断和 C++ 生成上下文。
- C++ 运行时按启用模块注入，不依赖 React 临时逻辑。

## 标准基础库

| 状态 | 模块 ID | 名称 | 命令数 |
|---|---|---|---:|
 已封装 | `lingbuilder.std.text` | 文本处理模块 | 30 |
| 已封装 | `lingbuilder.std.array` | 数组操作模块 | 13 |
 已封装 | `lingbuilder.std.bytes` | 字节与十六进制模块 | 27 |
| 已封装（1.1.0 Base32） | `lingbuilder.std.encoding` | 编码转换模块 | 36 | Base32 编码/解码/校验 + 取错误 4 条（RFC 4648；解码容忍空白、连字符、大小写与省略补齐，非法返回空并用 编码_取错误 读中文原因） |
| 已封装（1.2.0 位运算族） | `lingbuilder.std.math` | 数学与随机模块 | 28 | 64 位补码位模式位运算 10 条（与/或/异或/取反/左右移/算术右移/循环左移32/取字节/位测试），移位位数对 64 取模 |
| 已封装 | `lingbuilder.std.datetime` | 日期时间模块 | 22 |
| 已封装 | `lingbuilder.std.regex` | 正则表达式模块 | 10 |
 已封装 | `lingbuilder.std.buffer` | 缓冲区模块 | 17 |
| 已封装 | `lingbuilder.std.map` | 哈希表与栈模块 | 28 |
| 已封装 | `lingbuilder.std.bigint` | 大数运算模块 | 15 |
| 已封装 | `lingbuilder.std.pinyin` | 拼音处理模块 | 8 |
| 已封装 | `lingbuilder.std.lunar` | 农历日期模块 | 14 |
| 已完整封装 | `lingbuilder.data.json` | JSON 数据模块 2.0 | 55 |
| 已封装 | `lingbuilder.data.xml` | XML 文本模块 | 5 |

编码转换模块覆盖 UTF-8、UTF-16LE/BE、UTF-32LE/BE、ANSI、GBK、GB2312、GB18030 的双向转换，以及通用转换、BOM 操作和保守检测。原始字节统一以大写十六进制文本传递，避免任意二进制被误当作 Unicode 文本。

JSON 数据模块 2.0 提供受管 `JSON值`、严格 RFC 8259 解析与创建、对象/数组/标量操作、RFC 6901 Pointer、RFC 6902 Patch、RFC 7396 Merge Patch、核心 JSON Schema 校验与确定性 C++ 导出。模块不把 JSON5、JSONC、BSON、MessagePack 或 CBOR 伪装为 JSON；完整调用说明位于 `electron/docs/modules/json/README.md`。

## 文件、配置与系统

| 状态 | 模块 ID | 名称 | 命令数 |
|---|---|---|---:|
| 已封装 | `lingbuilder.fs.core` | 文件目录模块 | 41 |
| 已封装 | `lingbuilder.fs.path` | 路径处理模块 | 7 |
| 已封装 | `lingbuilder.config.ini` | INI 配置模块 | 6 |
| 已封装 | `lingbuilder.config.registry` | 用户注册表模块 | 6 |
| 已封装 | `lingbuilder.system.info` | 系统信息模块 | 8 |
| 已完整封装（只读信息） | `lingbuilder.system.disk` | 磁盘信息模块 | 28 |
| 已完整封装 | `lingbuilder.system.clipboard` | 剪贴板模块 | 10 |
| 已封装 | `lingbuilder.system.shell` | 系统外壳模块 | 6 |
| 已封装 | `lingbuilder.process` | 进程管理模块 1.1.0（进程_枚举全部 支撑进程列表界面） | 10 |
| 已封装 | `lingbuilder.ipc` | 进程通信模块 | 8 |
| 已封装 | `lingbuilder.archive` | ZIP 压缩模块 1.1.0（新增字节集 DEFLATE/ZLIB/GZIP 压缩解压五命令，随包 miniz 3.0.2 静态内联实现，不新增 DLL） | 9 |

磁盘信息模块 `1.1.0` 保留原 5 条容量/卷标兼容命令，并扩展为 28 条命令和 8 个公开 `record/array` 类型。覆盖精确字节容量、用户可用/总空闲/已用容量、使用率、逻辑驱动器、全部卷、卷 GUID、挂载点、文件系统能力标志、物理磁盘描述、总线、SSD、TRIM、逻辑/物理扇区及 MBR/GPT/RAW 分区布局。模块只执行只读 Windows 查询，不提供格式化、分区修改或写盘能力。

剪贴板模块 `1.1.0` 在保留 Unicode 文本读写的基础上，新增图片字节集读写、图片格式查询和 GIF 原始字节读写，共 10 条命令。静态图片支持 DIB/DIBV5 与 BMP 文件字节；GIF 以注册的 `GIF`、标准 MIME `image/gif` 和 `HTML Format` 写入，读取时优先返回原始 GIF，确保动画帧、帧延时和循环信息不被转换丢失。单个图片或 GIF 字节集上限为 256 MB，文档位于 `electron/docs/modules/clipboard/README.md`。

WebSocket 服务端模块 `2.0.0` 已从 6 条同步单连接原型升级为 50 条受管命令。运行时使用后台非阻塞 `WSAPoll` reactor，支持多客户端、文本/二进制、分片、UTF-8 校验、Ping/Pong、关闭握手、Origin/路径/子协议、资源限制、有界发送队列、客户端状态和统计；事件通过窗口消息回到普通 Win32 或 New_Emoji UI 线程。Win32/x64 原生工程均可生成，New_Emoji x64 复用同一协议运行时；6 条旧阻塞命令仅作为 advanced 迁移入口。正式文档位于 `electron/docs/modules/websocket-server/README.md`，`smoke:websocket-server-native` 会真实编译并验证两种 UI 后端。

## 输入、窗口与桌面

| 状态 | 模块 ID | 名称 | 命令数 |
|---|---|---|---:|
| 已封装 | `lingbuilder.input.keyboard` | 键盘输入模块 | 34 |
| 已封装 | `lingbuilder.input.mouse` | 鼠标输入模块 | 29 |
| 已封装 | `lingbuilder.win32.window-utils` | Win32 窗口操作模块 | 13 | 2026-11-27 新增 窗口_置顶（与 窗口_置前台 同族，HWND_TOPMOST / HWND_NOTOPMOST） |
| 已封装 | `lingbuilder.win32.monitor` | 显示器与 DPI 模块 | 6 |
| 已封装 | `lingbuilder.console` | 控制台模块 | 12 |
| 已封装 | `lingbuilder.win32.menu` | Win32 菜单模块 | 8 |
| 已封装 | `lingbuilder.win32.tray` | 托盘图标模块 | 5 |
| 已封装 | `lingbuilder.win32.accessibility` | 辅助功能模块 | 4 |

## 网络

| 状态 | 模块 ID | 名称 | 命令数 |
|---|---|---|---:|
| 已完整封装 | `lingbuilder.net.http-client` | HTTP 客户端模块 2.4（受管 WinHTTP、异步回调与双 UI 后端，含断点续传响应落盘；2.4 起未设 TLS 指纹的纯 WinHTTP 路径经内置本地中继支持 SOCKS5） | 84 |
| 已完成 | `lingbuilder.cdp.client` | CDP 客户端模块 3.3（多连接、Target/Session、binding、Debugger、Storage、严格证书裁决、性能长任务、画面串流、录制自动采集与确定性回放、等待类命令、导航前注入、Cookie 完整属性、纯协议模式与白名单） | 174 |
| 已封装 | `lingbuilder.net.tcp` | TCP 通信模块 | 6 |
| 已封装 | `lingbuilder.net.udp` | UDP 通信模块（含广播/端口复用开关，支撑局域网自动发现；IPv4/IPv6 双栈收发） | 9 |
| 已封装 | `lingbuilder.net.dns` | DNS 与 IP 模块 | 5 |
| 已封装 | `lingbuilder.net.url` | URL 解析模块 | 6 |
| 已封装 | `lingbuilder.net.cookie` | Cookie 文本模块 | 8 |
| 已封装 | `lingbuilder.net.ftp` | FTP 客户端模块 | 7 |
| 已封装（普通 SMTP） | `lingbuilder.net.mail` | SMTP 邮件模块 | 2 |
| 已完整封装 | `lingbuilder.web.http` | 网页访问模块 1.3.0（易语言风格 网页_访问_对象 / 网页_异步访问，内置运行时；1.3.0 异步命令尾部可选参数与同步命令对齐，旧三参调用兼容） | 13 |
| 已完整封装 | `lingbuilder.notify` | 消息推送模块 1.0.0（企业微信/钉钉/飞书群机器人 webhook 出站推送：文本/Markdown/图片/图文/文件/卡片/链接/FeedCard + 万能 推送_发JSON，内容转义与 HMAC-SHA256 加签由运行时代劳，详见 `electron/docs/modules/notify/README.md`） | 17 |
| 已完整封装（Windows x64） | `lingbuilder.net.aria2` | Aria2 异步下载模块 | 12 |

SMTP 模块当前只支持普通 SMTP/局域网调试服务，不支持 STARTTLS。服务端要求 TLS 时会明确失败，不能用于传输真实生产凭据。

## 数据、数据库与安全

| 状态 | 模块 ID | 名称 | 命令数 |
|---|---|---|---:|
| 已封装 | `lingbuilder.data.csv` | CSV数据模块 | 18 |
| 已封装（1.1.0 无 schema wire） | `lingbuilder.data.protobuf` | Protocol Buffers 模块 | 20 | 反射命令 9 条 + 无 schema wire 编解码 11 条（写字段族/取字段族/字段信息JSON/文本树/导出Proto草稿，不依赖 SDK） |
| 已封装（1.1.0 字节集族，1.2.0 HMAC） | `lingbuilder.crypto.hash` | 哈希摘要模块 | 28 | 七算法各 文本/字节集/文件 三形态 + 安全随机十六进制 + HMAC 六命令（SHA1/SHA256 字节集版、SHA1/SHA256 文本版、多算法 哈希_HMAC、哈希_取错误；Windows CNG，RFC 2104 长密钥预处理） |
| 已封装 | `lingbuilder.crypto.password` | 密码哈希与派生模块 | 9 |
| 已封装 | `lingbuilder.crypto.symmetric` | 对称加密模块 | 30 |
| 已封装 | `lingbuilder.crypto.asymmetric` | 非对称加密模块 | 27 |
| 已封装 | `lingbuilder.crypto.windows` | Windows 数据保护模块 | 6 |
| 已封装 | `lingbuilder.database.odbc` | ODBC 数据库模块 1.1.0（新增 结果集打开/取下一行/取列文本/取列数/取列名/查询关闭 六命令与 ODBC_转义文本；查询首值/取列文本 走 SQLGetData 分段读取，无 4KB 截断上限） | 15 |
| 已完整封装（动态运行库） | `lingbuilder.database.sqlite` | SQLite 数据库模块 2.3 | 73 |
| 已完整封装（动态运行库） | `lingbuilder.database.mysql` | MySQL 数据库模块 1.1（TLS 证书校验可选参数） | 43 |
| 已完整封装（动态运行库 + 导出PDF） | `lingbuilder.data.excel` | Excel 表格模块 1.1 | 46 |
| 已完整封装（OOXML 直读直写 + CID PDF） | `lingbuilder.data.word` | Word 文档模块 | 28 |
| 已封装（PDFium 158 x64 动态加载） | `lingbuilder.data.pdf` | PDF 文档模块 | 22 |
| 已完整封装（纯本地五码制） | `lingbuilder.barcode` | 条码模块 | 25 |

SQLite 模块 2.0 保留原 7 条默认连接兼容入口，并扩展为 67 条生产接口和 `SQLite连接` / `SQLite语句` 两个受管类型。能力覆盖多连接、FULLMUTEX、外键/忙等待、预编译与命名参数、NULL/整数/长整数/小数/UTF-8/BLOB、逐行读取、事务/保存点、WAL/检查点、Online Backup、完整性检查、中断、64 位状态和主/扩展/系统错误码。项目仍需提供与目标架构一致且来源、版本和 SHA-256 可审计的 `sqlite3.dll`；缺失或导出不完整时会返回中文阻断错误，不会静默假装数据库可用。正式说明位于 `electron/docs/modules/sqlite/README.md`，原生验收命令为 `npm run smoke:sqlite-native`。

MySQL 数据库模块 1.1 通过原生客户端/服务器协议直连 MySQL/MariaDB 服务器，提供 43 条命令和 `MySQL连接` / `MySQL语句` 两个受管类型：密码连接、utf8mb4 中文、参数化预编译语句（`?` 占位）、逐行强类型结果读取、事务与自动提交、线程级中文错误缓存。1.1 起 TLS/证书行为三档可选：`MySQL_连接` 与 `MySQL_连接扩展(…, 假)` 不强制 TLS、不校验证书（可直连 MySQL 8 默认自签名证书配置）；`MySQL_连接扩展(…, 真, 真)` 强制 TLS 并校验证书链（省略第 8 参按真处理，与 1.0 行为一致）；`MySQL_连接扩展(…, 真, 假)` 强制 TLS 并跳过链校验、加密保留（错误码 2026 自签名证书场景的标准解法）。随附运行库为 MariaDB Connector/C 3.4.10（Schannel 构建，Win32/x64），F5 与导出按架构复制到 exe 同目录并强校验 SHA-256；正式说明位于 `electron/docs/modules/mysql/README.md`。

通用加密模块由内置命令清单、确定性 C++ 运行时和只读 `lingbuilder.crypto.sdk` 原生资产共同组成。SDK 固定使用 Botan 3.12.0 与 BLAKE3 1.8.5，提供 Win32/x64 导入库和运行时 DLL；启用任一通用加密模块时，F5 与 Visual Studio 导出都会自动校验文件摘要、复制头文件与运行时，并要求 MSVC 和 C++20。旧式 RC2、RC4、DES、3DES、Blowfish 与 ElGamal 命令标记为高级兼容用途，新项目应优先采用 AEAD、Argon2id、RSA-OAEP/PSS、ECDSA/ECDH、SM2 或 X25519。

## 图像与媒体

| 状态 | 模块 ID | 名称 | 命令数 |
|---|---|---|---:|
| 已封装 | `lingbuilder.image.core` | 图像基础模块 | 7 |
| 已封装 | `lingbuilder.image.capture` | 屏幕截图模块（文件+字节集双出口） | 6 |
| 已封装 | `lingbuilder.image.bitmap` | 位图像素模块 | 5 |
| 已封装 | `lingbuilder.image.icon` | 图标处理模块 | 3 |
| 已封装 | `lingbuilder.image.recognition` | 基础识图模块（文件+字节集双入口，区域/多处/等待族） | 16 |
| 已封装（OpenCV 4.14.0 x64 + videoio） | `lingbuilder.opencv` | OpenCV 图像处理与单/双缺口候选与视频帧模块 | 47 |
| 已封装（2026-10-01，纯本地 C++ 运行时注入） | `lingbuilder.qrcode` | 二维码模块（生成+识别+闭环自检） | 31 |
| 已封装（2026-10-20，借用本机微信 4.x OCR 组件，仅 x64） | `lingbuilder.ocr` | 微信OCR识别模块（路径+字节集双入口，行级文本/坐标/置信度，JSON 含字符级坐标） | 19 |
| 已封装（2026-10-24，随包内置上游 WallBreaker2/op 0.4.8.3 MIT 运行库） | `lingbuilder.op` | OP 后台图色模块（后台绑定 GDI/DXGI/WGC/D3D9-12/OpenGL + 后台键鼠 + 找图找色 + OpenCV + 大漠兼容点阵字库识字 + 内存读写 + YOLO/A星，详见 `electron/docs/modules/op/README.md`） | 214 |
| 已封装 | `lingbuilder.media.audio` | 基础音频模块 | 7 |
| 已封装（1.0.1 编译修复） | `lingbuilder.net.pop3` | 邮件接收模块 | 18 | 2026-11-27 修复共用邮件运行时启用即编译失败（Schannel `UNISP_NAME_W` 触发 C2664），命令面不变 |
| 已封装（1.2.0） | `lingbuilder.net.imap` | IMAP邮件接收模块 | 24 | 2026-11-27 修复共用邮件运行时启用即编译失败（Schannel `UNISP_NAME_W` 触发 C2664）；同日新增 IMAP_搜索（SEARCH 条件 → 序号 JSON 数组，非 ASCII 条件走 CHARSET UTF-8 同步字面量） |
| 已封装（2026-12-19，OAuth 2.0 授权码+PKCE） | `lingbuilder.net.microsoft-graph` | Microsoft Graph 邮箱模块 | 21 | OAuth 2.0 授权码+PKCE 登录、DPAPI 令牌持久化与自动刷新，支持文件夹/邮件/附件读取、普通发信、小附件直传、大附件上传会话、回复/全部回复/转发/标记/移动/删除；需 Microsoft Entra 公共客户端应用 |
| 已封装（1.0.0） | `lingbuilder.captcha.platform` | 通用打码平台模块 | 13 | 2Captcha / CapSolver 兼容协议，图片验证码、Turnstile、cf_clearance、Arkose；同步轮询、错误分类、请求计数与令牌脱敏 |

基础识图使用确定性像素遍历，适合找色和小模板。它不是 OCR 或机器学习识别模块。

OpenCV 模块保留基础 GDI+ 图像模块并作为新增高级能力。公开模块只暴露受管图像/结果句柄；隐藏 `lingbuilder.opencv.sdk@4.14.0+bridge.2` 携带 x64 `/MD` Bridge、三个 OpenCV DLL、许可证和 SHA-256 清单。缺口能力仅分析用户提供或已获授权的图像并返回候选，不提供浏览器自动化、拖动或验证提交。

## 高级和高风险模块

| 状态 | 模块 ID | 名称 | 命令数 | 边界 |
|---|---|---|---:|---|
| 已封装 | `lingbuilder.advanced.memory` | 受控内存模块 | 6 | 只能访问模块登记的本进程内存块 |
| 已封装 | `lingbuilder.advanced.memorydll` | 内存加载DLL模块 | 7 | DLL 字节手工 PE 映射到内存（不落盘），配合「项目 DLL 命令声明 · 加载方式 = 内存」使用 |
| 已封装 | `lingbuilder.resource.embed` | 内嵌资源模块 | 8 | 任意格式文件构建期打进 EXE，运行期按逻辑名取字节集/文本（不落盘） |
| 已封装 | `lingbuilder.advanced.hook` | 键盘 Hook 模块 | 4 | 只读取低级键盘状态，不注入代码 |
| 已封装（1.2.0 扫描族+写字节集） | `lingbuilder.advanced.process-memory` | 进程内存模块 | 12 | 显式 PID 和句柄；字节集读取、区域枚举与特征扫描；默认随新项目启用（可按项目禁用，依赖缓冲区模块） |
| 已封装（2.0.0 句柄制） | `lingbuilder.advanced.com` | COM 自动化模块 | 27 | 注册/免注册创建 IDispatch、OCX 窗口宿主、事件挂接映射、类型化属性与带参方法、接口信息；纯 C++ 双架构 |
| 已封装 | `lingbuilder.advanced.assembly` | CPU 指令能力模块 | 5 | 只提供 CPUID 和受控位运算，不执行机器码 |
| 已封装 | `lingbuilder.advanced.driver` | 设备驱动通信模块 | 4 | 不安装驱动、不提权，只打开显式设备路径 |

这些模块中，除 进程内存模块（`lingbuilder.advanced.process-memory`）已按产品决策默认随新项目启用（旧项目在读取层补齐，用户可按项目禁用并记录 opt-out）外，其余不得加入普通项目默认引用，也不得由 AI 在未说明风险时自动启用。

## 已有模块（保留并补齐双架构 target）

| 状态 | 模块 ID | 名称 | 命令数 |
|---|---|---|---:|
| 已有（1.1.0） | `lingbuilder.win32.basic` | Win32 窗口基础模块 | 293 |
| 已有 | `lingbuilder.win32.common-controls` | Win32 高级控件模块 | 637 |
| 已有 | `lingbuilder.edgeview` | EdgeView 浏览器模块 | 321 |
| 3.0预览 | `lingbuilder.cef3.browser` | CEF3核心浏览器模块（CEF 150 x64） | 105 |
| 3.0预览 | `lingbuilder.cef3.events` | CEF3事件绑定模块 | 6 |
| 3.0预览 | `lingbuilder.cef3.objects` | CEF3受管对象、Menu、证书与导航历史模块 | 183 |
| 3.0预览 | `lingbuilder.cef3.session` | CEF3独立RequestContext、Preference与Cookie会话模块 | 19 |
| 3.0预览 | `lingbuilder.cef3.network` | CEF3实例网络配置模块 | 1 |
| 3.0预览 | `lingbuilder.cef3.transfer` | CEF3下载与打印模块 | 34 |
| 3.0预览 | `lingbuilder.cef3.automation` | CEF3异步JavaScript自动化模块 | 6 |
| 3.0预览 | `lingbuilder.cef3.devtools` | CEF3开发者工具模块 | 3 |
| 3.0预览 | `lingbuilder.cef3.views` | CEF3 Chrome Runtime视图模块 | 1 |
| 3.0预览 | `lingbuilder.cef3.osr` | CEF3无头渲染（OSR）重绘、帧率与回调订阅模块 | 5 |
| 3.0预览 | `lingbuilder.cef3.platform` | CEF3版本、MIME、命令行与Chrome Variations工具模块 | 72 |
| 已封装（2.14.0 实例键鼠/触摸派发） | `lingbuilder.fbro.browser` | FBro核心浏览器模块（CEF 135 x64/C ABI v3，兼容 v1/v2） | 150 |
| 已封装 | `lingbuilder.fbro.events` | FBro 174 槽位事件目录、同步/延迟决策与受管事件对象模块 | 12 |
| 已封装 | `lingbuilder.fbro.session` | FBro会话、Cookie 与代理认证模块 | 10 |
| 已封装 | `lingbuilder.fbro.transfer` | FBro下载、打印、PDF、文件对话框与截图模块 | 5 |
| 已封装 | `lingbuilder.fbro.automation` | FBro受管异步及 Frame 自动化模块 | 25 |
| 已封装 | `lingbuilder.fbro.objects` | FBro任务、缓冲及 Value/Dictionary/List/Stream/Image/Certificate/DragData 受管对象模块 | 132 |
| 已封装（2.2.0 纯协议响应读取） | `lingbuilder.fbro.network` | FBro高级网络模块（代理/认证 + Chromium 网络栈纯协议请求响应读取） | 23 |
| 已封装（2.5.0 FBro 5.43.62 GPUFeaturesList） | `lingbuilder.fbro.vip` | FBro VIP 指纹模块（189 项官方能力逐项公开，另保留 10 个批量入口 + LingBuilder 扩展命令） | 204 |
| 已封装 | `lingbuilder.new_emoji.fbro-shell` | new_emoji FBro x64 多标签浏览器外壳模块 | 50 |
| 已有 | `lingbuilder.threading` | 多线程模块 | 67 | 2026-11-27 2.2.0 新增 界面_执行并等待（工作线程同步投递到界面线程执行并等待） |
 已有 | `lingbuilder.cron` | 定时任务模块 | 29 |
| 已完整封装 | `lingbuilder.websocket.client` | WebSocket 客户端模块 2.0（WinHTTP 受管多连接、wss/TLS 与自动重连） | 51 |
| 已完整封装 | `lingbuilder.http.server` | HTTP 服务端模块 2.4（受管多连接 HTTP/1.1、动态/静态路由、SSE 单向推送、离线接口文档 OpenAPI 3.0.3 + Swagger UI、连接轮转、完整请求/响应与安全选项（令牌 / 允许来源 / 严格 Host / 一次性上限）） | 68 |
| 已完整封装 | `lingbuilder.websocket.server` | WebSocket 服务端模块 2.0（RFC 6455 受管多客户端） | 50 |
| 已完整封装 | `lingbuilder.sunnynet` | 网络中间件模块 1.0（SunnyNet 抓包改写：HTTP/HTTPS/WS/TCP/UDP、根证书解密、全量请求/响应头枚举与请求/响应体字节集、进程代理/SOCKS 按进程/上游代理（全局与按请求、socks5 可带账密）/系统代理；驱动常驻免重启） | 73 |

除 EdgeView 原本已有 x64 target 外，其余仅声明 Win32 的内置系统模块现在会从同一份内置 manifest 自动生成等价 x64 target。外部 `.lbmod` 不使用此自动补齐规则，仍必须自行提供精确架构产物；2026-10-20 起只声明单一架构（如仅 x64）的外部模块端到端受支持——生成源码按两个 MSVC 架构 target 的并集输出 `#include`，构建期按当前架构复制声明类文件（库与运行时文件仍严格按架构，绝不跨架构复制或链接），无需为通过生成补写另一架构 target。targets 字段名必须逐字使用 schema 名（`includeDirs`/`headers`/`sources`/`libs`/`runtimeFiles`/`defines`），`includes` 之类近形拼错键会被清单校验直接阻断——这类拼写错误曾导致头文件已复制、`-I` 未生效的 C1083（2026-10-20）。

## 代码位置

- 模块清单：`electron/src/services/modules/standardLibraryModules.ts`、`systemLibraryModules.ts`、`networkLibraryModules.ts`、`dataMediaModules.ts`、`opencvModules.ts`、`platformAdvancedModules.ts`。
- C++ 运行时：`electron/src/services/windowDesigner/standardLibraryRuntime.ts`、`systemLibraryRuntime.ts`、`networkLibraryRuntime.ts`、`dataMediaRuntime.ts`、`opencvRuntime.ts`、`cryptoRuntime.ts`、`platformAdvancedRuntime.ts`。
- 聚合入口：`electron/src/services/modules/builtinModules.ts`。
- 生成接入：`electron/src/services/windowDesigner/lingCppWin32Project.ts`。
- 自动测试：`electron/tests/modules.test.ts`。

## 验证记录

- `cd electron && npm run lint`
- `cd electron && node --import tsx --test tests/modules.test.ts`
- 生成同时启用 57 个模块（排除需要 WebView2 SDK 发现的 EdgeView）的 Visual Studio 工程。
- Visual Studio 2022 `Release|x64` 编译通过。
- Visual Studio 2022 `Release|Win32` 编译通过。

编译验证目录为 `.lingbuilder-build/standard-library-smoke-20260723/`，属于可重新生成的构建产物。

## controlRef 封装门禁

- [ ] 每个设计器对象参数都声明为 `controlRef`，并包含 `controlKinds`、`scope`、`runtimeRepresentation`；需要限定控件类型时包含 `controlTypes`。
- [ ] `insertText`、命令示例、README、演示工程与 smoke 源码使用裸控件名，不把 controlRef 写成字符串。
- [ ] C++ Bridge 接收宽名称、稳定 ID 或原生句柄的差异由 binding/后端契约适配，不反向污染 `.lcpp` 语法。
- [ ] 模块清单通过第三方门禁，SDK 迁移配置不会把“控件名/组件名/资源名”声明为文本型。
- [ ] 运行 `npm run module:control-ref-audit`，确认全部方法和参数进入摘要；运行 `npm run module:control-ref-migrate` 后再以只读方式复核 0 个可安全迁移引用。

## 收费模块发布同步清单（2026-10-24 立为常设规则；六处不同步＝下一次版本漂移）

以 `lingbuilder.aoahid` 为首发实例（2026-10-24 实锤三层漂移：生产 artifact 1.0.0 / 本地 .lbmod 1.1.0 / 安装目录 1.1.2，生产从无 1.1.0 制品）。**模块有任何源码/清单/文档更新，必须逐项勾完本清单才算收口**；其他已上架生产的 `.lbmod` 收费模块同构适用。

- [ ] ① 核心库真源 `electron/native/<模块工程>/`（如 `electron/native/aoa-hid/src`）：源码改动先落这里（aoa-viewer/直驱验收链消费它），再向下游同步。
- [ ] ② 仓库根安装目录 `.lingbuilder/modules/<模块ID>/`：IDE F5 与本工作区构建真源。
- [ ] ③ 开发副本 `electron/.lingbuilder/modules/<模块ID>/`：electron 工作区 IDE 副本。
- [ ] ④ 封装源 `.lingbuilder/module-build/<模块ID>/`：**MCP validate/pack 路径门禁只收此目录**；打包前必须 `diff -rq module-build/<ID> modules/<ID>` 为空，否则 pack 静默打出旧代码。
- [ ] ⑤ 成品包：validate 零诊断 → `module.pack` → `installPreview` → `install`（不启用到项目）本地闭环走通，拆包抽查版本号与关键修复标记。
- [ ] ⑥ 生产 artifact：`.deploy/publish-<模块>.py` 重传——`VERSION` 常量与 `PAYLOAD.artifact.fileName` **两处**随版本推进同步改（runner 会校验包内 manifest 版本与 payload 一致）；凭据走 `LB_DEPLOY_PW` 环境变量，不写入任何 git 跟踪文件；服务器容器 `docker exec` 一律 `-u root`（写 `/var/lib/lingbuilder/artifacts` 非 root 必 EACCES）。
- [ ] 三层核验：本地包 sha256 ＝ DB `ModuleArtifact.sha256` ＝ 服务器磁盘文件 sha256；服务器核验脚本须为 ESM（`import`）并 `docker cp` 进容器 `/app/cloud/api/` 后 `node` 执行（api 目录 type:module，`require` 报 ReferenceError；放 `/tmp` 解析不到 `@prisma/client`）。
- [ ] 版本策略：修复必须 bump 版本号；`latestForUser` 取 enabled + createdAt 最新 → 客户端即刻拿到新版；旧版本制品 enabled 保留回退，不禁用。
- [ ] 分发链路认知：已购用户云端下载链路**只随重传更新**；唯一自动收口的是 IDE 安装包随包播种（打包时从仓库根 `../.lingbuilder/modules` 带入）。只 pack 不重传＝已购用户永远拿旧版。
- [ ] 每次收口追加当天 `更新记录/YYYY-MM-DD.md` 章节并同步项目记忆（含发布脚本坑）。
