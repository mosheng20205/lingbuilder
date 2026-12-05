// LingBuilder interception-core 实现。
// interception.dll 全部动态绑定；驱动未装/运行时缺失一律走中文错误通道，不崩溃。
#include "interception_core.h"
#include "interception.h"

#include <string>
#include <vector>
#include <algorithm>
#include <cctype>
#include <cstdio>
#include <cwchar>

#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")
#pragma comment(lib, "advapi32.lib")

// ---------------------------------------------------------------------------
// 中文错误通道（线程局部）
// ---------------------------------------------------------------------------
static __declspec(thread) wchar_t t_err[512] = L"";

static void setErrF(const wchar_t* fmt, ...) {
    va_list args;
    va_start(args, fmt);
    // 注意参数槽位：第二参是缓冲区大小，第三参才是 _TRUNCATE。
    _vsnwprintf_s(t_err, _countof(t_err), _TRUNCATE, fmt, args);
    va_end(args);
}

// 跨翻译单元共用（install_guide.cpp 写引导流程错误）。
void setErrShared(const wchar_t* fmt, ...) {
    va_list args;
    va_start(args, fmt);
    _vsnwprintf_s(t_err, _countof(t_err), _TRUNCATE, fmt, args);
    va_end(args);
}

extern "C" LBI_API int LBI_GetLastErrorW(wchar_t* buf, int bufChars) {
    int need = (int)wcslen(t_err) + 1;
    if (!buf || bufChars <= 0) return need;
    wcsncpy_s(buf, (size_t)bufChars, t_err, _TRUNCATE);
    return (int)wcslen(buf);
}

// ---------------------------------------------------------------------------
// interception.dll 动态绑定
// ---------------------------------------------------------------------------
static HMODULE g_runtime = nullptr;
static bool g_runtimeTried = false;

typedef InterceptionContext (*fn_create_context)(void);
typedef void (*fn_destroy_context)(InterceptionContext);
typedef int (*fn_send)(InterceptionContext, InterceptionDevice, const InterceptionStroke*, unsigned int);

static fn_create_context p_create_context = nullptr;
static fn_destroy_context p_destroy_context = nullptr;
static fn_send p_send = nullptr;

// 拦截族（二阶段）
typedef InterceptionDevice (*fn_wait_timeout)(InterceptionContext, unsigned long);
typedef int (*fn_receive)(InterceptionContext, InterceptionDevice, InterceptionStroke*, unsigned int);
typedef void (*fn_set_filter)(InterceptionContext, InterceptionPredicate, InterceptionFilter);
typedef int (*fn_is_keyboard)(InterceptionDevice);
typedef int (*fn_is_mouse)(InterceptionDevice);
typedef int (*fn_is_invalid)(InterceptionDevice);
static fn_wait_timeout p_wait_timeout = nullptr;
static fn_receive p_receive = nullptr;
static fn_set_filter p_set_filter = nullptr;
static fn_is_keyboard p_is_keyboard = nullptr;
static fn_is_mouse p_is_mouse = nullptr;
static fn_is_invalid p_is_invalid = nullptr;

static void setErrRuntimeMissing() {
    setErrF(
        L"interception.dll 运行时未就绪。请先执行 拦截驱动_安装引导() 完成官方运行时安装，"
        L"或把官方包中的 interception.dll 放到 %%LOCALAPPDATA%%\\LingBuilder\\interception\\ 目录。");
}

static bool ensureRuntime() {
    if (g_runtime) return true;
    if (g_runtimeTried) { setErrRuntimeMissing(); return false; }
    g_runtimeTried = true;

    // 定位顺序：1) %LOCALAPPDATA%\LingBuilder\interception\interception.dll
    //           2) 本 DLL 同目录（旁加载）3) 系统 PATH（LoadLibraryW 默认搜索）
    wchar_t path[MAX_PATH];
    std::vector<std::wstring> candidates;

    if (GetEnvironmentVariableW(L"LOCALAPPDATA", path, MAX_PATH)) {
        candidates.push_back(std::wstring(path) + L"\\LingBuilder\\interception\\interception.dll");
    }
    {
        HMODULE self = nullptr;
        GetModuleHandleExW(
            GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
            (LPCWSTR)&ensureRuntime, &self);
        if (self && GetModuleFileNameW(self, path, MAX_PATH)) {
            std::wstring dir(path);
            size_t slash = dir.find_last_of(L"\\/");
            if (slash != std::wstring::npos) {
                candidates.push_back(dir.substr(0, slash + 1) + L"interception.dll");
            }
        }
    }
    for (const auto& c : candidates) {
        HMODULE m = LoadLibraryW(c.c_str());
        if (m) { g_runtime = m; break; }
    }
    if (!g_runtime) {
        g_runtime = LoadLibraryW(L"interception.dll");  // 系统 PATH
    }
    if (!g_runtime) { setErrRuntimeMissing(); return false; }

    p_create_context = (fn_create_context)(void*)GetProcAddress(g_runtime, "interception_create_context");
    p_destroy_context = (fn_destroy_context)(void*)GetProcAddress(g_runtime, "interception_destroy_context");
    p_send = (fn_send)(void*)GetProcAddress(g_runtime, "interception_send");
    p_wait_timeout = (fn_wait_timeout)(void*)GetProcAddress(g_runtime, "interception_wait_with_timeout");
    p_receive = (fn_receive)(void*)GetProcAddress(g_runtime, "interception_receive");
    p_set_filter = (fn_set_filter)(void*)GetProcAddress(g_runtime, "interception_set_filter");
    p_is_keyboard = (fn_is_keyboard)(void*)GetProcAddress(g_runtime, "interception_is_keyboard");
    p_is_mouse = (fn_is_mouse)(void*)GetProcAddress(g_runtime, "interception_is_mouse");
    p_is_invalid = (fn_is_invalid)(void*)GetProcAddress(g_runtime, "interception_is_invalid");
    if (!p_create_context || !p_destroy_context || !p_send) {
        FreeLibrary(g_runtime);
        g_runtime = nullptr;
        setErrF(L"interception.dll 已找到但导出函数不完整，官方运行时包可能已损坏，请重新执行 拦截驱动_安装引导()。");
        return false;
    }
    return true;
}

