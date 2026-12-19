<!-- 此文件由 electron/scripts/generate-cef3-fbro-event-docs.ts 生成。请修改 FBro 事件目录或模块 manifest 后运行 npm run module:fbro-docs。 -->
# FBro 模块事件与接口参考

本参考从 FBro C ABI v3 事件目录和实际模块 manifest 自动生成。FBro 模块族当前包含 8 个模块、174 个类方法事件槽位、158 个唯一事件签名、102 项公开可绑定事件和 716 条面向用户的中文接口。

## 快速使用

控件参数是裸 `controlRef`，处理器参数使用 `&处理器名`：

```text
绑定结果 = FBro_绑定事件(FBro浏览器1, "新窗口打开前", &处理新窗口)
结束

事件 处理新窗口()
    目标地址 = FBro_取事件字段(FBro浏览器1, "target_url")
    FBro_设置事件结果(FBro浏览器1, 2)
    调试输出(目标地址)
结束
```

- 事件名可使用中文名、官方英文名或登记的旧别名；运行时会归一化到稳定 `eventId`。
- `FBro_取事件数据` 返回当前 UTF-16 JSON 事件包，`FBro_取事件字段` 读取单个字段。
- 复杂同步响应使用 `FBro_设置事件响应JSON`；`FBro_设置事件结果` 和 `FBro_设置事件返回文本` 用于常见动作和文本返回值。
- 延迟决策先用 `FBro_取事件延续` 取得受管延续句柄，再调用 `FBro事件_完成延续` 或 `FBro事件_取消延续`。延续只能完成一次。
- 高频事件可用 `FBro_设置事件采样率` 调整每秒投递次数；`0` 表示暂停该事件。

## 使用专题

- [SDK 安装与环境检查](installation.md)：Windows x64、MSVC、FBro 135 SDK、Bridge 资产和首次构建检查。
- [FBroBrowser 控件与进程模式](control.md)：设计器属性、`controlRef`、进程模式、缓存目录和多实例布局。
- [FBro 示例与故障排查](examples.md)：单浏览器、多浏览器分组框示例、构建命令和常见错误。

## 公开可绑定事件

以下 102 项事件属于 `FBroHsBroEvent` 且可由用户动态绑定。字段、响应 schema、默认动作、线程和超时均来自统一事件目录。

