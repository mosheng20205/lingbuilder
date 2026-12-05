// LingBuilder interception 模块桥层：中文导出命令（构建链按 runtimeName 找导出）。
// 签名约定与模块生态一致（aoahid 同形）：
//   wideString 参数 = const std::wstring&，wideString 返回 = std::wstring，
//   整数/句柄 = long long，逻辑 = bool。
// 句柄 = LBI_Open() 返回的 InterceptionContext 指针按整数透传；0 表示无效。
#include "../include/interception_bridge.h"
#include "../include/interception_core.h"
#include <string>
#include <cstdint>

// ---------------------------------------------------------------------------
// 管理族
// ---------------------------------------------------------------------------
bool 拦截驱动_已安装() {
    return LBI_DriverDeviceOpenable() != 0;
}

bool 拦截驱动_待重启生效() {
    return LBI_DriverRegisteredPendingReboot() != 0;
}

bool 拦截驱动_运行时就绪() {
    return LBI_RuntimeReady() != 0;
}

bool 拦截驱动_安装引导() {
    return LBI_InstallGuideAuto() != 0;
}

bool 拦截驱动_卸载引导() {
    return LBI_UninstallGuideAuto() != 0;
}

long long 拦截驱动_打开() {
    return (long long)(intptr_t)LBI_Open();
}

bool 拦截驱动_关闭(long long 句柄) {
    return LBI_Close((void*)(intptr_t)句柄) != 0;
}

std::wstring 拦截驱动_取错误() {
    wchar_t buf[512] = L"";
    LBI_GetLastErrorW(buf, 512);
    return std::wstring(buf);
}

// ---------------------------------------------------------------------------
// 键盘族
// ---------------------------------------------------------------------------
bool 硬件键盘_注入按下(long long 句柄, const std::wstring& 键名) {
    return LBI_KeyDownUp((void*)(intptr_t)句柄, 键名.c_str(), 1) != 0;
}

bool 硬件键盘_注入弹起(long long 句柄, const std::wstring& 键名) {
    return LBI_KeyDownUp((void*)(intptr_t)句柄, 键名.c_str(), 0) != 0;
}

bool 硬件键盘_注入单击(long long 句柄, const std::wstring& 键名, long long 按住毫秒) {
    return LBI_KeyTap((void*)(intptr_t)句柄, 键名.c_str(), (int)按住毫秒) != 0;
}

bool 硬件键盘_注入组合(long long 句柄, const std::wstring& 组合文本, long long 每步毫秒) {
    return LBI_KeyCombo((void*)(intptr_t)句柄, 组合文本.c_str(), (int)每步毫秒) != 0;
}

bool 硬件键盘_注入文本(long long 句柄, const std::wstring& 文本, long long 每键毫秒) {
    return LBI_KeyText((void*)(intptr_t)句柄, 文本.c_str(), (int)每键毫秒) != 0;
}

bool 硬件键盘_注入粘贴文本(long long 句柄, const std::wstring& 文本) {
    return LBI_PasteText((void*)(intptr_t)句柄, 文本.c_str()) != 0;
}

bool 硬件键盘_注入扫描码(long long 句柄, long long 扫描码, long long 是否扩展键, long long 是否弹起) {
    return LBI_KeyScan((void*)(intptr_t)句柄, (unsigned short)扫描码, (int)是否扩展键, (int)是否弹起) != 0;
}

long long 硬件键盘_取扫描码(const std::wstring& 键名) {
    return LBI_ScanFromName(键名.c_str(), nullptr, nullptr);
}

// ---------------------------------------------------------------------------
// 鼠标族
// ---------------------------------------------------------------------------
bool 硬件鼠标_注入移动到(long long 句柄, long long 横坐标, long long 纵坐标, long long 是否虚拟桌面) {
    return LBI_MouseMoveTo((void*)(intptr_t)句柄, (int)横坐标, (int)纵坐标, (int)是否虚拟桌面) != 0;
}