extern "C" LBI_API int LBI_RuntimeReady(void) {
    if (g_runtime) return 1;
    g_runtimeTried = false;  // 允许安装完成后重新探测
    return ensureRuntime() ? 1 : 0;
}

// ---------------------------------------------------------------------------
// 驱动安装状态检测
// ---------------------------------------------------------------------------
static const wchar_t* kKeyboardClassGuid = L"{4D36E96B-E325-11CE-BFC1-08002BE10318}";
static const wchar_t* kMouseClassGuid = L"{4D36E967-E325-11CE-BFC1-08002BE10318}";
// interception 两个过滤驱动注册到键/鼠标类 UpperFilters 的服务名（安装器写入）。
static const wchar_t* kInterceptionFilterNames[2] = { L"keyboard", L"mouse" };

static bool classUpperFiltersContain(const wchar_t* classGuid, const wchar_t* service) {
    std::wstring path = L"SYSTEM\\CurrentControlSet\\Control\\Class\\";
    path += classGuid;
    HKEY key = nullptr;
    if (RegOpenKeyExW(HKEY_LOCAL_MACHINE, path.c_str(), 0, KEY_READ, &key) != ERROR_SUCCESS) return false;
    wchar_t buf[512] = L"";
    DWORD size = sizeof(buf) - sizeof(wchar_t);
    DWORD type = 0;
    bool ok = false;
    if (RegQueryValueExW(key, L"UpperFilters", nullptr, &type, (LPBYTE)buf, &size) == ERROR_SUCCESS &&
        (type == REG_MULTI_SZ || type == REG_SZ)) {
        // REG_MULTI_SZ 逐串比对
        wchar_t* p = buf;
        wchar_t* end = buf + size / sizeof(wchar_t);
        while (p < end && *p) {
            if (_wcsicmp(p, service) == 0) { ok = true; break; }
            p += wcslen(p) + 1;
        }
    }
    RegCloseKey(key);
    return ok;
}

static bool classUpperFiltersContainAny(const wchar_t* classGuid) {
    for (const wchar_t* n : kInterceptionFilterNames) {
        if (classUpperFiltersContain(classGuid, n)) return true;
    }
    return false;
}

static HANDLE openDriverDevice() {
    // 官方 interception.c 同款设备名：\\.\interception00（小写 + 十进制两位，从 00 起），
    // 权限同官方只用 GENERIC_READ（驱动设备 DACL 不给写权限）。
    return CreateFileW(
        L"\\\\.\\interception00",
        GENERIC_READ, 0, nullptr, OPEN_EXISTING, 0, nullptr);
}

extern "C" LBI_API int LBI_DriverDeviceOpenable(void) {
    HANDLE h = openDriverDevice();
    if (h == INVALID_HANDLE_VALUE) return 0;
    CloseHandle(h);
    return 1;
}

extern "C" LBI_API int LBI_DriverRegisteredPendingReboot(void) {
    if (LBI_DriverDeviceOpenable()) return 0;  // 已生效，不算待重启
    bool registered = classUpperFiltersContainAny(kKeyboardClassGuid) ||
                      classUpperFiltersContainAny(kMouseClassGuid);
    return registered ? 1 : 0;
}

// ---------------------------------------------------------------------------
// 生命周期
// ---------------------------------------------------------------------------
extern "C" LBI_API void* LBI_Open(void) {
    if (!ensureRuntime()) return nullptr;
    HANDLE probe = openDriverDevice();
    if (probe == INVALID_HANDLE_VALUE) {
        DWORD e = GetLastError();
        if (LBI_DriverRegisteredPendingReboot()) {
            setErrF(L"Interception 驱动已安装但尚未生效，必须重启 Windows 后再执行 拦截驱动_打开()。");
        } else if (e == ERROR_ACCESS_DENIED) {
            setErrF(L"打开 Interception 驱动设备被拒绝（错误 5）。请以管理员身份运行程序后重试。");
        } else {
            setErrF(L"Interception 驱动未安装（错误 %lu）。请先执行 拦截驱动_安装引导()，"
                    L"安装完成后必须重启 Windows 才会生效。",
                    (unsigned long)e);
        }
        return nullptr;
    }
    CloseHandle(probe);
    InterceptionContext ctx = p_create_context();
    if (!ctx) {
        setErrF(L"Interception context 创建失败：驱动设备可打开但 interception.dll 初始化返回空，请检查驱动安装完整性。");
        return nullptr;
    }
    return (void*)ctx;
}

extern "C" LBI_API int LBI_Close(void* h) {
    if (!h) { setErrF(L"拦截驱动_关闭 失败：句柄为空或已关闭。"); return 0; }
    if (!ensureRuntime()) return 0;
    p_destroy_context((InterceptionContext)h);
    return 1;
}

// ---------------------------------------------------------------------------
// 键名→扫描码表（set-1 扫描码，US 布局）
// ---------------------------------------------------------------------------
struct KeyDef {
    const wchar_t* name;
    unsigned short code;
    bool e0;
    bool shift;
};

