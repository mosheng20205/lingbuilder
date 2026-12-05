# -*- coding: utf-8 -*-
"""向 interception_core.cpp 末尾追加拦截/改写实现（二期）。"""
p = 'src/interception_core.cpp'
with open(p, encoding='utf-8') as f:
    s = f.read()

impl = r'''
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
'''

s = s + impl
with open(p, 'w', encoding='utf-8', newline='\n') as f:
    f.write(s)
print('impl appended, total lines:', s.count(chr(10)))
