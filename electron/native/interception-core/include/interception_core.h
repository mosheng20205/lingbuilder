// LingBuilder interception-core | Windows 10+ | C/C++ (MSVC)
// Build: build.cmd (x64) / build32.cmd (Win32)
// Run:   tests\selftest.exe
// Deps:  interception.dll（官方包运行时下载，非分发物；全部 LoadLibrary 动态绑定）
//
// 驱动级键鼠注入 shim。对外提供扁平 C API 给 .lcpp DLL 命令绑定：
// 中文键名→扫描码、像素→归一化坐标、context 句柄表、官网原包引导安装。
// Interception 二进制一律不随包分发（许可证红线），运行时从官方 release 下载。
#ifndef INTERCEPTION_CORE_H_
#define INTERCEPTION_CORE_H_

#include <windows.h>

#ifdef __cplusplus
extern "C" {
#endif

// 模块源码随用户工程内联编译（aoahid/二维码同形态），不需要 DLL 导出面；
// LBI_* 仅为内部实现分层命名（selftest/smoke 直接 include 源文件使用）。
#define LBI_API

// ---- 错误通道 -------------------------------------------------------------
// 取最后一条中文错误消息，返回写入字符数（不含结尾 0）；buf 为空时返回所需长度。
LBI_API int LBI_GetLastErrorW(wchar_t* buf, int bufChars);

// ---- 环境状态 -------------------------------------------------------------
// interception.dll 可定位可加载 = 1。
LBI_API int LBI_RuntimeReady(void);
// 驱动已生效（\\.\interception00 可打开）= 1。
LBI_API int LBI_DriverDeviceOpenable(void);
// 驱动已注册（键/鼠标类 UpperFilters 含 interception 服务名）但设备不可打开（待重启）= 1。
LBI_API int LBI_DriverRegisteredPendingReboot(void);

// ---- 生命周期 -------------------------------------------------------------
// 创建 Interception context。成功返回句柄，失败返回 NULL。
LBI_API void* LBI_Open(void);
// 关闭 context。h 无效返回 0。
LBI_API int LBI_Close(void* h);

// ---- 键盘 -----------------------------------------------------------------
// 键名→扫描码。outCode 返回 set-1 扫描码，outE0 返回是否扩展键，outShift 返回是否需 Shift。
// 成功返回扫描码，失败返回 0（键名不识别）。
LBI_API int LBI_ScanFromName(const wchar_t* name, int* outE0, int* outShift);
// 单键按下(down!=0)/弹起(down==0)。成功返回 1。
LBI_API int LBI_KeyDownUp(void* h, const wchar_t* name, int down);
// 单键单击（按下→holdMs 毫秒→弹起）。
LBI_API int LBI_KeyTap(void* h, const wchar_t* name, int holdMs);
// 组合键 "ctrl+shift+s"：全部按下→stepMs 毫秒→逆序弹起。
LBI_API int LBI_KeyCombo(void* h, const wchar_t* combo, int stepMs);
// ASCII 文本注入（US 布局，大小写/符号自动 Shift）。含非 ASCII 时失败，
// 中文文本请用 LBI_PasteText。
LBI_API int LBI_KeyText(void* h, const wchar_t* text, int perKeyMs);
// 剪贴板粘贴文本：写系统剪贴板 + 注入 Ctrl+V。支持中文。
LBI_API int LBI_PasteText(void* h, const wchar_t* text);
// 原始扫描码注入（高级）。e0=扩展键标志，up!=0 弹起。
LBI_API int LBI_KeyScan(void* h, unsigned short code, int e0, int up);

// ---- 鼠标 -----------------------------------------------------------------
// 绝对移动到屏幕像素坐标。virtualDesktop!=0 时按虚拟桌面换算并跨多显示器。
LBI_API int LBI_MouseMoveTo(void* h, int x, int y, int virtualDesktop);
// 相对移动（RIT 相对坐标）。
LBI_API int LBI_MouseMoveBy(void* h, int dx, int dy);
// 注入按钮状态。button1to5：1=左 2=右 3=中 4/5=侧键。down!=0 按下。
LBI_API int LBI_MouseButton(void* h, int button1to5, int down);
// 移动（可选）+单击。x=y=-1 表示不移动。button1to5 同上。
LBI_API int LBI_MouseClickAt(void* h, int button1to5, int x, int y, int moveFirst);
// 垂直滚轮，增量正=向上（120 为一格）。
LBI_API int LBI_MouseWheel(void* h, int delta);
// 横向滚轮，增量正=向右。
LBI_API int LBI_MouseHWheel(void* h, int delta);

// ---- 拦截/改写（过滤泵 + 轮询消费） -----------------------------------------
// 二阶段：在注入能力之上增加「拦截真实硬件输入并决定透传/吞掉」。
// 线程模型：启动过滤时创建后台泵线程（interception_wait_with_timeout + receive），
// 事件进内部线程安全队列；.lcpp 主线程经 LBI_CaptureTake 轮询消费。
// 语义红线：事件被泵从驱动管道取出后，不回注即为「吞掉」；未显式转发/丢弃的事件
// 在下一次 Take 时自动转发（默认透传，防误吞输入）。队列溢出同样自动透传。
// keyboardMask/mouseMask 传 0 表示不拦截该族；全量掩码 0xFFFF。
LBI_API int LBI_CaptureStart(void* h, int keyboardMask, int mouseMask);
LBI_API int LBI_CaptureStop(void* h);
// 取一个事件，返回事件句柄（0=超时）；timeoutMs<=0 不等待。
LBI_API long long LBI_CaptureTake(void* h, int timeoutMs);
// 事件信息单行文本：键盘|设备=1|码=0x1C|按下  或  鼠标|设备=11|左键按下|X=0|Y=0[|滚轮增量=120]
LBI_API int LBI_CaptureEventInfo(long long ev, wchar_t* buf, int bufChars);
// 事件族名：键盘 / 鼠标。
LBI_API int LBI_CaptureEventType(long long ev, wchar_t* buf, int bufChars);
// 原样回注到来源设备（透传）；调用后事件失效。
LBI_API int LBI_CaptureForward(long long ev);
// 丢弃事件（吞掉）；调用后事件失效。
LBI_API int LBI_CaptureDrop(long long ev);
// 当前队列积压数。
LBI_API int LBI_CapturePending(void* h);

// ---- 驱动引导安装（官方原包，不分发） ---------------------------------------
// 完整流程：下载官方 Interception.zip（GitHub release 直链）→ SHA256 校验 →
// tar 解包 → UAC 提权运行 install-interception /install → 弹重启提示。
// hwndParent 可传 0。
LBI_API int LBI_InstallGuide(HWND hwndParent);
// UAC 提权运行 install-interception /uninstall，弹重启提示。
LBI_API int LBI_UninstallGuide(HWND hwndParent);
// 无父窗包装（.lcpp 侧绑定用，模块桥直调）。
LBI_API int LBI_InstallGuideAuto(void);
LBI_API int LBI_UninstallGuideAuto(void);

#ifdef __cplusplus
}
#endif

#endif // INTERCEPTION_CORE_H_