static const KeyDef g_keys[] = {
    // 控制/编辑
    {L"回车", 0x1C, false, false}, {L"换行", 0x1C, false, false}, {L"Enter", 0x1C, false, false},
    {L"退格", 0x0E, false, false}, {L"Backspace", 0x0E, false, false},
    {L"Tab", 0x0F, false, false}, {L"制表", 0x0F, false, false},
    {L"空格", 0x39, false, false}, {L"Space", 0x39, false, false},
    {L"ESC", 0x01, false, false}, {L"Esc", 0x01, false, false},
    {L"大写锁定", 0x3A, false, false}, {L"大写锁", 0x3A, false, false}, {L"CapsLock", 0x3A, false, false},
    {L"删除", 0x53, true, false}, {L"Del", 0x53, true, false}, {L"Delete", 0x53, true, false},
    {L"插入", 0x52, true, false}, {L"Ins", 0x52, true, false}, {L"Insert", 0x52, true, false},
    {L"Home", 0x47, true, false}, {L"End", 0x4F, true, false},
    {L"上页", 0x49, true, false}, {L"PageUp", 0x49, true, false},
    {L"下页", 0x51, true, false}, {L"PageDown", 0x51, true, false}, {L"PgDn", 0x51, true, false},
    {L"上", 0x48, true, false}, {L"↑", 0x48, true, false}, {L"Up", 0x48, true, false},
    {L"下", 0x50, true, false}, {L"↓", 0x50, true, false}, {L"Down", 0x50, true, false},
    {L"左", 0x4B, true, false}, {L"←", 0x4B, true, false}, {L"Left", 0x4B, true, false},
    {L"右", 0x4D, true, false}, {L"→", 0x4D, true, false}, {L"Right", 0x4D, true, false},
    {L"暂停", 0x45, false, false}, {L"Pause", 0x45, false, false},
    {L"滚动锁定", 0x46, false, false}, {L"滚动锁", 0x46, false, false}, {L"ScrollLock", 0x46, false, false},
    {L"菜单", 0x5D, true, false}, {L"Apps", 0x5D, true, false}, {L"Menu", 0x5D, true, false},
    // 修饰键
    {L"Shift", 0x2A, false, false}, {L"左Shift", 0x2A, false, false}, {L"LShift", 0x2A, false, false},
    {L"右Shift", 0x36, false, false}, {L"RShift", 0x36, false, false},
    {L"Ctrl", 0x1D, false, false}, {L"左Ctrl", 0x1D, false, false}, {L"LCtrl", 0x1D, false, false},
    {L"右Ctrl", 0x1D, true, false}, {L"RCtrl", 0x1D, true, false},
    {L"Alt", 0x38, false, false}, {L"左Alt", 0x38, false, false}, {L"LAlt", 0x38, false, false},
    {L"右Alt", 0x38, true, false}, {L"RAlt", 0x38, true, false}, {L"AltGr", 0x38, true, false},
    {L"Win", 0x5B, true, false}, {L"左Win", 0x5B, true, false}, {L"LWin", 0x5B, true, false},
    {L"右Win", 0x5C, true, false}, {L"RWin", 0x5C, true, false},
    // 功能键 F1~F24
    {L"F1", 0x3B, false, false}, {L"F2", 0x3C, false, false}, {L"F3", 0x3D, false, false},
    {L"F4", 0x3E, false, false}, {L"F5", 0x3F, false, false}, {L"F6", 0x40, false, false},
    {L"F7", 0x41, false, false}, {L"F8", 0x42, false, false}, {L"F9", 0x43, false, false},
    {L"F10", 0x44, false, false}, {L"F11", 0x57, false, false}, {L"F12", 0x58, false, false},
    {L"F13", 0x64, false, false}, {L"F14", 0x65, false, false}, {L"F15", 0x66, false, false},
    {L"F16", 0x67, false, false}, {L"F17", 0x68, false, false}, {L"F18", 0x69, false, false},
    {L"F19", 0x6A, false, false}, {L"F20", 0x6B, false, false}, {L"F21", 0x6C, false, false},
    {L"F22", 0x6D, false, false}, {L"F23", 0x6E, false, false}, {L"F24", 0x6F, false, false},
    // 小键盘
    {L"数字锁定", 0x45, false, false}, {L"NumLock", 0x45, false, false},
    {L"小键盘0", 0x52, false, false}, {L"小键盘1", 0x4F, false, false}, {L"小键盘2", 0x50, false, false},
    {L"小键盘3", 0x51, false, false}, {L"小键盘4", 0x4B, false, false}, {L"小键盘5", 0x4C, false, false},
    {L"小键盘6", 0x4D, false, false}, {L"小键盘7", 0x47, false, false}, {L"小键盘8", 0x48, false, false},
    {L"小键盘9", 0x49, false, false},
    {L"小键盘加", 0x4E, false, false}, {L"小键盘减", 0x4A, false, false},
    {L"小键盘乘", 0x37, false, false}, {L"小键盘除", 0x35, true, false},
    {L"小键盘回车", 0x1C, true, false}, {L"小键盘点", 0x53, false, false},
    // 主键盘符号（不按 Shift）
    {L"减号", 0x0C, false, false}, {L"-", 0x0C, false, false},
    {L"等号", 0x0D, false, false}, {L"=", 0x0D, false, false},
    {L"左中括号", 0x1A, false, false}, {L"[", 0x1A, false, false},
    {L"右中括号", 0x1B, false, false}, {L"]", 0x1B, false, false},
    {L"反斜杠", 0x2B, false, false}, {L"\\", 0x2B, false, false},
    {L"分号", 0x27, false, false}, {L";", 0x27, false, false},
    {L"单引号", 0x28, false, false}, {L"'", 0x28, false, false},
    {L"反引号", 0x29, false, false}, {L"`", 0x29, false, false},
    {L"逗号", 0x33, false, false}, {L",", 0x33, false, false},
    {L"句号", 0x34, false, false}, {L".", 0x34, false, false},
    {L"斜杠", 0x35, false, false}, {L"/", 0x35, false, false},
    // 主键盘符号（Shift 变体）——组合键里表示字面 + 请用「加号」
    {L"加号", 0x0D, false, true}, {L"!", 0x02, false, true}, {L"@", 0x03, false, true},
    {L"#", 0x04, false, true}, {L"$", 0x05, false, true}, {L"%", 0x06, false, true},
    {L"^", 0x07, false, true}, {L"&", 0x08, false, true}, {L"*", 0x09, false, true},
    {L"(", 0x0A, false, true}, {L")", 0x0B, false, true},
    {L"_", 0x0C, false, true}, {L"+", 0x0D, false, true},
    {L"{", 0x1A, false, true}, {L"}", 0x1B, false, true}, {L"|", 0x2B, false, true},
    {L":", 0x27, false, true}, {L"\"", 0x28, false, true}, {L"~", 0x29, false, true},
    {L"<", 0x33, false, true}, {L">", 0x34, false, true}, {L"?", 0x35, false, true},
};