bool 硬件鼠标_注入相对移动(long long 句柄, long long 横向增量, long long 纵向增量) {
    return LBI_MouseMoveBy((void*)(intptr_t)句柄, (int)横向增量, (int)纵向增量) != 0;
}

static bool clickAt(long long 句柄, int button, long long x, long long y, long long moveFirst) {
    return LBI_MouseClickAt((void*)(intptr_t)句柄, button, (int)x, (int)y, (int)moveFirst) != 0;
}

bool 硬件鼠标_注入左键单击(long long 句柄, long long 横坐标, long long 纵坐标, long long 是否先移动) {
    return clickAt(句柄, 1, 横坐标, 纵坐标, 是否先移动);
}

bool 硬件鼠标_注入右键单击(long long 句柄, long long 横坐标, long long 纵坐标, long long 是否先移动) {
    return clickAt(句柄, 2, 横坐标, 纵坐标, 是否先移动);
}

bool 硬件鼠标_注入中键单击(long long 句柄, long long 横坐标, long long 纵坐标, long long 是否先移动) {
    return clickAt(句柄, 3, 横坐标, 纵坐标, 是否先移动);
}

bool 硬件鼠标_注入左键按下(long long 句柄) {
    return LBI_MouseButton((void*)(intptr_t)句柄, 1, 1) != 0;
}

bool 硬件鼠标_注入左键弹起(long long 句柄) {
    return LBI_MouseButton((void*)(intptr_t)句柄, 1, 0) != 0;
}

bool 硬件鼠标_注入按钮(long long 句柄, long long 按钮编号, long long 是否按下) {
    return LBI_MouseButton((void*)(intptr_t)句柄, (int)按钮编号, (int)是否按下) != 0;
}

bool 硬件鼠标_注入滚轮(long long 句柄, long long 增量) {
    return LBI_MouseWheel((void*)(intptr_t)句柄, (int)增量) != 0;
}

bool 硬件鼠标_注入横向滚轮(long long 句柄, long long 增量) {
    return LBI_MouseHWheel((void*)(intptr_t)句柄, (int)增量) != 0;
}

// ---------------------------------------------------------------------------
// 拦截/改写族（二期）
// ---------------------------------------------------------------------------
bool 拦截_启动过滤(long long 句柄, long long 拦截键盘, long long 拦截鼠标) {
    unsigned short km = 拦截键盘 ? 0xFFFFu : 0u;  // INTERCEPTION_FILTER_KEY_ALL
    unsigned short mm = 拦截鼠标 ? 0xFFFFu : 0u;  // INTERCEPTION_FILTER_MOUSE_ALL
    return LBI_CaptureStart((void*)(intptr_t)句柄, km, mm) != 0;
}

bool 拦截_启动过滤掩码(long long 句柄, long long 键盘掩码, long long 鼠标掩码) {
    return LBI_CaptureStart((void*)(intptr_t)句柄, (int)键盘掩码, (int)鼠标掩码) != 0;
}

bool 拦截_停止过滤(long long 句柄) {
    return LBI_CaptureStop((void*)(intptr_t)句柄) != 0;
}

long long 拦截_取事件(long long 句柄, long long 超时毫秒) {
    return LBI_CaptureTake((void*)(intptr_t)句柄, (int)超时毫秒);
}

std::wstring 拦截_事件信息(long long 事件) {
    wchar_t buf[256] = L"";
    LBI_CaptureEventInfo(事件, buf, 256);
    return std::wstring(buf);
}

std::wstring 拦截_事件类型(long long 事件) {
    wchar_t buf[32] = L"";
    LBI_CaptureEventType(事件, buf, 32);
    return std::wstring(buf);
}

bool 拦截_转发事件(long long 事件) {
    return LBI_CaptureForward(事件) != 0;
}

bool 拦截_丢弃事件(long long 事件) {
    return LBI_CaptureDrop(事件) != 0;
}

long long 拦截_积压数量(long long 句柄) {
    return LBI_CapturePending((void*)(intptr_t)句柄);
}