| # | 中文事件名 | 官方事件 | 稳定事件 ID / Token | 分类与类型 | 字段 | 响应 schema | 默认动作 / 超时 / 线程 |
|---:|---|---|---|---|---|---|---|
| 1 | 下载许可查询 | `CanDownload` | `fbro.event.fbrohsbroevent.candownload.4bc73a2ea552`<br>`0x4bc73a2ea5520ce2` | 下载 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`url`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`request_method`: `utf16` / `const CefString&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `ui` |
| 2 | 浏览器请求关闭 | `DoClose` | `fbro.event.fbrohsbroevent.doclose.2c8a54fc1303`<br>`0x2c8a54fc130381ea` | 生命周期 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 3 | 音频参数请求 | `GetAudioParameters` | `fbro.event.fbrohsbroevent.getaudioparameters.ea2ccaf340e1`<br>`0xea2ccaf340e1d28d` | 音频与打印 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`params`: `jsonStruct` / `CefAudioParameters&`（必填，输入/输出，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"params":{"type":"jsonStruct"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 4 | 自定义资源处理器查询 | `GetResourceHandler` | `fbro.event.fbrohsbroevent.getresourcehandler.627ead49eb66`<br>`0x627ead49eb661206` | 网络与资源 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`request`: `managedHandle` / `CefRefPtr<CefRequest>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"objectHandle"}},"additionalProperties":false}` | 继续 / 2000 ms / `io` |
| 5 | 资源响应过滤器查询 | `GetResourceResponseFilter` | `fbro.event.fbrohsbroevent.getresourceresponsefilter.1f59120c72bd`<br>`0x1f59120c72bdf068` | 网络与资源 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`request`: `managedHandle` / `CefRefPtr<CefRequest>`（可空，输入，Bridge 管理）<br>`response`: `managedHandle` / `CefRefPtr<CefResponse>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"objectHandle"}},"additionalProperties":false}` | 继续 / 2000 ms / `io` |
| 6 | 浏览器查询根窗口屏幕区域 | `GetRootScreenRect` | `fbro.event.fbrohsbroevent.getrootscreenrect.5fc7dd66e3e4`<br>`0x5fc7dd66e3e47af7` | 受管适配器 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`rect`: `jsonStruct` / `CefRect&`（必填，输入/输出，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"rect":{"type":"jsonStruct"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 7 | 浏览器查询屏幕信息 | `GetScreenInfo` | `fbro.event.fbrohsbroevent.getscreeninfo.ea51fbc4161d`<br>`0xea51fbc4161d3b08` | 受管适配器 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`screen_info`: `jsonStruct` / `CefScreenInfo&`（必填，输入/输出，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"screen_info":{"type":"jsonStruct"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 8 | 浏览器视图坐标转屏幕坐标 | `GetScreenPoint` | `fbro.event.fbrohsbroevent.getscreenpoint.f6eccc06a453`<br>`0xf6eccc06a453f88d` | 受管适配器 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`viewX`: `integer` / `int`（必填，输入，值复制）<br>`viewY`: `integer` / `int`（必填，输入，值复制）<br>`screenX`: `integer` / `int&`（必填，输入/输出，值复制）<br>`screenY`: `integer` / `int&`（必填，输入/输出，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"screenX":{"type":"integer"},"screenY":{"type":"integer"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 9 | 浏览器查询离屏视图区域 | `GetViewRect` | `fbro.event.fbrohsbroevent.getviewrect.887be350ebcb`<br>`0x887be350ebcbc305` | 受管适配器 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`rect`: `jsonStruct` / `CefRect&`（必填，输入/输出，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"rect":{"type":"jsonStruct"}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 10 | 浏览器加速绘制 | `OnAcceleratedPaint` | `fbro.event.fbrohsbroevent.onacceleratedpaint.10b0035a507e`<br>`0x10b0035a507edaaa` | 受管适配器 / 高频通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`type`: `integer` / `CefRenderHandler::PaintElementType`（必填，输入，值复制）<br>`dirtyRects`: `managedHandle` / `CefRefPtr<FBroRectValueList>`（可空，输入，Bridge 管理）<br>`info`: `jsonStruct` / `const CefAcceleratedPaintInfo&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any`<br>默认采样：60 Hz |
| 11 | 地址被改变 | `OnAddressChange`<br>别名：`AddressChanged` | `fbro.event.fbrohsbroevent.onaddresschange.85119fd9667e`<br>`0x85119fd9667e3f34` | 加载与显示 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`url`: `utf16` / `const CefString&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 12 | 浏览器创建完成 | `OnAfterCreated`<br>别名：`Created` | `fbro.event.fbrohsbroevent.onaftercreated.0df38041548e`<br>`0x0df38041548e6ec9` | 生命周期 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`extrainfo`: `managedHandle` / `CefRefPtr<CefDictionaryValue>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 13 | 音频流错误 | `OnAudioStreamError` | `fbro.event.fbrohsbroevent.onaudiostreamerror.f3c804cf423d`<br>`0xf3c804cf423d3916` | 音频与打印 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`message`: `utf16` / `const CefString&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 14 | 音频数据包 | `OnAudioStreamPacket` | `fbro.event.fbrohsbroevent.onaudiostreampacket.875b471ddd57`<br>`0x875b471ddd577743` | 音频与打印 / 高频通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`data`: `double` / `const float**`（可空，输入，值复制）<br>`frames`: `integer` / `int`（必填，输入，值复制）<br>`pts`: `integer` / `int64_t`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any`<br>默认采样：10 Hz |
| 15 | 音频流开始 | `OnAudioStreamStarted` | `fbro.event.fbrohsbroevent.onaudiostreamstarted.70a5d0fe4aee`<br>`0x70a5d0fe4aeeb61f` | 音频与打印 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`params`: `jsonStruct` / `const CefAudioParameters&`（必填，输入，值复制）<br>`channels`: `integer` / `int`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 16 | 音频流停止 | `OnAudioStreamStopped` | `fbro.event.fbrohsbroevent.onaudiostreamstopped.b7a7257c0843`<br>`0xb7a7257c08437978` | 音频与打印 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 17 | 自动调整大小 | `OnAutoResize` | `fbro.event.fbrohsbroevent.onautoresize.8535847f1a42`<br>`0x8535847f1a4291b3` | 加载与显示 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`new_size`: `jsonStruct` / `const CefSize&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 18 | 导航请求前 | `OnBeforeBrowse` | `fbro.event.fbrohsbroevent.onbeforebrowse.21d10cc6e331`<br>`0x21d10cc6e3311fc1` | 网络与资源 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`request`: `managedHandle` / `CefRefPtr<CefRequest>`（可空，输入，Bridge 管理）<br>`user_gesture`: `bool` / `bool`（必填，输入，值复制）<br>`is_redirect`: `bool` / `bool`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 19 | 浏览器即将关闭 | `OnBeforeClose`<br>别名：`Closed` | `fbro.event.fbrohsbroevent.onbeforeclose.60d79e189010`<br>`0x60d79e1890109edb` | 生命周期 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 20 | 上下文菜单显示前 | `OnBeforeContextMenu` | `fbro.event.fbrohsbroevent.onbeforecontextmenu.32288e654974`<br>`0x32288e654974c534` | 菜单与对话框 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`params`: `managedHandle` / `CefRefPtr<CefContextMenuParams>`（可空，输入，Bridge 管理）<br>`model`: `managedHandle` / `CefRefPtr<CefMenuModel>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 21 | 开发者工具窗口打开前 | `OnBeforeDevToolsPopup` | `fbro.event.fbrohsbroevent.onbeforedevtoolspopup.566621b0b099`<br>`0x566621b0b0996fb9` | 生命周期 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`windowInfo`: `jsonStruct` / `CefWindowInfo&`（必填，输入/输出，值复制）<br>`settings`: `jsonStruct` / `CefBrowserSettings&`（必填，输入/输出，值复制）<br>`use_default_window`: `bool` / `bool*`（可空，输入，值复制）<br>`user_settings`: `managedHandle` / `CefRefPtr<FBroUseExtraData>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"windowInfo":{"type":"jsonStruct"},"settings":{"type":"jsonStruct"}},"additionalProperties":false}` | 仅通知 / 0 ms / `ui` |
| 22 | 下载开始 | `OnBeforeDownload` | `fbro.event.fbrohsbroevent.onbeforedownload.108a0eef290e`<br>`0x108a0eef290e7650` | 下载 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`download_item`: `managedHandle` / `CefRefPtr<CefDownloadItem>`（可空，输入，Bridge 管理）<br>`suggested_name`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`callback`: `managedHandle` / `CefRefPtr<CefBeforeDownloadCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"},"path":{"type":"utf16"},"showDialog":{"type":"bool"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 取消 / 120000 ms / `ui` |
| 23 | 新窗口打开前 | `OnBeforePopup`<br>别名：`BeforePopup` | `fbro.event.fbrohsbroevent.onbeforepopup.812b3231ba2c`<br>`0x812b3231ba2cd9f2` | 生命周期 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`popup_id`: `integer` / `int`（必填，输入，值复制）<br>`target_url`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`target_frame_name`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`target_disposition`: `integer` / `CefLifeSpanHandler::WindowOpenDisposition`（必填，输入，值复制）<br>`user_gesture`: `bool` / `bool`（必填，输入，值复制）<br>`popupFeatures`: `jsonStruct` / `const CefPopupFeatures&`（必填，输入，值复制）<br>`windowInfo`: `jsonStruct` / `CefWindowInfo&`（必填，输入/输出，值复制）<br>`settings`: `jsonStruct` / `CefBrowserSettings&`（必填，输入/输出，值复制）<br>`no_javascript_access`: `bool` / `bool*`（可空，输入，值复制）<br>`user_settings`: `managedHandle` / `CefRefPtr<FBroUseExtraData>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"windowInfo":{"type":"jsonStruct"},"settings":{"type":"jsonStruct"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 取消 / 2000 ms / `any` |
| 24 | 新窗口打开已中止 | `OnBeforePopupAborted` | `fbro.event.fbrohsbroevent.onbeforepopupaborted.b75da1b9b87e`<br>`0xb75da1b9b87e3430` | 生命周期 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`popup_id`: `integer` / `int`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 25 | 资源加载前 | `OnBeforeResourceLoad` | `fbro.event.fbrohsbroevent.onbeforeresourceload.9c4304f0a5a8`<br>`0x9c4304f0a5a8b699` | 网络与资源 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`request`: `managedHandle` / `CefRefPtr<CefRequest>`（可空，输入，Bridge 管理）<br>`callback`: `managedHandle` / `CefRefPtr<CefCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"},"returnValue":{"type":"integer"}},"additionalProperties":false}` | 继续 / 30000 ms / `io` |
| 26 | 离开页面确认请求 | `OnBeforeUnloadDialog` | `fbro.event.fbrohsbroevent.onbeforeunloaddialog.0779a9951d5d`<br>`0x0779a9951d5d42ea` | 菜单与对话框 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`message_text`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`is_reload`: `bool` / `bool`（必填，输入，值复制）<br>`callback`: `managedHandle` / `CefRefPtr<CefJSDialogCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"},"success":{"type":"bool"},"userInput":{"type":"utf16"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 取消 / 120000 ms / `ui` |
| 27 | 证书错误 | `OnCertificateError`<br>别名：`CertificateError` | `fbro.event.fbrohsbroevent.oncertificateerror.8a06f5f53e72`<br>`0x8a06f5f53e72a201` | 权限与安全 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`cert_error`: `integer` / `cef_errorcode_t`（必填，输入，值复制）<br>`request_url`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`ssl_info`: `managedHandle` / `CefRefPtr<CefSSLInfo>`（可空，输入，Bridge 管理）<br>`callback`: `managedHandle` / `CefRefPtr<CefCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 取消 / 5000 ms / `any` |
| 28 | Chrome命令 | `OnChromeCommand` | `fbro.event.fbrohsbroevent.onchromecommand.3dd3564514c0`<br>`0x3dd3564514c0eb21` | 输入与焦点 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`command_id`: `integer` / `int`（必填，输入，值复制）<br>`disposition`: `integer` / `cef_window_open_disposition_t`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 29 | 控制台消息 | `OnConsoleMessage` | `fbro.event.fbrohsbroevent.onconsolemessage.deba593fb479`<br>`0xdeba593fb4790f71` | 加载与显示 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`level`: `integer` / `cef_log_severity_t`（必填，输入，值复制）<br>`message`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`source`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`line`: `integer` / `int`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 30 | 上下文菜单命令 | `OnContextMenuCommand` | `fbro.event.fbrohsbroevent.oncontextmenucommand.38d744f910a2`<br>`0x38d744f910a2a380` | 菜单与对话框 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`params`: `managedHandle` / `CefRefPtr<CefContextMenuParams>`（可空，输入，Bridge 管理）<br>`command_id`: `integer` / `int`（必填，输入，值复制）<br>`event_flags`: `integer` / `CefContextMenuHandler::EventFlags`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 31 | 上下文菜单已关闭 | `OnContextMenuDismissed` | `fbro.event.fbrohsbroevent.oncontextmenudismissed.613a97cceecc`<br>`0x613a97cceecc09a1` | 菜单与对话框 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 32 | 鼠标指针改变 | `OnCursorChange` | `fbro.event.fbrohsbroevent.oncursorchange.dad7c792e7b7`<br>`0xdad7c792e7b768b0` | 加载与显示 / 高频通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`cursor`: `jsonStruct` / `CefCursorHandle`（必填，输入，值复制）<br>`type`: `integer` / `cef_cursor_type_t`（必填，输入，值复制）<br>`custom_cursor_info`: `jsonStruct` / `const CefCursorInfo&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any`<br>默认采样：10 Hz |
| 33 | 脚本对话框已关闭 | `OnDialogClosed` | `fbro.event.fbrohsbroevent.ondialogclosed.67c212a7b0b7`<br>`0x67c212a7b0b7c951` | 菜单与对话框 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `ui` |
| 34 | 网站权限提示关闭 | `OnDismissPermissionPrompt` | `fbro.event.fbrohsbroevent.ondismisspermissionprompt.09db508e6fc1`<br>`0x09db508e6fc1c2a1` | 权限与安全 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`prompt_id`: `integer` / `uint64_t`（必填，输入，值复制）<br>`result`: `integer` / `cef_permission_request_result_t`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 35 | 主文档可用 | `OnDocumentAvailableInMainFrame` | `fbro.event.fbrohsbroevent.ondocumentavailableinmainframe.dabbea9e7884`<br>`0xdabbea9e7884708d` | 框架与进程 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `ui` |
| 36 | 下载进度更新 | `OnDownloadUpdated` | `fbro.event.fbrohsbroevent.ondownloadupdated.d8506aae50d6`<br>`0xd8506aae50d6d417` | 下载 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`download_item`: `managedHandle` / `CefRefPtr<CefDownloadItem>`（可空，输入，Bridge 管理）<br>`callback`: `managedHandle` / `CefRefPtr<CefDownloadItemCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"},"downloadAction":{"type":"integer","enum":[0,1,2]}},"additionalProperties":false}` | 取消 / 120000 ms / `ui` |
| 37 | 拖入浏览器 | `OnDragEnter`<br>别名：`DragEnter` | `fbro.event.fbrohsbroevent.ondragenter.4be0127fe796`<br>`0x4be0127fe796e41e` | 输入与焦点 / 高频通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`dragData`: `bufferHandle` / `CefRefPtr<CefDragData>`（可空，输入，Bridge 管理）<br>`mask`: `integer` / `CefDragHandler::DragOperationsMask`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any`<br>默认采样：10 Hz |
| 38 | 网页可拖动区域改变 | `OnDraggableRegionsChanged` | `fbro.event.fbrohsbroevent.ondraggableregionschanged.cd7b10d3acc4`<br>`0xcd7b10d3acc4cdf7` | 输入与焦点 / 高频通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`regions`: `managedHandle` / `CefRefPtr<FBroDraggableRegion>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any`<br>默认采样：10 Hz |
| 39 | 网页图标地址改变 | `OnFaviconURLChange` | `fbro.event.fbrohsbroevent.onfaviconurlchange.1d563f02d499`<br>`0x1d563f02d499631f` | 加载与显示 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`icon_urls`: `managedHandle` / `CefRefPtr<CefListValue>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 40 | 文件对话框请求 | `OnFileDialog` | `fbro.event.fbrohsbroevent.onfiledialog.460ab5e70854`<br>`0x460ab5e7085426fb` | 菜单与对话框 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`mode`: `integer` / `CefDialogHandler::FileDialogMode`（必填，输入，值复制）<br>`title`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`default_file_path`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`accept_filters`: `managedHandle` / `CefRefPtr<FBroCefStringList>`（可空，输入，Bridge 管理）<br>`accept_extensions`: `managedHandle` / `CefRefPtr<FBroCefStringList>`（可空，输入，Bridge 管理）<br>`accept_descriptions`: `managedHandle` / `CefRefPtr<FBroCefStringList>`（可空，输入，Bridge 管理）<br>`callback`: `managedHandle` / `CefRefPtr<CefFileDialogCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"},"paths":{"type":"array","items":{"type":"utf16"}},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 取消 / 120000 ms / `ui` |
| 41 | 页内查找结果 | `OnFindResult` | `fbro.event.fbrohsbroevent.onfindresult.f1f576da7e4f`<br>`0xf1f576da7e4feb4f` | 输入与焦点 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`identifier`: `integer` / `int`（必填，输入，值复制）<br>`count`: `integer` / `int`（必填，输入，值复制）<br>`selectionRect`: `jsonStruct` / `POINT_RECT`（必填，输入，值复制）<br>`activeMatchOrdinal`: `integer` / `int`（必填，输入，值复制）<br>`finalUpdate`: `bool` / `bool`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 42 | 框架附加 | `OnFrameAttached` | `fbro.event.fbrohsbroevent.onframeattached.018f772c8ccc`<br>`0x018f772c8ccc68d0` | 框架与进程 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`reattached`: `bool` / `bool`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `ui` |
| 43 | 框架创建 | `OnFrameCreated` | `fbro.event.fbrohsbroevent.onframecreated.e748d8b619f6`<br>`0xe748d8b619f68e9c` | 框架与进程 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `ui` |
| 44 | 框架分离 | `OnFrameDetached` | `fbro.event.fbrohsbroevent.onframedetached.7c8cf6c69b01`<br>`0x7c8cf6c69b0149a8` | 框架与进程 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `ui` |
| 45 | 全屏状态改变 | `OnFullscreenModeChange` | `fbro.event.fbrohsbroevent.onfullscreenmodechange.3664c358e03f`<br>`0x3664c358e03fdf49` | 加载与显示 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`fullscreen`: `bool` / `bool`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 46 | 浏览器获得焦点 | `OnGotFocus` | `fbro.event.fbrohsbroevent.ongotfocus.57418e75d612`<br>`0x57418e75d61228e8` | 输入与焦点 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 47 | 浏览器输入法合成区域改变 | `OnImeCompositionRangeChanged` | `fbro.event.fbrohsbroevent.onimecompositionrangechanged.b7580be917eb`<br>`0xb7580be917eb7cad` | 受管适配器 / 高频通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`selected_range`: `jsonStruct` / `const CefRange&`（必填，输入，值复制）<br>`character_bounds`: `managedHandle` / `CefRefPtr<FBroRectValueList>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any`<br>默认采样：10 Hz |
| 48 | 脚本对话框请求 | `OnJSDialog` | `fbro.event.fbrohsbroevent.onjsdialog.b450a208a416`<br>`0xb450a208a4165f48` | 菜单与对话框 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`origin_url`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`dialog_type`: `integer` / `CefJSDialogHandler::JSDialogType`（必填，输入，值复制）<br>`message_text`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`default_prompt_text`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`callback`: `managedHandle` / `CefRefPtr<CefJSDialogCallback>`（可空，输入，Bridge 管理）<br>`suppress_message`: `bool` / `bool&`（必填，输入/输出，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"suppress_message":{"type":"bool"},"continuation":{"type":"managedContinuation"},"success":{"type":"bool"},"userInput":{"type":"utf16"},"suppressMessage":{"type":"bool"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 取消 / 120000 ms / `ui` |
| 49 | 键盘事件 | `OnKeyEvent` | `fbro.event.fbrohsbroevent.onkeyevent.b66b3a7abc63`<br>`0xb66b3a7abc63f88e` | 输入与焦点 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`event`: `integer` / `PTELIB_KEYEVENT`（必填，输入，值复制）<br>`os_event`: `jsonStruct` / `POINT_OSEVENT`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 50 | 加载完成 | `OnLoadEnd`<br>别名：`LoadEnd` | `fbro.event.fbrohsbroevent.onloadend.c8c0f60bf036`<br>`0xc8c0f60bf0366fd3` | 加载与显示 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`httpStatusCode`: `integer` / `int`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 51 | 加载失败 | `OnLoadError`<br>别名：`Error` | `fbro.event.fbrohsbroevent.onloaderror.1cdec4b69aba`<br>`0x1cdec4b69aba83fd` | 加载与显示 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`errorCode`: `integer` / `CefLoadHandler::ErrorCode`（必填，输入，值复制）<br>`errorText`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`failedUrl`: `utf16` / `const CefString&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 52 | 加载进度改变 | `OnLoadingProgressChange` | `fbro.event.fbrohsbroevent.onloadingprogresschange.87ed8f461e8c`<br>`0x87ed8f461e8c66ad` | 加载与显示 / 高频通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`progress`: `double` / `double`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any`<br>默认采样：10 Hz |
| 53 | 加载状态改变 | `OnLoadingStateChange` | `fbro.event.fbrohsbroevent.onloadingstatechange.93bb302cc72b`<br>`0x93bb302cc72b36f6` | 加载与显示 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`isLoading`: `bool` / `bool`（必填，输入，值复制）<br>`canGoBack`: `bool` / `bool`（必填，输入，值复制）<br>`canGoForward`: `bool` / `bool`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 54 | 开始加载 | `OnLoadStart` | `fbro.event.fbrohsbroevent.onloadstart.46293bacf719`<br>`0x46293bacf7191909` | 加载与显示 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`transition_type`: `integer` / `CefLoadHandler::TransitionType`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 55 | 主框架改变 | `OnMainFrameChanged` | `fbro.event.fbrohsbroevent.onmainframechanged.dccbccdaf26d`<br>`0xdccbccdaf26d0d81` | 框架与进程 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`old_frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`new_frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `ui` |
| 56 | 媒体访问状态改变 | `OnMediaAccessChange` | `fbro.event.fbrohsbroevent.onmediaaccesschange.77bd1dfbb596`<br>`0x77bd1dfbb5960b78` | 加载与显示 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`has_video_access`: `bool` / `bool`（必填，输入，值复制）<br>`has_audio_access`: `bool` / `bool`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 57 | 标签页打开地址请求 | `OnOpenURLFromTab` | `fbro.event.fbrohsbroevent.onopenurlfromtab.7fb6266a250f`<br>`0x7fb6266a250f5163` | 网络与资源 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`target_url`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`target_disposition`: `integer` / `CefRequestHandler::WindowOpenDisposition`（必填，输入，值复制）<br>`user_gesture`: `bool` / `bool`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 58 | 浏览器离屏绘制 | `OnPaint` | `fbro.event.fbrohsbroevent.onpaint.513d8267d655`<br>`0x513d8267d655a108` | 受管适配器 / 高频通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`type`: `integer` / `CefRenderHandler::PaintElementType`（必填，输入，值复制）<br>`dirtyRects`: `managedHandle` / `CefRefPtr<FBroRectValueList>`（可空，输入，Bridge 管理）<br>`buffer`: `bufferHandle` / `const void*`（可空，输入，Bridge 管理）<br>`width`: `integer` / `int`（必填，输入，值复制）<br>`height`: `integer` / `int`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any`<br>默认采样：60 Hz |
| 59 | 浏览器插件崩溃 | `OnPluginCrashed` | `fbro.event.fbrohsbroevent.onplugincrashed.a79ee95bed6a`<br>`0xa79ee95bed6a842e` | 受管适配器 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`plugin_path`: `utf16` / `const CefString&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 60 | 浏览器离屏弹窗显示状态改变 | `OnPopupShow` | `fbro.event.fbrohsbroevent.onpopupshow.0d265d72b20b`<br>`0x0d265d72b20b0d9b` | 受管适配器 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`show`: `bool` / `bool`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 61 | 浏览器弹窗大小 | `OnPopupSize` | `fbro.event.fbrohsbroevent.onpopupsize.145236098b72`<br>`0x145236098b723c0f` | 受管适配器 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`rect`: `jsonStruct` / `const CefRect&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 62 | 键盘事件预处理 | `OnPreKeyEvent` | `fbro.event.fbrohsbroevent.onprekeyevent.a120b596baae`<br>`0xa120b596baaec145` | 输入与焦点 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`event`: `integer` / `PTELIB_KEYEVENT`（必填，输入，值复制）<br>`os_event`: `jsonStruct` / `POINT_OSEVENT`（必填，输入，值复制）<br>`is_keyboard_shortcut`: `bool` / `bool*`（可空，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 63 | 进程消息收到 | `OnProcessMessageReceived` | `fbro.event.fbrohsbroevent.onprocessmessagereceived.e46321f20748`<br>`0xe46321f207486be1` | 框架与进程 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`source_process`: `jsonStruct` / `CefProcessId`（必填，输入，值复制）<br>`message`: `bufferHandle` / `CefRefPtr<CefProcessMessage>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `renderer` |
| 64 | 外部协议执行请求 | `OnProtocolExecution` | `fbro.event.fbrohsbroevent.onprotocolexecution.eba7fd7f5e7b`<br>`0xeba7fd7f5e7b68d0` | 网络与资源 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`request`: `managedHandle` / `CefRefPtr<CefRequest>`（可空，输入，Bridge 管理）<br>`allow_os_execution`: `bool` / `bool&`（必填，输入/输出，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"allow_os_execution":{"type":"bool"}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 65 | 快速菜单命令 | `OnQuickMenuCommand` | `fbro.event.fbrohsbroevent.onquickmenucommand.6a30715e47be`<br>`0x6a30715e47be33e3` | 菜单与对话框 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`command_id`: `integer` / `int`（必填，输入，值复制）<br>`event_flags`: `integer` / `int`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 66 | 快速菜单已关闭 | `OnQuickMenuDismissed` | `fbro.event.fbrohsbroevent.onquickmenudismissed.40c83dd64127`<br>`0x40c83dd641274592` | 菜单与对话框 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 67 | 浏览器存储配额请求 | `OnQuotaRequest` | `fbro.event.fbrohsbroevent.onquotarequest.982dd64ada44`<br>`0x982dd64ada44a252` | 网络与资源 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`origin_url`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`new_size`: `integer` / `int64_t`（必填，输入，值复制）<br>`callback`: `managedHandle` / `CefRefPtr<CefCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 取消 / 5000 ms / `io` |
| 68 | 渲染进程终止 | `OnRenderProcessTerminated` | `fbro.event.fbrohsbroevent.onrenderprocessterminated.35ff7e224e3d`<br>`0x35ff7e224e3d61cc` | 框架与进程 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`status`: `integer` / `CefRequestHandler::TerminationStatus`（必填，输入，值复制）<br>`error_code`: `integer` / `int`（必填，输入，值复制）<br>`error_string`: `utf16` / `const CefString&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `renderer` |
| 69 | 渲染视图就绪 | `OnRenderViewReady` | `fbro.event.fbrohsbroevent.onrenderviewready.0efe1f7b620d`<br>`0x0efe1f7b620dc64c` | 框架与进程 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `renderer` |
| 70 | 媒体权限请求 | `OnRequestMediaAccessPermission` | `fbro.event.fbrohsbroevent.onrequestmediaaccesspermission.2fe9938ef9ef`<br>`0x2fe9938ef9efe422` | 权限与安全 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`requesting_origin`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`requested_permissions`: `integer` / `uint32_t`（必填，输入，值复制）<br>`callback`: `managedHandle` / `CefRefPtr<CefMediaAccessCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"},"allowedPermissions":{"type":"integer"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 取消 / 5000 ms / `io` |
| 71 | 脚本对话框状态重置 | `OnResetDialogState` | `fbro.event.fbrohsbroevent.onresetdialogstate.55238b00291e`<br>`0x55238b00291ef96e` | 菜单与对话框 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `ui` |
| 72 | 资源加载完成 | `OnResourceLoadComplete` | `fbro.event.fbrohsbroevent.onresourceloadcomplete.b58a5747af0a`<br>`0xb58a5747af0a9045` | 网络与资源 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`request`: `managedHandle` / `CefRefPtr<CefRequest>`（可空，输入，Bridge 管理）<br>`response`: `managedHandle` / `CefRefPtr<CefResponse>`（可空，输入，Bridge 管理）<br>`status`: `integer` / `CefResourceRequestHandler::URLRequestStatus`（必填，输入，值复制）<br>`received_content_length`: `integer` / `int64_t`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `io` |
| 73 | 资源重定向 | `OnResourceRedirect` | `fbro.event.fbrohsbroevent.onresourceredirect.6ea1d35f2556`<br>`0x6ea1d35f25561ca5` | 网络与资源 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`request`: `managedHandle` / `CefRefPtr<CefRequest>`（可空，输入，Bridge 管理）<br>`response`: `managedHandle` / `CefRefPtr<CefResponse>`（可空，输入，Bridge 管理）<br>`new_url`: `managedHandle` / `CefRefPtr<FBroString>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `io` |
| 74 | 资源响应到达 | `OnResourceResponse` | `fbro.event.fbrohsbroevent.onresourceresponse.8841d0c12824`<br>`0x8841d0c128246599` | 网络与资源 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`request`: `managedHandle` / `CefRefPtr<CefRequest>`（可空，输入，Bridge 管理）<br>`response`: `managedHandle` / `CefRefPtr<CefResponse>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `io` |
| 75 | 浏览器滚动偏移改变 | `OnScrollOffsetChanged` | `fbro.event.fbrohsbroevent.onscrolloffsetchanged.4e7aa250228e`<br>`0x4e7aa250228e5d5a` | 受管适配器 / 高频通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`x`: `double` / `double`（必填，输入，值复制）<br>`y`: `double` / `double`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any`<br>默认采样：10 Hz |
| 76 | 客户端证书选择 | `OnSelectClientCertificate` | `fbro.event.fbrohsbroevent.onselectclientcertificate.7370279dd171`<br>`0x7370279dd171afd2` | 权限与安全 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`isProxy`: `bool` / `bool`（必填，输入，值复制）<br>`host`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`port`: `integer` / `int`（必填，输入，值复制）<br>`certificates`: `managedHandle` / `CefRefPtr<FBroX509CertificateList>`（可空，输入，Bridge 管理）<br>`callback`: `managedHandle` / `CefRefPtr<CefSelectClientCertificateCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"},"certificateIndex":{"type":"integer","minimum":-1},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 取消 / 5000 ms / `any` |
| 77 | 浏览器请求焦点 | `OnSetFocus` | `fbro.event.fbrohsbroevent.onsetfocus.283e7e15ff8b`<br>`0x283e7e15ff8bf123` | 输入与焦点 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`source`: `integer` / `CefFocusHandler::FocusSource`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 78 | 网站权限请求 | `OnShowPermissionPrompt` | `fbro.event.fbrohsbroevent.onshowpermissionprompt.a55fd5004781`<br>`0xa55fd50047812b82` | 权限与安全 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`prompt_id`: `integer` / `uint64_t`（必填，输入，值复制）<br>`requesting_origin`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`requested_permissions`: `integer` / `uint32_t`（必填，输入，值复制）<br>`callback`: `managedHandle` / `CefRefPtr<CefPermissionPromptCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"},"permissionResult":{"type":"integer"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 取消 / 5000 ms / `any` |
| 79 | 状态消息改变 | `OnStatusMessage` | `fbro.event.fbrohsbroevent.onstatusmessage.695241358733`<br>`0x695241358733eb9e` | 加载与显示 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`value`: `utf16` / `const CefString&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 80 | 焦点即将移出 | `OnTakeFocus` | `fbro.event.fbrohsbroevent.ontakefocus.fa4140f644a2`<br>`0xfa4140f644a226ee` | 输入与焦点 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`next`: `bool` / `bool`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 81 | 浏览器文本选择改变 | `OnTextSelectionChanged` | `fbro.event.fbrohsbroevent.ontextselectionchanged.87bfd6174077`<br>`0x87bfd617407744f3` | 受管适配器 / 高频通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`selected_text`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`selected_range`: `jsonStruct` / `const CefRange&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any`<br>默认采样：10 Hz |
| 82 | 标题被改变 | `OnTitleChange`<br>别名：`TitleChanged` | `fbro.event.fbrohsbroevent.ontitlechange.41d8ccafe42f`<br>`0x41d8ccafe42f7c09` | 加载与显示 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`title`: `utf16` / `const CefString&`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 83 | 工具提示显示 | `OnTooltip` | `fbro.event.fbrohsbroevent.ontooltip.ce8d55822295`<br>`0xce8d558222955213` | 加载与显示 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`text`: `managedHandle` / `CefRefPtr<FBroString>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any` |
| 84 | 浏览器虚拟键盘请求 | `OnVirtualKeyboardRequested` | `fbro.event.fbrohsbroevent.onvirtualkeyboardrequested.0a2b7cd1f5aa`<br>`0x0a2b7cd1f5aab0b2` | 网络与资源 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`input_mode`: `integer` / `CefRenderHandler::TextInputMode`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `io` |
| 85 | 浏览器收到渲染进程原始消息 | `ReceiveRenderProcessMessage` | `fbro.event.fbrohsbroevent.receiverenderprocessmessage.93f0ffaff420`<br>`0x93f0ffaff420138e` | 受管适配器 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`processid`: `integer` / `int64_t`（必填，输入，值复制）<br>`name`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`message`: `bufferHandle` / `char*`（可空，输入，Bridge 管理）<br>`size`: `integer` / `int`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `renderer` |
| 86 | 运行上下文菜单 | `RunContextMenu` | `fbro.event.fbrohsbroevent.runcontextmenu.d513f4473cea`<br>`0xd513f4473ceac8c4` | 菜单与对话框 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`params`: `managedHandle` / `CefRefPtr<CefContextMenuParams>`（可空，输入，Bridge 管理）<br>`model`: `managedHandle` / `CefRefPtr<CefMenuModel>`（可空，输入，Bridge 管理）<br>`callback`: `managedHandle` / `CefRefPtr<CefRunContextMenuCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"},"commandId":{"type":"integer"},"eventFlags":{"type":"integer"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 30000 ms / `any` |
| 87 | 运行快速菜单 | `RunQuickMenu` | `fbro.event.fbrohsbroevent.runquickmenu.f6a189834d16`<br>`0xf6a189834d16a89a` | 菜单与对话框 / 延迟决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`location`: `integer` / `PTELIB_ELEMENT_AT`（必填，输入，值复制）<br>`size`: `jsonStruct` / `POINT_SIZE`（必填，输入，值复制）<br>`edit_state_flags`: `integer` / `int`（必填，输入，值复制）<br>`callback`: `managedHandle` / `CefRefPtr<CefRunQuickMenuCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"},"commandId":{"type":"integer"},"eventFlags":{"type":"integer"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 30000 ms / `any` |
| 88 | 浏览器开始拖动 | `StartDragging` | `fbro.event.fbrohsbroevent.startdragging.02672ebd58c2`<br>`0x02672ebd58c2de08` | 受管适配器 / 高频通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`drag_data`: `bufferHandle` / `CefRefPtr<CefDragData>`（可空，输入，Bridge 管理）<br>`allowed_ops`: `integer` / `CefRenderHandler::DragOperationsMask`（必填，输入，值复制）<br>`x`: `integer` / `int`（必填，输入，值复制）<br>`y`: `integer` / `int`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `any`<br>默认采样：10 Hz |
| 89 | 浏览器更新拖动光标 | `UpdateDragCursor` | `fbro.event.fbrohsbroevent.updatedragcursor.ca69f606dcca`<br>`0xca69f606dccabdd7` | 受管适配器 / 高频通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`operation`: `integer` / `CefRenderHandler::DragOperation`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any`<br>默认采样：10 Hz |
| 90 | 初始化WebSocket客户端关闭 | `OnWebSocketClientClose` | `fbro.event.fbrohsinitevent.onwebsocketclientclose.c31f8ced04b4`<br>`0xc31f8ced04b46dac` | 初始化与渲染进程 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`websocket`: `managedHandle` / `CefRefPtr<FBroDOMWssClient>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `io` |
| 91 | 初始化WebSocket客户端连接 | `OnWebSocketClientConnect` | `fbro.event.fbrohsinitevent.onwebsocketclientconnect.14c3d07078ae`<br>`0x14c3d07078ae1dac` | 初始化与渲染进程 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`websocket`: `managedHandle` / `CefRefPtr<FBroDOMWssClient>`（可空，输入，Bridge 管理）<br>`returl`: `managedHandle` / `HANDLE&`（必填，输入/输出，Bridge 管理）<br>`protocols`: `managedHandle` / `HANDLE&`（必填，输入/输出，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"returl":{"type":"opaqueHandle"},"protocols":{"type":"opaqueHandle"}},"additionalProperties":false}` | 仅通知 / 0 ms / `io` |
| 92 | 初始化WebSocket客户端创建 | `OnWebSocketClientCreate` | `fbro.event.fbrohsinitevent.onwebsocketclientcreate.d39fa3514858`<br>`0xd39fa3514858b0db` | 初始化与渲染进程 / 通知 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`websocket`: `managedHandle` / `CefRefPtr<FBroDOMWssClient>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `io` |
| 93 | 初始化WebSocket客户端消息 | `OnWebSocketClientMessage` | `fbro.event.fbrohsinitevent.onwebsocketclientmessage.394aa56d3766`<br>`0x394aa56d37662c31` | 初始化与渲染进程 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`websocket`: `managedHandle` / `CefRefPtr<FBroDOMWssClient>`（可空，输入，Bridge 管理）<br>`type`: `integer` / `int`（必填，输入，值复制）<br>`data`: `bufferHandle` / `HANDLE&`（必填，输入/输出，Bridge 管理）<br>`size`: `integer` / `int&`（必填，输入/输出，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"data":{"type":"bufferHandle"},"size":{"type":"integer"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `io` |
| 94 | 初始化WebSocket客户端发送 | `OnWebSocketClientSend` | `fbro.event.fbrohsinitevent.onwebsocketclientsend.1e4294bbc5cf`<br>`0x1e4294bbc5cf0ca8` | 初始化与渲染进程 / 同步决策 | `browser`: `managedHandle` / `CefRefPtr<CefBrowser>`（可空，输入，Bridge 管理）<br>`frame`: `managedHandle` / `CefRefPtr<CefFrame>`（可空，输入，Bridge 管理）<br>`websocket`: `managedHandle` / `CefRefPtr<FBroDOMWssClient>`（可空，输入，Bridge 管理）<br>`type`: `integer` / `int`（必填，输入，值复制）<br>`retdata`: `bufferHandle` / `HANDLE&`（必填，输入/输出，Bridge 管理）<br>`offsize`: `integer` / `int`（必填，输入，值复制）<br>`size`: `integer` / `int&`（必填，输入/输出，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"retdata":{"type":"bufferHandle"},"size":{"type":"integer"},"returnValue":{"type":"bool"}},"additionalProperties":false}` | 继续 / 2000 ms / `io` |
| 95 | 本地服务器客户端已连接 | `OnClientConnected` | `fbro.event.fbrohsserverhandle.onclientconnected.73f6ab2955f9`<br>`0x73f6ab2955f93508` | 网络与资源 / 通知 | `server`: `managedHandle` / `CefRefPtr<CefServer>`（可空，输入，Bridge 管理）<br>`connection_id`: `integer` / `int`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 96 | 本地服务器客户端已断开 | `OnClientDisconnected` | `fbro.event.fbrohsserverhandle.onclientdisconnected.679265737354`<br>`0x679265737354f8d2` | 网络与资源 / 通知 | `server`: `managedHandle` / `CefRefPtr<CefServer>`（可空，输入，Bridge 管理）<br>`connection_id`: `integer` / `int`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `any` |
| 97 | 本地服务器HTTP请求到达 | `OnHttpRequest` | `fbro.event.fbrohsserverhandle.onhttprequest.806dd090ad0b`<br>`0x806dd090ad0bee26` | 网络与资源 / 通知 | `server`: `managedHandle` / `CefRefPtr<CefServer>`（可空，输入，Bridge 管理）<br>`connection_id`: `integer` / `int`（必填，输入，值复制）<br>`client_address`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`request`: `managedHandle` / `CefRefPtr<CefRequest>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `io` |
| 98 | 本地服务器服务器已创建 | `OnServerCreated` | `fbro.event.fbrohsserverhandle.onservercreated.9f8423783d4d`<br>`0x9f8423783d4d5e80` | 网络与资源 / 通知 | `server`: `managedHandle` / `CefRefPtr<CefServer>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `io` |
| 99 | 本地服务器服务器已销毁 | `OnServerDestroyed` | `fbro.event.fbrohsserverhandle.onserverdestroyed.74d2ad62e7bf`<br>`0x74d2ad62e7bfb7f2` | 网络与资源 / 通知 | `server`: `managedHandle` / `CefRefPtr<CefServer>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `io` |
| 100 | 本地服务器WebSocket已连接 | `OnWebSocketConnected` | `fbro.event.fbrohsserverhandle.onwebsocketconnected.6eb0eda88679`<br>`0x6eb0eda8867989c9` | 网络与资源 / 通知 | `server`: `managedHandle` / `CefRefPtr<CefServer>`（可空，输入，Bridge 管理）<br>`connection_id`: `integer` / `int`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `io` |
| 101 | 本地服务器WebSocket消息到达 | `OnWebSocketMessage` | `fbro.event.fbrohsserverhandle.onwebsocketmessage.d0f74963dbf2`<br>`0xd0f74963dbf21aa6` | 网络与资源 / 通知 | `server`: `managedHandle` / `CefRefPtr<CefServer>`（可空，输入，Bridge 管理）<br>`connection_id`: `integer` / `int`（必填，输入，值复制）<br>`data`: `bufferHandle` / `const void*`（可空，输入，Bridge 管理）<br>`data_size`: `integer` / `size_t`（必填，输入，值复制） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]}},"additionalProperties":false}` | 仅通知 / 0 ms / `io` |
| 102 | 本地服务器WebSocket握手请求 | `OnWebSocketRequest` | `fbro.event.fbrohsserverhandle.onwebsocketrequest.e0c62091ea5e`<br>`0xe0c62091ea5ec29f` | 网络与资源 / 延迟决策 | `server`: `managedHandle` / `CefRefPtr<CefServer>`（可空，输入，Bridge 管理）<br>`connection_id`: `integer` / `int`（必填，输入，值复制）<br>`client_address`: `utf16` / `const CefString&`（必填，输入，值复制）<br>`request`: `managedHandle` / `CefRefPtr<CefRequest>`（可空，输入，Bridge 管理）<br>`callback`: `managedHandle` / `CefRefPtr<CefCallback>`（可空，输入，Bridge 管理） | `{"type":"object","properties":{"action":{"type":"integer","enum":[0,1,2,3,4]},"continuation":{"type":"managedContinuation"}},"additionalProperties":false}` | 继续 / 30000 ms / `io` |

## Bridge 托管、内部与不适用事件

其余 72 个类方法槽位不会作为用户可绑定事件出现：Bridge 托管 63 项、内部事件 8 项、不适用 1 项。它们保留在统一目录中用于覆盖审计，不能静默消失。

| # | 所属类 | 官方方法 | 稳定事件 ID / Token | 分类 | 原因 |
|---:|---|---|---|---|---|
| 1 | `FBroHsBroEvent` | `GetAuthCredentials` | `fbro.event.fbrohsbroevent.getauthcredentials.764fa5632144`<br>`0x764fa563214470c2` | Bridge 托管 | FBro 5.38.49 的可视 Basic Auth 登录 UI 未经过该 BroEvent override；Bridge 在回调实际到达时保持默认安全取消，但不作为可靠的普通窗口事件公开。 |
| 2 | `FBroHsClearCacheCallback` | `DoFinish` | `fbro.event.fbrohsclearcachecallback.dofinish.1129ac3a4115`<br>`0x1129ac3a4115c278` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 3 | `FBroHsCookieVisitor` | `End` | `fbro.event.fbrohscookievisitor.end.8c8387c6e3bd`<br>`0x8c8387c6e3bd684b` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 4 | `FBroHsCookieVisitor` | `Start` | `fbro.event.fbrohscookievisitor.start.4ad6116e138c`<br>`0x4ad6116e138c3197` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 5 | `FBroHsCookieVisitor` | `Visit` | `fbro.event.fbrohscookievisitor.visit.8558e6279e80`<br>`0x8558e6279e808f1f` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 6 | `FBroHsDOMVisitor` | `Visit` | `fbro.event.fbrohsdomvisitor.visit.6bdd09de7e94`<br>`0x6bdd09de7e94d9b9` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 7 | `FBroHsDownloadImageCallback` | `OnDownloadImageFinished` | `fbro.event.fbrohsdownloadimagecallback.ondownloadimagefinished.2e36cbeac67b`<br>`0x2e36cbeac67b5fb3` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 8 | `FBroHsFileDialogCallback` | `FBroHs_OnFileDialogDismissed` | `fbro.event.fbrohsfiledialogcallback.fbrohs_onfiledialogdismissed.8e7f945390b8`<br>`0x8e7f945390b848d1` | 不适用 | 官方阻塞式文件对话框回调由现有 STA IFileDialog 受管任务替代。 |
| 9 | `FBroHsInitEvent` | `ClearData` | `fbro.event.fbrohsinitevent.cleardata.136bf769b9bd`<br>`0x136bf769b9bdfdf1` | 内部事件 | FBro/CEF 启动或关闭协调只能由 Bridge 生命周期管理。 |
| 10 | `FBroHsInitEvent` | `FinishShutdown` | `fbro.event.fbrohsinitevent.finishshutdown.23fc771c5172`<br>`0x23fc771c517246f3` | 内部事件 | FBro/CEF 启动或关闭协调只能由 Bridge 生命周期管理。 |
| 11 | `FBroHsInitEvent` | `GetDefaultClient` | `fbro.event.fbrohsinitevent.getdefaultclient.e45361d02a19`<br>`0xe45361d02a19bac2` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 12 | `FBroHsInitEvent` | `OnAddExtension` | `fbro.event.fbrohsinitevent.onaddextension.6885464e518a`<br>`0x6885464e518a72da` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 13 | `FBroHsInitEvent` | `OnBeforeChildProcessLaunch` | `fbro.event.fbrohsinitevent.onbeforechildprocesslaunch.606c591de69a`<br>`0x606c591de69a8a13` | 内部事件 | FBro/CEF 启动或关闭协调只能由 Bridge 生命周期管理。 |
| 14 | `FBroHsInitEvent` | `OnBeforeCommandLineProcessing` | `fbro.event.fbrohsinitevent.onbeforecommandlineprocessing.f189d7422f90`<br>`0xf189d7422f908e44` | 内部事件 | FBro/CEF 启动或关闭协调只能由 Bridge 生命周期管理。 |
| 15 | `FBroHsInitEvent` | `OnBrowserCreated` | `fbro.event.fbrohsinitevent.onbrowsercreated.545a0f96181b`<br>`0x545a0f96181b859d` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 16 | `FBroHsInitEvent` | `OnBrowserDestroyed` | `fbro.event.fbrohsinitevent.onbrowserdestroyed.31fa087c64cf`<br>`0x31fa087c64cf3fbe` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 17 | `FBroHsInitEvent` | `OnContextCreated` | `fbro.event.fbrohsinitevent.oncontextcreated.0076f2ff648c`<br>`0x0076f2ff648cc2b9` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 18 | `FBroHsInitEvent` | `OnContextInitialized` | `fbro.event.fbrohsinitevent.oncontextinitialized.cf4b91dd458d`<br>`0xcf4b91dd458d2e32` | 内部事件 | FBro/CEF 启动或关闭协调只能由 Bridge 生命周期管理。 |
| 19 | `FBroHsInitEvent` | `OnContextReleased` | `fbro.event.fbrohsinitevent.oncontextreleased.eb04ecef4244`<br>`0xeb04ecef42440589` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 20 | `FBroHsInitEvent` | `OnCreateExtension` | `fbro.event.fbrohsinitevent.oncreateextension.8fcbe9cd4afd`<br>`0x8fcbe9cd4afd9f8f` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 21 | `FBroHsInitEvent` | `OnCreateExtensionError` | `fbro.event.fbrohsinitevent.oncreateextensionerror.f45089ccdf84`<br>`0xf45089ccdf845e25` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 22 | `FBroHsInitEvent` | `OnFocusedNodeChanged` | `fbro.event.fbrohsinitevent.onfocusednodechanged.0b4eca1e9b07`<br>`0x0b4eca1e9b072a50` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 23 | `FBroHsInitEvent` | `OnLoadEnd` | `fbro.event.fbrohsinitevent.onloadend.c8c0f60bf036`<br>`0xc8c0f60bf0366fd3` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 24 | `FBroHsInitEvent` | `OnLoadError` | `fbro.event.fbrohsinitevent.onloaderror.1cdec4b69aba`<br>`0x1cdec4b69aba83fd` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 25 | `FBroHsInitEvent` | `OnLoadingStateChange` | `fbro.event.fbrohsinitevent.onloadingstatechange.93bb302cc72b`<br>`0x93bb302cc72b36f6` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 26 | `FBroHsInitEvent` | `OnLoadStart` | `fbro.event.fbrohsinitevent.onloadstart.46293bacf719`<br>`0x46293bacf7191909` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 27 | `FBroHsInitEvent` | `OnProcessMessageReceived` | `fbro.event.fbrohsinitevent.onprocessmessagereceived.e46321f20748`<br>`0xe46321f207486be1` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 28 | `FBroHsInitEvent` | `OnRegisterCustomSchemes` | `fbro.event.fbrohsinitevent.onregistercustomschemes.e9a3feeec600`<br>`0xe9a3feeec600aa83` | 内部事件 | FBro/CEF 启动或关闭协调只能由 Bridge 生命周期管理。 |
| 29 | `FBroHsInitEvent` | `OnRemoveExtension` | `fbro.event.fbrohsinitevent.onremoveextension.80e336f44528`<br>`0x80e336f4452897ed` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 30 | `FBroHsInitEvent` | `OnRequestContextInitialized` | `fbro.event.fbrohsinitevent.onrequestcontextinitialized.b5fed86ca6d0`<br>`0xb5fed86ca6d00708` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 31 | `FBroHsInitEvent` | `OnScheduleMessagePumpWork` | `fbro.event.fbrohsinitevent.onschedulemessagepumpwork.edeb04f3d1d6`<br>`0xedeb04f3d1d6b4e1` | 内部事件 | FBro/CEF 启动或关闭协调只能由 Bridge 生命周期管理。 |
| 32 | `FBroHsInitEvent` | `OnUncaughtException` | `fbro.event.fbrohsinitevent.onuncaughtexception.20f8963cd068`<br>`0x20f8963cd06838d9` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 33 | `FBroHsInitEvent` | `OnWebKitInitialized` | `fbro.event.fbrohsinitevent.onwebkitinitialized.bc8775805a1a`<br>`0xbc8775805a1af304` | 内部事件 | FBro/CEF 启动或关闭协调只能由 Bridge 生命周期管理。 |
| 34 | `FBroHsInitEvent` | `ReceiveMainProcessMessage` | `fbro.event.fbrohsinitevent.receivemainprocessmessage.87cb6940fb6f`<br>`0x87cb6940fb6fff79` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 35 | `FBroHsJsCallback` | `Callback` | `fbro.event.fbrohsjscallback.callback.6e930b613abc`<br>`0x6e930b613abce722` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 36 | `FBroHsPdfPrintCallback` | `OnPdfPrintFinished` | `fbro.event.fbrohspdfprintcallback.onpdfprintfinished.c2933891ebcd`<br>`0xc2933891ebcd0e72` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 37 | `FBroHsQueryHandler` | `OnQuery` | `fbro.event.fbrohsqueryhandler.onquery.bafcfb066336`<br>`0xbafcfb066336fdb4` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 38 | `FBroHsQueryHandler` | `OnQueryCanceled` | `fbro.event.fbrohsqueryhandler.onquerycanceled.8a81f087c97e`<br>`0x8a81f087c97ea15f` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 39 | `FBroHsResourceHandler` | `Cancel` | `fbro.event.fbrohsresourcehandler.cancel.c2f65b47b46c`<br>`0xc2f65b47b46c6e82` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 40 | `FBroHsResourceHandler` | `End` | `fbro.event.fbrohsresourcehandler.end.7909b783622f`<br>`0x7909b783622f21f7` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 41 | `FBroHsResourceHandler` | `GetResponseHeaders` | `fbro.event.fbrohsresourcehandler.getresponseheaders.d21eb1d90b87`<br>`0xd21eb1d90b87f3d5` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 42 | `FBroHsResourceHandler` | `Open` | `fbro.event.fbrohsresourcehandler.open.ab725f1fe654`<br>`0xab725f1fe654c866` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 43 | `FBroHsResourceHandler` | `ProcessRequest` | `fbro.event.fbrohsresourcehandler.processrequest.05d442aafe96`<br>`0x05d442aafe969fe5` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 44 | `FBroHsResourceHandler` | `Read` | `fbro.event.fbrohsresourcehandler.read.95e1b4647d3a`<br>`0x95e1b4647d3aa918` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 45 | `FBroHsResourceHandler` | `Skip` | `fbro.event.fbrohsresourcehandler.skip.3d146f2029f8`<br>`0x3d146f2029f8cdad` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 46 | `FBroHsResourceHandler` | `Start` | `fbro.event.fbrohsresourcehandler.start.72f8db077560`<br>`0x72f8db07756013f3` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 47 | `FBroHsResponseFilter` | `End` | `fbro.event.fbrohsresponsefilter.end.7909b783622f`<br>`0x7909b783622f21f7` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 48 | `FBroHsResponseFilter` | `Filter` | `fbro.event.fbrohsresponsefilter.filter.31ee540f9cd6`<br>`0x31ee540f9cd6f211` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 49 | `FBroHsResponseFilter` | `InitFilter` | `fbro.event.fbrohsresponsefilter.initfilter.e779c6c3e5f3`<br>`0xe779c6c3e5f3d1d4` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 50 | `FBroHsResponseFilter` | `Start` | `fbro.event.fbrohsresponsefilter.start.72f8db077560`<br>`0x72f8db07756013f3` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 51 | `FBroHsStringVisitor` | `Visit` | `fbro.event.fbrohsstringvisitor.visit.eafba0f48eb6`<br>`0xeafba0f48eb6fe7b` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 52 | `FBroHsTask` | `Execute` | `fbro.event.fbrohstask.execute.f874b62938bb`<br>`0xf874b62938bb0720` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 53 | `FBroHsURLRequestClient` | `End` | `fbro.event.fbrohsurlrequestclient.end.7909b783622f`<br>`0x7909b783622f21f7` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 54 | `FBroHsURLRequestClient` | `GetAuthCredentials` | `fbro.event.fbrohsurlrequestclient.getauthcredentials.dfefca7e5edd`<br>`0xdfefca7e5edd73b4` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 55 | `FBroHsURLRequestClient` | `OnDownloadData` | `fbro.event.fbrohsurlrequestclient.ondownloaddata.a4659395b7d3`<br>`0xa4659395b7d3ddbe` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 56 | `FBroHsURLRequestClient` | `OnDownloadProgress` | `fbro.event.fbrohsurlrequestclient.ondownloadprogress.e7e404143cf9`<br>`0xe7e404143cf9c64d` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 57 | `FBroHsURLRequestClient` | `OnRequestComplete` | `fbro.event.fbrohsurlrequestclient.onrequestcomplete.20085a7ae489`<br>`0x20085a7ae489efd8` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 58 | `FBroHsURLRequestClient` | `OnUploadProgress` | `fbro.event.fbrohsurlrequestclient.onuploadprogress.46b27642ff86`<br>`0x46b27642ff863283` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 59 | `FBroHsURLRequestClient` | `Start` | `fbro.event.fbrohsurlrequestclient.start.9a3566a61f43`<br>`0x9a3566a61f432add` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 60 | `FBroHsV8Accessor` | `End` | `fbro.event.fbrohsv8accessor.end.7909b783622f`<br>`0x7909b783622f21f7` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 61 | `FBroHsV8Accessor` | `Get` | `fbro.event.fbrohsv8accessor.get.66d7c8942409`<br>`0x66d7c8942409b31a` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 62 | `FBroHsV8Accessor` | `Set` | `fbro.event.fbrohsv8accessor.set.8cd9d49c7f0d`<br>`0x8cd9d49c7f0da7aa` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 63 | `FBroHsV8Accessor` | `Start` | `fbro.event.fbrohsv8accessor.start.72f8db077560`<br>`0x72f8db07756013f3` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 64 | `FBroHsV8Handler` | `End` | `fbro.event.fbrohsv8handler.end.7909b783622f`<br>`0x7909b783622f21f7` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 65 | `FBroHsV8Handler` | `Execute` | `fbro.event.fbrohsv8handler.execute.892ddaae0cd7`<br>`0x892ddaae0cd77fcc` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 66 | `FBroHsV8Handler` | `Start` | `fbro.event.fbrohsv8handler.start.72f8db077560`<br>`0x72f8db07756013f3` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 67 | `FBroHsV8Interceptor` | `End` | `fbro.event.fbrohsv8interceptor.end.7909b783622f`<br>`0x7909b783622f21f7` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 68 | `FBroHsV8Interceptor` | `Get` | `fbro.event.fbrohsv8interceptor.get.03eef9852be2`<br>`0x03eef9852be2fd6d` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 69 | `FBroHsV8Interceptor` | `Get` | `fbro.event.fbrohsv8interceptor.get.66d7c8942409`<br>`0x66d7c8942409b31a` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 70 | `FBroHsV8Interceptor` | `Set` | `fbro.event.fbrohsv8interceptor.set.8cd9d49c7f0d`<br>`0x8cd9d49c7f0da7aa` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 71 | `FBroHsV8Interceptor` | `Set` | `fbro.event.fbrohsv8interceptor.set.c1e9df444d0e`<br>`0xc1e9df444d0e2345` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |
| 72 | `FBroHsV8Interceptor` | `Start` | `fbro.event.fbrohsv8interceptor.start.72f8db077560`<br>`0x72f8db07756013f3` | Bridge 托管 | 通过受管任务、对象句柄或原生流式适配器完成，不向 .lcpp 暴露裸指针。 |

## 事件协议与安全约定

- C ABI v3 只传递版本化事件包、UTF-16 JSON、POD、整数实例句柄、类型化对象句柄和受管延续句柄。原始 FBro/CEF 对象地址不会跨 DLL。
- 即时决策必须在处理器返回前设置结果；延迟决策按目录使用 5 秒、30 秒或 120 秒等超时。超时后执行目录中的默认动作。
- `managedHandle` 字段只能交给对应 FBro 受管对象接口；不要持久化或把句柄当作内存地址。
- `responseSchema` 是 Bridge 接受的完整响应对象约束；未声明的字段会被拒绝，字段类型必须与 schema 一致。

## 模块与接口总览

| 模块 | 模块 ID | 用户接口数 |
|---|---|---:|
| FBro指纹浏览器模块 | `lingbuilder.fbro.browser` | 150 |
| FBro事件模块 | `lingbuilder.fbro.events` | 13 |
| FBro会话模块 | `lingbuilder.fbro.session` | 14 |
| FBro传输模块 | `lingbuilder.fbro.transfer` | 22 |
| FBro自动化模块 | `lingbuilder.fbro.automation` | 72 |
| FBro受管对象模块 | `lingbuilder.fbro.objects` | 227 |
| FBro高级网络模块 | `lingbuilder.fbro.network` | 23 |
| FBro VIP 指纹模块 | `lingbuilder.fbro.vip` | 195 |

以下 716 条接口来自当前模块 manifest。另有 9 条 Bridge 自动管理或凭据安全替代命令标记为 `internal`，不进入本用户接口目录，也不进入 Monaco 普通补全。


### 1. FBro指纹浏览器模块

通过隔离的 C ABI 桥接层使用 FBro/FBrowser CEF 135 x64，支持进程内、独立进程嵌入和独立顶层窗口三种宿主模式。 模块 ID：`lingbuilder.fbro.browser`；本节共 150 条用户接口。

| # | 接口 | 调用签名 | 返回值 | 级别 | 官方别名 | 说明 |
|---:|---|---|---|---|---|---|
| 1 | `FBro_创建` | `FBro_创建(控件名)` | 整数型 | 常用 | `LB_FBro_Create`<br>`LB_FBro_CreateEx` | 使用设计器属性创建指定 FBro 浏览器；空控件名创建当前窗口全部 FBro 控件。 |
| 2 | `FBro_打开谷歌原生UI浏览器` | `FBro_打开谷歌原生UI浏览器(控件名, 地址)` | 整数型 | 常用 | `LB_FBro_CreateChromeUi` | 基于指定内嵌 FBro 实例的会话创建 Chrome Runtime 独立顶层浏览器；不接收或复用 LingBuilder 窗口句柄。 |
| 3 | `FBro_关闭` | `FBro_关闭(控件名)` | 空 | 常用 | `LB_FBro_Close` | 关闭指定 FBro 浏览器并释放实例。 |
| 4 | `FBro_导航` | `FBro_导航(控件名, 地址)` | 整数型 | 常用 | `LB_FBro_Navigate` | 让指定 FBro 浏览器导航到目标地址。 |
| 5 | `FBro_刷新` | `FBro_刷新(控件名)` | 空 | 常用 | `LB_FBro_Reload` | 刷新指定 FBro 浏览器。 |
| 6 | `FBro_后退` | `FBro_后退(控件名)` | 整数型 | 常用 | `LB_FBro_GoBack` | 浏览器可以后退时返回上一页。 |
| 7 | `FBro_前进` | `FBro_前进(控件名)` | 整数型 | 常用 | `LB_FBro_GoForward` | 浏览器可以前进时进入下一页。 |
| 8 | `FBro_停止` | `FBro_停止(控件名)` | 空 | 常用 | `LB_FBro_Stop` | 停止指定浏览器当前导航。 |
| 9 | `FBro_是否可后退` | `FBro_是否可后退(控件名)` | 整数型 | 常用 | `LB_FBro_CanGoBack` | 返回指定浏览器当前是否存在可后退的历史记录。 |
| 10 | `FBro_是否可前进` | `FBro_是否可前进(控件名)` | 整数型 | 常用 | `LB_FBro_CanGoForward` | 返回指定浏览器当前是否存在可前进的历史记录。 |
| 11 | `FBro_是否加载中` | `FBro_是否加载中(控件名)` | 整数型 | 常用 | `LB_FBro_IsLoading` | 返回指定浏览器是否正在加载页面。 |
| 12 | `FBro_取缩放级别` | `FBro_取缩放级别(控件名)` | 小数型 | 常用 | `LB_FBro_GetZoomLevel` | 读取浏览器宿主当前缩放级别。 |
| 13 | `FBro_设置缩放级别` | `FBro_设置缩放级别(控件名, 级别)` | 整数型 | 常用 | `LB_FBro_SetZoomLevel` | 设置浏览器宿主缩放级别。 |
| 14 | `FBro_是否静音` | `FBro_是否静音(控件名)` | 整数型 | 常用 | `LB_FBro_IsAudioMuted` | 返回指定浏览器是否已静音。 |
| 15 | `FBro_设置静音` | `FBro_设置静音(控件名, 是否静音)` | 整数型 | 常用 | `LB_FBro_SetAudioMuted` | 设置指定浏览器的音频静音状态。 |
| 16 | `FBro_设置焦点` | `FBro_设置焦点(控件名, 是否聚焦)` | 整数型 | 常用 | `LB_FBro_SendFocusEvent` | 向浏览器宿主发送焦点状态。 |
| 17 | `FBro_发送鼠标单击事件` | `FBro_发送鼠标单击事件(控件名, 按钮类型, 横坐标, 纵坐标, 修饰键, 是否抬起, 单击次数)` | 整数型 | 常用 | `LB_FBro_SendMouseClickEvent` | 在浏览器内指定坐标合成一次真实鼠标点击（走内核输入管线，等效真实用户点击）。按钮类型 0=左键 1=中键 2=右键；双击传单击次数 2。 |
| 18 | `FBro_发送鼠标移动事件` | `FBro_发送鼠标移动事件(控件名, 横坐标, 纵坐标, 修饰键, 是否离开)` | 整数型 | 常用 | `LB_FBro_SendMouseMoveEvent` | 在浏览器内合成鼠标移动事件；是否离开为真表示鼠标移出浏览器视图。 |
| 19 | `FBro_发送鼠标滚轮事件` | `FBro_发送鼠标滚轮事件(控件名, 横坐标, 纵坐标, 修饰键, 横向增量, 纵向增量)` | 整数型 | 常用 | `LB_FBro_SendMouseWheelEvent` | 在浏览器内合成鼠标滚轮滚动；增量正值向上/向左，负值向下/向右。 |
| 20 | `FBro_发送按键事件` | `FBro_发送按键事件(控件名, 事件类型, 修饰键, Windows键码, 原生键码, 是否系统键, 字符编码, 未修改字符编码, 焦点在可编辑字段)` | 整数型 | 常用 | `LB_FBro_SendKeyEvent` | 向浏览器合成按键事件（真实输入管线，可触发 isTrusted 按键）。事件类型 0=原始按下 1=按下 2=释放 3=字符输入；字符编码低 8 位为低字节、高 8 位为高字节。 |
| 21 | `FBro_发送触摸事件` | `FBro_发送触摸事件(控件名, 事件类型, 修饰键, 指针类型, 触点ID, 横坐标, 纵坐标, 半径X, 半径Y, 旋转角度, 压力)` | 整数型 | 常用 | `LB_FBro_SendTouchEvent` | 向浏览器合成触摸事件（触点型输入）。压力范围 0~1；旋转角度单位为弧度。 |
| 22 | `FBro_查找` | `FBro_查找(控件名, 文本, 向前, 区分大小写, 查找下一个)` | 整数型 | 常用 | `LB_FBro_Find` | 在当前页面中查找文本。 |
| 23 | `FBro_停止查找` | `FBro_停止查找(控件名, 清除选择)` | 整数型 | 常用 | `LB_FBro_StopFinding` | 停止页面查找并可选清除当前选择。 |
| 24 | `FBro_是否打开开发者工具` | `FBro_是否打开开发者工具(控件名)` | 整数型 | 常用 | `LB_FBro_HasDevTools` | 返回指定浏览器是否已有 DevTools 实例。 |
| 25 | `FBro_关闭开发者工具` | `FBro_关闭开发者工具(控件名)` | 整数型 | 常用 | `LB_FBro_CloseDevTools` | 关闭指定浏览器的 DevTools。 |
| 26 | `FBro_强制刷新` | `FBro_强制刷新(控件名)` | 整数型 | 常用 | `LB_FBro_ReloadIgnoreCache` | 忽略缓存重新加载当前页面。 |
| 27 | `FBro_取浏览器标识` | `FBro_取浏览器标识(控件名)` | 整数型 | 常用 | `LB_FBro_GetIdentifier` | 返回 FBro/CEF 分配的浏览器标识。 |
| 28 | `FBro_是否同一实例` | `FBro_是否同一实例(控件名, 另一控件名)` | 整数型 | 常用 | `LB_FBro_IsSame` | 判断两个受管控件是否引用同一个底层浏览器。 |
| 29 | `FBro_是否弹出窗口` | `FBro_是否弹出窗口(控件名)` | 整数型 | 常用 | `LB_FBro_IsPopup` | 返回底层浏览器是否为 popup。 |
| 30 | `FBro_取主浏览器` | `FBro_取主浏览器(控件名)` | 长整数型 | 常用 | `LB_FBro_BrowserHostGetMainBrowser` | 返回弹出窗口所属主浏览器的已登记实例句柄（长整数）；本实例即主浏览器时返回自身句柄，未知浏览器返回 0。 |
| 31 | `FBro_是否有文档` | `FBro_是否有文档(控件名)` | 整数型 | 常用 | `LB_FBro_HasDocument` | 返回浏览器是否已加载文档。 |
| 32 | `FBro_尝试关闭` | `FBro_尝试关闭(控件名)` | 整数型 | 常用 | `LB_FBro_TryCloseBrowser` | 请求浏览器按官方关闭协议完成关闭。 |
| 33 | `FBro_设置宿主焦点` | `FBro_设置宿主焦点(控件名, 是否聚焦)` | 整数型 | 常用 | `LB_FBro_SetFocus` | 设置浏览器宿主的焦点状态。 |
| 34 | `FBro_是否有视图` | `FBro_是否有视图(控件名)` | 整数型 | 常用 | `LB_FBro_HasView` | 返回浏览器宿主是否具有可用视图。 |
| 35 | `FBro_设置自动调整大小` | `FBro_设置自动调整大小(控件名, 启用, 最小高度, 最小宽度, 最大高度, 最大宽度)` | 整数型 | 常用 | `LB_FBro_SetAutoResizeEnabled` | 设置官方宿主自动调整大小范围；范围必须非负且最大值不小于最小值。 |
| 36 | `FBro_执行JS` | `FBro_执行JS(控件名, 脚本)` | 文本型 | 常用 | `LB_FBro_ExecuteJs` | 通过桥接层执行 JavaScript，返回 UTF-16 结果或中文错误。 |
| 37 | `FBro_取标题` | `FBro_取标题(控件名)` | 文本型 | 常用 | `LB_FBro_GetTitle` | 返回最近一次标题事件记录的网页标题。 |
| 38 | `FBro_取地址` | `FBro_取地址(控件名)` | 文本型 | 常用 | `LB_FBro_GetUrl` | 返回指定浏览器当前地址。 |
| 39 | `FBro_设置代理` | `FBro_设置代理(控件名, 代理地址)` | 整数型 | 常用 | `LB_FBro_SetProxy` | 设置创建前使用的代理地址；空文本表示直连。 |
| 40 | `FBro_设置缓存目录` | `FBro_设置缓存目录(控件名, 目录)` | 整数型 | 常用 | `LB_FBro_SetProfileDirectory` | 设置创建前使用的独立缓存目录。 |
| 41 | `FBro_设置UserAgent` | `FBro_设置UserAgent(控件名, UserAgent)` | 整数型 | 常用 | `LB_FBro_SetUserAgent` | 设置创建前使用的 User-Agent。 |
| 42 | `FBro_取Cookie` | `FBro_取Cookie(控件名, 地址)` | 文本型 | 常用 | `LB_FBro_GetCookies` | 异步读取指定地址 Cookie；首版返回桥接层最近快照。 |
| 43 | `FBro_清空Cookie` | `FBro_清空Cookie(控件名, 地址)` | 整数型 | 常用 | `LB_FBro_ClearCookies` | 删除指定地址的 Cookie。 |
| 44 | `FBro_替换资源响应内容` | `FBro_替换资源响应内容(控件名, 地址, 内容)` | 整数型 | 常用 | - | 按地址精确匹配，把匹配资源的响应整体替换为 UTF-8 文本内容（类型 text/html）。需 FBro VIP 授权且浏览器已创建；重复调用同地址以最后一次为准，不清空其它规则。 |
| 45 | `FBro_替换资源响应文件` | `FBro_替换资源响应文件(控件名, 地址, 文件路径)` | 整数型 | 常用 | - | 按地址精确匹配，把匹配资源的响应整体替换为本地文件内容，MIME 按扩展名推断（html/css/js/json/图片等，缺省 application/octet-stream）。需 FBro VIP 授权且浏览器已创建；支持绝对路径或程序目录相对路径。 |
| 46 | `FBro_清除资源响应替换` | `FBro_清除资源响应替换(控件名, 地址)` | 整数型 | 常用 | - | 删除指定地址的响应替换规则，恢复原始响应。 |
| 47 | `FBro_清空资源响应替换` | `FBro_清空资源响应替换(控件名)` | 整数型 | 常用 | - | 清空该浏览器的全部响应替换规则。 |
| 48 | `FBro_替换资源响应文本` | `FBro_替换资源响应文本(控件名, 查找内容, 替换内容)` | 整数型 | 常用 | `LB_FBro_ResourceReplaceSet` | 为指定浏览器配置响应正文查找替换：之后加载的资源正文按 UTF-8 字节匹配“查找内容”，命中处流式改写为“替换内容”（空文本表示删除）。二进制安全、不重新发起请求，对整只浏览器全部资源生效；重复调用以最后一次为准，正在加载的资源不受影响。无需 FBro VIP 授权。只修改响应正文，不改变响应头和状态码。 |
| 49 | `FBro_清除资源响应文本替换` | `FBro_清除资源响应文本替换(控件名)` | 整数型 | 常用 | `LB_FBro_ResourceReplaceClear` | 移除指定 FBro 浏览器当前的响应正文查找替换配置，之后加载的资源恢复原始正文；已加载页面不受影响。无需 FBro VIP 授权。 |
| 50 | `FBro指纹_应用配置` | `FBro指纹_应用配置(控件名, JSON)` | 整数型 | 常用 | `LB_FBro_ApplyFingerprintJson` | 应用结构化指纹 JSON；未配置 VIP 授权时返回 0 并记录中文错误。 |
| 51 | `FBro指纹_取调用次数` | `FBro指纹_取调用次数(控件名)` | 文本型 | 常用 | `LB_FBro_GetFingerprintCallCount` | 返回 FBro VIP 指纹调用次数。 |
| 52 | `FBro指纹_清空调用次数` | `FBro指纹_清空调用次数(控件名)` | 整数型 | 常用 | `LB_FBro_ClearFingerprintCallCount` | 清空指定浏览器的指纹调用次数。 |
| 53 | `FBro_取最近事件` | `FBro_取最近事件(控件名)` | 文本型 | 常用 | `LB_FBro_GetLastEvent` | 返回最近 FBro 浏览器事件名。 |
| 54 | `FBro_取最近错误` | `FBro_取最近错误(控件名)` | 文本型 | 常用 | `LB_FBro_GetLastError` | 返回桥接层最近中文错误。 |
| 55 | `FBro_取进程状态` | `FBro_取进程状态(控件名)` | 文本型 | 常用 | - | 返回独立进程实例状态；进程内模式返回“进程内”。 |
| 56 | `FBro_取进程ID` | `FBro_取进程ID(控件名)` | 整数型 | 常用 | - | 返回独立 FBro Host 的进程 ID；进程内模式返回 0。 |
| 57 | `FBro_取调试端口` | `FBro_取调试端口(控件名)` | 整数型 | 常用 | - | 返回本机 CDP 调试端口：独立进程返回 Host 端口；进程内模式在初始化时按控件 enableDevTools 属性决定是否预留回环端口（任一进程内控件启用即开启）。返回 0 表示尚未初始化、未启用开发者工具或端口预留失败。 |
| 58 | `FBro_重启进程` | `FBro_重启进程(控件名)` | 整数型 | 常用 | - | 关闭并重新启动独立 FBro Host，保留该控件的配置与独立 Profile。 |
| 59 | `FBro_显示` | `FBro_显示(控件名)` | 整数型 | 常用 | - | 显示独立浏览器窗口或嵌入宿主。 |
| 60 | `FBro_隐藏` | `FBro_隐藏(控件名)` | 整数型 | 常用 | - | 隐藏独立浏览器窗口或嵌入宿主。 |
| 61 | `FBro_是否显示` | `FBro_是否显示(控件名)` | 整数型 | 常用 | - | 返回 FBro 嵌入宿主当前是否可见；可用于过滤后台实例事件。 |
| 62 | `FBro_调整大小` | `FBro_调整大小(控件名, 宽度, 高度)` | 整数型 | 常用 | - | 调整独立浏览器客户区大小。 |
| 63 | `FBro_截图到文件` | `FBro_截图到文件(控件名, 路径, 格式, 质量)` | 整数型 | 常用 | - | 同步保存当前页面截图；格式为 png/jpeg/webp，质量范围 1-100。 |
| 64 | `FBro_取窗口句柄` | `FBro_取窗口句柄(控件名)` | 长整数型 | 常用 | `LB_FBro_GetWindowHandle` | 返回浏览器底层窗口 HWND（长整数）；窗口尚未创建时返回 0。 |
| 65 | `FBro_取打开者窗口句柄` | `FBro_取打开者窗口句柄(控件名)` | 长整数型 | 常用 | `LB_FBro_GetOpenerWindowHandle` | 返回创建该浏览器的打开者窗口 HWND；无打开者时返回 0。 |
| 66 | `FBro_取父窗口句柄` | `FBro_取父窗口句柄(控件名)` | 长整数型 | 常用 | `LB_FBro_GetParentWindowHandle` | 返回浏览器窗口的父窗口 HWND。 |
| 67 | `FBro_取运行时样式` | `FBro_取运行时样式(控件名)` | 整数型 | 常用 | `LB_FBro_GetRuntimeStyle` | 返回官方运行时样式（0=Alloy，1=Chrome）。 |
| 68 | `FBro_取SDK版本JSON` | `FBro_取SDK版本JSON()` | 文本型 | 常用 | `LB_FBro_GetSdkVersionJson` | 返回官方 SDK 版本 JSON（main/edit/debug 三个整数字段）。 |
| 69 | `FBro_取实例数量` | `FBro_取实例数量()` | 整数型 | 常用 | `LB_FBro_GetInstanceCount` | 返回桥接层当前存活的 FBro 浏览器实例数量。 |
| 70 | `FBro_取实例句柄列表JSON` | `FBro_取实例句柄列表JSON()` | 文本型 | 常用 | `LB_FBro_GetInstanceHandlesJson` | 返回桥接层当前存活实例句柄的 JSON 数组，如 [1,2]。 |
| 71 | `FBro_取实例标记列表JSON` | `FBro_取实例标记列表JSON()` | 文本型 | 常用 | `LB_FBro_GetInstanceFlagsJson` | 返回桥接层当前存活实例创建标记的 JSON 字符串数组；进程内实例标记即实例句柄字符串。 |
| 72 | `FBro_是否存活` | `FBro_是否存活(控件名)` | 整数型 | 常用 | `LB_FBro_IsInstanceAlive` | 返回指定控件对应的底层浏览器是否仍然存活（未创建或已关闭返回 0）。 |
| 73 | `FBro_显示开发者工具窗口` | `FBro_显示开发者工具窗口(控件名, 标题, X, Y, 宽度, 高度)` | 长整数型 | 常用 | `LB_FBro_ShowDevToolsWindowAsync` | 打开官方 DevTools 顶层窗口（异步任务）；位置尺寸用默认值可全传 0。返回任务句柄，用 FBro任务_* 读取。 |
| 74 | `FBro_移动浏览器窗口` | `FBro_移动浏览器窗口(控件名, X, Y, 宽度, 高度)` | 长整数型 | 常用 | `LB_FBro_MoveBrowserWindowAsync` | 在 UI 线程移动浏览器底层窗口（异步任务）；嵌入模式下通常改用设计器布局。返回任务句柄，用 FBro任务_* 读取。 |
| 75 | `FBro_取创建标记` | `FBro_取创建标记(控件名)` | 文本型 | 常用 | `LB_FBro_GetBrowserFlag` | 返回浏览器创建时传入的官方标记字符串。 |
| 76 | `FBro_取附加信息JSON` | `FBro_取附加信息JSON(控件名)` | 文本型 | 常用 | `LB_FBro_GetBrowserExtraInfoJson` | 返回浏览器创建期附加信息字典的 UTF-16 JSON；未设置时返回 {}。 |
| 77 | `FBro_后台创建` | `FBro_后台创建(地址, 缓存目录, 附加信息JSON)` | 整数型 | 常用 | `LB_FBro_CreateBackground` | 创建无窗口承载的后台浏览器实例并返回实例句柄；事件照常分发，可用 FBro事件_* 与句柄命令操作。附加信息 JSON 传空跳过。后台创建本身无窗口：要可见的独立顶层浏览器请紧接着 FBro_实例打开原生UI(实例句柄, 地址) 弹出（零设计器控件、数量任意，弹窗与来源实例共用缓存目录=同一指纹档案）。缓存目录（桥 2.9.5 起）会被收进内核根缓存下的 Temp<N> 数据窗格：相对名落到内核根下同名目录，根外绝对路径自动重定位为 profile-<名>-<路径哈希> 稳定目录（同一传入路径跨重启同目录），内核换根时自动迁移历史档案保持登录态；传空串=全局共享档案（多实例互串 Cookie/登录态，防关联多开禁止传空）。 |
| 78 | `FBro_取启动命令行` | `FBro_取启动命令行()` | 文本型 | 常用 | `LB_FBro_GetStartupCommandLine` | 返回初始化时按控件启动开关构建的官方命令行文本；未启用任何开关时为空。 |
| 79 | `FBro_设置启动开关JSON` | `FBro_设置启动开关JSON(开关JSON)` | 整数型 | 常用 | `LB_FBro_SetStartupSwitches` | 声明进程级 CEF 启动命令行开关：开关只在浏览器初始化前的 OnBeforeCommandLineProcessing 应用一次，因此本命令必须写成调用处的字面 JSON 文本，生成器把它烘焙进初始化代码（与 FBro_启用无头模式 同范式）；运行期调用不改变进程状态，返回 1 表示本次声明已烘焙生效、0 表示未烘焙。可用键（值只能是 true/false）：disableGpu、disableGpuCache、disableGpuBlockList、enableMediaStream、enableSpeechInput、enableAutoplay、headless、enableCrossFrame（官方跨域模式，跨框架/跨域操作）、disableProxy；白名单外的键或非法 JSON 会在生成前中文阻断，禁止借本命令传任意 Chromium 开关。设计器 FBroBrowser 控件的同名启动开关属性是同一份配置的图形入口，两者冲突时以本命令的字面声明为准。作用范围红线：9 个键**仅进程内模式生效**（独立进程 Host 由零参数启动、开关未透传），且开关是进程级的——放开后本进程所有进程内实例都受影响，跨域只在受控内网或自有页面使用；跨内核选型见「跨域/同源策略放开三内核选型」：CEF3 有逐条跨域白名单命令，EdgeView 用创建期属性/环境变量开关。 |
| 80 | `FBro_启用无头模式` | `FBro_启用无头模式()` | 整数型 | 常用 | - | 声明本程序以无头模式启动：该开关是 CEF 进程级启动命令行开关，生成器在生成期烘焙进初始化代码（必须在 CEF 初始化前生效，运行期调用点不改变进程状态），返回 1 表示已烘焙无头模式、0 表示未启用。无头模式下本进程所有进程内浏览器均无窗口渲染，禁止与可见 FBroBrowser 控件混用；无窗口创建浏览器请用 FBro_后台创建。 |
| 81 | `FBro_实例导航` | `FBro_实例导航(实例句柄, 地址)` | 整数型 | 常用 | - | 让 FBro_后台创建 返回的后台实例句柄直接导航，返回桥接成功码；不依赖控件名与消息泵，控制台无头场景可用。 |
| 82 | `FBro_实例等待加载超时` | `FBro_实例等待加载超时(实例句柄, 超时毫秒)` | 整数型 | 常用 | - | 轮询等待后台实例加载完成，成功返回 1、超时或句柄无效返回 0；控制台等无消息循环场景同样可用，超时上限 600000 毫秒。 |
| 83 | `FBro_实例执行JS` | `FBro_实例执行JS(实例句柄, 脚本)` | 文本型 | 常用 | - | 在后台实例句柄上同步执行 JavaScript 并返回 UTF-16 结果文本；建议先 FBro_实例等待加载超时 再取 document.title、location.href 等。 |
| 84 | `FBro_实例取Cookie` | `FBro_实例取Cookie(实例句柄, 地址)` | 文本型 | 常用 | - | 读取后台实例/弹窗句柄上指定地址（域名）的全部 Cookie（含 HttpOnly，如扫码登录后的 sessionid）；同步返回头串（k=v; k=v 形态，可直接交给 Cookie 格式解析）。句柄无效返回空文本。扫码登录收割登录态的标准入口（后台实例没有控件名，FBro_取Cookie 用不了）。 |
| 85 | `FBro_实例是否存活` | `FBro_实例是否存活(实例句柄)` | 整数型 | 常用 | - | 返回后台实例句柄是否仍存活；已关闭或句柄无效返回 0。 |
| 86 | `FBro_实例设置代理` | `FBro_实例设置代理(实例句柄, 代理地址)` | 整数型 | 常用 | - | 为后台实例/弹窗句柄设置代理（http://host:port 或 socks5://host:port，传空清除），浏览器就绪后调用生效。建议在 FBro_后台创建 之后、FBro_实例打开原生UI 弹出主页之前调用；弹窗与来源实例是两个浏览器，需要各自设置一次。 |
| 87 | `FBro_实例关闭` | `FBro_实例关闭(实例句柄)` | 整数型 | 常用 | - | 关闭并销毁 FBro_后台创建 建立的后台实例；这是进程内最后一个浏览器时桥接层会随之收尾。 |
| 88 | `FBro_实例绑定事件` | `FBro_实例绑定事件(实例句柄, 事件名, &处理器)` | 整数型 | 常用 | - | 窗口程序为后台实例句柄绑定中文事件处理器（事件经属窗消息泵派发）；控制台程序没有消息泵，处理器不会触发，请改用 FBro_实例等待加载超时 与 FBro_实例执行JS 同步读取。 |
| 89 | `FBro_实例取最近事件` | `FBro_实例取最近事件(实例句柄)` | 文本型 | 常用 | - | 返回后台实例句柄最近一次已派发事件的事件名；无事件记录返回空文本。 |
| 90 | `FBro_实例取事件数据` | `FBro_实例取事件数据(实例句柄)` | 文本型 | 常用 | - | 返回后台实例句柄最近一次事件的 data 文本（标题、地址、错误说明等随事件而定）；无事件记录返回空文本。 |
| 91 | `FBro_启用JS扩展` | `FBro_启用JS扩展(查询函数名, 取消函数名)` | 整数型 | 常用 | `LB_FBro_EnableJsQuery` | 注册页面调用原生函数通道，可多次调用注册多条通道（如 cefQuery 与 cefQuerytest），全部通道共用同一个 OnQuery 处理器。页面执行 查询函数名(请求文本) 触发 OnQuery 事件：用 FBro_取事件字段 读 request，用 FBro事件_完成延续 回传 {"success":true,"result":"..."} 或 {"success":false,"error":"..."}。必须在首个浏览器初始化前调用；窗口程序建议改用 FBroBrowser 控件属性 jsQueryFunctions（格式 cefQuery,cefQueryCancel;cefQuerytest,cefQueryCanceltest）在生成期自动注册。 |
| 92 | `浏览器管理器_初始化` | `浏览器管理器_初始化(页面选项卡, 实例列表, 工作区键)` | 整数型 | 常用 | - | 绑定普通 Win32 隐藏表头选项卡和列表框，恢复独立实例并为每个实例启动一个 FBro Host。 |
| 93 | `浏览器管理器_绑定地址栏` | `浏览器管理器_绑定地址栏(地址控件)` | 逻辑型 | 常用 | - | 绑定当前窗口文本框；网页地址事件和实例切换会直接同步真实当前地址。 |
| 94 | `浏览器管理器_绑定下载视图` | `浏览器管理器_绑定下载视图(详情控件, 进度条)` | 逻辑型 | 常用 | - | 绑定只读文本框或标签及原生进度条；下载事件到达和实例切换时实时显示当前实例的文件、目录、百分比与完成状态。 |
| 95 | `浏览器管理器_新增实例` | `浏览器管理器_新增实例(名称, 地址)` | 逻辑型 | 常用 | - | 生成稳定 ID、独立页面 HWND 和独立 Profile，并启动新的嵌入式 FBro Host。 |
| 96 | `浏览器管理器_切换索引` | `浏览器管理器_切换索引(索引)` | 逻辑型 | 常用 | - | 按左侧列表索引切换实例；先显示并聚焦目标页面，再隐藏其它页面。 |
| 97 | `浏览器管理器_重命名当前` | `浏览器管理器_重命名当前(名称)` | 逻辑型 | 常用 | - | 重命名当前实例，不改变稳定 ID、Profile 或登录状态。 |
| 98 | `浏览器管理器_删除当前` | `浏览器管理器_删除当前(清除数据)` | 文本型 | 常用 | - | 删除当前实例并可选二次确认清除受管 Profile；始终保留至少一个实例。 |
| 99 | `浏览器管理器_导航` | `浏览器管理器_导航(地址)` | 逻辑型 | 常用 | - | 让当前独立 Host 导航并持久化最后地址，不限制协议；chrome://extensions/ 在嵌入式 Alloy 模式中显示 LingBuilder 的真实扩展检查页。 |
| 100 | `浏览器管理器_后退` | `浏览器管理器_后退()` | 逻辑型 | 常用 | - | 当前实例后退。 |
| 101 | `浏览器管理器_前进` | `浏览器管理器_前进()` | 逻辑型 | 常用 | - | 当前实例前进。 |
| 102 | `浏览器管理器_刷新` | `浏览器管理器_刷新()` | 逻辑型 | 常用 | - | 刷新当前实例。 |
| 103 | `浏览器管理器_停止` | `浏览器管理器_停止()` | 逻辑型 | 常用 | - | 停止当前实例加载。 |
| 104 | `浏览器管理器_强制刷新` | `浏览器管理器_强制刷新()` | 逻辑型 | 常用 | - | 忽略缓存刷新当前实例。 |
| 105 | `浏览器管理器_打开当前缓存目录` | `浏览器管理器_打开当前缓存目录()` | 逻辑型 | 常用 | - | 打开通过规范路径和重解析点边界校验的当前 Profile。 |
| 106 | `浏览器管理器_打开当前下载目录` | `浏览器管理器_打开当前下载目录()` | 逻辑型 | 常用 | - | 验证最近下载目录真实存在后，在 Windows 文件资源管理器中打开。 |
| 107 | `浏览器管理器_清理当前缓存` | `浏览器管理器_清理当前缓存(包含Cookie)` | 逻辑型 | 常用 | - | 调用当前 FBro Host 清理真实缓存；包含 Cookie 时同时清理登录和插件存储。 |
| 108 | `浏览器管理器_导出Cookie` | `浏览器管理器_导出Cookie(文件, 全部网站)` | 文本型 | 常用 | - | 预览数量和敏感信息警告后，从当前 Host 的 CookieManager 原子导出结构化 JSON。 |
| 109 | `浏览器管理器_导入Cookie` | `浏览器管理器_导入Cookie(文件, 覆盖冲突)` | 文本型 | 常用 | - | 预览有效、无效、过期、域名和冲突统计后写入当前 Host，并刷新页面。 |
| 110 | `浏览器管理器_取当前稳定ID` | `浏览器管理器_取当前稳定ID()` | 文本型 | 常用 | - | 返回当前实例稳定 ID。 |
| 111 | `浏览器管理器_取当前名称` | `浏览器管理器_取当前名称()` | 文本型 | 常用 | - | 返回当前实例显示名称。 |
| 112 | `浏览器管理器_取当前地址` | `浏览器管理器_取当前地址()` | 文本型 | 常用 | - | 返回当前实例最后地址。 |
| 113 | `浏览器管理器_取当前插件状态` | `浏览器管理器_取当前插件状态()` | 文本型 | 常用 | - | 返回当前实例扩展登记及豆包页面 DOM 生效检查状态。 |
| 114 | `浏览器管理器_取当前插件错误` | `浏览器管理器_取当前插件错误()` | 文本型 | 常用 | - | 返回当前实例插件清单或加载错误。 |
| 115 | `浏览器管理器_取当前下载状态` | `浏览器管理器_取当前下载状态()` | 文本型 | 常用 | - | 返回当前实例最近下载的准备、进度、完成或取消状态。 |
| 116 | `浏览器管理器_取当前下载文件` | `浏览器管理器_取当前下载文件()` | 文本型 | 常用 | - | 返回当前实例最近下载的文件名。 |
| 117 | `浏览器管理器_取当前下载完整路径` | `浏览器管理器_取当前下载完整路径()` | 文本型 | 常用 | - | 返回 FBro 报告的当前实例最近下载完整路径。 |
| 118 | `浏览器管理器_取当前下载目录` | `浏览器管理器_取当前下载目录()` | 文本型 | 常用 | - | 返回从最近下载完整路径解析出的目录。 |
| 119 | `浏览器管理器_取当前错误` | `浏览器管理器_取当前错误()` | 文本型 | 常用 | - | 返回当前实例最近的 Host 错误。 |
| 120 | `浏览器管理器_取持久化诊断` | `浏览器管理器_取持久化诊断()` | 文本型 | 常用 | - | 返回损坏恢复、重复实例或原子写入诊断。 |
| 121 | `浏览器管理器_取当前缓存目录` | `浏览器管理器_取当前缓存目录()` | 文本型 | 常用 | - | 返回当前实例由稳定 ID 派生的本机 Profile 目录。 |
| 122 | `浏览器管理器_取当前进程状态` | `浏览器管理器_取当前进程状态()` | 文本型 | 常用 | - | 返回当前独立 Host 状态。 |
| 123 | `浏览器管理器_取当前进程ID` | `浏览器管理器_取当前进程ID()` | 整数型 | 常用 | - | 返回当前独立 Host PID。 |
| 124 | `浏览器管理器_取当前页面句柄` | `浏览器管理器_取当前页面句柄()` | 长整数型 | 常用 | - | 返回当前实例独立页面 HWND，仅用于诊断生命周期。 |
| 125 | `浏览器管理器_取实例数量` | `浏览器管理器_取实例数量()` | 整数型 | 常用 | - | 返回当前实例数量。 |
| 126 | `浏览器管理器_取实例顺序JSON` | `浏览器管理器_取实例顺序JSON()` | 文本型 | 常用 | - | 返回稳定 ID 顺序 JSON。 |
| 127 | `浏览器管理器_取运行快照JSON` | `浏览器管理器_取运行快照JSON()` | 文本型 | 常用 | - | 返回不含 Cookie 的 ID、Profile、页面 HWND、PID 和插件状态诊断快照。 |
| 128 | `FBro_创建区域` | `FBro_创建区域(实例编号, 左, 顶, 宽, 高, 地址, 缓存目录, 代理地址, 用户代理)` | 整数型 | 常用 | - | 在普通 Win32 宿主窗口客户区的指定矩形内动态内嵌一个独立进程 FBro 浏览器（不依赖 new_emoji），每个实例编号拥有独立 Profile/缓存/代理/UA，可多次调用创建任意数量区域。返回 1 表示成功、0 表示失败。实例编号需唯一；左/顶/宽/高为逻辑坐标（按 DPI 自动缩放）；缓存目录留空时自动按编号派生；代理地址与用户代理留空表示使用默认。 |
| 129 | `FBro_取区域实例JSON` | `FBro_取区域实例JSON()` | 文本型 | 常用 | - | 返回由 FBro_创建区域 建出的全部动态内嵌区域实例的紧凑 JSON（实例编号、地址、矩形与运行状态），用于枚举当前内嵌浏览器。 |
| 130 | `FBro_关闭全部区域` | `FBro_关闭全部区域()` | 整数型 | 常用 | - | 关闭并销毁全部由 FBro_创建区域 建出的动态内嵌区域实例，返回关闭数量。 |
| 131 | `FBro_区域是否存活` | `FBro_区域是否存活(实例编号)` | 整数型 | 常用 | - | 返回指定区域实例是否仍在运行（承载窗有效且独立进程就绪）；未创建或已关闭返回 0。 |
| 132 | `FBro_区域导航` | `FBro_区域导航(实例编号, 地址)` | 整数型 | 常用 | - | 让指定区域实例单独导航到新地址，不影响其他区域；实例未创建或已关闭返回 0。 |
| 133 | `FBro_区域后退` | `FBro_区域后退(实例编号)` | 整数型 | 常用 | - | 让指定区域实例后退一页，不影响其他区域。 |
| 134 | `FBro_区域前进` | `FBro_区域前进(实例编号)` | 整数型 | 常用 | - | 让指定区域实例前进一页，不影响其他区域。 |
| 135 | `FBro_区域刷新` | `FBro_区域刷新(实例编号)` | 整数型 | 常用 | - | 重新加载指定区域实例的当前页面，不影响其他区域。 |
| 136 | `FBro_区域停止` | `FBro_区域停止(实例编号)` | 整数型 | 常用 | - | 停止指定区域实例正在进行的加载，不影响其他区域。 |
| 137 | `FBro_区域执行JS` | `FBro_区域执行JS(实例编号, 脚本)` | 文本型 | 常用 | - | 在指定区域实例内执行 JavaScript 并返回结果值文本（受页面同源策略限制）；实例未创建或执行失败返回空文本。 |
| 138 | `FBro_区域取标题` | `FBro_区域取标题(实例编号)` | 文本型 | 常用 | - | 返回指定区域实例当前页面的标题；实例未创建或尚未加载返回空文本。 |
| 139 | `FBro_区域取地址` | `FBro_区域取地址(实例编号)` | 文本型 | 常用 | - | 返回指定区域实例当前页面的地址；实例未创建返回空文本。 |
| 140 | `FBro_区域调整` | `FBro_区域调整(实例编号, 左, 顶, 宽, 高)` | 整数型 | 常用 | - | 按实例编号移动并缩放区域承载矩形（窗口内逻辑坐标，按 DPI 自动缩放，随窗口缩放语义与 FBro_创建区域 一致）；宽高必须大于 0，返回 1 成功、0 实例不存在。 |
| 141 | `FBro_关闭区域` | `FBro_关闭区域(实例编号)` | 整数型 | 常用 | - | 单独关闭并销毁指定区域实例（独立进程优雅退出后销毁承载窗），不影响其他区域；返回 1 表示已关闭、0 表示实例不存在。 |
| 142 | `FBro_实例打开原生UI` | `FBro_实例打开原生UI(实例句柄, 地址)` | 长整数型 | 常用 | - | 以 FBro_后台创建 返回的后台实例句柄为会话来源，弹出 Chrome Runtime 独立顶层浏览器（谷歌原生 UI，不嵌入 LingBuilder 窗口，不需要任何设计器控件）；返回弹窗句柄（长整数型），可用 FBro_实例导航 / FBro_实例关闭 继续操作；弹窗与来源实例共用缓存目录=同一指纹档案；内部自动轮询等待后台实例就绪（上限 3 秒，已存活时零等待），实例句柄无效、超时未就绪或已关闭返回 0。弹窗顶层窗口可用 FBro_实例取窗口句柄 取 HWND、FBro_实例设置窗口边界 移动/缩放到指定屏幕位置。 |
| 143 | `FBro_实例取窗口句柄` | `FBro_实例取窗口句柄(实例句柄)` | 长整数型 | 常用 | - | 返回后台实例/弹窗句柄的顶层（承载）窗口 HWND（长整数型），可交给 窗口_ 类句柄命令或自写 Win32 调用使用；后台实例与弹窗的浏览器都是异步启动，启动完成前返回 0，可延迟重试。弹窗返回 Chrome 原生 UI 顶层窗 HWND；后台实例返回离屏承载窗 HWND（通常无需操作）。 |
| 144 | `FBro_实例取窗口边界JSON` | `FBro_实例取窗口边界JSON(实例句柄)` | 文本型 | 常用 | - | 返回后台实例/弹窗句柄顶层窗口的外框边界 JSON（{"x":..,"y":..,"width":..,"height":..}，逻辑坐标，按窗口所在显示器 DPI 换算，与 FBro_实例设置窗口边界 同一口径可往返）；实例浏览器尚未启动完成或窗口已无效返回 {}。边界控制以弹窗为目标，后台实例的离屏承载窗不具显示意义。 |
| 145 | `FBro_实例设置窗口边界` | `FBro_实例设置窗口边界(实例句柄, X, Y, 宽度, 高度)` | 整数型 | 常用 | - | 把后台实例/弹窗句柄的顶层窗口移动并缩放到指定屏幕边界，返回 1 成功、0 失败；X/Y 为屏幕逻辑坐标、宽高为逻辑尺寸（按窗口所在显示器 DPI 自动缩放，宽高必须大于 0），与 FBro_创建区域/EdgeView_置实例大小 同口径。专为 FBro_实例打开原生UI 弹出的独立顶层浏览器设计：后台实例与弹窗的浏览器都异步启动，命令内部自动轮询等顶层窗口就绪（上限约 5 秒），设置后复核一次、边界被内核默认布局覆盖会补设。句柄无效或窗口超时未就绪返回 0；本命令同步等待，批量弹窗请逐个调用；后台实例的离屏承载窗虽可设置但无显示意义，请以弹窗为目标。 |
| 146 | `FBro_实例发送鼠标单击事件` | `FBro_实例发送鼠标单击事件(实例句柄, 按钮类型, 横坐标, 纵坐标, 修饰键, 是否抬起, 单击次数)` | 整数型 | 常用 | - | 在后台实例或弹窗句柄的浏览器内指定坐标合成一次真实鼠标点击（走内核输入管线，等效真实用户点击，不依赖设计器控件）。按钮类型 0=左键 1=中键 2=右键；双击传单击次数 2。 |
| 147 | `FBro_实例发送鼠标移动事件` | `FBro_实例发送鼠标移动事件(实例句柄, 横坐标, 纵坐标, 修饰键, 是否离开)` | 整数型 | 常用 | - | 在后台实例或弹窗句柄的浏览器内合成鼠标移动事件（不依赖设计器控件）；是否离开为真表示鼠标移出浏览器视图。 |
| 148 | `FBro_实例发送鼠标滚轮事件` | `FBro_实例发送鼠标滚轮事件(实例句柄, 横坐标, 纵坐标, 修饰键, 横向增量, 纵向增量)` | 整数型 | 常用 | - | 在后台实例或弹窗句柄的浏览器内合成鼠标滚轮滚动（不依赖设计器控件）；增量正值向上/向左，负值向下/向右。 |
| 149 | `FBro_实例发送按键事件` | `FBro_实例发送按键事件(实例句柄, 事件类型, 修饰键, Windows键码, 原生键码, 是否系统键, 字符编码, 未修改字符编码, 焦点在可编辑字段)` | 整数型 | 常用 | - | 向后台实例或弹窗句柄的浏览器合成键盘按键事件（真实输入管线，可触发 isTrusted 按键，不依赖设计器控件）。事件类型 0=原始按下 1=按下 2=释放 3=字符输入；字符编码低 8 位为低字节、高 8 位为高字节。 |
| 150 | `FBro_实例发送触摸事件` | `FBro_实例发送触摸事件(实例句柄, 事件类型, 修饰键, 指针类型, 触点ID, 横坐标, 纵坐标, 半径X, 半径Y, 旋转角度, 压力)` | 整数型 | 常用 | - | 向后台实例或弹窗句柄的浏览器合成触摸事件（触点型输入，不依赖设计器控件）。压力范围 0~1；旋转角度单位为弧度。 |

### 2. FBro事件模块

提供 UTF-16 JSON 事件包、同步决策与动态处理器绑定。 模块 ID：`lingbuilder.fbro.events`；本节共 13 条用户接口。

| # | 接口 | 调用签名 | 返回值 | 级别 | 官方别名 | 说明 |
|---:|---|---|---|---|---|---|
| 1 | `FBro_取事件数据` | `FBro_取事件数据(控件名)` | 文本型 | 常用 | `LB_FBro_GetLastEventData` | 取得当前处理中的事件主数据。 |
| 2 | `FBro_取事件字段` | `FBro_取事件字段(控件名, 字段名)` | 文本型 | 常用 | `LB_FBro_GetEventField` | 从 UTF-16 JSON 事件包读取结构化字段。 |
| 3 | `FBro_设置事件结果` | `FBro_设置事件结果(控件名, 动作)` | 整数型 | 常用 | `LB_FBro_SetEventResult` | 设置同步事件动作；未设置时使用事件清单默认动作。 |
| 4 | `FBro_设置事件返回文本` | `FBro_设置事件返回文本(控件名, 文本)` | 整数型 | 常用 | `LB_FBro_SetEventResultText` | 设置同步事件返回文本。 |
| 5 | `FBro_设置事件响应JSON` | `FBro_设置事件响应JSON(控件名, 响应JSON)` | 整数型 | 常用 | `LB_FBro_SetEventResponseJson` | 设置 C ABI v3 事件结构化响应；回调返回后 Bridge 会立即复制。 |
| 6 | `FBro_取事件对象` | `FBro_取事件对象(控件名)` | 长整数型 | 高级 | `LB_FBro_GetLastEventObject` | 取得 CertificateError 或 DragEnter 事件携带的受管对象句柄。 |
| 7 | `FBro_取事件延续` | `FBro_取事件延续(控件名)` | 长整数型 | 高级 | `LB_FBro_GetLastEventContinuation` | 取得当前延迟决策事件的受管延续句柄；只允许传给完成或取消命令。 |
| 8 | `FBro_取事件对象字段` | `FBro_取事件对象字段(控件名, 字段名)` | 长整数型 | 高级 | `LB_FBro_GetEventObjectField` | 读取事件包中复制后的对象字段或受管句柄字段（64 位句柄值，右键菜单/下载/响应/WS 客户端句柄都经此取得）。 |
| 9 | `FBro事件_完成延续` | `FBro事件_完成延续(延续句柄, 响应JSON)` | 整数型 | 高级 | `LB_FBro_CompleteEventContinuation` | 完成认证、权限、查询或下载等延迟决策；重复完成返回稳定错误码。 |
| 10 | `FBro事件_取消延续` | `FBro事件_取消延续(延续句柄)` | 整数型 | 高级 | `LB_FBro_CancelEventContinuation` | 取消尚未完成的受管事件延续。 |
| 11 | `FBro_设置事件采样率` | `FBro_设置事件采样率(控件名, 事件名, 每秒次数)` | 整数型 | 常用 | `LB_FBro_SetEventSamplingRate` | 按浏览器和事件设置高频事件采样率；零表示暂停投递。 |
| 12 | `FBro_绑定事件` | `FBro_绑定事件(控件名, 事件名, 处理器)` | 整数型 | 常用 | `LB_FBro_BindEvent` | 动态绑定 FBro 事件处理器。 |
| 13 | `FBro_读资源响应正文` | `FBro_读资源响应正文(控件名, 最大字节数, 完成处理器)` | 整数型 | 常用 | `LB_FBro_ResourceBodyBegin` | 在“资源响应到达”处理器执行期间，为当前资源安装有界正文捕获；完成后触发“资源响应正文到达”，通过 FBro_取事件字段读取 url、status_code、mime_type、received_bytes、truncated、error、body_text 和 body_base64。不会重新发起请求。 |

### 3. FBro会话模块

提供隔离 Profile、Cookie 和代理认证高层能力。 模块 ID：`lingbuilder.fbro.session`；本节共 14 条用户接口。

| # | 接口 | 调用签名 | 返回值 | 级别 | 官方别名 | 说明 |
|---:|---|---|---|---|---|---|
| 1 | `FBro会话_取Cookie` | `FBro会话_取Cookie(控件名, 地址)` | 文本型 | 常用 | `LB_FBro_GetCookies` | 读取指定 RequestContext 中的 Cookie。 |
| 2 | `FBro会话_清空Cookie` | `FBro会话_清空Cookie(控件名, 地址)` | 整数型 | 常用 | `LB_FBro_ClearCookies` | 清空指定地址 Cookie。 |
| 3 | `FBro会话_设置代理认证` | `FBro会话_设置代理认证(控件名, 代理地址, 用户名, 密码)` | 整数型 | 常用 | `LB_FBro_SetProxy` | 设置隔离会话代理及认证信息。 |
| 4 | `FBro会话_异步取全部Cookie` | `FBro会话_异步取全部Cookie(控件名)` | 长整数型 | 常用 | `LB_FBro_CookieVisitAllAsync` | 异步读取当前 RequestContext 的全部 Cookie，任务结果为 UTF-16 JSON 数组。 |
| 5 | `FBro会话_异步取地址Cookie` | `FBro会话_异步取地址Cookie(控件名, 地址, 包含HttpOnly)` | 长整数型 | 常用 | `LB_FBro_CookieVisitUrlAsync` | 异步读取指定地址 Cookie，任务结果为 UTF-16 JSON 数组。 |
| 6 | `FBro会话_异步设置Cookie` | `FBro会话_异步设置Cookie(控件名, 地址, 名称, 值, 域, 路径, 安全, 仅HTTP)` | 长整数型 | 常用 | `LB_FBro_CookieSetAsync` | 通过官方 CookieManager 异步设置 Cookie，并返回受管任务 ID。 |
| 7 | `FBro会话_异步删除Cookie` | `FBro会话_异步删除Cookie(控件名, 地址, 名称)` | 长整数型 | 常用 | `LB_FBro_CookieDeleteAsync` | 异步删除指定 Cookie；名称留空时删除该地址全部 Cookie。 |
| 8 | `FBro会话_异步刷新Cookie存储` | `FBro会话_异步刷新Cookie存储(控件名)` | 长整数型 | 常用 | `LB_FBro_CookieFlushAsync` | 异步请求 FBro 将 Cookie 写入持久化存储。 |
| 9 | `FBro会话_异步清理缓存` | `FBro会话_异步清理缓存(控件名, 来源, 移除标志, 配额标志)` | 长整数型 | 高级 | `LB_FBro_ClearCacheAsync` | 异步清理当前浏览器实例指定来源的缓存数据。 |
| 10 | `FBro会话_异步清理全局缓存` | `FBro会话_异步清理全局缓存(来源, 移除标志, 配额标志)` | 长整数型 | 高级 | `LB_FBro_ClearGlobalCacheAsync` | 异步清理所有 FBro 实例共享的全局缓存数据。 |
| 11 | `FBro会话_是否全局上下文` | `FBro会话_是否全局上下文(控件名)` | 整数型 | 高级 | `LB_FBro_IsGlobalRequestContext` | 判断指定浏览器使用的 RequestContext 是否为全局上下文；独立 Profile 返回 0。 |
| 12 | `FBro会话_取上下文缓存路径` | `FBro会话_取上下文缓存路径(控件名)` | 文本型 | 高级 | `LB_FBro_GetRequestContextCachePath` | 返回 RequestContext 缓存路径 JSON（global 与 cachePath 字段）；全局上下文同样返回其真实路径。 |
| 13 | `FBro会话_创建上下文` | `FBro会话_创建上下文(设置JSON)` | 长整数型 | 高级 | `LB_FBro_RequestContextCreateAsync` | 运行时创建独立 RequestContext（设置 JSON：cachePath、persistSessionCookies、acceptLanguageList、cookieableSchemesList、cookieableSchemesExcludeDefaults）；任务结果包含 context 句柄，可传给 FBro会话_使用上下文重建。 |
| 14 | `FBro会话_使用上下文重建` | `FBro会话_使用上下文重建(控件名, 上下文句柄)` | 整数型 | 高级 | `LB_FBro_RecreateBrowserWithContext` | 让浏览器改用指定 RequestContext 原地重建：先关闭旧浏览器，关闭完成后自动以新上下文重启（指纹多 profile 场景）。 |

### 4. FBro传输模块

提供下载与原生打印高层能力。 模块 ID：`lingbuilder.fbro.transfer`；本节共 22 条用户接口。

| # | 接口 | 调用签名 | 返回值 | 级别 | 官方别名 | 说明 |
|---:|---|---|---|---|---|---|
| 1 | `FBro传输_开始下载` | `FBro传输_开始下载(控件名, 地址)` | 整数型 | 常用 | `LB_FBro_StartDownload` | 使用当前浏览器会话开始下载。 |
| 2 | `FBro下载_是否进行中` | `FBro下载_是否进行中(下载句柄)` | 整数型 | 高级 | `LB_FBro_DownloadItemIsInProgress` | 判断下载是否仍在进行。 |
| 3 | `FBro下载_是否完成` | `FBro下载_是否完成(下载句柄)` | 整数型 | 高级 | `LB_FBro_DownloadItemIsComplete` | 判断下载是否已完成。 |
| 4 | `FBro下载_是否已取消` | `FBro下载_是否已取消(下载句柄)` | 整数型 | 高级 | `LB_FBro_DownloadItemIsCanceled` | 判断下载是否已取消。 |
| 5 | `FBro下载_取百分比` | `FBro下载_取百分比(下载句柄)` | 整数型 | 高级 | `LB_FBro_DownloadItemGetPercentComplete` | 取下载进度百分比（0~100）。 |
| 6 | `FBro下载_取下载ID` | `FBro下载_取下载ID(下载句柄)` | 整数型 | 高级 | `LB_FBro_DownloadItemGetDownloadId` | 取下载项标识。 |
| 7 | `FBro下载_取速度` | `FBro下载_取速度(下载句柄)` | 长整数型 | 高级 | `LB_FBro_DownloadItemGetCurrentSpeedBytes` | 取当前下载速度（字节/秒）。 |
| 8 | `FBro下载_取总长度` | `FBro下载_取总长度(下载句柄)` | 长整数型 | 高级 | `LB_FBro_DownloadItemGetTotalBytes` | 取下载总字节数（未知为 0 或 -1）。 |
| 9 | `FBro下载_取已接收字节` | `FBro下载_取已接收字节(下载句柄)` | 长整数型 | 高级 | `LB_FBro_DownloadItemGetReceivedBytes` | 取已接收字节数。 |
| 10 | `FBro下载_取开始时间` | `FBro下载_取开始时间(下载句柄)` | 长整数型 | 高级 | `LB_FBro_DownloadItemGetStartTime` | 取开始时间（Unix 时间戳秒）。 |
| 11 | `FBro下载_取结束时间` | `FBro下载_取结束时间(下载句柄)` | 长整数型 | 高级 | `LB_FBro_DownloadItemGetEndTime` | 取结束时间（Unix 时间戳秒，未结束为 0）。 |
| 12 | `FBro下载_取完整路径` | `FBro下载_取完整路径(下载句柄)` | 文本型 | 高级 | `LB_FBro_DownloadItemGetFullPath` | 取下载文件的完整保存路径。 |
| 13 | `FBro下载_取地址` | `FBro下载_取地址(下载句柄)` | 文本型 | 高级 | `LB_FBro_DownloadItemGetDownloadURL` | 取下载地址。 |
| 14 | `FBro下载_取原始地址` | `FBro下载_取原始地址(下载句柄)` | 文本型 | 高级 | `LB_FBro_DownloadItemGetDownloadOriginalUrl` | 取重定向前的原始下载地址。 |
| 15 | `FBro下载_取建议文件名` | `FBro下载_取建议文件名(下载句柄)` | 文本型 | 高级 | `LB_FBro_DownloadItemGetSuggestedFileName` | 取服务器建议的文件名。 |
| 16 | `FBro下载_取MIME类型` | `FBro下载_取MIME类型(下载句柄)` | 文本型 | 高级 | `LB_FBro_DownloadItemGetDownloadMimeType` | 取下载内容的 MIME 类型。 |
| 17 | `FBro下载_取内容处置` | `FBro下载_取内容处置(下载句柄)` | 文本型 | 高级 | `LB_FBro_DownloadItemGetContentDisposition` | 取 Content-Disposition 响应头值。 |
| 18 | `FBro传输_打印` | `FBro传输_打印(控件名)` | 整数型 | 常用 | `LB_FBro_Print` | 打开当前浏览器页面的原生打印流程。 |
| 19 | `FBro传输_异步生成PDF` | `FBro传输_异步生成PDF(控件名, 输出路径, 设置JSON)` | 长整数型 | 常用 | `LB_FBro_PrintToPdfAsync` | 异步生成 PDF；设置使用 UTF-16 JSON，任务结果包含成功状态和绝对路径。 |
| 20 | `FBro传输_生成PDF` | `FBro传输_生成PDF(控件名, 输出路径, 设置JSON)` | 整数型 | 高级 | `LB_FBro_PrintToPdfSync` | 同步生成 PDF 并等待完成（60 秒超时）；设置 JSON 传空文本使用默认，返回 1 表示文件已生成。 |
| 21 | `FBro传输_异步打开文件对话框` | `FBro传输_异步打开文件对话框(控件名, 模式, 标题, 默认路径, 筛选器JSON)` | 长整数型 | 常用 | `LB_FBro_RunFileDialogAsync` | 调用独立 STA Windows 安全文件对话框；模式为 0打开、1多选、2文件夹、3保存，任务返回 cancelled 和 paths UTF-16 JSON 字段。 |
| 22 | `FBro传输_异步截图` | `FBro传输_异步截图(控件名, 格式, 质量, 横坐标, 纵坐标, 宽度, 高度, 缩放, 来自表面, 超出视口)` | 长整数型 | 常用 | `LB_FBro_CaptureScreenshotAsync` | 通过 FBro VIP Page.captureScreenshot 异步截图；任务结果通过受管缓冲返回。 |

### 5. FBro自动化模块

提供受管异步 JavaScript 任务与类型化 Frame 操作。 模块 ID：`lingbuilder.fbro.automation`；本节共 72 条用户接口。

| # | 接口 | 调用签名 | 返回值 | 级别 | 官方别名 | 说明 |
|---:|---|---|---|---|---|---|
| 1 | `FBro自动化_执行JS异步` | `FBro自动化_执行JS异步(控件名, 脚本)` | 长整数型 | 高级 | `LB_FBro_ExecuteJsAsync` | 异步执行 JavaScript 并返回受管任务 ID。 |
| 2 | `FBro框架_取主框架` | `FBro框架_取主框架(控件名)` | 长整数型 | 高级 | `FBroHsBrowser_GetMainFrame` | 取得浏览器主框架的受管句柄。 |
| 3 | `FBro框架_取焦点框架` | `FBro框架_取焦点框架(控件名)` | 长整数型 | 高级 | `FBroHsBrowser_GetFocusedFrame` | 取得当前焦点框架的受管句柄。 |
| 4 | `FBro框架_按标识取框架` | `FBro框架_按标识取框架(控件名, 标识)` | 长整数型 | 高级 | `FBroHsBrowser_GetFrameById` | 按官方字符串标识取得受管框架句柄。 |
| 5 | `FBro框架_按名称取框架` | `FBro框架_按名称取框架(控件名, 名称)` | 长整数型 | 高级 | `FBroHsBrowser_GetFrameByName` | 按框架名称取得受管框架句柄。 |
| 6 | `FBro框架_取标识列表JSON` | `FBro框架_取标识列表JSON(控件名)` | 文本型 | 高级 | `FBroHsBrowser_GetFrameIdentifiers` | 取得全部框架标识的 UTF-16 JSON 数组。 |
| 7 | `FBro框架_取名称列表JSON` | `FBro框架_取名称列表JSON(控件名)` | 文本型 | 高级 | `FBroHsBrowser_GetFrameNames` | 取得全部框架名称的 UTF-16 JSON 数组。 |
| 8 | `FBro框架_是否有效` | `FBro框架_是否有效(框架句柄)` | 整数型 | 高级 | `FBroHsBrowserFrame_IsValid` | 检查受管框架是否仍有效。 |
| 9 | `FBro框架_是否主框架` | `FBro框架_是否主框架(框架句柄)` | 整数型 | 高级 | `FBroHsBrowserFrame_IsMain` | 检查是否为主框架。 |
| 10 | `FBro框架_是否焦点框架` | `FBro框架_是否焦点框架(框架句柄)` | 整数型 | 高级 | `FBroHsBrowserFrame_IsFocused` | 检查框架是否拥有焦点。 |
| 11 | `FBro框架_取地址` | `FBro框架_取地址(框架句柄)` | 文本型 | 高级 | `FBroHsBrowserFrame_GetURL` | 取得框架当前地址。 |
| 12 | `FBro框架_取名称` | `FBro框架_取名称(框架句柄)` | 文本型 | 高级 | `FBroHsBrowserFrame_GetName` | 取得框架名称。 |
| 13 | `FBro框架_取标识` | `FBro框架_取标识(框架句柄)` | 文本型 | 高级 | `FBroHsBrowserFrame_GetIdentifier` | 取得框架官方字符串标识。 |
| 14 | `FBro框架_取父框架` | `FBro框架_取父框架(框架句柄)` | 长整数型 | 高级 | `FBroHsBrowserFrame_GetParent` | 取得父框架受管句柄；主框架返回零。 |
| 15 | `FBro框架_取浏览器实例` | `FBro框架_取浏览器实例(框架句柄)` | 长整数型 | 高级 | `FBroHsBrowserFrame_GetBrowser` | 取得框架所属的 LingBuilder 浏览器实例 ID。 |
| 16 | `FBro框架_撤销` | `FBro框架_撤销(框架句柄)` | 整数型 | 高级 | `FBroHsBrowserFrame_Undo` | 在框架中执行撤销。 |
| 17 | `FBro框架_重做` | `FBro框架_重做(框架句柄)` | 整数型 | 高级 | `FBroHsBrowserFrame_Redo` | 在框架中执行重做。 |
| 18 | `FBro框架_剪切` | `FBro框架_剪切(框架句柄)` | 整数型 | 高级 | `FBroHsBrowserFrame_Cut` | 剪切框架当前选择。 |
| 19 | `FBro框架_复制` | `FBro框架_复制(框架句柄)` | 整数型 | 高级 | `FBroHsBrowserFrame_Copy` | 复制框架当前选择。 |
| 20 | `FBro框架_粘贴` | `FBro框架_粘贴(框架句柄)` | 整数型 | 高级 | `FBroHsBrowserFrame_Paste` | 在框架中粘贴。 |
| 21 | `FBro框架_删除` | `FBro框架_删除(框架句柄)` | 整数型 | 高级 | `FBroHsBrowserFrame_Delete` | 删除框架当前选择。 |
| 22 | `FBro框架_全选` | `FBro框架_全选(框架句柄)` | 整数型 | 高级 | `FBroHsBrowserFrame_SelectAll` | 全选框架内容。 |
| 23 | `FBro框架_查看源代码` | `FBro框架_查看源代码(框架句柄)` | 整数型 | 高级 | `FBroHsBrowserFrame_ViewSource` | 打开框架源代码查看器。 |
| 24 | `FBro框架_载入地址` | `FBro框架_载入地址(框架句柄, 地址)` | 整数型 | 高级 | `FBroHsBrowserFrame_LoadURL` | 让指定框架载入地址。 |
| 25 | `FBro框架_执行JS` | `FBro框架_执行JS(框架句柄, 脚本, 脚本地址, 起始行)` | 整数型 | 高级 | `FBroHsBrowserFrame_ExecuteJavaScript` | 在指定框架执行 JavaScript，不等待返回值。 |
| 26 | `FBro框架_载入请求` | `FBro框架_载入请求(框架句柄, 请求句柄)` | 整数型 | 高级 | `LB_FBro_FrameLoadRequest` | 让指定框架按受管请求对象载入（URL、方法、头与提交体）。 |
| 27 | `FBro框架_发送进程消息` | `FBro框架_发送进程消息(框架句柄, 目标进程, 消息句柄)` | 整数型 | 高级 | `LB_FBro_FrameSendProcessMessage` | 向目标进程发送进程消息；目标进程 0=浏览器进程、1=渲染进程。 |
| 28 | `FBro框架_创建URL请求` | `FBro框架_创建URL请求(框架句柄, 请求句柄)` | 长整数型 | 高级 | `LB_FBro_FrameCreateUrlRequestAsync` | 在框架所属上下文中异步发起 URL 请求；任务结果包含 urlRequest 句柄与 status/error/cached 字段。 |
| 29 | `FBro异步请求_发起` | `FBro异步请求_发起(控件名, 请求句柄)` | 长整数型 | 高级 | `LB_FBro_UrlRequestStartAsync` | 使用指定浏览器会话上下文异步发起受管 URL 请求（Chromium 网络栈直发，TLS/H2 指纹与内核浏览器一致，适合纯协议直连接口）；任务结果包含 urlRequest 句柄、status、error 与 cached。本任务同时是请求的完成事件：FBro任务_等待 后可直接取响应对象；下载数据要在任务进行中用 FBro网络_取下载数据事件 领取。请求头务必先设 Accept-Encoding: identity（Chromium 不自动解压正文）。多步流程必须先声明不带初始化的局部变量再按序赋值（带初始化声明会被提升到子程序最前，设置类调用会被排到发起之后而失败，请求发起后对象只读）。 |
| 30 | `FBro异步请求_取状态` | `FBro异步请求_取状态(URL请求句柄)` | 整数型 | 高级 | `LB_FBro_UrlRequestGetStatus` | 读取 URL 请求官方状态（1=未知 2=进行中 3=成功 4=失败）。 |
| 31 | `FBro异步请求_取原请求` | `FBro异步请求_取原请求(URL请求句柄)` | 长整数型 | 高级 | `LB_FBro_UrlRequestGetRequestObject` | 取得 URL 请求对应的受管请求对象句柄。 |
| 32 | `FBro填表_点击元素` | `FBro填表_点击元素(框架句柄, 选择器, 序号)` | 整数型 | 高级 | `LB_FBro_FrameTianBiaoClick` | 按 CSS 选择器点击第 index 个匹配元素（从 0 起）。 |
| 33 | `FBro填表_滚动到元素` | `FBro填表_滚动到元素(框架句柄, 选择器, 序号, 滚到顶部)` | 整数型 | 高级 | `LB_FBro_FrameTianBiaoScrollIntoView` | 把匹配元素滚动到可视区域；滚到顶部为真时贴顶，否则尽量贴底。 |
| 34 | `FBro填表_聚焦元素` | `FBro填表_聚焦元素(框架句柄, 选择器, 序号, 是否聚焦)` | 整数型 | 高级 | `LB_FBro_FrameTianBiaoSetFocus` | 设置匹配元素的输入焦点。 |
| 35 | `FBro填表_赋值` | `FBro填表_赋值(框架句柄, 选择器, 序号, 值)` | 整数型 | 高级 | `LB_FBro_FrameTianBiaoSetValue` | 设置匹配元素的值（等效表单赋值）。 |
| 36 | `FBro填表_取值` | `FBro填表_取值(框架句柄, 选择器, 序号)` | 文本型 | 高级 | `LB_FBro_FrameTianBiaoGetValueAsync` | 读取匹配元素的值；内部等待任务完成后返回 JSON 结果。 |
| 37 | `FBro填表_取坐标` | `FBro填表_取坐标(框架句柄, 选择器, 序号)` | 文本型 | 高级 | `LB_FBro_FrameTianBiaoGetPointAsync` | 读取匹配元素页面坐标；内部等待任务完成后返回 JSON 结果。 |
| 38 | `FBro填表_置选择框` | `FBro填表_置选择框(框架句柄, 选择器, 序号, 是否选中)` | 整数型 | 高级 | `LB_FBro_FrameTianBiaoSetChecked` | 设置匹配复选框/单选框的勾选状态（同步，发后即忘）。 |
| 39 | `FBro填表_取选择框` | `FBro填表_取选择框(框架句柄, 选择器, 序号)` | 文本型 | 高级 | `LB_FBro_FrameTianBiaoGetCheckedAsync` | 读取匹配元素勾选状态；内部等待任务完成后返回 JSON 结果。 |
| 40 | `FBro填表_置选择项` | `FBro填表_置选择项(框架句柄, 选择器, 序号, 选项序号)` | 整数型 | 高级 | `LB_FBro_FrameTianBiaoSetSelected` | 把匹配下拉框选中第选项序号个 option（从 0 起）。 |
| 41 | `FBro填表_取选择项` | `FBro填表_取选择项(框架句柄, 选择器, 序号)` | 文本型 | 高级 | `LB_FBro_FrameTianBiaoGetSelectedAsync` | 读取匹配下拉框当前选中项序号；内部等待任务完成后返回 JSON 结果。 |
| 42 | `FBro填表_置内文本` | `FBro填表_置内文本(框架句柄, 选择器, 序号, 文本)` | 整数型 | 高级 | `LB_FBro_FrameTianBiaoSetInnerText` | 设置匹配元素 innerText。 |
| 43 | `FBro填表_取内文本` | `FBro填表_取内文本(框架句柄, 选择器, 序号)` | 文本型 | 高级 | `LB_FBro_FrameTianBiaoGetInnerTextAsync` | 读取匹配元素 innerText；内部等待任务完成后返回 JSON 结果。 |
| 44 | `FBro填表_置外文本` | `FBro填表_置外文本(框架句柄, 选择器, 序号, 文本)` | 整数型 | 高级 | `LB_FBro_FrameTianBiaoSetOuterText` | 设置匹配元素 outerText。 |
| 45 | `FBro填表_取外文本` | `FBro填表_取外文本(框架句柄, 选择器, 序号)` | 文本型 | 高级 | `LB_FBro_FrameTianBiaoGetOuterTextAsync` | 读取匹配元素 outerText；内部等待任务完成后返回 JSON 结果。 |
| 46 | `FBro填表_置内代码` | `FBro填表_置内代码(框架句柄, 选择器, 序号, 代码文本)` | 整数型 | 高级 | `LB_FBro_FrameTianBiaoSetInnerHTML` | 设置匹配元素 innerHTML（富文本/标签结构）。 |
| 47 | `FBro填表_取内代码` | `FBro填表_取内代码(框架句柄, 选择器, 序号)` | 文本型 | 高级 | `LB_FBro_FrameTianBiaoGetInnerHTMLAsync` | 读取匹配元素 innerHTML；内部等待任务完成后返回 JSON 结果。 |
| 48 | `FBro填表_置外代码` | `FBro填表_置外代码(框架句柄, 选择器, 序号, 代码文本)` | 整数型 | 高级 | `LB_FBro_FrameTianBiaoSetOuterHTML` | 设置匹配元素 outerHTML（含元素自身标签）。 |
| 49 | `FBro填表_取外代码` | `FBro填表_取外代码(框架句柄, 选择器, 序号)` | 文本型 | 高级 | `LB_FBro_FrameTianBiaoGetOuterHTMLAsync` | 读取匹配元素 outerHTML；内部等待任务完成后返回 JSON 结果。 |
| 50 | `FBro填表_置属性` | `FBro填表_置属性(框架句柄, 选择器, 序号, 属性名, 值)` | 整数型 | 高级 | `LB_FBro_FrameTianBiaoSetAttribute` | 设置匹配元素的指定属性。 |
| 51 | `FBro填表_取属性` | `FBro填表_取属性(框架句柄, 选择器, 序号, 属性名)` | 文本型 | 高级 | `LB_FBro_FrameTianBiaoGetAttributeAsync` | 读取匹配元素的指定属性；内部等待任务完成后返回 JSON 结果。 |
| 52 | `FBro填表_元素是否存在` | `FBro填表_元素是否存在(框架句柄, 选择器, 序号)` | 文本型 | 高级 | `LB_FBro_FrameTianBiaoHasAttributeAsync` | 判断匹配元素是否存在；内部等待任务完成后返回 JSON 结果。 |
| 53 | `FBro填表_触发事件` | `FBro填表_触发事件(框架句柄, 选择器, 序号, 事件名, 按键代码)` | 整数型 | 高级 | `LB_FBro_FrameTianBiaoDispatchEvent` | 在匹配元素上合成 DOM 事件；事件名如 onclick、ondblclick、keydown、change、input，按键代码回车传 13。 |
| 54 | `FBro框架_取源码` | `FBro框架_取源码(框架句柄)` | 长整数型 | 高级 | `LB_FBro_FrameGetSourceAsync` | 异步取框架完整 HTML 源码；用 FBro任务_等待 + FBro任务_取缓冲 取 UTF-8 字节缓冲，再 FBro缓冲_保存文件 或 FBro缓冲_转文本。 |
| 55 | `FBro框架_取文本` | `FBro框架_取文本(框架句柄)` | 长整数型 | 高级 | `LB_FBro_FrameGetTextAsync` | 异步取框架可见文本；用 FBro任务_等待 + FBro任务_取缓冲 取 UTF-8 字节缓冲，再 FBro缓冲_转文本。 |
| 56 | `FBro框架_遍历DOM` | `FBro框架_遍历DOM(框架句柄, 最大深度, 最大节点数)` | 长整数型 | 高级 | `LB_FBro_FrameVisitDomAsync` | 按官方 VisitDOM 遍历框架 DOM 并序列化为受管快照；内部等待任务完成，返回快照句柄（0=失败），节点用 FBro遍历_* 按序号访问；深度/节点数传 0 使用默认值（16/4000）。 |
| 57 | `FBro遍历_取标题` | `FBro遍历_取标题(快照句柄)` | 文本型 | 高级 | `LB_FBro_DomGetTitle` | 读取 DOM 快照对应的页面标题。 |
| 58 | `FBro遍历_取基础地址` | `FBro遍历_取基础地址(快照句柄)` | 文本型 | 高级 | `LB_FBro_DomGetBaseUrl` | 读取 DOM 快照对应文档的基础地址。 |
| 59 | `FBro遍历_取节点数` | `FBro遍历_取节点数(快照句柄)` | 整数型 | 高级 | `LB_FBro_DomGetNodeCount` | 返回 DOM 快照捕获的节点总数。 |
| 60 | `FBro遍历_取节点类型` | `FBro遍历_取节点类型(快照句柄, 节点序号)` | 整数型 | 高级 | `LB_FBro_DomGetNodeType` | 读取节点官方类型（0 未定义、1 元素、2 文本、3 注释等）。 |
| 61 | `FBro遍历_取节点路径` | `FBro遍历_取节点路径(快照句柄, 节点序号)` | 文本型 | 高级 | `LB_FBro_DomGetNodePath` | 读取节点路径 JSON（如 [0,2,1]，从 Body 起逐层子序号）；可传给按路径写回命令。 |
| 62 | `FBro遍历_取节点名称` | `FBro遍历_取节点名称(快照句柄, 节点序号)` | 文本型 | 高级 | `LB_FBro_DomGetNodeName` | 读取节点名称（元素标签名小写或特殊节点名）。 |
| 63 | `FBro遍历_取节点值` | `FBro遍历_取节点值(快照句柄, 节点序号)` | 文本型 | 高级 | `LB_FBro_DomGetNodeValue` | 读取节点值（文本/注释节点内容）。 |
| 64 | `FBro遍历_取节点内部文本` | `FBro遍历_取节点内部文本(快照句柄, 节点序号)` | 文本型 | 高级 | `LB_FBro_DomGetNodeInnerText` | 读取元素的 innerText（超长截断到 4096 字符）。 |
| 65 | `FBro遍历_取节点属性数` | `FBro遍历_取节点属性数(快照句柄, 节点序号)` | 整数型 | 高级 | `LB_FBro_DomGetNodeAttributeCount` | 返回元素节点捕获的属性个数。 |
| 66 | `FBro遍历_取节点属性名` | `FBro遍历_取节点属性名(快照句柄, 节点序号, 属性序号)` | 文本型 | 高级 | `LB_FBro_DomGetNodeAttributeName` | 按序号读取元素属性名。 |
| 67 | `FBro遍历_取节点属性值` | `FBro遍历_取节点属性值(快照句柄, 节点序号, 属性序号)` | 文本型 | 高级 | `LB_FBro_DomGetNodeAttributeValue` | 按序号读取元素属性值。 |
| 68 | `FBro遍历_取节点属性` | `FBro遍历_取节点属性(快照句柄, 节点序号, 属性名)` | 文本型 | 高级 | `LB_FBro_DomGetNodeAttributeByName` | 按名称读取元素属性值；不存在返回空文本。 |
| 69 | `FBro遍历_取焦点节点路径` | `FBro遍历_取焦点节点路径(快照句柄)` | 文本型 | 高级 | `LB_FBro_DomGetFocusedPath` | 读取遍历当时的焦点节点路径 JSON；无焦点节点返回空。 |
| 70 | `FBro遍历_按路径取序号` | `FBro遍历_按路径取序号(快照句柄, 路径JSON)` | 整数型 | 高级 | `LB_FBro_DomFindNodeByPath` | 把节点路径 JSON 换算成节点序号；未找到返回 -1。 |
| 71 | `FBro遍历_按路径设属性` | `FBro遍历_按路径设属性(框架句柄, 路径JSON, 属性名, 属性值)` | 整数型 | 高级 | `LB_FBro_DomSetAttributeByPathAsync` | 重新遍历定位路径节点并设置元素属性；内部等待任务完成，返回 1=成功。 |
| 72 | `FBro遍历_按路径赋值` | `FBro遍历_按路径赋值(框架句柄, 路径JSON, 值)` | 整数型 | 高级 | `LB_FBro_DomSetValueByPathAsync` | 重新遍历定位路径节点并写入节点值（表单赋值语义）；内部等待任务完成，返回 1=成功。 |

### 6. FBro受管对象模块

提供任务、缓冲及 Value、Dictionary、List、Stream、Image、Certificate、DragData 的类型化不透明句柄 API。 模块 ID：`lingbuilder.fbro.objects`；本节共 227 条用户接口。

| # | 接口 | 调用签名 | 返回值 | 级别 | 官方别名 | 说明 |
|---:|---|---|---|---|---|---|
| 1 | `FBro任务_取状态` | `FBro任务_取状态(任务ID)` | 整数型 | 高级 | `LB_FBro_TaskGetStatus` | 查询异步任务状态。 |
| 2 | `FBro任务_取结果` | `FBro任务_取结果(任务ID)` | 文本型 | 高级 | `LB_FBro_TaskGetResult` | 取得异步任务 UTF-16 结果。 |
| 3 | `FBro任务_取错误` | `FBro任务_取错误(任务ID)` | 文本型 | 高级 | `LB_FBro_TaskGetError` | 取得异步任务中文错误。 |
| 4 | `FBro任务_等待` | `FBro任务_等待(任务ID, 超时毫秒)` | 整数型 | 高级 | `LB_FBro_TaskWait` | 等待任务进入完成、失败或取消状态，最长十分钟。 |
| 5 | `FBro任务_取对象` | `FBro任务_取对象(任务ID)` | 长整数型 | 高级 | `LB_FBro_TaskGetObject` | 取得已完成任务返回的受管对象句柄。 |
| 6 | `FBro任务_取缓冲` | `FBro任务_取缓冲(任务ID)` | 长整数型 | 高级 | `LB_FBro_TaskGetBuffer` | 取得已完成任务返回的受管二进制缓冲句柄。 |
| 7 | `FBro任务_取消` | `FBro任务_取消(任务ID)` | 整数型 | 高级 | `LB_FBro_TaskCancel` | 取消尚未完成的任务。 |
| 8 | `FBro任务_释放` | `FBro任务_释放(任务ID)` | 整数型 | 高级 | `LB_FBro_TaskRelease` | 释放任务句柄。 |
| 9 | `FBro缓冲_从文本` | `FBro缓冲_从文本(文本)` | 长整数型 | 高级 | `LB_FBro_BufferCreate` | 把 UTF-16 文本复制到受管二进制缓冲并返回句柄。 |
| 10 | `FBro缓冲_取大小` | `FBro缓冲_取大小(缓冲句柄)` | 长整数型 | 高级 | `LB_FBro_BufferGetSize` | 取得受管缓冲字节数。 |
| 11 | `FBro缓冲_转十六进制` | `FBro缓冲_转十六进制(缓冲句柄)` | 文本型 | 高级 | `LB_FBro_BufferToHex` | 把受管缓冲转换为十六进制文本。 |
| 12 | `FBro缓冲_保存文件` | `FBro缓冲_保存文件(缓冲句柄, 路径)` | 整数型 | 高级 | `LB_FBro_BufferSaveFile` | 保存受管缓冲到文件。 |
| 13 | `FBro缓冲_释放` | `FBro缓冲_释放(缓冲句柄)` | 整数型 | 高级 | `LB_FBro_BufferRelease` | 释放受管缓冲句柄。 |
| 14 | `FBro缓冲_转文本` | `FBro缓冲_转文本(缓冲句柄)` | 文本型 | 高级 | `LB_FBro_BufferToText` | 按 UTF-8 解码受管缓冲并返回文本（单次上限约 16K 字符；大内容请用 FBro缓冲_保存文件）。 |
| 15 | `FBro缓冲_是否有效` | `FBro缓冲_是否有效(缓冲句柄)` | 整数型 | 高级 | `LB_FBro_IsBufferValid` | 检查受管缓冲句柄是否仍然有效。 |
| 16 | `FBro工具_创建数据URI` | `FBro工具_创建数据URI(MIME类型, 数据)` | 文本型 | 高级 | `LB_FBro_CreateDataUri` | 把文本数据编码为 data: URI；MIME 类型如 image/png、text/html。 |
| 17 | `FBro请求_创建` | `FBro请求_创建()` | 长整数型 | 高级 | `LB_FBro_RequestCreate` | 创建受管 HTTP 请求对象并返回句柄；可用 FBro框架_载入请求 或 FBro异步请求_发起 使用。 |
| 18 | `FBro请求_取地址` | `FBro请求_取地址(请求句柄)` | 文本型 | 高级 | `LB_FBro_RequestGetUrl` | 读取请求对象当前地址。 |
| 19 | `FBro请求_取方法` | `FBro请求_取方法(请求句柄)` | 文本型 | 高级 | `LB_FBro_RequestGetMethod` | 读取请求对象当前的 HTTP 方法（GET、POST 等）。 |
| 20 | `FBro请求_设置地址` | `FBro请求_设置地址(请求句柄, 地址)` | 整数型 | 高级 | `LB_FBro_RequestSetUrl` | 设置请求对象地址。 |
| 21 | `FBro请求_设置方法` | `FBro请求_设置方法(请求句柄, 方法)` | 整数型 | 高级 | `LB_FBro_RequestSetMethod` | 设置请求方法，如 GET、POST。 |
| 22 | `FBro请求_设置引用页` | `FBro请求_设置引用页(请求句柄, 引用页, 策略)` | 整数型 | 高级 | `LB_FBro_RequestSetReferrer` | 设置请求引用页与策略（0=清除 1=省略 2=降级 3=始终 4=源）。 |
| 23 | `FBro请求_设置头映射JSON` | `FBro请求_设置头映射JSON(请求句柄, 头列表JSON)` | 整数型 | 高级 | `LB_FBro_RequestSetHeaderMapJson` | 按 [{"name":"...","value":"..."}] 数组设置请求头；不覆盖未列出的已有头。 |
| 24 | `FBro请求_组合设置` | `FBro请求_组合设置(请求句柄, 地址, 方法, 提交数据句柄, 头列表JSON)` | 整数型 | 高级 | `LB_FBro_RequestComposeSet` | 一次性设置地址、方法、提交体与头；提交数据句柄传 0 跳过，头 JSON 传空跳过。 |
| 25 | `FBro提交数据_创建` | `FBro提交数据_创建()` | 长整数型 | 高级 | `LB_FBro_PostDataCreate` | 创建受管提交数据对象（POST 请求体）。 |
| 26 | `FBro提交数据_添加元素` | `FBro提交数据_添加元素(提交数据句柄, 元素句柄)` | 整数型 | 高级 | `LB_FBro_PostDataAddElement` | 向提交数据对象追加一个提交元素。 |
| 27 | `FBro提交数据_取元素数量` | `FBro提交数据_取元素数量(提交数据句柄)` | 整数型 | 高级 | `LB_FBro_PostDataGetElementCount` | 取得提交数据对象中的元素数量。 |
| 28 | `FBro提交数据_取元素句柄列表JSON` | `FBro提交数据_取元素句柄列表JSON(提交数据句柄)` | 文本型 | 高级 | `LB_FBro_PostDataGetElementHandlesJson` | 取得全部提交元素并注册为受管句柄，返回 JSON 数组。 |
| 29 | `FBro提交数据_创建元素` | `FBro提交数据_创建元素()` | 长整数型 | 高级 | `LB_FBro_PostDataElementCreate` | 创建受管提交元素。 |
| 30 | `FBro提交数据_元素设字节` | `FBro提交数据_元素设字节(元素句柄, 文本)` | 整数型 | 高级 | `LB_FBro_PostDataElementSetBytes` | 把元素内容设为 UTF-8 字节（按文本传入）。 |
| 31 | `FBro提交数据_元素取字节大小` | `FBro提交数据_元素取字节大小(元素句柄)` | 整数型 | 高级 | `LB_FBro_PostDataElementGetBytesCount` | 取得元素字节大小。 |
| 32 | `FBro提交数据_元素取文本` | `FBro提交数据_元素取文本(元素句柄)` | 文本型 | 高级 | `LB_FBro_PostDataElementGetText` | 按 UTF-8 读取元素字节并返回文本。 |
| 33 | `FBro消息_创建` | `FBro消息_创建(消息名)` | 长整数型 | 高级 | `LB_FBro_ProcessMessageCreate` | 创建受管进程消息对象。 |
| 34 | `FBro消息_取参数列表` | `FBro消息_取参数列表(消息句柄)` | 长整数型 | 高级 | `LB_FBro_ProcessMessageGetArgumentList` | 取得消息参数列表的受管 List 句柄；可用 FBro列表_* 读写。 |
| 35 | `FBro菜单_添加项` | `FBro菜单_添加项(菜单句柄, 命令ID, 标题)` | 整数型 | 高级 | `LB_FBro_MenuModelAddItem` | 向右键菜单模型添加菜单项；仅可在“上下文菜单显示前”事件处理期内使用。 |
| 36 | `FBro菜单_添加子菜单` | `FBro菜单_添加子菜单(菜单句柄, 命令ID, 标题)` | 长整数型 | 高级 | `LB_FBro_MenuModelAddSubMenu` | 向右键菜单模型添加子菜单并返回其受管句柄；仅可在事件处理期内使用。 |
| 37 | `FBro菜单_设置加速键` | `FBro菜单_设置加速键(菜单句柄, 命令ID, 键码, Shift, Ctrl, Alt)` | 整数型 | 高级 | `LB_FBro_MenuModelSetAccelerator` | 为菜单项设置加速键组合。 |
| 38 | `FBro菜单_取颜色` | `FBro菜单_取颜色(菜单句柄, 命令ID, 颜色类型)` | 文本型 | 高级 | `LB_FBro_MenuModelGetColor` | 读取菜单项颜色，返回 red/green/blue/alpha JSON。 |
| 39 | `FBro右键参数_取X` | `FBro右键参数_取X(参数句柄)` | 整数型 | 高级 | `LB_FBro_ContextMenuParamsGetX` | 读取右键菜单弹出坐标 X；仅可在事件处理期内使用。 |
| 40 | `FBro右键参数_取Y` | `FBro右键参数_取Y(参数句柄)` | 整数型 | 高级 | `LB_FBro_ContextMenuParamsGetY` | 读取右键菜单弹出坐标 Y；仅可在事件处理期内使用。 |
| 41 | `FBro右键参数_取类型标志` | `FBro右键参数_取类型标志(参数句柄)` | 整数型 | 高级 | `LB_FBro_ContextMenuParamsGetTypeFlags` | 读取右键菜单上下文类型标志位（TypeFlags 位掩码）；仅可在事件处理期内使用。 |
| 42 | `FBro菜单_清空` | `FBro菜单_清空(句柄)` | 整数型 | 高级 | `LB_FBro_MenuModelClear` | 清空菜单全部项。 |
| 43 | `FBro菜单_取数量` | `FBro菜单_取数量(句柄)` | 整数型 | 高级 | `LB_FBro_MenuModelGetCount` | 取菜单项数量。 |
| 44 | `FBro菜单_添加分隔栏` | `FBro菜单_添加分隔栏(句柄)` | 整数型 | 高级 | `LB_FBro_MenuModelAddSeparator` | 在菜单末尾添加分隔栏。 |
| 45 | `FBro菜单_添加复选项` | `FBro菜单_添加复选项(句柄, 命令ID, 标签)` | 整数型 | 高级 | `LB_FBro_MenuModelAddCheckItem` | 添加带勾选状态的菜单项。 |
| 46 | `FBro菜单_添加单选项` | `FBro菜单_添加单选项(句柄, 命令ID, 标签, 分组ID)` | 整数型 | 高级 | `LB_FBro_MenuModelAddRadioItem` | 添加单选菜单项；同分组ID互斥。 |
| 47 | `FBro菜单_删除项` | `FBro菜单_删除项(句柄, 命令ID)` | 整数型 | 高级 | `LB_FBro_MenuModelRemove` | 按命令ID删除菜单项。 |
| 48 | `FBro菜单_取标签` | `FBro菜单_取标签(句柄, 命令ID)` | 文本型 | 高级 | `LB_FBro_MenuModelGetLabel` | 取菜单项标签文本。 |
| 49 | `FBro菜单_置标签` | `FBro菜单_置标签(句柄, 命令ID, 标签)` | 整数型 | 高级 | `LB_FBro_MenuModelSetLabel` | 设置菜单项标签文本。 |
| 50 | `FBro菜单_取类型` | `FBro菜单_取类型(句柄, 命令ID)` | 整数型 | 高级 | `LB_FBro_MenuModelGetType` | 取菜单项类型（命令/复选/单选/分隔栏/子菜单）。 |
| 51 | `FBro菜单_取分组` | `FBro菜单_取分组(句柄, 命令ID)` | 整数型 | 高级 | `LB_FBro_MenuModelGetGroup` | 取单选项分组ID。 |
| 52 | `FBro菜单_置分组` | `FBro菜单_置分组(句柄, 命令ID, 分组ID)` | 整数型 | 高级 | `LB_FBro_MenuModelSetGroup` | 设置单选项分组ID。 |
| 53 | `FBro菜单_取子菜单` | `FBro菜单_取子菜单(句柄, 命令ID)` | 长整数型 | 高级 | `LB_FBro_MenuModelGetSubMenu` | 取命令ID对应的子菜单句柄，可继续用 FBro菜单_* 操作。 |
| 54 | `FBro菜单_是否可见` | `FBro菜单_是否可见(句柄, 命令ID)` | 整数型 | 高级 | `LB_FBro_MenuModelIsVisible` | 判断菜单项是否可见。 |
| 55 | `FBro菜单_置可见` | `FBro菜单_置可见(句柄, 命令ID, 是否可见)` | 整数型 | 高级 | `LB_FBro_MenuModelSetVisible` | 设置菜单项可见性。 |
| 56 | `FBro菜单_是否启用` | `FBro菜单_是否启用(句柄, 命令ID)` | 整数型 | 高级 | `LB_FBro_MenuModelIsEnabled` | 判断菜单项是否可用（非置灰）。 |
| 57 | `FBro菜单_置启用` | `FBro菜单_置启用(句柄, 命令ID, 是否启用)` | 整数型 | 高级 | `LB_FBro_MenuModelSetEnabled` | 设置菜单项可用/置灰。 |
| 58 | `FBro菜单_是否选中` | `FBro菜单_是否选中(句柄, 命令ID)` | 整数型 | 高级 | `LB_FBro_MenuModelIsChecked` | 判断复选/单选项勾选状态。 |
| 59 | `FBro菜单_置选中` | `FBro菜单_置选中(句柄, 命令ID, 是否选中)` | 整数型 | 高级 | `LB_FBro_MenuModelSetChecked` | 设置复选/单选项勾选状态。 |
| 60 | `FBro菜单_按序置选中` | `FBro菜单_按序置选中(句柄, 序号, 是否选中)` | 整数型 | 高级 | `LB_FBro_MenuModelSetCheckedAt` | 按序号设置勾选状态。 |
| 61 | `FBro菜单_是否有加速键` | `FBro菜单_是否有加速键(句柄, 命令ID)` | 整数型 | 高级 | `LB_FBro_MenuModelHasAccelerator` | 判断菜单项是否设置了加速键。 |
| 62 | `FBro菜单_按序是否有加速键` | `FBro菜单_按序是否有加速键(句柄, 序号)` | 整数型 | 高级 | `LB_FBro_MenuModelHasAcceleratorAt` | 按序号判断是否设置了加速键。 |
| 63 | `FBro菜单_按序设置加速键` | `FBro菜单_按序设置加速键(句柄, 序号, 键码, 是否Shift, 是否Ctrl, 是否Alt)` | 整数型 | 高级 | `LB_FBro_MenuModelSetAcceleratorAt` | 按序号设置加速键组合。 |
| 64 | `FBro菜单_移除加速键` | `FBro菜单_移除加速键(句柄, 命令ID)` | 整数型 | 高级 | `LB_FBro_MenuModelRemoveAccelerator` | 移除菜单项加速键。 |
| 65 | `FBro菜单_按序移除加速键` | `FBro菜单_按序移除加速键(句柄, 序号)` | 整数型 | 高级 | `LB_FBro_MenuModelRemoveAcceleratorAt` | 按序号移除加速键。 |
| 66 | `FBro菜单_取加速键` | `FBro菜单_取加速键(句柄, 命令ID)` | 文本型 | 高级 | `LB_FBro_MenuModelGetAccelerator` | 取菜单项加速键，返回 {"key","shift","ctrl","alt"} JSON。 |
| 67 | `FBro菜单_按序取加速键` | `FBro菜单_按序取加速键(句柄, 序号)` | 文本型 | 高级 | `LB_FBro_MenuModelGetAcceleratorAt` | 按序号取加速键，返回 JSON。 |
| 68 | `FBro菜单_置颜色` | `FBro菜单_置颜色(句柄, 命令ID, 颜色类型, Alpha, Red, Green, Blue)` | 整数型 | 高级 | `LB_FBro_MenuModelSetColor` | 设置菜单项文字/悬停等颜色（颜色类型参考菜单颜色类型常量）。 |
| 69 | `FBro菜单_按序置颜色` | `FBro菜单_按序置颜色(句柄, 序号, 颜色类型, Alpha, Red, Green, Blue)` | 整数型 | 高级 | `LB_FBro_MenuModelSetColorAt` | 按序号设置颜色。 |
| 70 | `FBro菜单_按序取颜色` | `FBro菜单_按序取颜色(句柄, 序号, 颜色类型)` | 文本型 | 高级 | `LB_FBro_MenuModelGetColorAt` | 按序号取颜色，返回 {"red","green","blue","alpha"} JSON。 |
| 71 | `FBro菜单_置字体` | `FBro菜单_置字体(句柄, 命令ID, 字体列表)` | 整数型 | 高级 | `LB_FBro_MenuModelSetFontList` | 设置菜单项字体（CSS 字体列表格式）。 |
| 72 | `FBro菜单_按序置字体` | `FBro菜单_按序置字体(句柄, 序号, 字体列表)` | 整数型 | 高级 | `LB_FBro_MenuModelSetFontListAt` | 按序号设置字体。 |
| 73 | `FBro右键参数_取链接地址` | `FBro右键参数_取链接地址(句柄)` | 文本型 | 高级 | `LB_FBro_ContextMenuParamsGetLinkUrl` | 取右键目标链接地址。 |
| 74 | `FBro右键参数_取完整链接地址` | `FBro右键参数_取完整链接地址(句柄)` | 文本型 | 高级 | `LB_FBro_ContextMenuParamsGetUnfilteredLinkUrl` | 取未过滤的完整链接地址。 |
| 75 | `FBro右键参数_取源地址` | `FBro右键参数_取源地址(句柄)` | 文本型 | 高级 | `LB_FBro_ContextMenuParamsGetSourceUrl` | 取媒体/图片等元素源地址。 |
| 76 | `FBro右键参数_取页面地址` | `FBro右键参数_取页面地址(句柄)` | 文本型 | 高级 | `LB_FBro_ContextMenuParamsGetPageUrl` | 取右键所在页面地址。 |
| 77 | `FBro右键参数_取框架编码` | `FBro右键参数_取框架编码(句柄)` | 文本型 | 高级 | `LB_FBro_ContextMenuParamsGetFrameCharset` | 取右键所在框架的网页编码。 |
| 78 | `FBro右键参数_取框架地址` | `FBro右键参数_取框架地址(句柄)` | 文本型 | 高级 | `LB_FBro_ContextMenuParamsGetFrameUrl` | 取右键所在框架地址。 |
| 79 | `FBro右键参数_是否有图片` | `FBro右键参数_是否有图片(句柄)` | 整数型 | 高级 | `LB_FBro_ContextMenuParamsHasImageContents` | 判断右键目标是否含图片内容。 |
| 80 | `FBro右键参数_取媒体类型` | `FBro右键参数_取媒体类型(句柄)` | 整数型 | 高级 | `LB_FBro_ContextMenuParamsGetMediaType` | 取右键目标媒体类型。 |
| 81 | `FBro右键参数_取媒体状态标志` | `FBro右键参数_取媒体状态标志(句柄)` | 整数型 | 高级 | `LB_FBro_ContextMenuParamsGetMediaStateFlags` | 取媒体状态标志（可播放/可暂停/可静音等）。 |
| 82 | `FBro右键参数_取选择文本` | `FBro右键参数_取选择文本(句柄)` | 文本型 | 高级 | `LB_FBro_ContextMenuParamsGetSelectionText` | 取当前选中的文本。 |
| 83 | `FBro右键参数_取错误单词` | `FBro右键参数_取错误单词(句柄)` | 文本型 | 高级 | `LB_FBro_ContextMenuParamsGetMisspelledWord` | 取拼写检查命中的错误单词。 |
| 84 | `FBro右键参数_取字典建议` | `FBro右键参数_取字典建议(句柄)` | 文本型 | 高级 | `LB_FBro_ContextMenuParamsGetDictionarySuggestions` | 取拼写建议，返回字符串数组 JSON。 |
| 85 | `FBro右键参数_是否可编辑` | `FBro右键参数_是否可编辑(句柄)` | 整数型 | 高级 | `LB_FBro_ContextMenuParamsIsEditable` | 判断右键目标是否为可编辑元素。 |
| 86 | `FBro右键参数_是否启用拼写检查` | `FBro右键参数_是否启用拼写检查(句柄)` | 整数型 | 高级 | `LB_FBro_ContextMenuParamsIsSpellCheckEnabled` | 判断拼写检查是否启用。 |
| 87 | `FBro右键参数_取编辑状态标志` | `FBro右键参数_取编辑状态标志(句柄)` | 整数型 | 高级 | `LB_FBro_ContextMenuParamsGetEditStateFlags` | 取编辑状态标志（可撤销/可重做/可剪切/可粘贴等）。 |
| 88 | `FBro右键参数_是否自定义菜单` | `FBro右键参数_是否自定义菜单(句柄)` | 整数型 | 高级 | `LB_FBro_ContextMenuParamsIsCustomMenu` | 判断是否为自定义菜单请求。 |
| 89 | `FBro响应_创建` | `FBro响应_创建()` | 长整数型 | 高级 | `LB_FBro_ResponseCreate` | 创建自定义响应对象（配合自定义资源处理器使用），用完可 FBro对象_释放。 |
| 90 | `FBro响应_是否只读` | `FBro响应_是否只读(响应句柄)` | 整数型 | 高级 | `LB_FBro_ResponseIsReadOnly` | 判断响应是否只读（事件中收到的响应在改写场景外通常只读）。 |
| 91 | `FBro响应_取错误` | `FBro响应_取错误(响应句柄)` | 整数型 | 高级 | `LB_FBro_ResponseGetError` | 取响应错误码。 |
| 92 | `FBro响应_置错误` | `FBro响应_置错误(响应句柄, 错误码)` | 整数型 | 高级 | `LB_FBro_ResponseSetError` | 设置响应错误码。 |
| 93 | `FBro响应_取状态码` | `FBro响应_取状态码(响应句柄)` | 整数型 | 高级 | `LB_FBro_ResponseGetStatus` | 取 HTTP 状态码。 |
| 94 | `FBro响应_置状态码` | `FBro响应_置状态码(响应句柄, 状态码)` | 整数型 | 高级 | `LB_FBro_ResponseSetStatus` | 设置 HTTP 状态码。 |
| 95 | `FBro响应_取状态文本` | `FBro响应_取状态文本(响应句柄)` | 文本型 | 高级 | `LB_FBro_ResponseGetStatusText` | 取状态文本（如 OK、Not Found）。 |
| 96 | `FBro响应_置状态文本` | `FBro响应_置状态文本(响应句柄, 状态文本)` | 整数型 | 高级 | `LB_FBro_ResponseSetStatusText` | 设置状态文本。 |
| 97 | `FBro响应_取MIME类型` | `FBro响应_取MIME类型(响应句柄)` | 文本型 | 高级 | `LB_FBro_ResponseGetMimeType` | 取响应 MIME 类型。 |
| 98 | `FBro响应_置MIME类型` | `FBro响应_置MIME类型(响应句柄, MIME类型)` | 整数型 | 高级 | `LB_FBro_ResponseSetMimeType` | 设置响应 MIME 类型。 |
| 99 | `FBro响应_取字符集` | `FBro响应_取字符集(响应句柄)` | 文本型 | 高级 | `LB_FBro_ResponseGetCharset` | 取响应字符集。 |
| 100 | `FBro响应_置字符集` | `FBro响应_置字符集(响应句柄, 字符集)` | 整数型 | 高级 | `LB_FBro_ResponseSetCharset` | 设置响应字符集。 |
| 101 | `FBro响应_取地址` | `FBro响应_取地址(响应句柄)` | 文本型 | 高级 | `LB_FBro_ResponseGetURL` | 取响应地址。 |
| 102 | `FBro响应_置地址` | `FBro响应_置地址(响应句柄, 地址)` | 整数型 | 高级 | `LB_FBro_ResponseSetURL` | 设置响应地址。 |
| 103 | `FBro响应_取协议头` | `FBro响应_取协议头(响应句柄, 头名)` | 文本型 | 高级 | `LB_FBro_ResponseGetHeaderByName` | 按名称取响应协议头。 |
| 104 | `FBro响应_置协议头` | `FBro响应_置协议头(响应句柄, 头名, 值, 覆盖同名)` | 整数型 | 高级 | `LB_FBro_ResponseSetHeaderByName` | 按名称设置响应协议头。 |
| 105 | `FBro响应_取协议头映射JSON` | `FBro响应_取协议头映射JSON(响应句柄)` | 文本型 | 高级 | `LB_FBro_ResponseGetHeaderMap` | 取全部协议头，返回 [{"name":"...","value":"..."}] JSON 数组；保持服务端顺序，多值头（如 Set-Cookie）会出现多个同名条目。响应句柄可来自资源响应事件，或 FBro异步请求_取响应对象 返回的纯协议请求响应。 |
| 106 | `FBro响应_设置协议头映射JSON` | `FBro响应_设置协议头映射JSON(响应句柄, 协议头JSON, 清除原有)` | 整数型 | 高级 | `LB_FBro_ResponseSetHeaderMapJson` | 按 [{"name":..,"value":..}] JSON 批量设置协议头。 |
| 107 | `FBro响应_删除协议头` | `FBro响应_删除协议头(响应句柄, 头名)` | 整数型 | 高级 | `LB_FBro_ResponseDeleteHeaderMap` | 按名称删除协议头。 |
| 108 | `FBro对象_取类型` | `FBro对象_取类型(对象句柄)` | 整数型 | 高级 | `LB_FBro_ObjectGetType` | 取得受管对象注册表类型。 |
| 109 | `FBro对象_释放` | `FBro对象_释放(对象句柄)` | 整数型 | 高级 | `LB_FBro_ObjectRelease` | 释放受管对象；重复释放返回稳定错误码。 |
| 110 | `FBro值_创建` | `FBro值_创建()` | 长整数型 | 高级 | `FBroHsValue_Create` | 创建受管 Value 对象并返回不透明句柄。 |
| 111 | `FBro值_是否有效` | `FBro值_是否有效(值句柄)` | 整数型 | 高级 | `FBroHsValue_IsValid` | 检查 Value 对象是否有效。 |
| 112 | `FBro值_是否被拥有` | `FBro值_是否被拥有(值句柄)` | 整数型 | 高级 | `FBroHsValue_IsOwned` | 检查 Value 对象是否已归属于其它容器。 |
| 113 | `FBro值_是否只读` | `FBro值_是否只读(值句柄)` | 整数型 | 高级 | `FBroHsValue_IsReadOnly` | 检查 Value 对象是否只读。 |
| 114 | `FBro值_是否同一对象` | `FBro值_是否同一对象(值句柄, 另一值句柄)` | 整数型 | 高级 | `FBroHsValue_IsSame` | 检查两个 Value 句柄是否引用同一官方对象。 |
| 115 | `FBro值_是否相等` | `FBro值_是否相等(值句柄, 另一值句柄)` | 整数型 | 高级 | `FBroHsValue_IsEqual` | 比较两个 Value 的内容。 |
| 116 | `FBro值_复制` | `FBro值_复制(值句柄)` | 长整数型 | 高级 | `FBroHsValue_Copy` | 复制 Value 并返回独立受管句柄。 |
| 117 | `FBro值_取类型` | `FBro值_取类型(值句柄)` | 整数型 | 高级 | `FBroHsValue_GetType` | 取得 Value 的官方值类型。 |
| 118 | `FBro值_取逻辑` | `FBro值_取逻辑(值句柄)` | 整数型 | 高级 | `FBroHsValue_GetBool` | 读取逻辑值。 |
| 119 | `FBro值_取整数` | `FBro值_取整数(值句柄)` | 整数型 | 高级 | `FBroHsValue_GetInt` | 读取整数值。 |
| 120 | `FBro值_取小数` | `FBro值_取小数(值句柄)` | 小数型 | 高级 | `FBroHsValue_GetDouble` | 读取小数值。 |
| 121 | `FBro值_取文本` | `FBro值_取文本(值句柄)` | 文本型 | 高级 | `FBroHsValue_GetString` | 读取 UTF-16 文本值。 |
| 122 | `FBro值_设为空` | `FBro值_设为空(值句柄)` | 整数型 | 高级 | `FBroHsValue_SetNull` | 把 Value 设置为空值。 |
| 123 | `FBro值_设置逻辑` | `FBro值_设置逻辑(值句柄, 值)` | 整数型 | 高级 | `FBroHsValue_SetBool` | 写入逻辑值。 |
| 124 | `FBro值_设置整数` | `FBro值_设置整数(值句柄, 值)` | 整数型 | 高级 | `FBroHsValue_SetInt` | 写入整数值。 |
| 125 | `FBro值_设置小数` | `FBro值_设置小数(值句柄, 值)` | 整数型 | 高级 | `FBroHsValue_SetDouble` | 写入小数值。 |
| 126 | `FBro值_设置文本` | `FBro值_设置文本(值句柄, 值)` | 整数型 | 高级 | `FBroHsValue_SetString` | 写入 UTF-16 文本值。 |
| 127 | `FBro值_取二进制` | `FBro值_取二进制(值句柄)` | 长整数型 | 高级 | `FBroHsValue_GetBinary` | 复制二进制值到受管缓冲并返回句柄。 |
| 128 | `FBro值_设置二进制` | `FBro值_设置二进制(值句柄, 缓冲句柄)` | 整数型 | 高级 | `FBroHsValue_SetBinary` | 从受管缓冲写入二进制值。 |
| 129 | `FBro值_取字典` | `FBro值_取字典(值句柄)` | 长整数型 | 高级 | `FBroHsValue_GetDictionary` | 取得受父对象管理的 Dictionary 句柄。 |
| 130 | `FBro值_取列表` | `FBro值_取列表(值句柄)` | 长整数型 | 高级 | `FBroHsValue_GetList` | 取得受父对象管理的 List 句柄。 |
| 131 | `FBro值_设置字典` | `FBro值_设置字典(值句柄, 字典句柄)` | 整数型 | 高级 | `FBroHsValue_SetDictionary` | 把 Dictionary 交由 Value 管理。 |
| 132 | `FBro值_设置列表` | `FBro值_设置列表(值句柄, 列表句柄)` | 整数型 | 高级 | `FBroHsValue_SetList` | 把 List 交由 Value 管理。 |
| 133 | `FBro字典_创建` | `FBro字典_创建()` | 长整数型 | 高级 | `FBroHsDictionaryValue_Create` | 创建受管 Dictionary 对象。 |
| 134 | `FBro字典_是否有效` | `FBro字典_是否有效(字典句柄)` | 整数型 | 高级 | `FBroHsDictionaryValue_IsValid` | 检查 Dictionary 是否有效。 |
| 135 | `FBro字典_是否被拥有` | `FBro字典_是否被拥有(字典句柄)` | 整数型 | 高级 | `FBroHsDictionaryValue_IsOwned` | 检查 Dictionary 是否已被拥有。 |
| 136 | `FBro字典_是否只读` | `FBro字典_是否只读(字典句柄)` | 整数型 | 高级 | `FBroHsDictionaryValue_IsReadOnly` | 检查 Dictionary 是否只读。 |
| 137 | `FBro字典_是否同一对象` | `FBro字典_是否同一对象(字典句柄, 另一字典句柄)` | 整数型 | 高级 | `FBroHsDictionaryValue_IsSame` | 检查两个 Dictionary 句柄是否引用同一官方对象。 |
| 138 | `FBro字典_是否相等` | `FBro字典_是否相等(字典句柄, 另一字典句柄)` | 整数型 | 高级 | `FBroHsDictionaryValue_IsEqual` | 比较两个 Dictionary 的内容。 |
| 139 | `FBro字典_复制` | `FBro字典_复制(字典句柄, 排除空子项)` | 长整数型 | 高级 | `FBroHsDictionaryValue_Copy` | 复制 Dictionary 并返回独立受管句柄。 |
| 140 | `FBro字典_取数量` | `FBro字典_取数量(字典句柄)` | 整数型 | 高级 | `FBroHsDictionaryValue_GetSize` | 取得键数量。 |
| 141 | `FBro字典_清空` | `FBro字典_清空(字典句柄)` | 整数型 | 高级 | `FBroHsDictionaryValue_Clear` | 删除全部键。 |
| 142 | `FBro字典_是否存在键` | `FBro字典_是否存在键(字典句柄, 键)` | 整数型 | 高级 | `FBroHsDictionaryValue_HasKey` | 检查键是否存在。 |
| 143 | `FBro字典_删除` | `FBro字典_删除(字典句柄, 键)` | 整数型 | 高级 | `FBroHsDictionaryValue_Remove` | 删除指定键。 |
| 144 | `FBro字典_取类型` | `FBro字典_取类型(字典句柄, 键)` | 整数型 | 高级 | `FBroHsDictionaryValue_GetType` | 取得指定键的官方值类型。 |
| 145 | `FBro字典_取逻辑` | `FBro字典_取逻辑(字典句柄, 键)` | 整数型 | 高级 | `FBroHsDictionaryValue_GetBool` | 读取逻辑值。 |
| 146 | `FBro字典_取整数` | `FBro字典_取整数(字典句柄, 键)` | 整数型 | 高级 | `FBroHsDictionaryValue_GetInt` | 读取整数值。 |
| 147 | `FBro字典_取小数` | `FBro字典_取小数(字典句柄, 键)` | 小数型 | 高级 | `FBroHsDictionaryValue_GetDouble` | 读取小数值。 |
| 148 | `FBro字典_取文本` | `FBro字典_取文本(字典句柄, 键)` | 文本型 | 高级 | `FBroHsDictionaryValue_GetString` | 读取 UTF-16 文本值。 |
| 149 | `FBro字典_取键列表JSON` | `FBro字典_取键列表JSON(字典句柄)` | 文本型 | 高级 | `FBroHsDictionaryValue_GetKeys` | 取得 UTF-16 JSON 键数组，不向源码暴露 StringList 或 STL。 |
| 150 | `FBro字典_取值对象` | `FBro字典_取值对象(字典句柄, 键)` | 长整数型 | 高级 | `FBroHsDictionaryValue_GetValue` | 取得受字典管理的 Value 句柄。 |
| 151 | `FBro字典_取二进制` | `FBro字典_取二进制(字典句柄, 键)` | 长整数型 | 高级 | `FBroHsDictionaryValue_GetBinary` | 复制指定键的二进制值到受管缓冲。 |
| 152 | `FBro字典_取字典` | `FBro字典_取字典(字典句柄, 键)` | 长整数型 | 高级 | `FBroHsDictionaryValue_GetDictionary` | 取得受父字典管理的 Dictionary 句柄。 |
| 153 | `FBro字典_取列表` | `FBro字典_取列表(字典句柄, 键)` | 长整数型 | 高级 | `FBroHsDictionaryValue_GetList` | 取得受父字典管理的 List 句柄。 |
| 154 | `FBro字典_设为空` | `FBro字典_设为空(字典句柄, 键)` | 整数型 | 高级 | `FBroHsDictionaryValue_SetNull` | 把指定键设置为空值。 |
| 155 | `FBro字典_设置逻辑` | `FBro字典_设置逻辑(字典句柄, 键, 值)` | 整数型 | 高级 | `FBroHsDictionaryValue_SetBool` | 写入逻辑值。 |
| 156 | `FBro字典_设置整数` | `FBro字典_设置整数(字典句柄, 键, 值)` | 整数型 | 高级 | `FBroHsDictionaryValue_SetInt` | 写入整数值。 |
| 157 | `FBro字典_设置小数` | `FBro字典_设置小数(字典句柄, 键, 值)` | 整数型 | 高级 | `FBroHsDictionaryValue_SetDouble` | 写入小数值。 |
| 158 | `FBro字典_设置文本` | `FBro字典_设置文本(字典句柄, 键, 值)` | 整数型 | 高级 | `FBroHsDictionaryValue_SetString` | 写入 UTF-16 文本值。 |
| 159 | `FBro字典_设置值对象` | `FBro字典_设置值对象(字典句柄, 键, 值句柄)` | 整数型 | 高级 | `FBroHsDictionaryValue_SetValue` | 把 Value 交由指定键管理。 |
| 160 | `FBro字典_设置二进制` | `FBro字典_设置二进制(字典句柄, 键, 缓冲句柄)` | 整数型 | 高级 | `FBroHsDictionaryValue_SetBinary` | 从受管缓冲写入指定键。 |
| 161 | `FBro字典_设置字典` | `FBro字典_设置字典(字典句柄, 键, 子字典句柄)` | 整数型 | 高级 | `FBroHsDictionaryValue_SetDictionary` | 把子 Dictionary 交由指定键管理。 |
| 162 | `FBro字典_设置列表` | `FBro字典_设置列表(字典句柄, 键, 列表句柄)` | 整数型 | 高级 | `FBroHsDictionaryValue_SetList` | 把 List 交由指定键管理。 |
| 163 | `FBro列表_创建` | `FBro列表_创建()` | 长整数型 | 高级 | `FBroHsListValue_Create` | 创建受管 List 对象。 |
| 164 | `FBro列表_是否有效` | `FBro列表_是否有效(列表句柄)` | 整数型 | 高级 | `FBroHsListValue_IsValid` | 检查 List 是否有效。 |
| 165 | `FBro列表_是否被拥有` | `FBro列表_是否被拥有(列表句柄)` | 整数型 | 高级 | `FBroHsListValue_IsOwned` | 检查 List 是否已被拥有。 |
| 166 | `FBro列表_是否只读` | `FBro列表_是否只读(列表句柄)` | 整数型 | 高级 | `FBroHsListValue_IsReadOnly` | 检查 List 是否只读。 |
| 167 | `FBro列表_是否同一对象` | `FBro列表_是否同一对象(列表句柄, 另一列表句柄)` | 整数型 | 高级 | `FBroHsListValue_IsSame` | 检查两个 List 句柄是否引用同一官方对象。 |
| 168 | `FBro列表_是否相等` | `FBro列表_是否相等(列表句柄, 另一列表句柄)` | 整数型 | 高级 | `FBroHsListValue_IsEqual` | 比较两个 List 的内容。 |
| 169 | `FBro列表_复制` | `FBro列表_复制(列表句柄)` | 长整数型 | 高级 | `FBroHsListValue_Copy` | 复制 List 并返回独立受管句柄。 |
| 170 | `FBro列表_设置数量` | `FBro列表_设置数量(列表句柄, 数量)` | 整数型 | 高级 | `FBroHsListValue_SetSize` | 设置列表长度。 |
| 171 | `FBro列表_取数量` | `FBro列表_取数量(列表句柄)` | 整数型 | 高级 | `FBroHsListValue_GetSize` | 取得列表长度。 |
| 172 | `FBro列表_清空` | `FBro列表_清空(列表句柄)` | 整数型 | 高级 | `FBroHsListValue_Clear` | 清空列表。 |
| 173 | `FBro列表_删除` | `FBro列表_删除(列表句柄, 索引)` | 整数型 | 高级 | `FBroHsListValue_Remove` | 删除指定索引。 |
| 174 | `FBro列表_取类型` | `FBro列表_取类型(列表句柄, 索引)` | 整数型 | 高级 | `FBroHsListValue_GetType` | 取得指定索引的官方值类型。 |
| 175 | `FBro列表_取逻辑` | `FBro列表_取逻辑(列表句柄, 索引)` | 整数型 | 高级 | `FBroHsListValue_GetBool` | 读取逻辑值。 |
| 176 | `FBro列表_取整数` | `FBro列表_取整数(列表句柄, 索引)` | 整数型 | 高级 | `FBroHsListValue_GetInt` | 读取整数值。 |
| 177 | `FBro列表_取小数` | `FBro列表_取小数(列表句柄, 索引)` | 小数型 | 高级 | `FBroHsListValue_GetDouble` | 读取小数值。 |
| 178 | `FBro列表_取文本` | `FBro列表_取文本(列表句柄, 索引)` | 文本型 | 高级 | `FBroHsListValue_GetString` | 读取 UTF-16 文本值。 |
| 179 | `FBro列表_取值对象` | `FBro列表_取值对象(列表句柄, 索引)` | 长整数型 | 高级 | `FBroHsListValue_GetValue` | 取得受列表管理的 Value 句柄。 |
| 180 | `FBro列表_取二进制` | `FBro列表_取二进制(列表句柄, 索引)` | 长整数型 | 高级 | `FBroHsListValue_GetBinary` | 复制指定项的二进制值到受管缓冲。 |
| 181 | `FBro列表_取字典` | `FBro列表_取字典(列表句柄, 索引)` | 长整数型 | 高级 | `FBroHsListValue_GetDictionary` | 取得受父列表管理的 Dictionary 句柄。 |
| 182 | `FBro列表_取列表` | `FBro列表_取列表(列表句柄, 索引)` | 长整数型 | 高级 | `FBroHsListValue_GetList` | 取得受父列表管理的 List 句柄。 |
| 183 | `FBro列表_设为空` | `FBro列表_设为空(列表句柄, 索引)` | 整数型 | 高级 | `FBroHsListValue_SetNull` | 把指定索引设置为空值。 |
| 184 | `FBro列表_设置逻辑` | `FBro列表_设置逻辑(列表句柄, 索引, 值)` | 整数型 | 高级 | `FBroHsListValue_SetBool` | 写入逻辑值。 |
| 185 | `FBro列表_设置整数` | `FBro列表_设置整数(列表句柄, 索引, 值)` | 整数型 | 高级 | `FBroHsListValue_SetInt` | 写入整数值。 |
| 186 | `FBro列表_设置小数` | `FBro列表_设置小数(列表句柄, 索引, 值)` | 整数型 | 高级 | `FBroHsListValue_SetDouble` | 写入小数值。 |
| 187 | `FBro列表_设置文本` | `FBro列表_设置文本(列表句柄, 索引, 值)` | 整数型 | 高级 | `FBroHsListValue_SetString` | 写入 UTF-16 文本值。 |
| 188 | `FBro列表_设置值对象` | `FBro列表_设置值对象(列表句柄, 索引, 值句柄)` | 整数型 | 高级 | `FBroHsListValue_SetValue` | 把 Value 交由指定索引管理。 |
| 189 | `FBro列表_设置二进制` | `FBro列表_设置二进制(列表句柄, 索引, 缓冲句柄)` | 整数型 | 高级 | `FBroHsListValue_SetBinary` | 从受管缓冲写入指定索引。 |
| 190 | `FBro列表_设置字典` | `FBro列表_设置字典(列表句柄, 索引, 字典句柄)` | 整数型 | 高级 | `FBroHsListValue_SetDictionary` | 把 Dictionary 交由指定索引管理。 |
| 191 | `FBro列表_设置列表` | `FBro列表_设置列表(列表句柄, 索引, 子列表句柄)` | 整数型 | 高级 | `FBroHsListValue_SetList` | 把子 List 交由指定索引管理。 |
| 192 | `FBro流_从文件创建` | `FBro流_从文件创建(路径)` | 长整数型 | 高级 | `FBroStream_CreateForFile` | 从文件创建受管只读 Stream 句柄。 |
| 193 | `FBro流_从缓冲创建` | `FBro流_从缓冲创建(缓冲句柄)` | 长整数型 | 高级 | `FBroStream_CreateForData` | 复制受管缓冲并创建内存 Stream，保证底层数据生命周期。 |
| 194 | `FBro流_读取` | `FBro流_读取(流句柄, 元素大小, 元素数量)` | 长整数型 | 高级 | `FBroStream_Read` | 读取数据并返回新的受管缓冲句柄，单次最多 256 MiB。 |
| 195 | `FBro流_定位` | `FBro流_定位(流句柄, 偏移, 基准)` | 整数型 | 高级 | `FBroStream_Seek` | 按 0=开头、1=当前位置、2=结尾定位 Stream。 |
| 196 | `FBro流_取位置` | `FBro流_取位置(流句柄)` | 长整数型 | 高级 | `FBroStream_Tell` | 取得当前字节位置。 |
| 197 | `FBro流_是否结束` | `FBro流_是否结束(流句柄)` | 整数型 | 高级 | `FBroStream_Eof` | 检查 Stream 是否到达结尾。 |
| 198 | `FBro流_是否可能阻塞` | `FBro流_是否可能阻塞(流句柄)` | 整数型 | 高级 | `FBroStream_MayBlock` | 查询该 Stream 操作是否可能阻塞。 |
| 199 | `FBro图像_异步下载` | `FBro图像_异步下载(控件名, 地址, 作为图标, 最大尺寸, 绕过缓存)` | 长整数型 | 高级 | `FBroHsBrowserHost_DownloadImage` | 通过当前浏览器会话异步下载图像并返回任务 ID。 |
| 200 | `FBro图像_下载` | `FBro图像_下载(控件名, 地址, 作为图标, 最大尺寸, 绕过缓存)` | 长整数型 | 高级 | `LB_FBro_DownloadImageSync` | 同步下载图像并直接返回图像句柄（60 秒超时，失败返回 0）；用完调用 FBro对象_释放。 |
| 201 | `FBro图像_是否为空` | `FBro图像_是否为空(图像句柄)` | 整数型 | 高级 | `FBroHsImage_IsEmpty` | 检查受管 Image 是否为空。 |
| 202 | `FBro图像_取宽度` | `FBro图像_取宽度(图像句柄)` | 整数型 | 高级 | `FBroHsImage_GetWidth` | 取得图像 DIP 宽度。 |
| 203 | `FBro图像_取高度` | `FBro图像_取高度(图像句柄)` | 整数型 | 高级 | `FBroHsImage_GetHeight` | 取得图像 DIP 高度。 |
| 204 | `FBro图像_取表示信息JSON` | `FBro图像_取表示信息JSON(图像句柄, 缩放因子)` | 文本型 | 高级 | `FBroHsImage_GetRepresentationInfo` | 返回实际缩放、像素宽度和像素高度的 UTF-16 JSON。 |
| 205 | `FBro图像_转位图缓冲` | `FBro图像_转位图缓冲(图像句柄, 缩放因子, 颜色类型, 透明类型)` | 长整数型 | 高级 | `FBroHsImage_GetAsBitmap` | 把最接近的位图表示复制到受管缓冲。 |
| 206 | `FBro图像_转JPEG缓冲` | `FBro图像_转JPEG缓冲(图像句柄, 缩放因子, 质量)` | 长整数型 | 高级 | `FBroHsImage_GetAsJPEG` | 把图像编码为 JPEG 受管缓冲。 |
| 207 | `FBro图像_转PNG缓冲` | `FBro图像_转PNG缓冲(图像句柄, 缩放因子, 保留透明)` | 长整数型 | 高级 | `FBroHsImage_GetAsPNG` | 把图像编码为 PNG 受管缓冲。 |
| 208 | `FBro证书_异步取当前` | `FBro证书_异步取当前(控件名)` | 长整数型 | 高级 | `LB_FBro_GetCurrentCertificateAsync` | 从当前可见导航项异步取得 TLS 证书任务。 |
| 209 | `FBro证书_取主体` | `FBro证书_取主体(证书句柄)` | 长整数型 | 高级 | `FBroHsX509Certificate_GetSubject` | 取得受证书管理的主体 Principal 句柄。 |
| 210 | `FBro证书_取颁发者` | `FBro证书_取颁发者(证书句柄)` | 长整数型 | 高级 | `FBroHsX509Certificate_GetIssuer` | 取得受证书管理的颁发者 Principal 句柄。 |
| 211 | `FBro证书_取序列号缓冲` | `FBro证书_取序列号缓冲(证书句柄)` | 长整数型 | 高级 | `FBroHsX509Certificate_GetSerialNumber` | 取得证书序列号受管缓冲。 |
| 212 | `FBro证书_取DER缓冲` | `FBro证书_取DER缓冲(证书句柄)` | 长整数型 | 高级 | `FBroHsX509Certificate_GetDEREncoded` | 取得 DER 编码证书受管缓冲。 |
| 213 | `FBro证书_取PEM缓冲` | `FBro证书_取PEM缓冲(证书句柄)` | 长整数型 | 高级 | `FBroHsX509Certificate_GetPEMEncoded` | 取得 PEM 编码证书受管缓冲。 |
| 214 | `FBro证书_取生效时间` | `FBro证书_取生效时间(证书句柄)` | 长整数型 | 高级 | `FBroHsX509Certificate_GetValidStart` | 取得证书生效 Unix 时间。 |
| 215 | `FBro证书_取失效时间` | `FBro证书_取失效时间(证书句柄)` | 长整数型 | 高级 | `FBroHsX509Certificate_GetValidExpiry` | 取得证书失效 Unix 时间。 |
| 216 | `FBro证书_取颁发链数量` | `FBro证书_取颁发链数量(证书句柄)` | 整数型 | 高级 | `FBroHsX509Certificate_GetIssuerChainSize` | 取得颁发链数量。 |
| 217 | `FBro证书_取DER颁发链项` | `FBro证书_取DER颁发链项(证书句柄, 索引)` | 长整数型 | 高级 | `FBroHsX509Certificate_GetDEREncodedIssuerChain` | 取得指定颁发链项的 DER 受管缓冲。 |
| 218 | `FBro证书_取PEM颁发链项` | `FBro证书_取PEM颁发链项(证书句柄, 索引)` | 长整数型 | 高级 | `FBroHsX509Certificate_GetPEMEncodedIssuerChain` | 取得指定颁发链项的 PEM 受管缓冲。 |
| 219 | `FBro证书主体_取显示名` | `FBro证书主体_取显示名(主体句柄)` | 文本型 | 高级 | `FBroHsX509CertPrincipal_GetDisplayName` | 取得证书主体显示名。 |
| 220 | `FBro证书主体_取通用名` | `FBro证书主体_取通用名(主体句柄)` | 文本型 | 高级 | `FBroHsX509CertPrincipal_GetCommonName` | 取得证书主体通用名。 |
| 221 | `FBro证书主体_取地区名` | `FBro证书主体_取地区名(主体句柄)` | 文本型 | 高级 | `FBroHsX509CertPrincipal_GetLocalityName` | 取得证书主体地区名。 |
| 222 | `FBro证书主体_取省州名` | `FBro证书主体_取省州名(主体句柄)` | 文本型 | 高级 | `FBroHsX509CertPrincipal_GetStateOrProvinceName` | 取得证书主体省或州名。 |
| 223 | `FBro证书主体_取国家名` | `FBro证书主体_取国家名(主体句柄)` | 文本型 | 高级 | `FBroHsX509CertPrincipal_GetCountryName` | 取得证书主体国家名。 |
| 224 | `FBro证书主体_取组织JSON` | `FBro证书主体_取组织JSON(主体句柄)` | 文本型 | 高级 | `FBroHsX509CertPrincipal_GetOrganizationNames` | 取得组织名 UTF-16 JSON 数组。 |
| 225 | `FBro证书主体_取组织单位JSON` | `FBro证书主体_取组织单位JSON(主体句柄)` | 文本型 | 高级 | `FBroHsX509CertPrincipal_GetOrganizationUnitNames` | 取得组织单位名 UTF-16 JSON 数组。 |
| 226 | `FBro拖放数据_是否有图像` | `FBro拖放数据_是否有图像(拖放数据句柄)` | 整数型 | 高级 | `FBroHsDragData_HasImage` | 检查 DragEnter 事件对象是否携带图像。 |
| 227 | `FBro拖放数据_取图像` | `FBro拖放数据_取图像(拖放数据句柄)` | 长整数型 | 高级 | `FBroHsDragData_GetImage` | 从 DragEnter 事件对象取得受管 Image 句柄。 |

### 7. FBro高级网络模块

提供显式启用的代理与认证高级 API，以及基于 Chromium 网络栈的纯协议 HTTP 请求响应读取（下载块事件领取、响应对象/响应头读取）。 模块 ID：`lingbuilder.fbro.network`；本节共 23 条用户接口。

| # | 接口 | 调用签名 | 返回值 | 级别 | 官方别名 | 说明 |
|---:|---|---|---|---|---|---|
| 1 | `FBro网络_设置代理` | `FBro网络_设置代理(控件名, 代理地址)` | 整数型 | 高级 | `LB_FBro_SetProxy` | 设置当前 FBro RequestContext 的代理。 |
| 2 | `FBro网络_设置代理认证` | `FBro网络_设置代理认证(控件名, 代理地址, 用户名, 密码)` | 整数型 | 高级 | `LB_FBro_SetProxyAuthentication` | 设置代理与认证信息。 |
| 3 | `FBro服务器_创建` | `FBro服务器_创建(控件名, 监听地址, 端口, 最大连接数)` | 长整数型 | 高级 | `LB_FBro_ServerCreateAsync` | 在指定浏览器实例上创建内嵌 HTTP/WebSocket 服务器；任务结果包含 server 句柄与 address，服务器事件派发给该浏览器实例。 |
| 4 | `FBro服务器_发送WebSocket文本` | `FBro服务器_发送WebSocket文本(服务器句柄, 连接ID, 文本)` | 整数型 | 高级 | `LB_FBro_ServerSendWebSocketMessage` | 向指定连接发送 WebSocket 文本帧（UTF-8）；自动投递到服务器 IO 线程。 |
| 5 | `FBro服务器_发送WebSocket缓冲` | `FBro服务器_发送WebSocket缓冲(服务器句柄, 连接ID, 缓冲句柄)` | 整数型 | 高级 | `LB_FBro_ServerSendWebSocketBuffer` | 向指定连接发送 WebSocket 二进制帧（受管缓冲）。 |
| 6 | `FBro服务器_取地址` | `FBro服务器_取地址(服务器句柄)` | 文本型 | 高级 | `LB_FBro_ServerGetAddress` | 返回服务器监听地址。 |
| 7 | `FBro服务器_是否存在连接` | `FBro服务器_是否存在连接(服务器句柄, 连接ID)` | 整数型 | 高级 | `LB_FBro_ServerHasConnection` | 判断指定连接是否仍然有效。 |
| 8 | `FBro服务器_关闭` | `FBro服务器_关闭(服务器句柄)` | 整数型 | 高级 | `LB_FBro_ServerShutdown` | 关闭内嵌服务器并释放监听。 |
| 9 | `FBro页面_发送文本` | `FBro页面_发送文本(控件名, 通道名, 文本)` | 整数型 | 高级 | `LB_FBro_SocketServerSendByBrowser` | 按通道名把文本推送给页面内 WebSocket 拦截挂钩脚本（UTF-8 传输）；用于篡改/回发工作流。 |
| 10 | `FBro页面_发送缓冲` | `FBro页面_发送缓冲(控件名, 通道名, 缓冲句柄)` | 整数型 | 高级 | `LB_FBro_SocketServerSendByBrowserBuffer` | 按通道名把受管缓冲字节推送给页面内拦截挂钩脚本。 |
| 11 | `FBro页面_客户端发送文本` | `FBro页面_客户端发送文本(控件名, 通道名, 文本)` | 整数型 | 高级 | `LB_FBro_SocketClientSendByBrowser` | 按通道名把文本经客户端拦截通道推送给页面挂钩脚本。 |
| 12 | `FBro页面_客户端发送缓冲` | `FBro页面_客户端发送缓冲(控件名, 通道名, 缓冲句柄)` | 整数型 | 高级 | `LB_FBro_SocketClientSendByBrowserBuffer` | 按通道名把受管缓冲字节经客户端拦截通道推送给页面挂钩脚本。 |
| 13 | `FBroWS客户端_是否空` | `FBroWS客户端_是否空(WS客户端句柄)` | 整数型 | 高级 | `LB_FBro_WssIsNull` | 判断拦截事件下发的 WebSocket 客户端句柄是否为空。 |
| 14 | `FBroWS客户端_取地址` | `FBroWS客户端_取地址(WS客户端句柄)` | 文本型 | 高级 | `LB_FBro_WssGetAddress` | 读取被拦截 WebSocket 客户端的连接地址。 |
| 15 | `FBroWS客户端_取协议` | `FBroWS客户端_取协议(WS客户端句柄)` | 文本型 | 高级 | `LB_FBro_WssGetProtocol` | 读取被拦截 WebSocket 客户端的子协议。 |
| 16 | `FBroWS客户端_取扩展` | `FBroWS客户端_取扩展(WS客户端句柄)` | 文本型 | 高级 | `LB_FBro_WssGetExtensions` | 读取被拦截 WebSocket 客户端的扩展协商结果。 |
| 17 | `FBroWS客户端_发送文本` | `FBroWS客户端_发送文本(WS客户端句柄, 文本)` | 整数型 | 高级 | `LB_FBro_WssSend` | 通过被拦截的 WebSocket 客户端发送文本帧。 |
| 18 | `FBroWS客户端_发送缓冲` | `FBroWS客户端_发送缓冲(WS客户端句柄, 缓冲句柄)` | 整数型 | 高级 | `LB_FBro_WssSendBuffer` | 通过被拦截的 WebSocket 客户端发送二进制帧（受管缓冲）。 |
| 19 | `FBro异步请求_取响应对象` | `FBro异步请求_取响应对象(URL请求句柄)` | 长整数型 | 高级 | `LB_FBro_UrlRequestGetResponse` | 取得 URL 请求的响应对象句柄；必须在请求完成（FBro异步请求_发起 的任务进入完成）之后调用，请求未完成或无响应返回 0。响应头/状态码用 FBro响应_取状态码、FBro响应_取协议头、FBro响应_取协议头映射JSON 读取，用完 FBro对象_释放。受管句柄判空只能 <> 0，禁止 > 0（按长整数打印恒为负数）。 |
| 20 | `FBro异步请求_取消` | `FBro异步请求_取消(URL请求句柄)` | 整数型 | 高级 | `LB_FBro_UrlRequestCancel` | 取消进行中的 URL 请求（Chromium 网络栈中断）；已完成请求无副作用。取消后下载数据事件停止投递。 |
| 21 | `FBro网络_取下载数据事件` | `FBro网络_取下载数据事件(任务ID)` | 长整数型 | 高级 | `LB_FBro_UrlRequestNextDownloadData` | 领取（或预约）纯协议请求的下一个下载块事件；参数是 FBro异步请求_发起 返回的任务句柄。返回事件任务句柄：任务结果为 {"kind":"downloadData","size":N}，用 FBro网络_取下载块 取回字节（一次性）。事件未到达时任务保持进行中（预约）；请求完成后队列已排空时领取立即得到失败任务（FBro任务_取状态=3），排空循环以「状态 <> 2」收尾即可。 |
| 22 | `FBro网络_取下载块` | `FBro网络_取下载块(任务ID)` | 长整数型 | 高级 | `LB_FBro_TaskTakeUrlRequestBufferResult` | 从 FBro网络_取下载数据事件 返回的事件任务取回受管字节缓冲（一次性，重复提取返回 0）；返回 0 表示任务未成功或缓冲已提取。配合 FBro缓冲_转十六进制 拼接收集、FBro缓冲_保存文件 落盘。块按原始字节交付（Chromium 不自动解压，务必先设 Accept-Encoding: identity）；多块正文先拼接十六进制再一次性解码，禁止逐块转文本（块边界会切开 UTF-8 字符）。 |
| 23 | `FBro网络_实例发起请求` | `FBro网络_实例发起请求(实例句柄, 请求句柄)` | 长整数型 | 高级 | - | 在 FBro_后台创建 返回的实例句柄上异步发起受管 URL 请求（控制台/纯代码无控件场景用；窗口项目带控件的用 FBro异步请求_发起）；返回任务句柄即完成事件，任务结果 JSON 含 urlRequest/status/error/cached，FBro任务_取对象 直取 URL 请求句柄。请求头务必先设 Accept-Encoding: identity；多步流程先声明（不带初始化）后按序赋值。实例句柄无效返回 0。 |

### 8. FBro VIP 指纹模块

提供不泄露授权信息的结构化 VIP 指纹入口。 模块 ID：`lingbuilder.fbro.vip`；本节共 195 条用户接口。

| # | 接口 | 调用签名 | 返回值 | 级别 | 官方别名 | 说明 |
|---:|---|---|---|---|---|---|
| 1 | `FBroVIP_授权状态_是否已配置授权密钥` | `FBroVIP_授权状态_是否已配置授权密钥(控件名, 参数JSON)` | 文本型 | 高级 | `FBroBrowser_IsLicenceKey` | 官方接口：DLLEXPORT BOOL TEXPORTS FBroBrowser_IsLicenceKey()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 2 | `FBroVIP_授权状态_取授权到期时间` | `FBroVIP_授权状态_取授权到期时间(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsBrowser_GetExpirationTime` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsBrowser_GetExpirationTime()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 3 | `FBroVIP_授权状态_取授权功能` | `FBroVIP_授权状态_取授权功能(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsBrowser_GetFunctionStr` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsBrowser_GetFunctionStr()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 4 | `FBroVIP_授权状态_取机器码` | `FBroVIP_授权状态_取机器码(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsBrowser_GetMachineCode` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsBrowser_GetMachineCode()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 5 | `FBroVIP_授权状态_取授权注册时间` | `FBroVIP_授权状态_取授权注册时间(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsBrowser_GetRegistrationTime` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsBrowser_GetRegistrationTime()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 6 | `FBroVIP_授权状态_取授权版本` | `FBroVIP_授权状态_取授权版本(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsBrowser_GetVersionStr` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsBrowser_GetVersionStr()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 7 | `FBroVIP_DOM_禁用` | `FBroVIP_DOM_禁用(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_disable` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_disable(CefRefPtr<CefBrowser> browser)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 8 | `FBroVIP_DOM_丢弃搜索结果` | `FBroVIP_DOM_丢弃搜索结果(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_discardSearchResults` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_discardSearchResults(CefRefPtr<CefBrowser> browser, const CefString& searchId)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 9 | `FBroVIP_DOM_启用` | `FBroVIP_DOM_启用(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_enable` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_enable(CefRefPtr<CefBrowser> browser, const CefString& includeWhitespace)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 10 | `FBroVIP_DOM_聚焦元素` | `FBroVIP_DOM_聚焦元素(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_focusElement` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_focusElement(CefRefPtr<CefBrowser> browser, int nodeId)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 11 | `FBroVIP_DOM_取属性` | `FBroVIP_DOM_取属性(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_getAttributes` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_getAttributes(CefRefPtr<CefBrowser> browser, int nodeId, CefRefPtr<FBroHsGeneralResultCallback> object, HANDLE callback, M_POINTER arg)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 12 | `FBroVIP_DOM_取节点容器` | `FBroVIP_DOM_取节点容器(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_getContainerForNode` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_getContainerForNode(CefRefPtr<CefBrowser> browser, int nodeId, const CefString& containerName, CefRefPtr<FBroHsGeneralResultCallback> object, HANDLE callback, M_POINTER arg)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 13 | `FBroVIP_DOM_取文档` | `FBroVIP_DOM_取文档(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_getDocument` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_getDocument(CefRefPtr<CefBrowser> browser, int depth, BOOL pierce, CefRefPtr<FBroHsGeneralResultCallback> object, HANDLE callback, M_POINTER arg)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 14 | `FBroVIP_DOM_取外部HTML` | `FBroVIP_DOM_取外部HTML(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_getOuterHTML` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_getOuterHTML(CefRefPtr<CefBrowser> browser, int nodeId, CefRefPtr<FBroHsGeneralResultCallback> object, HANDLE callback, M_POINTER arg)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 15 | `FBroVIP_DOM_取搜索结果` | `FBroVIP_DOM_取搜索结果(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_getSearchResults` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_getSearchResults(CefRefPtr<CefBrowser> browser, const CefString& searchId, int fromIndex, int toIndex, CefRefPtr<FBroHsGeneralResultCallback> object, HANDLE callback, M_POINTER arg)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 16 | `FBroVIP_DOM_执行搜索` | `FBroVIP_DOM_执行搜索(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_performSearch` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_performSearch(CefRefPtr<CefBrowser> browser, const CefString& query, BOOL includeUserAgentShadowDOM, CefRefPtr<FBroHsGeneralResultCallback> object, HANDLE callback, M_POINTER arg)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 17 | `FBroVIP_DOM_查询选择器` | `FBroVIP_DOM_查询选择器(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_querySelector` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_querySelector(CefRefPtr<CefBrowser> browser, int nodeId, const CefString& selector, CefRefPtr<FBroHsGeneralResultCallback> object, HANDLE callback, M_POINTER arg)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 18 | `FBroVIP_DOM_查询全部选择器` | `FBroVIP_DOM_查询全部选择器(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_querySelectorAll` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_querySelectorAll(CefRefPtr<CefBrowser> browser, int nodeId, const CefString& selector, CefRefPtr<FBroHsGeneralResultCallback> object, HANDLE callback, M_POINTER arg)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 19 | `FBroVIP_DOM_删除属性` | `FBroVIP_DOM_删除属性(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_removeAttribute` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_removeAttribute(CefRefPtr<CefBrowser> browser, int nodeId, const CefString& name)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 20 | `FBroVIP_DOM_删除节点` | `FBroVIP_DOM_删除节点(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_removeNode` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_removeNode(CefRefPtr<CefBrowser> browser, int nodeId)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 21 | `FBroVIP_DOM_按文本设置属性` | `FBroVIP_DOM_按文本设置属性(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_setAttributesAsText` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_setAttributesAsText(CefRefPtr<CefBrowser> browser, int nodeId, const CefString& text, const CefString& name)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 22 | `FBroVIP_DOM_设置属性值` | `FBroVIP_DOM_设置属性值(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_setAttributeValue` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_setAttributeValue(CefRefPtr<CefBrowser> browser, int nodeId, const CefString& name, const CefString& value)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 23 | `FBroVIP_DOM_设置节点名` | `FBroVIP_DOM_设置节点名(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_setNodeName` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_setNodeName(CefRefPtr<CefBrowser> browser, int nodeId, const CefString& name, CefRefPtr<FBroHsGeneralResultCallback> object, HANDLE callback, M_POINTER arg)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 24 | `FBroVIP_DOM_设置节点值` | `FBroVIP_DOM_设置节点值(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_setNodeValue` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_setNodeValue(CefRefPtr<CefBrowser> browser, int nodeId, const CefString& value)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 25 | `FBroVIP_DOM_设置外部HTML` | `FBroVIP_DOM_设置外部HTML(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsDevToolsDOM_setOuterHTML` | 官方接口：DLLEXPORT void TEXPORTS FBroHsDevToolsDOM_setOuterHTML(CefRefPtr<CefBrowser> browser, int nodeId, const CefString& outerHTML)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 26 | `FBroVIP_授权状态_取在线授权错误` | `FBroVIP_授权状态_取在线授权错误(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsOnlineLicenseControl_GetError` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsOnlineLicenseControl_GetError()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 27 | `FBroVIP_授权状态_取开发者工具授权` | `FBroVIP_授权状态_取开发者工具授权(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsOnlineLicenseControl_GetShowLicenseDevTool` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsOnlineLicenseControl_GetShowLicenseDevTool()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 28 | `FBroVIP_授权状态_取授权结束日期` | `FBroVIP_授权状态_取授权结束日期(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsOnlineLicenseControl_GetShowLicenseEndDate` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsOnlineLicenseControl_GetShowLicenseEndDate()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 29 | `FBroVIP_授权状态_取授权功能范围` | `FBroVIP_授权状态_取授权功能范围(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsOnlineLicenseControl_GetShowLicenseFunction` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsOnlineLicenseControl_GetShowLicenseFunction()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 30 | `FBroVIP_授权状态_取授权开始日期` | `FBroVIP_授权状态_取授权开始日期(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsOnlineLicenseControl_GetShowLicenseStartDate` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsOnlineLicenseControl_GetShowLicenseStartDate()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 31 | `FBroVIP_授权状态_取授权系统版本` | `FBroVIP_授权状态_取授权系统版本(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsOnlineLicenseControl_GetShowLicenseSysVersion` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsOnlineLicenseControl_GetShowLicenseSysVersion()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 32 | `FBroVIP_授权状态_取授权类型` | `FBroVIP_授权状态_取授权类型(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsOnlineLicenseControl_GetShowLicenseType` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsOnlineLicenseControl_GetShowLicenseType()。返回脱敏授权 JSON，由调用方读取对应字段；不会返回或记录授权 Key。 |
| 33 | `FBroVIP_DevTools输入_添加消息观察器` | `FBroVIP_DevTools输入_添加消息观察器(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_AddDevToolsMessageObserver` | 官方接口：DLLEXPORT BOOL TEXPORTS FBroHsVIPControl_AddDevToolsMessageObserver(CefRefPtr<FBroVIPControl> vipcontrol, CefRefPtr<FBroHsDevToolsMessageObserver> event)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 34 | `FBroVIP_资源替换_添加实例资源缓冲替换` | `FBroVIP_资源替换_添加实例资源缓冲替换(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_AddResourceHandlerChangeData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_AddResourceHandlerChangeData(CefRefPtr<FBroVIPControl> vipcontrol, int find_type, const CefString& url, const CefString& mini_type, CefRefPtr<FBroDoubleString> header_map, void* change_data, size_t data_size)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 35 | `FBroVIP_资源替换_添加实例资源文件替换` | `FBroVIP_资源替换_添加实例资源文件替换(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_AddResourceHandlerChangeFile` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_AddResourceHandlerChangeFile(CefRefPtr<FBroVIPControl> vipcontrol, int find_type, const CefString& url, const CefString& mini_type, CefRefPtr<FBroDoubleString> header_map, const CefString& file_path)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 36 | `FBroVIP_响应过滤_添加实例响应替换` | `FBroVIP_响应过滤_添加实例响应替换(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_AddResponseFilterChangeData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_AddResponseFilterChangeData(CefRefPtr<FBroVIPControl> vipcontrol, int find_type, const CefString& url, int change_type, const CefString& key, const CefString& change_data)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 37 | `FBroVIP_DevTools输入_添加标签页` | `FBroVIP_DevTools输入_添加标签页(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_AddTabAt` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_AddTabAt(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& url, int index, BOOL foreground, CefRefPtr<CefDictionaryValue> extrainfo, CefRefPtr<FBroHsBroEvent> hsbroevent, Event_Disable_Control* eventContrl, const CefString& user_flag)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 38 | `FBroVIP_浏览器指纹_设置清空全部数据` | `FBroVIP_浏览器指纹_设置清空全部数据(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_ClearAllData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_ClearAllData(CefRefPtr<FBroVIPControl> vipcontrol)。这是独立的安全指纹命令；参数JSON为路径 clearAllData 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 39 | `FBroVIP_调用统计_清空调用次数` | `FBroVIP_调用统计_清空调用次数(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_ClearFingerCount` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_ClearFingerCount(CefRefPtr<FBroVIPControl> vipcontrol)。复用受控 VIP 调用统计接口。 |
| 40 | `FBroVIP_网络代理_设置清空S5认证` | `FBroVIP_网络代理_设置清空S5认证(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_ClearS5Auth` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_ClearS5Auth(CefRefPtr<FBroVIPControl> vipcontrol)。这是独立的安全指纹命令；参数JSON为路径 clearS5Auth 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 41 | `FBroVIP_DevTools输入_删除消息观察器` | `FBroVIP_DevTools输入_删除消息观察器(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_DeleteDevToolsMessageObserver` | 官方接口：DLLEXPORT BOOL TEXPORTS FBroHsVIPControl_DeleteDevToolsMessageObserver(CefRefPtr<FBroVIPControl> vipcontrol)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 42 | `FBroVIP_资源替换_清空实例资源替换` | `FBroVIP_资源替换_清空实例资源替换(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_DeleteResourceHandlerAllData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_DeleteResourceHandlerAllData(CefRefPtr<FBroVIPControl> vipcontrol)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 43 | `FBroVIP_资源替换_删除实例资源替换` | `FBroVIP_资源替换_删除实例资源替换(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_DeleteResourceHandlerChangeData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_DeleteResourceHandlerChangeData(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& url)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 44 | `FBroVIP_响应过滤_清空实例响应替换` | `FBroVIP_响应过滤_清空实例响应替换(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_DeleteResponseFilterAllData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_DeleteResponseFilterAllData(CefRefPtr<FBroVIPControl> vipcontrol)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 45 | `FBroVIP_响应过滤_删除实例响应替换` | `FBroVIP_响应过滤_删除实例响应替换(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_DeletResponseFiltereChangeData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_DeletResponseFiltereChangeData(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& url)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 46 | `FBroVIP_DevTools输入_发送键盘事件` | `FBroVIP_DevTools输入_发送键盘事件(控件名, 参数JSON)` | 长整数型 | 常用 | `FBroHsVIPControl_DispatchKeyEvent` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_DispatchKeyEvent(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& type, int modifiers, const CefString& text, const CefString& unmodifiedText, const CefString& keyIdentifier, const CefString& code, const CefString& key, int windowsVirtualKeyCode, int nativeVirtualKeyCode, BOOL autoRepeat, BOOL isKeypad, BOOL isSystemKey, int location)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 47 | `FBroVIP_DevTools输入_发送鼠标事件` | `FBroVIP_DevTools输入_发送鼠标事件(控件名, 参数JSON)` | 长整数型 | 常用 | `FBroHsVIPControl_DispatchMouseEvent` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_DispatchMouseEvent(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& type, int x, int y, int modifiers, const CefString& button, int buttons, int clickCount, int deltaX, int deltaY, const CefString& pointerType)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 48 | `FBroVIP_DevTools输入_发送触摸事件` | `FBroVIP_DevTools输入_发送触摸事件(控件名, 参数JSON)` | 长整数型 | 常用 | `FBroHsVIPControl_DispatchTouchEvent` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_DispatchTouchEvent(CefRefPtr<FBroVIPControl> vipcontrol, int type, E_DEV_TOUCHPOINT* touchPoints, int modifiers)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 49 | `FBroVIP_浏览器指纹_设置启用WebSocket客户端钩子` | `FBroVIP_浏览器指纹_设置启用WebSocket客户端钩子(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_EnableWebsocketClientHook` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_EnableWebsocketClientHook(CefRefPtr<FBroVIPControl> vipcontrol)。这是独立的安全指纹命令；参数JSON为路径 enableWebsocketClientHook 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 50 | `FBroVIP_DevTools输入_执行DevTools方法` | `FBroVIP_DevTools输入_执行DevTools方法(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_ExecuteDevToolsMethod` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_ExecuteDevToolsMethod(CefRefPtr<FBroVIPControl> vipcontrol, int message_id, const CefString& method, CefRefPtr<CefDictionaryValue> params)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 51 | `FBroVIP_调用统计_取调用次数` | `FBroVIP_调用统计_取调用次数(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPControl_GetFingerCount` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPControl_GetFingerCount(CefRefPtr<FBroVIPControl> vipcontrol)。复用受控 VIP 调用统计接口。 |
| 52 | `FBroVIP_DevTools输入_取页面上下文ID` | `FBroVIP_DevTools输入_取页面上下文ID(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_PageGetContextID` | 官方接口：DLLEXPORT CefRefPtr<CefListValue> TEXPORTS FBroHsVIPControl_PageGetContextID(CefRefPtr<FBroVIPControl> vipcontrol)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 53 | `FBroVIP_DevTools输入_启用Runtime` | `FBroVIP_DevTools输入_启用Runtime(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_RuntimeEnable` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_RuntimeEnable(CefRefPtr<FBroVIPControl> vipcontrol, BOOL enable)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 54 | `FBroVIP_DevTools输入_执行表达式` | `FBroVIP_DevTools输入_执行表达式(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_RuntimeEvaluate` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_RuntimeEvaluate(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& expression, BOOL includeCommandLineAPI, int contextId, BOOL silent, BOOL userGesture, int timeout, BOOL disableBreaks, BOOL replMode, CefRefPtr<FBroHsGeneralResultCallback> object, HANDLE callback, M_POINTER arg)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 55 | `FBroVIP_DevTools输入_按框架执行表达式` | `FBroVIP_DevTools输入_按框架执行表达式(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_RuntimeEvaluate_FrameID` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_RuntimeEvaluate_FrameID(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& expression, BOOL includeCommandLineAPI, int type, int frameNum, const CefString& frameId, BOOL silent, BOOL userGesture, int timeout, BOOL disableBreaks, BOOL replMode, CefRefPtr<FBroHsGeneralResultCallback> object, HANDLE callback, M_POINTER arg)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 56 | `FBroVIP_DevTools输入_发送DevTools消息` | `FBroVIP_DevTools输入_发送DevTools消息(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPControl_SendDevToolsMessage` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SendDevToolsMessage(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& message)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 57 | `FBroVIP_Canvas字体音频指纹_设置音频固定指纹` | `FBroVIP_Canvas字体音频指纹_设置音频固定指纹(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetAudioFingerPrint_constant` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetAudioFingerPrint_constant(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 fingerprints.audio.constant 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 58 | `FBroVIP_Canvas字体音频指纹_设置音频随机指纹` | `FBroVIP_Canvas字体音频指纹_设置音频随机指纹(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetAudioFingerPrint_random` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPControl_SetAudioFingerPrint_random(CefRefPtr<FBroVIPControl> vipcontrol, int minipoint, int maxpoint, int srand)。这是独立的安全指纹命令；参数JSON为路径 fingerprints.audio 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 59 | `FBroVIP_Canvas字体音频指纹_设置Canvas固定指纹` | `FBroVIP_Canvas字体音频指纹_设置Canvas固定指纹(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetCanvasFingerPrint_constant` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetCanvasFingerPrint_constant(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 fingerprints.canvas.constant 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 60 | `FBroVIP_Canvas字体音频指纹_设置Canvas随机指纹` | `FBroVIP_Canvas字体音频指纹_设置Canvas随机指纹(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetCanvasFingerPrint_random` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPControl_SetCanvasFingerPrint_random(CefRefPtr<FBroVIPControl> vipcontrol, int minipoint, int maxpoint, int srand)。这是独立的安全指纹命令；参数JSON为路径 fingerprints.canvas 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 61 | `FBroVIP_内核反检测_设置CSS内核` | `FBroVIP_内核反检测_设置CSS内核(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetCSSKernel` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetCSSKernel(CefRefPtr<FBroVIPControl> vipcontrol, int kernel)。这是独立的安全指纹命令；参数JSON为路径 cssKernel 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 62 | `FBroVIP_内核反检测_设置禁用ConsoleAssert` | `FBroVIP_内核反检测_设置禁用ConsoleAssert(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleAssert` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleAssert(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleAssert 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 63 | `FBroVIP_内核反检测_设置禁用ConsoleClear` | `FBroVIP_内核反检测_设置禁用ConsoleClear(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleClear` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleClear(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleClear 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 64 | `FBroVIP_内核反检测_设置禁用ConsoleCount` | `FBroVIP_内核反检测_设置禁用ConsoleCount(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleCount` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleCount(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleCount 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 65 | `FBroVIP_内核反检测_设置禁用ConsoleDebug` | `FBroVIP_内核反检测_设置禁用ConsoleDebug(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleDebug` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleDebug(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleDebug 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 66 | `FBroVIP_内核反检测_设置禁用ConsoleDir` | `FBroVIP_内核反检测_设置禁用ConsoleDir(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleDir` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleDir(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleDir 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 67 | `FBroVIP_内核反检测_设置禁用ConsoleError` | `FBroVIP_内核反检测_设置禁用ConsoleError(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleError` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleError(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleError 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 68 | `FBroVIP_内核反检测_设置禁用ConsoleGroup` | `FBroVIP_内核反检测_设置禁用ConsoleGroup(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleGroup` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleGroup(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleGroup 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 69 | `FBroVIP_内核反检测_设置禁用ConsoleInfo` | `FBroVIP_内核反检测_设置禁用ConsoleInfo(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleInfo` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleInfo(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleInfo 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 70 | `FBroVIP_内核反检测_设置禁用ConsoleLog` | `FBroVIP_内核反检测_设置禁用ConsoleLog(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleLog` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleLog(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleLog 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 71 | `FBroVIP_内核反检测_设置禁用ConsoleProfile` | `FBroVIP_内核反检测_设置禁用ConsoleProfile(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleProfile` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleProfile(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleProfile 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 72 | `FBroVIP_内核反检测_设置禁用ConsoleTable` | `FBroVIP_内核反检测_设置禁用ConsoleTable(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleTable` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleTable(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleTable 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 73 | `FBroVIP_内核反检测_设置禁用ConsoleTime` | `FBroVIP_内核反检测_设置禁用ConsoleTime(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleTime` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleTime(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleTime 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 74 | `FBroVIP_内核反检测_设置禁用ConsoleTrace` | `FBroVIP_内核反检测_设置禁用ConsoleTrace(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleTrace` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleTrace(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleTrace 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 75 | `FBroVIP_内核反检测_设置禁用ConsoleWarn` | `FBroVIP_内核反检测_设置禁用ConsoleWarn(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableConsoleWarn` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableConsoleWarn(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableConsoleWarn 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 76 | `FBroVIP_内核反检测_设置禁用调试器` | `FBroVIP_内核反检测_设置禁用调试器(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisableDebugger` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisableDebugger(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 disableDebugger 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 77 | `FBroVIP_内核反检测_设置性能检查范围` | `FBroVIP_内核反检测_设置性能检查范围(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetDisablePerformanceCheck` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetDisablePerformanceCheck(CefRefPtr<FBroVIPControl> vipcontrol, BOOL disable, double min, double max)。这是独立的安全指纹命令；参数JSON为路径 performanceCheck 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 支持 disabled/minimum/maximum；minimum 默认 0.3ms、maximum 默认 1ms，FBro 5.43.62 起 maximum 可与 minimum 相同以启用定值累增，小数精度支持到 0.0001。 |
| 78 | `FBroVIP_内核反检测_设置鼠标模拟触摸事件` | `FBroVIP_内核反检测_设置鼠标模拟触摸事件(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetEmitTouchEventsForMouse` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetEmitTouchEventsForMouse(CefRefPtr<FBroVIPControl> vipcontrol, BOOL enable, int configuration)。这是独立的安全指纹命令；参数JSON为路径 emitTouchEventsForMouse 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 79 | `FBroVIP_设备插件_设置插件指纹` | `FBroVIP_设备插件_设置插件指纹(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetPlugins` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetPlugins(CefRefPtr<FBroVIPControl> vipcontrol, int changetype, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 plugins 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 80 | `FBroVIP_网络代理_设置S5代理认证` | `FBroVIP_网络代理_设置S5代理认证(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetS5Auth` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetS5Auth(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& url, const CefString& username, const CefString& password, BOOL closeMsg)。这是独立的安全指纹命令；参数JSON为路径 s5Auth 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 81 | `FBroVIP_网络代理_设置SSL密码套件` | `FBroVIP_网络代理_设置SSL密码套件(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetSSLCipher` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetSSLCipher(CefRefPtr<FBroVIPControl> vipcontrol, int min_version, int max_version, const CefString& cipher_command)。这是独立的安全指纹命令；参数JSON为路径 sslCipher 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 82 | `FBroVIP_内核反检测_设置触摸事件模拟` | `FBroVIP_内核反检测_设置触摸事件模拟(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetTouchEventEmulationEnabled` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetTouchEventEmulationEnabled(CefRefPtr<FBroVIPControl> vipcontrol, BOOL enabled, int maxTouchPoints)。这是独立的安全指纹命令；参数JSON为路径 touchEmulation 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 83 | `FBroVIP_内核反检测_设置V8内核` | `FBroVIP_内核反检测_设置V8内核(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetV8Kernel` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetV8Kernel(CefRefPtr<FBroVIPControl> vipcontrol, int kernel)。这是独立的安全指纹命令；参数JSON为路径 v8Kernel 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 84 | `FBroVIP_浏览器指纹_设置接受语言` | `FBroVIP_浏览器指纹_设置接受语言(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirAcceptlanguages` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirAcceptlanguages(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 acceptLanguages 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 85 | `FBroVIP_浏览器指纹_设置应用代码名` | `FBroVIP_浏览器指纹_设置应用代码名(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirAppCodeName` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirAppCodeName(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 appCodeName 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 86 | `FBroVIP_浏览器指纹_设置应用名` | `FBroVIP_浏览器指纹_设置应用名(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirAppName` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirAppName(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 appName 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 87 | `FBroVIP_浏览器指纹_设置应用版本` | `FBroVIP_浏览器指纹_设置应用版本(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirAppVersion` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirAppVersion(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 appVersion 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 88 | `FBroVIP_设备插件_设置音频输入设备` | `FBroVIP_设备插件_设置音频输入设备(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirAudioInput` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirAudioInput(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 audioInput 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 89 | `FBroVIP_设备插件_设置音频输出设备` | `FBroVIP_设备插件_设置音频输出设备(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirAudioOutput` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirAudioOutput(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 audioOutput 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 90 | `FBroVIP_电池_设置电池充电状态` | `FBroVIP_电池_设置电池充电状态(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirBatteryManagerCharging` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirBatteryManagerCharging(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 battery.charging 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 91 | `FBroVIP_电池_设置电池充电时间` | `FBroVIP_电池_设置电池充电时间(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirBatteryManagerChargingTime` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirBatteryManagerChargingTime(CefRefPtr<FBroVIPControl> vipcontrol, double indata)。这是独立的安全指纹命令；参数JSON为路径 battery.chargingTime 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 92 | `FBroVIP_电池_设置电池放电时间` | `FBroVIP_电池_设置电池放电时间(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirBatteryManagerDischargingTime` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirBatteryManagerDischargingTime(CefRefPtr<FBroVIPControl> vipcontrol, double indata)。这是独立的安全指纹命令；参数JSON为路径 battery.dischargingTime 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 93 | `FBroVIP_电池_设置电池电量` | `FBroVIP_电池_设置电池电量(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirBatteryManagerLevel` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirBatteryManagerLevel(CefRefPtr<FBroVIPControl> vipcontrol, double indata)。这是独立的安全指纹命令；参数JSON为路径 battery.level 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 94 | `FBroVIP_Canvas字体音频指纹_设置Canvas字体指纹` | `FBroVIP_Canvas字体音频指纹_设置Canvas字体指纹(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirCanvas2DFontFingerprint` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirCanvas2DFontFingerprint(CefRefPtr<FBroVIPControl> vipcontrol, double indata)。这是独立的安全指纹命令；参数JSON为路径 canvas2dFontFingerprint 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 95 | `FBroVIP_浏览器指纹_设置Cookie启用状态` | `FBroVIP_浏览器指纹_设置Cookie启用状态(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirCookieEnabled` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirCookieEnabled(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 cookieEnabled 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 96 | `FBroVIP_Canvas字体音频指纹_设置CSS字体指纹` | `FBroVIP_Canvas字体音频指纹_设置CSS字体指纹(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirCSSFontFingerprint` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirCSSFontFingerprint(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata, int x, int y)。这是独立的安全指纹命令；参数JSON为路径 cssFontFingerprint 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 97 | `FBroVIP_浏览器指纹_设置设备内存` | `FBroVIP_浏览器指纹_设置设备内存(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirDeviceMemory` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirDeviceMemory(CefRefPtr<FBroVIPControl> vipcontrol, int indata)。这是独立的安全指纹命令；参数JSON为路径 deviceMemory 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 98 | `FBroVIP_屏幕视口_设置设备像素比` | `FBroVIP_屏幕视口_设置设备像素比(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirDevicePixelRatio` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirDevicePixelRatio(CefRefPtr<FBroVIPControl> vipcontrol, double indata)。这是独立的安全指纹命令；参数JSON为路径 devicePixelRatio 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 99 | `FBroVIP_GPUWebGL_设置GPU架构` | `FBroVIP_GPUWebGL_设置GPU架构(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirGPUArchitecture` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirGPUArchitecture(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 gpuArchitecture 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 100 | `FBroVIP_GPUWebGL_设置GPU描述` | `FBroVIP_GPUWebGL_设置GPU描述(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirGPUDescription` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirGPUDescription(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 gpuDescription 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 101 | `FBroVIP_GPUWebGL_设置GPU设备` | `FBroVIP_GPUWebGL_设置GPU设备(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirGPUDevice` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirGPUDevice(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 gpuDevice 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 102 | `FBroVIP_GPUWebGL_设置GPU功能列表` | `FBroVIP_GPUWebGL_设置GPU功能列表(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirGPUFeaturesList` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirGPUFeaturesList(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 gpuFeaturesList 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 透传 FBro 5.43.62 的 GPUFeaturesList 文本/JSON 值。 |
| 103 | `FBroVIP_GPUWebGL_设置GPU限制` | `FBroVIP_GPUWebGL_设置GPU限制(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirGPULimits` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirGPULimits(CefRefPtr<FBroVIPControl> vipcontrol, int type, int64_t indata)。这是独立的安全指纹命令；参数JSON为路径 gpuLimits 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 104 | `FBroVIP_GPUWebGL_设置GPU子组最大值` | `FBroVIP_GPUWebGL_设置GPU子组最大值(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirGPUSubgroupMaxSize` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirGPUSubgroupMaxSize(CefRefPtr<FBroVIPControl> vipcontrol, unsigned indata)。这是独立的安全指纹命令；参数JSON为路径 gpuSubgroupMaxSize 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 105 | `FBroVIP_GPUWebGL_设置GPU子组最小值` | `FBroVIP_GPUWebGL_设置GPU子组最小值(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirGPUSubgroupMinSize` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirGPUSubgroupMinSize(CefRefPtr<FBroVIPControl> vipcontrol, unsigned indata)。这是独立的安全指纹命令；参数JSON为路径 gpuSubgroupMinSize 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 106 | `FBroVIP_GPUWebGL_设置GPU厂商` | `FBroVIP_GPUWebGL_设置GPU厂商(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirGPUVendor` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirGPUVendor(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 gpuVendor 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 107 | `FBroVIP_浏览器指纹_设置硬件并发数` | `FBroVIP_浏览器指纹_设置硬件并发数(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirHardwareConcurrency` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirHardwareConcurrency(CefRefPtr<FBroVIPControl> vipcontrol, int indata)。这是独立的安全指纹命令；参数JSON为路径 hardwareConcurrency 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 108 | `FBroVIP_内核反检测_设置可信事件标记` | `FBroVIP_内核反检测_设置可信事件标记(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirisTrusted` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirisTrusted(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 isTrusted 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 109 | `FBroVIP_浏览器指纹_设置Java启用状态` | `FBroVIP_浏览器指纹_设置Java启用状态(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirJavaEnabled` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirJavaEnabled(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 javaEnabled 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 110 | `FBroVIP_内核反检测_设置浏览器内核` | `FBroVIP_内核反检测_设置浏览器内核(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirKernel` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirKernel(CefRefPtr<FBroVIPControl> vipcontrol, int kernel)。这是独立的安全指纹命令；参数JSON为路径 kernel 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 111 | `FBroVIP_浏览器指纹_设置语言列表` | `FBroVIP_浏览器指纹_设置语言列表(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirLanguages` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirLanguages(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 languages 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 112 | `FBroVIP_位置时区_设置地理位置` | `FBroVIP_位置时区_设置地理位置(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirLongitudeAndLatitude` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirLongitudeAndLatitude(CefRefPtr<FBroVIPControl> vipcontrol, double longitude, double latitude, double altitude, double accuracy, double altitude_accuracy, double heading, double speed)。这是独立的安全指纹命令；参数JSON为路径 geolocation 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 113 | `FBroVIP_浏览器指纹_设置在线状态` | `FBroVIP_浏览器指纹_设置在线状态(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirOnLine` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirOnLine(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 online 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 114 | `FBroVIP_屏幕视口_设置屏幕方向` | `FBroVIP_屏幕视口_设置屏幕方向(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirOrientation` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirOrientation(CefRefPtr<FBroVIPControl> vipcontrol, int orientation, int orientation_type)。这是独立的安全指纹命令；参数JSON为路径 orientation 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 115 | `FBroVIP_浏览器指纹_设置平台` | `FBroVIP_浏览器指纹_设置平台(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirPlatform` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirPlatform(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 platform 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 116 | `FBroVIP_浏览器指纹_设置产品名` | `FBroVIP_浏览器指纹_设置产品名(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirProduct` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirProduct(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 product 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 117 | `FBroVIP_浏览器指纹_设置产品子版本` | `FBroVIP_浏览器指纹_设置产品子版本(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirProductSub` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirProductSub(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 productSub 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 118 | `FBroVIP_Canvas字体音频指纹_设置矩形指纹` | `FBroVIP_Canvas字体音频指纹_设置矩形指纹(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirRectFingerprint` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirRectFingerprint(CefRefPtr<FBroVIPControl> vipcontrol, int x, int y, int w, int h)。这是独立的安全指纹命令；参数JSON为路径 rectFingerprint 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 119 | `FBroVIP_屏幕视口_设置可用屏幕高度与宽度` | `FBroVIP_屏幕视口_设置可用屏幕高度与宽度(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirScreenavailHeightAndWidth` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirScreenavailHeightAndWidth(CefRefPtr<FBroVIPControl> vipcontrol, int H, int W)。这是独立的安全指纹命令；参数JSON为该接口对应的完整指纹配置补丁，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 120 | `FBroVIP_屏幕视口_设置屏幕颜色深度` | `FBroVIP_屏幕视口_设置屏幕颜色深度(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirScreencolorDepth` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirScreencolorDepth(CefRefPtr<FBroVIPControl> vipcontrol, int indata)。这是独立的安全指纹命令；参数JSON为路径 screenColorDepth 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 121 | `FBroVIP_屏幕视口_设置屏幕高度与宽度` | `FBroVIP_屏幕视口_设置屏幕高度与宽度(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirScreenHeightAndWidth` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirScreenHeightAndWidth(CefRefPtr<FBroVIPControl> vipcontrol, int H, int W)。这是独立的安全指纹命令；参数JSON为该接口对应的完整指纹配置补丁，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 122 | `FBroVIP_屏幕视口_设置屏幕像素深度` | `FBroVIP_屏幕视口_设置屏幕像素深度(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirScreenpixelDepth` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirScreenpixelDepth(CefRefPtr<FBroVIPControl> vipcontrol, int indata)。这是独立的安全指纹命令；参数JSON为路径 screenPixelDepth 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 123 | `FBroVIP_屏幕视口_设置屏幕坐标` | `FBroVIP_屏幕视口_设置屏幕坐标(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirScreenXAndY` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirScreenXAndY(CefRefPtr<FBroVIPControl> vipcontrol, int X, int Y)。这是独立的安全指纹命令；参数JSON为该接口对应的完整指纹配置补丁，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 124 | `FBroVIP_设备插件_设置语音合成声音` | `FBroVIP_设备插件_设置语音合成声音(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirSpeechSynthesisVoices` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirSpeechSynthesisVoices(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 speechSynthesisVoices 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 125 | `FBroVIP_位置时区_设置时区` | `FBroVIP_位置时区_设置时区(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirTimeZone` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirTimeZone(CefRefPtr<FBroVIPControl> vipcontrol, int timezonehour, int timezonemin, const CefString& timezonename, const CefString& standardtimezonename)。这是独立的安全指纹命令；参数JSON为路径 timeZone 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 126 | `FBroVIP_UserAgentData_设置UserAgentData` | `FBroVIP_UserAgentData_设置UserAgentData(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirUserAgent` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirUserAgent(CefRefPtr<FBroVIPControl> vipcontrol, CefRefPtr<FBroVIPUserAgentData> userAgentData, BOOL onlymain)。这是独立的安全指纹命令；参数JSON为路径 userAgent 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 可选 onlyMain=true 时只覆写主 User-Agent 字段；false 或省略时应用完整 User-Agent Data。 |
| 127 | `FBroVIP_浏览器指纹_设置厂商` | `FBroVIP_浏览器指纹_设置厂商(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirVendor` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirVendor(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 vendor 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 128 | `FBroVIP_浏览器指纹_设置厂商子版本` | `FBroVIP_浏览器指纹_设置厂商子版本(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirVendorSub` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirVendorSub(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 vendorSub 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 129 | `FBroVIP_设备插件_设置视频输入设备` | `FBroVIP_设备插件_设置视频输入设备(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirVideoInput` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirVideoInput(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 videoInput 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 130 | `FBroVIP_屏幕视口_设置视口` | `FBroVIP_屏幕视口_设置视口(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirViewport` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirViewport(CefRefPtr<FBroVIPControl> vipcontrol, int x, int y, int w, int h)。这是独立的安全指纹命令；参数JSON为路径 viewport 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 131 | `FBroVIP_浏览器指纹_设置WebDriver标记` | `FBroVIP_浏览器指纹_设置WebDriver标记(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirWebdriver` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirWebdriver(CefRefPtr<FBroVIPControl> vipcontrol, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 webdriver 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 132 | `FBroVIP_GPUWebGL_设置WebGL渲染器` | `FBroVIP_GPUWebGL_设置WebGL渲染器(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirWebglrenderer` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirWebglrenderer(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 webglRenderer 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 133 | `FBroVIP_GPUWebGL_设置WebGL厂商` | `FBroVIP_GPUWebGL_设置WebGL厂商(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirWebglvendor` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirWebglvendor(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 webglVendor 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 134 | `FBroVIP_网络代理_设置WebRTC地址` | `FBroVIP_网络代理_设置WebRTC地址(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetVirWebrtcIP` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetVirWebrtcIP(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& publicip, const CefString& localip, const CefString& host,BOOL disable)。这是独立的安全指纹命令；参数JSON为路径 webrtc 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 135 | `FBroVIP_内核反检测_设置Web功能内核` | `FBroVIP_内核反检测_设置Web功能内核(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetWebFeatureKernel` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetWebFeatureKernel(CefRefPtr<FBroVIPControl> vipcontrol, int kernel)。这是独立的安全指纹命令；参数JSON为路径 webFeatureKernel 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 136 | `FBroVIP_GPUWebGL_设置WebGL固定指纹` | `FBroVIP_GPUWebGL_设置WebGL固定指纹(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetWebGLFingerPrint_constant` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPControl_SetWebGLFingerPrint_constant(CefRefPtr<FBroVIPControl> vipcontrol, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 fingerprints.webgl.constant 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 137 | `FBroVIP_GPUWebGL_设置WebGL随机指纹` | `FBroVIP_GPUWebGL_设置WebGL随机指纹(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPControl_SetWebGLFingerPrint_random` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPControl_SetWebGLFingerPrint_random(CefRefPtr<FBroVIPControl> vipcontrol, int minipoint, int maxpoint, int srand)。这是独立的安全指纹命令；参数JSON为路径 fingerprints.webgl 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 138 | `FBroVIP_网络代理_设置全局S5代理认证` | `FBroVIP_网络代理_设置全局S5代理认证(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPGlobal_SetS5Auth` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPGlobal_SetS5Auth(const CefString& username, const CefString& password, BOOL closeMsg)。这是独立的安全指纹命令；参数JSON为路径 s5Auth 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 139 | `FBroVIP_浏览器扩展_启用扩展增强` | `FBroVIP_浏览器扩展_启用扩展增强(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPRequestContext_EnableExtensionPlus` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPRequestContext_EnableExtensionPlus()。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 140 | `FBroVIP_浏览器扩展_取扩展名称` | `FBroVIP_浏览器扩展_取扩展名称(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPRequestContext_GetExtensionName` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPRequestContext_GetExtensionName(CefRefPtr<CefRequestContext> requestContext, const CefString& extensionID)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 141 | `FBroVIP_浏览器扩展_取扩展路径` | `FBroVIP_浏览器扩展_取扩展路径(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPRequestContext_GetExtensionPath` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPRequestContext_GetExtensionPath(CefRefPtr<CefRequestContext> requestContext, const CefString& extensionID)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 142 | `FBroVIP_浏览器扩展_取扩展地址` | `FBroVIP_浏览器扩展_取扩展地址(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPRequestContext_GetExtensionURL` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPRequestContext_GetExtensionURL(CefRefPtr<CefRequestContext> requestContext, const CefString& extensionID)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 143 | `FBroVIP_浏览器扩展_安装CRX` | `FBroVIP_浏览器扩展_安装CRX(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPRequestContext_InstallCrx` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPRequestContext_InstallCrx(CefRefPtr<CefRequestContext> requestContext, const CefString& filePath)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 144 | `FBroVIP_浏览器扩展_加载扩展目录` | `FBroVIP_浏览器扩展_加载扩展目录(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPRequestContext_LoadExtension` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPRequestContext_LoadExtension(CefRefPtr<CefRequestContext> requestContext, const CefString& path)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 145 | `FBroVIP_浏览器扩展_卸载扩展` | `FBroVIP_浏览器扩展_卸载扩展(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPRequestContext_UnstallExtension` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPRequestContext_UnstallExtension(CefRefPtr<CefRequestContext> requestContext, const CefString& extensionID)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 146 | `FBroVIP_资源替换_添加缓冲替换` | `FBroVIP_资源替换_添加缓冲替换(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPResourceHandler_AddChangeData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPResourceHandler_AddChangeData(int find_type, const CefString& url, const CefString& mini_type, CefRefPtr<FBroDoubleString> header_map, void* change_data, size_t data_size)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 147 | `FBroVIP_资源替换_添加文件替换` | `FBroVIP_资源替换_添加文件替换(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPResourceHandler_AddChangeFile` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPResourceHandler_AddChangeFile(int find_type, const CefString& url, const CefString& mini_type, CefRefPtr<FBroDoubleString> header_map, const CefString& file_path)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 148 | `FBroVIP_资源替换_清空替换规则` | `FBroVIP_资源替换_清空替换规则(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPResourceHandler_DeleteAllData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPResourceHandler_DeleteAllData()。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 149 | `FBroVIP_资源替换_删除替换规则` | `FBroVIP_资源替换_删除替换规则(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPResourceHandler_DeleteChangeData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPResourceHandler_DeleteChangeData(const CefString& url)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 150 | `FBroVIP_响应过滤_添加缓冲替换` | `FBroVIP_响应过滤_添加缓冲替换(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPResponseFilter_AddChangeData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPResponseFilter_AddChangeData(int find_type, const CefString& url, int change_type, const CefString& key, const CefString& change_data)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 151 | `FBroVIP_响应过滤_清空替换规则` | `FBroVIP_响应过滤_清空替换规则(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPResponseFilter_DeleteAllData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPResponseFilter_DeleteAllData()。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 152 | `FBroVIP_响应过滤_删除替换规则` | `FBroVIP_响应过滤_删除替换规则(控件名, 参数JSON)` | 长整数型 | 高级 | `FBroHsVIPResponseFilter_DeleteChangeData` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPResponseFilter_DeleteChangeData(const CefString& url)。命令名已固定官方动作，调用时只需传参数JSON，不再手工填写分发命令字符串；异步结果使用 FBro任务_* 读取。 |
| 153 | `FBroVIP_UserAgent_取架构` | `FBroVIP_UserAgent_取架构(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetArchitecture` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPUserAgentData_GetArchitecture(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 154 | `FBroVIP_UserAgent_取系统位数` | `FBroVIP_UserAgent_取系统位数(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetBitness` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPUserAgentData_GetBitness(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 155 | `FBroVIP_UserAgent_取品牌列表` | `FBroVIP_UserAgent_取品牌列表(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetBrands` | 官方接口：DLLEXPORT CefRefPtr<FBroDoubleString> TEXPORTS FBroHsVIPUserAgentData_GetBrands(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 156 | `FBroVIP_UserAgent_取设备形态列表` | `FBroVIP_UserAgent_取设备形态列表(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetFormFactors` | 官方接口：DLLEXPORT CefRefPtr<FBroCefStringList> TEXPORTS FBroHsVIPUserAgentData_GetFormFactors(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 157 | `FBroVIP_UserAgent_取完整版本` | `FBroVIP_UserAgent_取完整版本(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetFullVersion` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPUserAgentData_GetFullVersion(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 158 | `FBroVIP_UserAgent_取完整版本列表` | `FBroVIP_UserAgent_取完整版本列表(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetFullVersionList` | 官方接口：DLLEXPORT CefRefPtr<FBroDoubleString> TEXPORTS FBroHsVIPUserAgentData_GetFullVersionList(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 159 | `FBroVIP_UserAgent_取主接受语言` | `FBroVIP_UserAgent_取主接受语言(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetMainAcceptLanguage` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPUserAgentData_GetMainAcceptLanguage(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 160 | `FBroVIP_UserAgent_取主平台` | `FBroVIP_UserAgent_取主平台(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetMainPlatform` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPUserAgentData_GetMainPlatform(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 161 | `FBroVIP_UserAgent_取主UserAgent` | `FBroVIP_UserAgent_取主UserAgent(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetMainUserAgent` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPUserAgentData_GetMainUserAgent(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 162 | `FBroVIP_UserAgent_取移动设备标记` | `FBroVIP_UserAgent_取移动设备标记(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetMobile` | 官方接口：DLLEXPORT BOOL TEXPORTS FBroHsVIPUserAgentData_GetMobile(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 163 | `FBroVIP_UserAgent_取设备型号` | `FBroVIP_UserAgent_取设备型号(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetModel` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPUserAgentData_GetModel(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 164 | `FBroVIP_UserAgent_取平台` | `FBroVIP_UserAgent_取平台(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetPlatform` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPUserAgentData_GetPlatform(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 165 | `FBroVIP_UserAgent_取平台版本` | `FBroVIP_UserAgent_取平台版本(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetPlatformVersion` | 官方接口：DLLEXPORT CefRefPtr<FBroString> TEXPORTS FBroHsVIPUserAgentData_GetPlatformVersion(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 166 | `FBroVIP_UserAgent_取WOW64标记` | `FBroVIP_UserAgent_取WOW64标记(控件名, 参数JSON)` | 文本型 | 高级 | `FBroHsVIPUserAgentData_GetWow64` | 官方接口：DLLEXPORT BOOL TEXPORTS FBroHsVIPUserAgentData_GetWow64(CefRefPtr<FBroVIPUserAgentData> userAgentData)。返回最近一次已应用配置 JSON，可直接读取该 User-Agent Data 字段；不返回 SDK 对象。 |
| 167 | `FBroVIP_UserAgent_设置架构` | `FBroVIP_UserAgent_设置架构(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetArchitecture` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetArchitecture(CefRefPtr<FBroVIPUserAgentData> userAgentData, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.architecture 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 168 | `FBroVIP_UserAgent_设置系统位数` | `FBroVIP_UserAgent_设置系统位数(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetBitness` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetBitness(CefRefPtr<FBroVIPUserAgentData> userAgentData, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.bitness 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 169 | `FBroVIP_UserAgent_设置品牌列表` | `FBroVIP_UserAgent_设置品牌列表(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetBrands` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetBrands(CefRefPtr<FBroVIPUserAgentData> userAgentData, CefRefPtr<FBroDoubleString> indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.brands 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 170 | `FBroVIP_UserAgent_设置设备形态列表` | `FBroVIP_UserAgent_设置设备形态列表(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetFormFactors` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetFormFactors(CefRefPtr<FBroVIPUserAgentData> userAgentData, CefRefPtr<FBroCefStringList> indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.formFactors 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 171 | `FBroVIP_UserAgent_设置完整版本` | `FBroVIP_UserAgent_设置完整版本(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetFullVersion` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetFullVersion(CefRefPtr<FBroVIPUserAgentData> userAgentData, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.fullVersion 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 172 | `FBroVIP_UserAgent_设置完整版本列表` | `FBroVIP_UserAgent_设置完整版本列表(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetFullVersionList` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetFullVersionList(CefRefPtr<FBroVIPUserAgentData> userAgentData, CefRefPtr<FBroDoubleString> indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.fullVersionList 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 173 | `FBroVIP_UserAgent_设置主接受语言` | `FBroVIP_UserAgent_设置主接受语言(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetMainAcceptLanguage` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetMainAcceptLanguage(CefRefPtr<FBroVIPUserAgentData> userAgentData, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.mainAcceptLanguage 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 174 | `FBroVIP_UserAgent_设置主平台` | `FBroVIP_UserAgent_设置主平台(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetMainPlatform` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetMainPlatform(CefRefPtr<FBroVIPUserAgentData> userAgentData, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.mainPlatform 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 175 | `FBroVIP_UserAgent_设置主UserAgent` | `FBroVIP_UserAgent_设置主UserAgent(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetMainUserAgent` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetMainUserAgent(CefRefPtr<FBroVIPUserAgentData> userAgentData, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.mainUserAgent 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 176 | `FBroVIP_UserAgent_设置移动设备标记` | `FBroVIP_UserAgent_设置移动设备标记(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetMobile` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetMobile(CefRefPtr<FBroVIPUserAgentData> userAgentData, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.mobile 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 177 | `FBroVIP_UserAgent_设置设备型号` | `FBroVIP_UserAgent_设置设备型号(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetModel` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetModel(CefRefPtr<FBroVIPUserAgentData> userAgentData, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.model 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 178 | `FBroVIP_UserAgent_设置平台` | `FBroVIP_UserAgent_设置平台(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetPlatform` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetPlatform(CefRefPtr<FBroVIPUserAgentData> userAgentData, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.platform 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 179 | `FBroVIP_UserAgent_设置平台版本` | `FBroVIP_UserAgent_设置平台版本(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetPlatformVersion` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetPlatformVersion(CefRefPtr<FBroVIPUserAgentData> userAgentData, const CefString& indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.platformVersion 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 180 | `FBroVIP_UserAgent_设置WOW64标记` | `FBroVIP_UserAgent_设置WOW64标记(控件名, 参数JSON)` | 整数型 | 高级 | `FBroHsVIPUserAgentData_SetWow64` | 官方接口：DLLEXPORT void TEXPORTS FBroHsVIPUserAgentData_SetWow64(CefRefPtr<FBroVIPUserAgentData> userAgentData, BOOL indata)。这是独立的安全指纹命令；参数JSON为路径 userAgent.wow64 对应的完整 JSON 值，Bridge 仍使用 UTF-16 JSON 和受控 VIP 实例。 |
| 181 | `FBroVIP_应用指纹JSON` | `FBroVIP_应用指纹JSON(控件名, JSON)` | 整数型 | 高级 | `LB_FBro_ApplyFingerprintJson` | 通过 UTF-16 JSON 批量应用完整直接指纹配置，覆盖浏览器、屏幕、GPU（含 GPUFeaturesList）、WebRTC、时区、电池、位置、设备、Canvas/WebGL/Audio 和 User-Agent Data；performanceCheck 支持 minimum/maximum 默认 0.3/1、max==min 定值累增与 0.0001 精度，userAgent.onlyMain 可只覆写主 UA；不会暴露 Key。 |
| 182 | `FBroVIP_取已应用配置JSON` | `FBroVIP_取已应用配置JSON(控件名)` | 文本型 | 高级 | `LB_FBro_GetAppliedFingerprintJson` | 取得最近一次成功应用的规范化指纹配置与 User-Agent Data JSON。 |
| 183 | `FBroVIP_取授权信息JSON` | `FBroVIP_取授权信息JSON()` | 文本型 | 高级 | `LB_FBro_GetVipLicenseInfoJson` | 读取脱敏的 VIP 授权状态、版本、授权范围和有效期；不返回 Key。 |
| 184 | `FBroVIP_取调用次数` | `FBroVIP_取调用次数(控件名)` | 文本型 | 高级 | `LB_FBro_GetFingerprintCallCount` | 查询 VIP 指纹调用次数。 |
| 185 | `FBroVIP_清空调用次数` | `FBroVIP_清空调用次数(控件名)` | 整数型 | 高级 | `LB_FBro_ClearFingerprintCallCount` | 清空 VIP 指纹调用次数。 |
| 186 | `FBroVIP_DOM异步命令` | `FBroVIP_DOM异步命令(控件名, 命令, 参数JSON)` | 长整数型 | 高级 | `LB_FBro_VipDomCommandAsync` | DOM 批量高级分发入口；单项 DOM 命令已经在 DOM 分类中分别公开。 |
| 187 | `FBroVIP_扩展异步命令` | `FBroVIP_扩展异步命令(控件名, 命令, 参数JSON)` | 长整数型 | 高级 | `LB_FBro_VipExtensionCommandAsync` | 扩展批量高级分发入口；文件路径必须位于生成程序目录内。 |
| 188 | `FBroVIP_资源规则异步命令` | `FBroVIP_资源规则异步命令(控件名, 命令, 参数JSON)` | 长整数型 | 高级 | `LB_FBro_VipResourceCommandAsync` | 资源与响应规则批量高级分发入口；二进制数据只接受 FBro 受管缓冲句柄。 |
| 189 | `FBroVIP_开发者工具异步命令` | `FBroVIP_开发者工具异步命令(控件名, 命令, 参数JSON)` | 长整数型 | 高级 | `LB_FBro_VipDevToolsCommandAsync` | DevTools、Runtime 与输入批量高级分发入口；单项命令已经分别公开。 |
| 190 | `FBroVIP_设置启动代理` | `FBroVIP_设置启动代理(地址, 用户名, 密码)` | 整数型 | 高级 | `LB_FBro_SetVipStartupProxy` | 配置 VIP 启动代理；必须在首个 FBro 运行时初始化前调用，凭据只保存在 Bridge 内存中。 |
| 191 | `FBroVIP_实例设置新窗口转标签页` | `FBroVIP_实例设置新窗口转标签页(实例句柄, 开关)` | 整数型 | 常用 | `LB_FBro_SetPopupToTab` | 开启后（开关传 1，传 0 关闭），该实例内的新窗口（target=_blank、window.open）在 Chrome 原生UI 实例中自动转为本窗口新标签页（等价官方 C# OnBeforePopup+AddTabAt 示例），不再走"当前页加载"兜底；FBro_实例打开原生UI 弹出的窗口继承来源实例的开关，也可以直接把开关设置在弹窗句柄上。仅进程内实例有效；VIP 控制器不可用时自动回落当前页加载。 |
| 192 | `FBroVIP_实例应用指纹JSON` | `FBroVIP_实例应用指纹JSON(实例句柄, JSON)` | 整数型 | 常用 | - | 对 FBro_后台创建 / FBro_实例打开原生UI 返回的后台实例或弹窗句柄批量应用完整直接指纹配置，JSON 契约与 FBroVIP_应用指纹JSON 完全一致；指纹设置按浏览器生效，弹窗与来源实例共用缓存目录但是两个浏览器，需要各自应用一次。实例句柄无效返回 -1，浏览器尚未就绪返回 -1（可延迟重试），VIP 授权校验失败返回 -5、VIP 控制器不可用返回 -4。 |
| 193 | `FBroVIP_实例发送键盘事件` | `FBroVIP_实例发送键盘事件(实例句柄, 参数JSON)` | 长整数型 | 常用 | - | 对 FBro_后台创建 / FBro_实例打开原生UI 返回的后台实例或弹窗句柄发送 VIP 键盘按键事件（FBroHsVIPControl_DispatchKeyEvent，不依赖设计器控件）；参数JSON 支持 type/modifiers/text/unmodifiedText/keyIdentifier/code/key/windowsVirtualKeyCode/nativeVirtualKeyCode/autoRepeat/isKeypad/isSystemKey/location，异步结果用 FBro任务_* 读取。 |
| 194 | `FBroVIP_实例发送鼠标事件` | `FBroVIP_实例发送鼠标事件(实例句柄, 参数JSON)` | 长整数型 | 常用 | - | 对 FBro_后台创建 / FBro_实例打开原生UI 返回的后台实例或弹窗句柄发送 VIP 鼠标事件（FBroHsVIPControl_DispatchMouseEvent，支持鼠标移动/点击/单击/滚轮，不依赖设计器控件）；参数JSON 支持 type/x/y/modifiers/button/buttons/clickCount/deltaX/deltaY/pointerType，异步结果用 FBro任务_* 读取。 |
| 195 | `FBroVIP_实例发送触摸事件` | `FBroVIP_实例发送触摸事件(实例句柄, 参数JSON)` | 长整数型 | 常用 | - | 对 FBro_后台创建 / FBro_实例打开原生UI 返回的后台实例或弹窗句柄发送 VIP 触摸事件（FBroHsVIPControl_DispatchTouchEvent，不依赖设计器控件）；参数JSON 支持 type/modifiers/touchPoints（含 x/y/radiusX/radiusY/rotationAngle/force/id），异步结果用 FBro任务_* 读取。 |

## 运行、授权与兼容边界

- FBro 固定使用 CEF 135 x64、MSVC 和 Windows；模块 target 为 `windows-msvc-x64`。
- FBro VIP 能力需要用户自己的有效授权。密钥由 IDE 凭据中心加密保存，只向受控运行进程临时注入；不要把密钥写入源码、模块包、日志或 AI 上下文。
- `processMode` 支持 `in-process`、`independent-embedded`、`independent-window`。两种独立模式实行一浏览器一 Host 进程，通过随机回环 WebSocket 和一次性 Token 控制，并为每个实例分配独立 profile、CEF 根缓存、日志目录与 CDP 端口。new_emoji 后端非阻塞启动 Host，在真实 `Created` 事件后按 Tabs 当前索引同步 HWND 显隐。
- FBro 进程内模式与 CEF3 的 CEF 150 ABI 不兼容；全部 FBro 控件独立时允许共存，CEF 135 和 FBro Bridge 只复制到 `fbro-host/`。
- 独立模式当前覆盖核心导航、JS、缩放、静音、代理、指纹、显隐、尺寸、截图、关闭和进程管理；高级 Frame、Cookie、对象、任务和 VIP 单项 API 尚未全部远程化。
- 应用工程只包含 `LingBuilderFbroBridge.h` 并链接 Bridge 导入库；不得跨 DLL 传递或释放 STL、`CefRefPtr`、FBro 对象或裸指针。

## 相关来源

- 事件目录：`electron/src/services/modules/fbroEventCatalog.ts`、`electron/src/services/modules/fbroApiCoverage.generated.json`
- 模块清单：`electron/src/services/modules/builtinModules.ts`、`electron/src/services/modules/fbroModules.ts`、`electron/src/services/modules/fbroVipApiCatalog.ts`
- 原生 Bridge：`electron/native/fbro-bridge/`

类方法事件槽位：174；唯一事件签名：158；公开事件：102；Bridge 托管：63；内部事件：8；不适用：1；模块数：8；用户接口数：716。