// QWERTY 字母扫描码表（字母 set-1 码不连续，必须显式映射）。
static unsigned short letterScanCode(wchar_t lower) {
    switch (lower) {
        case L'q': return 0x10; case L'w': return 0x11; case L'e': return 0x12;
        case L'r': return 0x13; case L't': return 0x14; case L'y': return 0x15;
        case L'u': return 0x16; case L'i': return 0x17; case L'o': return 0x18;
        case L'p': return 0x19; case L'a': return 0x1E; case L's': return 0x1F;
        case L'd': return 0x20; case L'f': return 0x21; case L'g': return 0x22;
        case L'h': return 0x23; case L'j': return 0x24; case L'k': return 0x25;
        case L'l': return 0x26; case L'z': return 0x2C; case L'x': return 0x2D;
        case L'c': return 0x2E; case L'v': return 0x2F; case L'b': return 0x30;
        case L'n': return 0x31; case L'm': return 0x32;
    }
    return 0;
}

static const KeyDef* findKey(const wchar_t* name) {
    for (const KeyDef& k : g_keys) {
        if (_wcsicmp(name, k.name) == 0) return &k;
    }
    // 字母 A~Z
    if (name[0] && !name[1] && iswalpha(name[0])) {
        static KeyDef letter;
        unsigned short code = letterScanCode(towlower(name[0]));
        if (!code) return nullptr;
        letter = KeyDef{name, code, false, iswupper(name[0]) != 0};
        return &letter;
    }
    // 数字 0~9
    if (name[0] && !name[1] && name[0] >= L'0' && name[0] <= L'9') {
        static KeyDef digit;
        unsigned short code = (name[0] == L'0') ? 0x0B : (unsigned short)(0x02 + (name[0] - L'1'));
        digit = KeyDef{name, code, false, false};
        return &digit;
    }
    return nullptr;
}

extern "C" LBI_API int LBI_ScanFromName(const wchar_t* name, int* outE0, int* outShift) {
    if (!name || !name[0]) { setErrF(L"键名为空。"); return 0; }
    const KeyDef* k = findKey(name);
    if (!k) { setErrF(L"不识别的键名「%s」。可用键名见模块文档键名表。", name); return 0; }
    if (outE0) *outE0 = k->e0 ? 1 : 0;
    if (outShift) *outShift = k->shift ? 1 : 0;
    return k->code;
}

// ---------------------------------------------------------------------------
// 发送底层
// ---------------------------------------------------------------------------
static bool ctxOk(void* h) {
    if (!h) { setErrF(L"句柄无效：请先执行 拦截驱动_打开() 获取驱动句柄。"); return false; }
    if (!ensureRuntime()) return false;
    return true;
}

static bool sendKey(void* h, unsigned short code, bool e0, bool down) {
    InterceptionKeyStroke s;
    s.code = code;
    s.state = (unsigned short)(down ? INTERCEPTION_KEY_DOWN : INTERCEPTION_KEY_UP);
    if (e0) s.state |= INTERCEPTION_KEY_E0;
    s.information = 0;
    if (p_send((InterceptionContext)h, INTERCEPTION_KEYBOARD(0), (const InterceptionStroke*)&s, 1) != 1) {
        setErrF(L"键盘注入发送失败：驱动设备写入被拒，驱动可能已失效，请重启系统或重新安装驱动。");
        return false;
    }
    return true;
}

static bool tapKey(void* h, unsigned short code, bool e0, bool needShift, int holdMs) {
    if (needShift && !sendKey(h, 0x2A, false, true)) return false;
    if (!sendKey(h, code, e0, true)) { if (needShift) sendKey(h, 0x2A, false, false); return false; }
    if (holdMs > 0) Sleep((unsigned)holdMs);
    if (!sendKey(h, code, e0, false)) return false;
    if (needShift && !sendKey(h, 0x2A, false, false)) return false;
    return true;
}

extern "C" LBI_API int LBI_KeyDownUp(void* h, const wchar_t* name, int down) {
    if (!ctxOk(h)) return 0;
    int e0 = 0, shift = 0;
    int code = LBI_ScanFromName(name, &e0, &shift);
    if (!code) return 0;
    // 带 Shift 变体的键（如 "!"）按下/弹起时自动携带左 Shift，保证真实按下状态一致。
    if (shift) sendKey(h, 0x2A, false, down != 0);
    return sendKey(h, (unsigned short)code, e0 != 0, down != 0) ? 1 : 0;
}

extern "C" LBI_API int LBI_KeyTap(void* h, const wchar_t* name, int holdMs) {
    if (!ctxOk(h)) return 0;
    int e0 = 0, shift = 0;
    int code = LBI_ScanFromName(name, &e0, &shift);
    if (!code) return 0;
    return tapKey(h, (unsigned short)code, e0 != 0, shift != 0, holdMs) ? 1 : 0;
}

// 组合键解析：'+' 分隔（字面加号用「加号」），去首尾空白，至少两键。
static bool parseComboParts(const wchar_t* combo, std::vector<std::wstring>& parts) {
    parts.clear();
    const wchar_t* p = combo;
    while (*p) {
        const wchar_t* q = wcschr(p, L'+');
        std::wstring part;
        if (q) { part.assign(p, q); p = q + 1; } else { part.assign(p); p += wcslen(p); }
        size_t b = part.find_first_not_of(L" \t");
        if (b == std::wstring::npos) { setErrF(L"组合键「%s」里存在空键名。", combo); return false; }
        size_t e = part.find_last_not_of(L" \t");
        parts.push_back(part.substr(b, e - b + 1));
        if (!q) break;
    }
    if (parts.size() < 2) {
        setErrF(L"组合键至少要两个键（如 \"ctrl+s\"）；单键请用 硬件键盘_注入单击。");
        return false;
    }
    return true;
}

