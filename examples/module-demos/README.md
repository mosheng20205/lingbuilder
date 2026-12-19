# LingBuilder 全模块演示项目

本目录由 `npm run module:demos -w lingbuilder-electron` 根据实际模块清单生成，共 113 个独立项目。

每个项目逐条覆盖目标模块全部 binding 命令；命令较多时使用 TabControl 分组。源码包输出到仓库根目录 `exports/`。

| 模块 | 项目 | 命令 | 控件 | 分组 | 源码包 |
|---|---|---:|---:|---:|---|
| `lingbuilder.advanced.assembly` CPU指令能力模块 | `module-demo-lingbuilder.advanced.assembly` | 5 | 0 | 1 | `CPU指令能力模块完整演示.lcpppkg` |
| `lingbuilder.advanced.com` COM自动化模块 | `module-demo-lingbuilder.advanced.com` | 27 | 0 | 2 | `COM自动化模块完整演示.lcpppkg` |
| `lingbuilder.advanced.driver` 设备驱动通信模块 | `module-demo-lingbuilder.advanced.driver` | 4 | 0 | 1 | `设备驱动通信模块完整演示.lcpppkg` |
| `lingbuilder.advanced.hook` 键盘Hook模块 | `module-demo-lingbuilder.advanced.hook` | 4 | 0 | 1 | `键盘Hook模块完整演示.lcpppkg` |
| `lingbuilder.advanced.memory` 受控内存模块 | `module-demo-lingbuilder.advanced.memory` | 6 | 0 | 1 | `受控内存模块完整演示.lcpppkg` |
| `lingbuilder.advanced.memorydll` 内存加载DLL模块 | `module-demo-lingbuilder.advanced.memorydll` | 7 | 0 | 1 | `内存加载DLL模块完整演示.lcpppkg` |
| `lingbuilder.advanced.process-memory` 进程内存模块 | `module-demo-lingbuilder.advanced.process-memory` | 12 | 0 | 1 | `进程内存模块完整演示.lcpppkg` |
| `lingbuilder.archive` ZIP压缩模块 | `module-demo-lingbuilder.archive` | 9 | 0 | 1 | `ZIP压缩模块完整演示.lcpppkg` |
| `lingbuilder.barcode` 条码模块 | `module-demo-lingbuilder.barcode` | 25 | 0 | 2 | `条码模块完整演示.lcpppkg` |
| `lingbuilder.cdp.client` CDP 客户端模块 | `module-demo-lingbuilder.cdp.client` | 169 | 0 | 9 | `CDP客户端模块完整演示.lcpppkg` |
| `lingbuilder.cef3.automation` CEF3自动化模块 | `module-demo-lingbuilder.cef3.automation` | 43 | 0 | 3 | `CEF3自动化模块完整演示.lcpppkg` |
| `lingbuilder.cef3.browser` CEF3浏览器模块 | `module-demo-lingbuilder.cef3.browser` | 105 | 2 | 6 | `CEF3浏览器模块完整演示.lcpppkg` |
| `lingbuilder.cef3.devtools` CEF3开发者工具模块 | `module-demo-lingbuilder.cef3.devtools` | 8 | 0 | 1 | `CEF3开发者工具模块完整演示.lcpppkg` |
| `lingbuilder.cef3.events` CEF3事件模块 | `module-demo-lingbuilder.cef3.events` | 6 | 0 | 1 | `CEF3事件模块完整演示.lcpppkg` |
| `lingbuilder.cef3.network` CEF3网络模块 | `module-demo-lingbuilder.cef3.network` | 26 | 0 | 2 | `CEF3网络模块完整演示.lcpppkg` |
| `lingbuilder.cef3.objects` CEF3受管对象模块 | `module-demo-lingbuilder.cef3.objects` | 183 | 0 | 10 | `CEF3受管对象模块完整演示.lcpppkg` |
| `lingbuilder.cef3.osr` CEF3无头渲染模块 | `module-demo-lingbuilder.cef3.osr` | 5 | 0 | 1 | `CEF3无头渲染模块完整演示.lcpppkg` |
| `lingbuilder.cef3.platform` CEF3平台工具模块 | `module-demo-lingbuilder.cef3.platform` | 75 | 0 | 4 | `CEF3平台工具模块完整演示.lcpppkg` |
| `lingbuilder.cef3.sdk` CEF3 内核SDK包 (x64) | `module-demo-lingbuilder.cef3.sdk` | 0 | 0 | 1 | `CEF3内核SDK包（64位）完整演示.lcpppkg` |
| `lingbuilder.cef3.session` CEF3会话模块 | `module-demo-lingbuilder.cef3.session` | 19 | 0 | 1 | `CEF3会话模块完整演示.lcpppkg` |
| `lingbuilder.cef3.transfer` CEF3传输模块 | `module-demo-lingbuilder.cef3.transfer` | 34 | 0 | 2 | `CEF3传输模块完整演示.lcpppkg` |
| `lingbuilder.cef3.views` CEF3视图模块 | `module-demo-lingbuilder.cef3.views` | 1 | 0 | 1 | `CEF3视图模块完整演示.lcpppkg` |
| `lingbuilder.config.ini` INI 配置模块 | `module-demo-lingbuilder.config.ini` | 8 | 0 | 1 | `INI配置模块完整演示.lcpppkg` |
| `lingbuilder.config.registry` 用户注册表模块 | `module-demo-lingbuilder.config.registry` | 6 | 0 | 1 | `用户注册表模块完整演示.lcpppkg` |
| `lingbuilder.console` 控制台模块 | `module-demo-lingbuilder.console` | 12 | 0 | 1 | `控制台模块完整演示.lcpppkg` |
| `lingbuilder.cron` 定时任务模块 | `module-demo-lingbuilder.cron` | 29 | 0 | 2 | `定时任务模块完整演示.lcpppkg` |
| `lingbuilder.crypto.asymmetric` 非对称密码模块 | `module-demo-lingbuilder.crypto.asymmetric` | 27 | 0 | 2 | `非对称密码模块完整演示.lcpppkg` |
| `lingbuilder.crypto.hash` 哈希摘要模块 | `module-demo-lingbuilder.crypto.hash` | 28 | 0 | 2 | `哈希摘要模块完整演示.lcpppkg` |
| `lingbuilder.crypto.password` 密码哈希与派生模块 | `module-demo-lingbuilder.crypto.password` | 9 | 0 | 1 | `密码哈希与派生模块完整演示.lcpppkg` |
| `lingbuilder.crypto.sdk` LingBuilder 密码学 SDK | `module-demo-lingbuilder.crypto.sdk` | 0 | 0 | 1 | `LingBuilder密码学SDK完整演示.lcpppkg` |
| `lingbuilder.crypto.symmetric` 对称加密模块 | `module-demo-lingbuilder.crypto.symmetric` | 32 | 0 | 2 | `对称加密模块完整演示.lcpppkg` |
| `lingbuilder.crypto.windows` Windows数据保护模块 | `module-demo-lingbuilder.crypto.windows` | 6 | 0 | 1 | `Windows数据保护模块完整演示.lcpppkg` |
| `lingbuilder.data.csv` CSV数据模块 | `module-demo-lingbuilder.data.csv` | 18 | 0 | 1 | `CSV数据模块完整演示.lcpppkg` |
| `lingbuilder.data.excel` Excel 表格模块 | `module-demo-lingbuilder.data.excel` | 46 | 0 | 3 | `Excel表格模块完整演示.lcpppkg` |
| `lingbuilder.data.json` JSON 数据模块 | `module-demo-lingbuilder.data.json` | 55 | 0 | 3 | `JSON数据模块完整演示.lcpppkg` |
| `lingbuilder.data.pdf` PDF文档模块 | `module-demo-lingbuilder.data.pdf` | 21 | 0 | 2 | `PDF文档模块完整演示.lcpppkg` |
| `lingbuilder.data.protobuf` Protocol Buffers 模块 | `module-demo-lingbuilder.data.protobuf` | 20 | 0 | 1 | `ProtocolBuffers模块完整演示.lcpppkg` |
| `lingbuilder.data.word` Word文档模块 | `module-demo-lingbuilder.data.word` | 27 | 0 | 2 | `Word文档模块完整演示.lcpppkg` |
| `lingbuilder.data.xml` XML 文本模块 | `module-demo-lingbuilder.data.xml` | 5 | 0 | 1 | `XML文本模块完整演示.lcpppkg` |
| `lingbuilder.database.mysql` MySQL 数据库模块 | `module-demo-lingbuilder.database.mysql` | 43 | 0 | 3 | `MySQL数据库模块完整演示.lcpppkg` |
| `lingbuilder.database.odbc` ODBC数据库模块 | `module-demo-lingbuilder.database.odbc` | 15 | 0 | 1 | `ODBC数据库模块完整演示.lcpppkg` |
| `lingbuilder.database.sqlite` SQLite 数据库模块 | `module-demo-lingbuilder.database.sqlite` | 73 | 0 | 4 | `SQLite数据库模块完整演示.lcpppkg` |
| `lingbuilder.edgeview` EdgeView 浏览器模块 | `module-demo-lingbuilder.edgeview` | 324 | 2 | 12 | `EdgeView浏览器模块完整演示.lcpppkg` |
| `lingbuilder.fbro.automation` FBro自动化模块 | `module-demo-lingbuilder.fbro.automation` | 72 | 0 | 4 | `FBro自动化模块完整演示.lcpppkg` |
| `lingbuilder.fbro.browser` FBro指纹浏览器模块 | `module-demo-lingbuilder.fbro.browser` | 145 | 2 | 8 | `FBro指纹浏览器模块完整演示.lcpppkg` |
| `lingbuilder.fbro.events` FBro事件模块 | `module-demo-lingbuilder.fbro.events` | 13 | 0 | 1 | `FBro事件模块完整演示.lcpppkg` |
| `lingbuilder.fbro.network` FBro高级网络模块 | `module-demo-lingbuilder.fbro.network` | 23 | 0 | 2 | `FBro高级网络模块完整演示.lcpppkg` |
| `lingbuilder.fbro.objects` FBro受管对象模块 | `module-demo-lingbuilder.fbro.objects` | 227 | 0 | 12 | `FBro受管对象模块完整演示.lcpppkg` |
| `lingbuilder.fbro.sdk` FBro 135 内置 SDK（x64） | `module-demo-lingbuilder.fbro.sdk` | 0 | 0 | 1 | `FBro135内置SDK（64位）完整演示.lcpppkg` |
| `lingbuilder.fbro.session` FBro会话模块 | `module-demo-lingbuilder.fbro.session` | 14 | 0 | 1 | `FBro会话模块完整演示.lcpppkg` |
| `lingbuilder.fbro.transfer` FBro传输模块 | `module-demo-lingbuilder.fbro.transfer` | 22 | 0 | 2 | `FBro传输模块完整演示.lcpppkg` |
| `lingbuilder.fbro.vip` FBro VIP 指纹模块 | `module-demo-lingbuilder.fbro.vip` | 200 | 0 | 10 | `FBroVIP指纹模块完整演示.lcpppkg` |
| `lingbuilder.fs.core` 文件目录模块 | `module-demo-lingbuilder.fs.core` | 42 | 0 | 3 | `文件目录模块完整演示.lcpppkg` |
| `lingbuilder.fs.path` 路径处理模块 | `module-demo-lingbuilder.fs.path` | 7 | 0 | 1 | `路径处理模块完整演示.lcpppkg` |
| `lingbuilder.http.server` HTTP 服务端模块 | `module-demo-lingbuilder.http.server` | 63 | 0 | 4 | `HTTP服务端模块完整演示.lcpppkg` |
| `lingbuilder.image.bitmap` 位图像素模块 | `module-demo-lingbuilder.image.bitmap` | 5 | 0 | 1 | `位图像素模块完整演示.lcpppkg` |
| `lingbuilder.image.capture` 屏幕截图模块 | `module-demo-lingbuilder.image.capture` | 6 | 0 | 1 | `屏幕截图模块完整演示.lcpppkg` |
| `lingbuilder.image.core` 图像基础模块 | `module-demo-lingbuilder.image.core` | 7 | 0 | 1 | `图像基础模块完整演示.lcpppkg` |
| `lingbuilder.image.icon` 图标处理模块 | `module-demo-lingbuilder.image.icon` | 3 | 0 | 1 | `图标处理模块完整演示.lcpppkg` |
| `lingbuilder.image.recognition` 基础识图模块 | `module-demo-lingbuilder.image.recognition` | 16 | 0 | 1 | `基础识图模块完整演示.lcpppkg` |
| `lingbuilder.input.keyboard` 键盘输入模块 | `module-demo-lingbuilder.input.keyboard` | 34 | 0 | 2 | `键盘输入模块完整演示.lcpppkg` |
| `lingbuilder.input.mouse` 鼠标输入模块 | `module-demo-lingbuilder.input.mouse` | 29 | 0 | 2 | `鼠标输入模块完整演示.lcpppkg` |
| `lingbuilder.ipc` 进程通信模块 | `module-demo-lingbuilder.ipc` | 8 | 0 | 1 | `进程通信模块完整演示.lcpppkg` |
| `lingbuilder.media.audio` 基础音频模块 | `module-demo-lingbuilder.media.audio` | 17 | 0 | 1 | `基础音频模块完整演示.lcpppkg` |
| `lingbuilder.net.aria2` Aria2 下载模块 | `module-demo-lingbuilder.net.aria2` | 12 | 0 | 1 | `Aria2下载模块完整演示.lcpppkg` |
| `lingbuilder.net.cookie` Cookie文本模块 | `module-demo-lingbuilder.net.cookie` | 8 | 0 | 1 | `Cookie文本模块完整演示.lcpppkg` |
| `lingbuilder.net.dns` DNS与IP模块 | `module-demo-lingbuilder.net.dns` | 9 | 0 | 1 | `DNS与IP模块完整演示.lcpppkg` |
| `lingbuilder.net.ftp` FTP客户端模块 | `module-demo-lingbuilder.net.ftp` | 7 | 0 | 1 | `FTP客户端模块完整演示.lcpppkg` |
| `lingbuilder.net.http-client` HTTP 客户端模块 | `module-demo-lingbuilder.net.http-client` | 84 | 0 | 5 | `HTTP客户端模块完整演示.lcpppkg` |
| `lingbuilder.net.imap` IMAP邮件接收模块 | `module-demo-lingbuilder.net.imap` | 16 | 0 | 1 | `IMAP邮件接收模块完整演示.lcpppkg` |
| `lingbuilder.net.mail` SMTP邮件模块 | `module-demo-lingbuilder.net.mail` | 4 | 0 | 1 | `SMTP邮件模块完整演示.lcpppkg` |
| `lingbuilder.net.microsoft-graph` Microsoft Graph 邮箱模块 | `module-demo-lingbuilder.net.microsoft-graph` | 21 | 0 | 2 | `MicrosoftGraph邮箱模块完整演示.lcpppkg` |
| `lingbuilder.net.pop3` 邮件接收模块 | `module-demo-lingbuilder.net.pop3` | 18 | 0 | 1 | `邮件接收模块完整演示.lcpppkg` |
| `lingbuilder.net.tcp` TCP通信模块 | `module-demo-lingbuilder.net.tcp` | 6 | 0 | 1 | `TCP通信模块完整演示.lcpppkg` |
| `lingbuilder.net.udp` UDP通信模块 | `module-demo-lingbuilder.net.udp` | 9 | 0 | 1 | `UDP通信模块完整演示.lcpppkg` |
| `lingbuilder.net.url` URL解析模块 | `module-demo-lingbuilder.net.url` | 6 | 0 | 1 | `URL解析模块完整演示.lcpppkg` |
| `lingbuilder.new_emoji.fbro-shell` new_emoji FBro 浏览器外壳 | `module-demo-lingbuilder.new_emoji.fbro-shell` | 64 | 0 | 4 | `new_emojiFBro浏览器外壳完整演示.lcpppkg` |
| `lingbuilder.new_emoji.ui` new_emoji 原生界面库 | `module-demo-lingbuilder.new_emoji.ui` | 4025 | 93 | 12 | `新表情原生界面库完整演示.lcpppkg` |
| `lingbuilder.notify` 消息推送模块 | `module-demo-lingbuilder.notify` | 17 | 0 | 1 | `消息推送模块完整演示.lcpppkg` |
| `lingbuilder.ocr` 微信OCR识别模块 | `module-demo-lingbuilder.ocr` | 19 | 0 | 1 | `微信OCR识别模块完整演示.lcpppkg` |
| `lingbuilder.op` OP 后台图色模块 | `module-demo-lingbuilder.op` | 214 | 0 | 11 | `OP后台图色模块完整演示.lcpppkg` |
| `lingbuilder.opencv` OpenCV 图像处理模块 | `module-demo-lingbuilder.opencv` | 47 | 0 | 3 | `OpenCV图像处理模块完整演示.lcpppkg` |
| `lingbuilder.process` 进程管理模块 | `module-demo-lingbuilder.process` | 10 | 0 | 1 | `进程管理模块完整演示.lcpppkg` |
| `lingbuilder.qrcode` 二维码模块 | `module-demo-lingbuilder.qrcode` | 31 | 0 | 2 | `二维码模块完整演示.lcpppkg` |
| `lingbuilder.resource.embed` 内嵌资源模块 | `module-demo-lingbuilder.resource.embed` | 8 | 0 | 1 | `内嵌资源模块完整演示.lcpppkg` |
| `lingbuilder.std.array` 数组操作模块 | `module-demo-lingbuilder.std.array` | 13 | 0 | 1 | `数组操作模块完整演示.lcpppkg` |
| `lingbuilder.std.bigint` 大数运算模块 | `module-demo-lingbuilder.std.bigint` | 15 | 0 | 1 | `大数运算模块完整演示.lcpppkg` |
| `lingbuilder.std.buffer` 缓冲区模块 | `module-demo-lingbuilder.std.buffer` | 17 | 0 | 1 | `缓冲区模块完整演示.lcpppkg` |
| `lingbuilder.std.bytes` 字节与十六进制模块 | `module-demo-lingbuilder.std.bytes` | 34 | 0 | 2 | `字节与十六进制模块完整演示.lcpppkg` |
| `lingbuilder.std.datetime` 日期时间模块 | `module-demo-lingbuilder.std.datetime` | 22 | 0 | 2 | `日期时间模块完整演示.lcpppkg` |
| `lingbuilder.std.encoding` 编码转换模块 | `module-demo-lingbuilder.std.encoding` | 36 | 0 | 2 | `编码转换模块完整演示.lcpppkg` |
| `lingbuilder.std.lunar` 农历日期模块 | `module-demo-lingbuilder.std.lunar` | 14 | 0 | 1 | `农历日期模块完整演示.lcpppkg` |
| `lingbuilder.std.map` 哈希表与栈模块 | `module-demo-lingbuilder.std.map` | 28 | 0 | 2 | `哈希表与栈模块完整演示.lcpppkg` |
| `lingbuilder.std.math` 数学与随机模块 | `module-demo-lingbuilder.std.math` | 28 | 0 | 2 | `数学与随机模块完整演示.lcpppkg` |
| `lingbuilder.std.pinyin` 拼音处理模块 | `module-demo-lingbuilder.std.pinyin` | 8 | 0 | 1 | `拼音处理模块完整演示.lcpppkg` |
| `lingbuilder.std.regex` 正则表达式模块 | `module-demo-lingbuilder.std.regex` | 10 | 0 | 1 | `正则表达式模块完整演示.lcpppkg` |
| `lingbuilder.std.text` 文本处理模块 | `module-demo-lingbuilder.std.text` | 31 | 0 | 2 | `文本处理模块完整演示.lcpppkg` |
| `lingbuilder.sunnynet` 网络中间件模块 | `module-demo-lingbuilder.sunnynet` | 73 | 0 | 4 | `网络中间件模块完整演示.lcpppkg` |
| `lingbuilder.system.clipboard` 剪贴板模块 | `module-demo-lingbuilder.system.clipboard` | 10 | 0 | 1 | `剪贴板模块完整演示.lcpppkg` |
| `lingbuilder.system.disk` 磁盘信息模块 | `module-demo-lingbuilder.system.disk` | 28 | 0 | 2 | `磁盘信息模块完整演示.lcpppkg` |
| `lingbuilder.system.info` 系统信息模块 | `module-demo-lingbuilder.system.info` | 8 | 0 | 1 | `系统信息模块完整演示.lcpppkg` |
| `lingbuilder.system.shell` 系统外壳模块 | `module-demo-lingbuilder.system.shell` | 11 | 0 | 1 | `系统外壳模块完整演示.lcpppkg` |
| `lingbuilder.threading` 多线程模块 | `module-demo-lingbuilder.threading` | 67 | 0 | 4 | `多线程模块完整演示.lcpppkg` |
| `lingbuilder.web.http` 网页访问模块 | `module-demo-lingbuilder.web.http` | 13 | 0 | 1 | `网页访问模块完整演示.lcpppkg` |
| `lingbuilder.websocket.client` WebSocket 客户端模块 | `module-demo-lingbuilder.websocket.client` | 53 | 0 | 3 | `WebSocket客户端模块完整演示.lcpppkg` |
| `lingbuilder.websocket.server` WebSocket 服务端模块 | `module-demo-lingbuilder.websocket.server` | 50 | 0 | 3 | `WebSocket服务端模块完整演示.lcpppkg` |
| `lingbuilder.win32.accessibility` 辅助功能模块 | `module-demo-lingbuilder.win32.accessibility` | 4 | 0 | 1 | `辅助功能模块完整演示.lcpppkg` |
| `lingbuilder.win32.basic` Win32窗口基础模块 | `module-demo-lingbuilder.win32.basic` | 293 | 15 | 12 | `Win32窗口基础模块完整演示.lcpppkg` |
| `lingbuilder.win32.common-controls` Win32高级控件模块 | `module-demo-lingbuilder.win32.common-controls` | 637 | 26 | 12 | `Win32高级控件模块完整演示.lcpppkg` |
| `lingbuilder.win32.menu` Win32菜单模块 | `module-demo-lingbuilder.win32.menu` | 8 | 0 | 1 | `Win32菜单模块完整演示.lcpppkg` |
| `lingbuilder.win32.monitor` 显示器与DPI模块 | `module-demo-lingbuilder.win32.monitor` | 6 | 0 | 1 | `显示器与DPI模块完整演示.lcpppkg` |
| `lingbuilder.win32.tray` 托盘图标模块 | `module-demo-lingbuilder.win32.tray` | 5 | 0 | 1 | `托盘图标模块完整演示.lcpppkg` |
| `lingbuilder.win32.window-utils` Win32窗口操作模块 | `module-demo-lingbuilder.win32.window-utils` | 13 | 0 | 1 | `Win32窗口操作模块完整演示.lcpppkg` |