// 组合键：'+' 分隔（字面加号用「加号」），全按下→延时→逆序弹起。
extern "C" LBI_API int LBI_KeyCombo(void* h, const wchar_t* combo, int stepMs) {
    if (!ctxOk(h)) return 0;
    if (!combo || !combo[0]) { setErrF(L"组合键文本为空，示例：硬件键盘_注入组合(句柄, \"ctrl+shift+s\", 30)。"); return 0; }
    std::vector<std::wstring> parts;
    if (!parseComboParts(combo, parts)) return 0;
    struct Resolved { unsigned short code; bool e0; bool shift; };
    std::vector<Resolved> seq;
    for (const auto& part : parts) {
        int e0 = 0, shift = 0;
        int code = LBI_ScanFromName(part.c_str(), &e0, &shift);
        if (!code) return 0;
        Resolved r{(unsigned short)code, e0 != 0, shift != 0};
        // 含 Shift 变体的键（如 "!"）在组合里自动补左 Shift。
        if (r.shift) seq.push_back(Resolved{0x2A, false, false});
        seq.push_back(r);
    }
    for (const Resolved& r : seq) if (!sendKey(h, r.code, r.e0, true)) return false;
    Sleep((unsigned)(stepMs > 0 ? stepMs : 0));
    for (size_t i = seq.size(); i-- > 0;) if (!sendKey(h, seq[i].code, seq[i].e0, false)) return false;
    return 1;
}

// ASCII 文本注入；非 ASCII 走粘贴通道。
// ASCII 文本 → 按键序列（纯函数，selftest 可测）。
// 红线：必须按值复制 KeyDef——findKey 的字母/数字分支返回 static 变量指针，
// 批量收集时不复制会让全序列指向最后赋值的键（VM 真机 hello world 全打成 D 实锤 2026-12-03）。
static bool collectKeyTextSeq(const wchar_t* text, std::vector<KeyDef>& seq) {
    for (const wchar_t* p = text; *p; ++p) {
        wchar_t c = *p;
        if (c == L'\r') continue;
        if (c == L'\n') {
            seq.push_back(KeyDef{L"回车", 0x1C, false, false});
            continue;
        }
        if (c == L'\t') {
            seq.push_back(KeyDef{L"Tab", 0x0F, false, false});
            continue;
        }
        if (c == L' ') {
            // 空格单字符不在键名表里（表里是「空格」/「Space」全名），必须单独处理，
            // 否则会被误判为不可打印控制字符（VM 真机 TEXT_FAILED 实锤 2026-12-03）。
            seq.push_back(KeyDef{L"空格", 0x39, false, false});
            continue;
        }
        if (c > 0x7F) {
            setErrF(L"注入文本第 %d 个字符不是 ASCII（中文等请改用 硬件键盘_注入粘贴文本）。", (int)(p - text) + 1);
            return false;
        }
        wchar_t one[2] = {c, 0};
        const KeyDef* k = findKey(one);
        if (!k) {
            // 控制字符 0x01~0x1F 除 \r\n\t 外不可注入
            setErrF(L"注入文本第 %d 个字符是不可打印的控制字符。", (int)(p - text) + 1);
            return false;
        }
        seq.push_back(*k);  // 按值复制！
    }
    return true;
}

extern "C" LBI_API int LBI_KeyText(void* h, const wchar_t* text, int perKeyMs) {
    if (!ctxOk(h)) return 0;
    if (!text) { setErrF(L"注入文本为空。"); return 0; }
    std::vector<KeyDef> seq;
    if (!collectKeyTextSeq(text, seq)) return 0;
    for (const KeyDef& k : seq) {
        if (!tapKey(h, k.code, k.e0, k.shift, perKeyMs)) return 0;
    }
    return 1;
}

// 剪贴板粘贴：写剪贴板 + Ctrl+V。支持中文。
extern "C" LBI_API int LBI_PasteText(void* h, const wchar_t* text) {
    if (!ctxOk(h)) return 0;
    if (!text) { setErrF(L"粘贴文本为空。"); return 0; }
    size_t bytes = (wcslen(text) + 1) * sizeof(wchar_t);
    HGLOBAL mem = GlobalAlloc(GMEM_MOVEABLE, bytes);
    if (!mem) { setErrF(L"粘贴文本失败：剪贴板内存分配失败。"); return 0; }
    void* p = GlobalLock(mem);
    if (!p) { GlobalFree(mem); setErrF(L"粘贴文本失败：剪贴板内存锁定失败。"); return 0; }
    memcpy(p, text, bytes);
    GlobalUnlock(mem);

    bool clipboardOk = false;
    for (int attempt = 0; attempt < 5 && !clipboardOk; ++attempt) {
        if (OpenClipboard(nullptr)) {
            if (EmptyClipboard() && SetClipboardData(CF_UNICODETEXT, mem)) {
                clipboardOk = true;  // 所有权转移给系统，不再 GlobalFree
            } else {
                CloseClipboard();
                Sleep(60);
                continue;
            }
            CloseClipboard();
        } else {
            Sleep(60);
        }
    }
    if (!clipboardOk) {
        GlobalFree(mem);
        setErrF(L"粘贴文本失败：剪贴板被其它进程占用，写入重试 5 次均未成功。");
        return 0;
    }
    // 注入 Ctrl+V：ctrl down → v tap → ctrl up
    if (!sendKey(h, 0x1D, false, true)) return 0;
    bool ok = tapKey(h, 0x2F, false, false, 20);  // V=0x2F
    if (!sendKey(h, 0x1D, false, false)) ok = 0;
    return ok ? 1 : 0;
}

extern "C" LBI_API int LBI_KeyScan(void* h, unsigned short code, int e0, int up) {
    if (!ctxOk(h)) return 0;
    return sendKey(h, code, e0 != 0, up == 0) ? 1 : 0;
}

// ---------------------------------------------------------------------------
// 鼠标
// ---------------------------------------------------------------------------
static bool sendMouse(void* h, unsigned short state, unsigned short flags, short rolling, int x, int y) {
    InterceptionMouseStroke s;
    s.state = state;
    s.flags = flags;
    s.rolling = rolling;
    s.x = x;
    s.y = y;
    s.information = 0;
    if (p_send((InterceptionContext)h, INTERCEPTION_MOUSE(0), (const InterceptionStroke*)&s, 1) != 1) {
        setErrF(L"鼠标注入发送失败：驱动设备写入被拒，驱动可能已失效，请重启系统或重新安装驱动。");
        return false;
    }
    return true;
}

static unsigned short buttonDownState(int b) {
    switch (b) {
        case 1: return INTERCEPTION_MOUSE_LEFT_BUTTON_DOWN;
        case 2: return INTERCEPTION_MOUSE_RIGHT_BUTTON_DOWN;
        case 3: return INTERCEPTION_MOUSE_MIDDLE_BUTTON_DOWN;
        case 4: return INTERCEPTION_MOUSE_BUTTON_4_DOWN;
        case 5: return INTERCEPTION_MOUSE_BUTTON_5_DOWN;
    }
    return 0;
}

static unsigned short buttonUpState(int b) {
    switch (b) {
        case 1: return INTERCEPTION_MOUSE_LEFT_BUTTON_UP;
        case 2: return INTERCEPTION_MOUSE_RIGHT_BUTTON_UP;
        case 3: return INTERCEPTION_MOUSE_MIDDLE_BUTTON_UP;
        case 4: return INTERCEPTION_MOUSE_BUTTON_4_UP;
        case 5: return INTERCEPTION_MOUSE_BUTTON_5_UP;
    }
    return 0;
}

// 像素→归一化换算（可测纯函数）。满量程式：0→0、W-1→65535（MOUSEEVENTF_ABSOLUTE
// 文档语义，与 Interception 官方样例同形）。像素级精度待 VM 真机对拍校准。
static void absPixelToNorm(int px, int py, int w, int hh, int* nx, int* ny) {
    if (px < 0) px = 0;
    if (py < 0) py = 0;
    if (px > w - 1) px = w - 1;
    if (py > hh - 1) py = hh - 1;
    if (w > 1) *nx = (int)(((long long)px * 65535 + ((w - 1) / 2)) / (w - 1));
    else *nx = 0;
    if (hh > 1) *ny = (int)(((long long)py * 65535 + ((hh - 1) / 2)) / (hh - 1));
    else *ny = 0;
}

extern "C" LBI_API int LBI_MouseMoveTo(void* h, int x, int y, int virtualDesktop) {
    if (!ctxOk(h)) return 0;
    int ox = 0, oy = 0, w = 0, hh = 0;
    if (virtualDesktop) {
        ox = GetSystemMetrics(SM_XVIRTUALSCREEN);
        oy = GetSystemMetrics(SM_YVIRTUALSCREEN);
        w = GetSystemMetrics(SM_CXVIRTUALSCREEN);
        hh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
    } else {
        w = GetSystemMetrics(SM_CXSCREEN);
        hh = GetSystemMetrics(SM_CYSCREEN);
    }
    if (w <= 0 || hh <= 0) { setErrF(L"读取屏幕尺寸失败，无法换算归一化坐标。"); return 0; }
    int nx = 0, ny = 0;
    absPixelToNorm(x - ox, y - oy, w, hh, &nx, &ny);
    unsigned short flags = INTERCEPTION_MOUSE_MOVE_ABSOLUTE;
    if (virtualDesktop) flags |= INTERCEPTION_MOUSE_VIRTUAL_DESKTOP;
    return sendMouse(h, 0, flags, 0, nx, ny) ? 1 : 0;
}

extern "C" LBI_API int LBI_MouseMoveBy(void* h, int dx, int dy) {
    if (!ctxOk(h)) return 0;
    return sendMouse(h, 0, INTERCEPTION_MOUSE_MOVE_RELATIVE, 0, dx, dy) ? 1 : 0;
}

extern "C" LBI_API int LBI_MouseButton(void* h, int button, int down) {
    if (!ctxOk(h)) return 0;
    if (button < 1 || button > 5) { setErrF(L"按钮编号必须是 1~5（1=左 2=右 3=中 4/5=侧键），收到 %d。", button); return 0; }
    unsigned short state = down ? buttonDownState(button) : buttonUpState(button);
    return sendMouse(h, state, 0, 0, 0, 0) ? 1 : 0;
}

extern "C" LBI_API int LBI_MouseClickAt(void* h, int button, int x, int y, int moveFirst) {
    if (!ctxOk(h)) return 0;
    if (button < 1 || button > 5) { setErrF(L"按钮编号必须是 1~5（1=左 2=右 3=中 4/5=侧键），收到 %d。", button); return 0; }
    if (moveFirst && !(x == -1 && y == -1)) {
        if (!LBI_MouseMoveTo(h, x, y, 0)) return 0;
        Sleep(15);  // RIT 合并绝对移动需要间隔，否则点击落在旧位置
    }
    if (!sendMouse(h, buttonDownState(button), 0, 0, 0, 0)) return 0;
    Sleep(20);
    return sendMouse(h, buttonUpState(button), 0, 0, 0, 0) ? 1 : 0;
}

extern "C" LBI_API int LBI_MouseWheel(void* h, int delta) {
    if (!ctxOk(h)) return 0;
    if (delta == 0) { setErrF(L"滚轮增量不能为 0（正=向上，120 为一格）。"); return 0; }
    return sendMouse(h, INTERCEPTION_MOUSE_WHEEL, 0, (short)delta, 0, 0) ? 1 : 0;
}

extern "C" LBI_API int LBI_MouseHWheel(void* h, int delta) {
    if (!ctxOk(h)) return 0;
    if (delta == 0) { setErrF(L"横向滚轮增量不能为 0（正=向右，120 为一格）。"); return 0; }
    return sendMouse(h, INTERCEPTION_MOUSE_HWHEEL, 0, (short)delta, 0, 0) ? 1 : 0;
}

// ---------------------------------------------------------------------------
// 拦截/改写（过滤泵 + 轮询消费，二阶段）
// ---------------------------------------------------------------------------
#include <thread>
#include <mutex>
#include <condition_variable>
#include <deque>
#include <atomic>
#include <map>

struct CapEvent {
    InterceptionContext ctx = nullptr;
    InterceptionDevice device = 0;
    bool keyboard = false;
    InterceptionStroke stroke{};  // 16 字节（按 InterceptionMouseStroke 大小）
};

struct FilterPump {
    InterceptionContext ctx = nullptr;
    std::thread thread;
    std::mutex mutex;
    std::condition_variable cv;
    std::deque<CapEvent*> queue;
    std::atomic<bool> running{false};
    CapEvent* pending = nullptr;      // 已 Take 未 Forward/Drop（默认透传，防误吞）
    unsigned long long forwarded = 0; // 诊断计数
    unsigned long long dropped = 0;
};

static std::mutex g_pumpMutex;
static std::map<InterceptionContext, FilterPump*> g_pumps;

static FilterPump* findPump(void* h) {
    std::lock_guard<std::mutex> lk(g_pumpMutex);
    auto it = g_pumps.find((InterceptionContext)h);
    return it == g_pumps.end() ? nullptr : it->second;
}

// 事件回注（透传）：原样 send 回来源设备；失败仅记录，不抛。
static void forwardEvent(CapEvent* ev) {
    if (!ev || !p_send) return;
    p_send(ev->ctx, ev->device, (const InterceptionStroke*)&ev->stroke, 1);
}

static void releasePending(FilterPump* pump) {
    if (pump->pending) {
        forwardEvent(pump->pending);  // 未显式处理 → 默认透传
        delete pump->pending;
        pump->pending = nullptr;
    }
}

extern "C" LBI_API int LBI_CaptureStart(void* h, int keyboardMask, int mouseMask) {
    if (!ctxOk(h)) return 0;
    if (!p_wait_timeout || !p_receive || !p_set_filter || !p_is_keyboard || !p_is_invalid) {
        setErrF(L"当前 interception.dll 缺少拦截族导出函数，运行时包不完整，请重新执行 拦截驱动_安装引导()。");
        return 0;
    }
    FilterPump* pump = nullptr;
    {
        std::lock_guard<std::mutex> lk(g_pumpMutex);
        if (g_pumps.count((InterceptionContext)h)) {
            setErrF(L"该句柄已在过滤中，请先 拦截_停止过滤() 再重新启动。");
            return 0;
        }
        pump = new FilterPump();
        pump->ctx = (InterceptionContext)h;
        g_pumps[(InterceptionContext)h] = pump;
    }
    // 设置过滤掩码：keyboard 与 mouse 分别按谓词设。
    p_set_filter(pump->ctx, p_is_keyboard, (InterceptionFilter)(keyboardMask & 0xFFFF));
    if (p_is_mouse) p_set_filter(pump->ctx, p_is_mouse, (InterceptionFilter)(mouseMask & 0xFFFF));

    pump->running = true;
    pump->thread = std::thread([pump]() {
        while (pump->running.load()) {
            InterceptionDevice dev = p_wait_timeout(pump->ctx, 50);
            if (p_is_invalid && p_is_invalid(dev)) continue;
            InterceptionStroke stroke{};
            int n = p_receive(pump->ctx, dev, &stroke, 1);
            if (n != 1) continue;
            CapEvent* ev = new CapEvent();
            ev->ctx = pump->ctx;
            ev->device = dev;
            ev->keyboard = p_is_keyboard && p_is_keyboard(dev) != 0;
            memcpy(&ev->stroke, &stroke, sizeof(InterceptionStroke));
            {
                std::lock_guard<std::mutex> lk(pump->mutex);
                if (pump->queue.size() >= 512) {
                    // 队列溢出安全降级：直接透传，绝不丢真实输入。
                    forwardEvent(ev);
                    delete ev;
                    pump->forwarded++;
                    continue;
                }
                pump->queue.push_back(ev);
            }
            pump->cv.notify_one();
        }
    });
    return 1;
}

extern "C" LBI_API int LBI_CaptureStop(void* h) {
    FilterPump* pump = nullptr;
    {
        std::lock_guard<std::mutex> lk(g_pumpMutex);
        auto it = g_pumps.find((InterceptionContext)h);
        if (it == g_pumps.end()) { setErrF(L"该句柄未在过滤中（请先 拦截_启动过滤）。"); return 0; }
        pump = it->second;
        g_pumps.erase(it);
    }
    pump->running = false;
    if (pump->thread.joinable()) pump->thread.join();
    // 积压事件全部透传（防吞真实输入）
    {
        std::lock_guard<std::mutex> lk(pump->mutex);
        for (CapEvent* ev : pump->queue) { forwardEvent(ev); delete ev; }
        pump->queue.clear();
    }
    releasePending(pump);
    delete pump;
    return 1;
}

extern "C" LBI_API long long LBI_CaptureTake(void* h, int timeoutMs) {
    FilterPump* pump = findPump(h);
    if (!pump) { setErrF(L"该句柄未在过滤中（请先 拦截_启动过滤）。"); return 0; }
    std::unique_lock<std::mutex> lk(pump->mutex);
    if (timeoutMs > 0) {
        pump->cv.wait_for(lk, std::chrono::milliseconds(timeoutMs),
                          [pump]() { return !pump->queue.empty() || !pump->running.load(); });
    }
    if (pump->queue.empty()) return 0;
    CapEvent* ev = pump->queue.front();
    pump->queue.pop_front();
    // 上一个未处理事件默认透传（防误吞）
    if (pump->pending) {
        forwardEvent(pump->pending);
        delete pump->pending;
        pump->forwarded++;
        pump->pending = nullptr;
    }
    pump->pending = ev;
    return (long long)(intptr_t)ev;
}

extern "C" LBI_API int LBI_CapturePending(void* h) {
    FilterPump* pump = findPump(h);
    if (!pump) return 0;
    std::lock_guard<std::mutex> lk(pump->mutex);
    return (int)pump->queue.size();
}

// ---- 事件信息格式化（纯函数，selftest 可测） ---------------------------------
static const wchar_t* keyStateName(unsigned short state) {
    if (state & INTERCEPTION_KEY_UP) return (state & INTERCEPTION_KEY_E0) ? L"弹起(扩展)" : L"弹起";
    if (state & INTERCEPTION_KEY_E0) return L"按下(扩展)";
    return L"按下";
}

static void formatMouseState(unsigned short state, wchar_t* out, size_t outChars) {
    struct Bit { unsigned short bit; const wchar_t* name; };
    static const Bit bits[] = {
        {INTERCEPTION_MOUSE_LEFT_BUTTON_DOWN, L"左键按下"}, {INTERCEPTION_MOUSE_LEFT_BUTTON_UP, L"左键弹起"},
        {INTERCEPTION_MOUSE_RIGHT_BUTTON_DOWN, L"右键按下"}, {INTERCEPTION_MOUSE_RIGHT_BUTTON_UP, L"右键弹起"},
        {INTERCEPTION_MOUSE_MIDDLE_BUTTON_DOWN, L"中键按下"}, {INTERCEPTION_MOUSE_MIDDLE_BUTTON_UP, L"中键弹起"},
        {INTERCEPTION_MOUSE_BUTTON_4_DOWN, L"侧键4按下"}, {INTERCEPTION_MOUSE_BUTTON_4_UP, L"侧键4弹起"},
        {INTERCEPTION_MOUSE_BUTTON_5_DOWN, L"侧键5按下"}, {INTERCEPTION_MOUSE_BUTTON_5_UP, L"侧键5弹起"},
        {INTERCEPTION_MOUSE_WHEEL, L"滚轮"}, {INTERCEPTION_MOUSE_HWHEEL, L"横向滚轮"},
    };
    for (const Bit& b : bits) {
        if (state & b.bit) { wcsncpy_s(out, outChars, b.name, _TRUNCATE); return; }
    }
    wcsncpy_s(out, outChars, L"移动", _TRUNCATE);
}

static void formatEventInfo(const CapEvent* ev, wchar_t* out, size_t outChars) {
    if (ev->keyboard) {
        const InterceptionKeyStroke* ks = (const InterceptionKeyStroke*)&ev->stroke;
        swprintf_s(out, outChars, L"键盘|设备=%d|码=0x%02X|%ls",
                   (int)ev->device, (unsigned)ks->code, keyStateName(ks->state));
    } else {
        const InterceptionMouseStroke* ms = (const InterceptionMouseStroke*)&ev->stroke;
        wchar_t stateName[32];
        formatMouseState(ms->state, stateName, 32);
        if (ms->state & (INTERCEPTION_MOUSE_WHEEL | INTERCEPTION_MOUSE_HWHEEL)) {
            swprintf_s(out, outChars, L"鼠标|设备=%d|%ls|X=%d|Y=%d|滚轮增量=%d",
                       (int)ev->device, stateName, ms->x, ms->y, (int)ms->rolling);
        } else {
            const wchar_t* moveFlag = (ms->flags & INTERCEPTION_MOUSE_MOVE_ABSOLUTE) ? L"绝对" : L"相对";
            swprintf_s(out, outChars, L"鼠标|设备=%d|%ls|X=%d|Y=%d|%ls",
                       (int)ev->device, stateName, ms->x, ms->y, moveFlag);
        }
    }
}

static CapEvent* eventPtr(long long ev) { return (CapEvent*)(intptr_t)ev; }

extern "C" LBI_API int LBI_CaptureEventInfo(long long ev, wchar_t* buf, int bufChars) {
    if (!ev) { setErrF(L"事件句柄为空。"); return 0; }
    wchar_t line[256];
    formatEventInfo(eventPtr(ev), line, 256);
    int need = (int)wcslen(line) + 1;
    if (!buf || bufChars <= 0) return need;
    wcsncpy_s(buf, (size_t)bufChars, line, _TRUNCATE);
    return (int)wcslen(buf);
}

extern "C" LBI_API int LBI_CaptureEventType(long long ev, wchar_t* buf, int bufChars) {
    if (!ev) { setErrF(L"事件句柄为空。"); return 0; }
    const wchar_t* name = eventPtr(ev)->keyboard ? L"键盘" : L"鼠标";
    int need = (int)wcslen(name) + 1;
    if (!buf || bufChars <= 0) return need;
    wcsncpy_s(buf, (size_t)bufChars, name, _TRUNCATE);
    return (int)wcslen(buf);
}

extern "C" LBI_API int LBI_CaptureForward(long long ev) {
    if (!ev) { setErrF(L"事件句柄为空。"); return 0; }
    CapEvent* p = eventPtr(ev);
    forwardEvent(p);
    // 同步清理 pump->pending（若就是它）
    FilterPump* pump = findPump((void*)p->ctx);
    if (pump) {
        std::lock_guard<std::mutex> lk(pump->mutex);
        if (pump->pending == p) pump->pending = nullptr;
        pump->forwarded++;
    }
    delete p;
    return 1;
}

extern "C" LBI_API int LBI_CaptureDrop(long long ev) {
    if (!ev) { setErrF(L"事件句柄为空。"); return 0; }
    CapEvent* p = eventPtr(ev);
    FilterPump* pump = findPump((void*)p->ctx);
    if (pump) {
        std::lock_guard<std::mutex> lk(pump->mutex);
        if (pump->pending == p) pump->pending = nullptr;
        pump->dropped++;
    }
    delete p;
    return 1;
}
