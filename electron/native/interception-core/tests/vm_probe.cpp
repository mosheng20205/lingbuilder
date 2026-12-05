// Win11 VM 驱动验收探针：三态检测 + HVCI 状态 + create/send 管道 + 真实注入动作。
// Build: build_vmprobe.cmd
// Run:   vm_probe.exe sysinfo | probe | text <文本> | click <x> <y> | wheel <增量>
#include "../src/interception_core.cpp"

#define PF(...) do { (printf)(__VA_ARGS__); fflush(stdout); } while(0)


// UTF-8 安全输出：宽字符串经 WideCharToMultiByte 转 UTF-8 字节写 stdout（重定向也不丢中文）。
static void outUtf8(const wchar_t* text) {
    int need = WideCharToMultiByte(CP_UTF8, 0, text, -1, nullptr, 0, nullptr, nullptr);
    if (need > 0) {
        std::vector<char> buf(need);
        WideCharToMultiByte(CP_UTF8, 0, text, -1, buf.data(), need, nullptr, nullptr);
        fwrite(buf.data(), 1, need - 1, stdout);
    }
    fputc('\n', stdout);
    fflush(stdout);
}

static void dumpSysInfo() {
    // HVCI（内核内存完整性）状态
    HKEY key = nullptr;
    LONG r = RegOpenKeyExW(HKEY_LOCAL_MACHINE,
        L"SYSTEM\\CurrentControlSet\\Control\\DeviceGuard\\Scenarios\\HypervisorEnforcedCodeIntegrity",
        0, KEY_READ, &key);
    if (r == ERROR_SUCCESS) {
        DWORD v = 0, size = sizeof(v), type = 0;
        if (RegQueryValueExW(key, L"Enabled", nullptr, &type, (LPBYTE)&v, &size) == ERROR_SUCCESS) {
            PF("HVCI_Enabled=%lu\n", (unsigned long)v);
        } else {
            PF("HVCI_Enabled=missing\n");
        }
        RegCloseKey(key);
    } else {
        PF("HVCI_Enabled=key-missing\n");
    }
    // 键/鼠标类 UpperFilters 快照
    struct ClassFilter { const wchar_t* label; const wchar_t* guid; };
    const ClassFilter classes[] = {
        {L"keyboard", L"{4D36E96B-E325-11CE-BFC1-08002BE10318}"},
        {L"mouse", L"{4D36E967-E325-11CE-BFC1-08002BE10318}"},
    };
    for (const ClassFilter& c : classes) {
        const wchar_t* label = c.label;
        const wchar_t* guid = c.guid;
        std::wstring path = std::wstring(L"SYSTEM\\CurrentControlSet\\Control\\Class\\") + guid;
        HKEY k = nullptr;
        if (RegOpenKeyExW(HKEY_LOCAL_MACHINE, path.c_str(), 0, KEY_READ, &k) == ERROR_SUCCESS) {
            wchar_t buf[512] = L"";
            DWORD size = sizeof(buf) - sizeof(wchar_t);
            if (RegQueryValueExW(k, L"UpperFilters", nullptr, nullptr, (LPBYTE)buf, &size) == ERROR_SUCCESS) {
                // 全部经 outUtf8/fwrite 输出：严禁 wprintf 与 printf 混用
                // （UCRT stdout 方向锁会吞掉后续窄输出，本机实测直接 AV 崩溃）。
                std::wstring line = L"UpperFilters_";
                line += label;
                line += L"=";
                const wchar_t* p = buf;
                const wchar_t* end = buf + size / sizeof(wchar_t);
                bool first = true;
                while (p < end && *p) {
                    if (!first) line += L",";
                    line += p;
                    first = false;
                    p += wcslen(p) + 1;
                }
                outUtf8(line.c_str());
            }
            RegCloseKey(k);
        }
    }
    BOOL wow = FALSE;
    IsWow64Process(GetCurrentProcess(), &wow);
    PF("IsWow64=%d\n", wow ? 1 : 0);
}

static bool ensureHandle(void** h) {
    *h = LBI_Open();
    if (!*h) {
        wchar_t buf[512] = L"";
        LBI_GetLastErrorW(buf, 512);
        PF("OPEN_FAILED err=%lu ", (unsigned long)GetLastError());
        outUtf8(buf);
        return false;
    }
    PF("OPEN_OK\n");
    return true;
}

int main(int argc, char** argv) {
    std::string mode = argc > 1 ? argv[1] : "probe";

    if (mode == "sysinfo") { dumpSysInfo(); return 0; }

    if (mode == "probe") {
        dumpSysInfo();
        int rr = LBI_RuntimeReady();
        int op = LBI_DriverDeviceOpenable();
        int pend = LBI_DriverRegisteredPendingReboot();
        PF("RuntimeReady=%d\n", rr);
        PF("DeviceOpenable=%d\n", op);
        PF("PendingReboot=%d\n", pend);
        void* h = nullptr;
        if (!ensureHandle(&h)) return 2;
        // send 管道验证：绝对移动到当前光标位置（无副作用）
        int x = 0, y = 0;
        CONSOLE_SCREEN_BUFFER_INFO sbi = {};
        if (GetConsoleScreenBufferInfo(GetStdHandle(STD_OUTPUT_HANDLE), &sbi)) {
            x = sbi.srWindow.Right / 2;
            y = sbi.srWindow.Bottom / 2;
        }
        if (!LBI_MouseMoveTo(h, x, y, 0)) {
            wchar_t buf[512] = L"";
            LBI_GetLastErrorW(buf, 512);
            PF("SEND_FAILED: %ls\n", buf);
            LBI_Close(h);
            return 3;
        }
        PF("SEND_OK\n");
        LBI_Close(h);
        PF("PROBE_OK\n");
        return 0;
    }

    if (mode == "capture") {
        // 拦截验证：10 秒键盘拦截窗口，取到事件打印并全部透传（不吞真实输入）。
        void* h = nullptr;
        if (!ensureHandle(&h)) return 2;
        if (!LBI_CaptureStart(h, 0xFFFF, 0)) {
            PF("CAPTURE_START_FAILED ");
            wchar_t ebuf[512] = L"";
            LBI_GetLastErrorW(ebuf, 512);
            outUtf8(ebuf);
            LBI_Close(h);
            return 5;
        }
        PF("CAPTURE_STARTED 10s keyboard window\n");
        ULONGLONG begin = GetTickCount64();
        int count = 0;
        while (GetTickCount64() - begin < 10000) {
            long long ev = LBI_CaptureTake(h, 200);
            if (!ev) continue;
            wchar_t info[256] = L"";
            LBI_CaptureEventInfo(ev, info, 256);
            outUtf8(info);
            LBI_CaptureForward(ev);  // 全部透传
            count++;
        }
        PF("CAPTURE_DONE count=%d\n", count);
        LBI_CaptureStop(h);
        LBI_Close(h);
        return 0;
    }

    void* h = nullptr;
    if (!ensureHandle(&h)) return 2;

    if (mode == "text" && argc > 2) {
        // 先试 ASCII 直注
        int perKey = argc > 3 ? atoi(argv[3]) : 40;
        wchar_t wtext[256] = L"";
        MultiByteToWideChar(CP_UTF8, 0, argv[2], -1, wtext, 256);
        bool ok = LBI_KeyText(h, wtext, perKey) != 0;
        if (!ok) {
            wchar_t buf[512] = L"";
            LBI_GetLastErrorW(buf, 512);
            PF("TEXT_FAILED: %ls\n", buf);
        } else {
            PF("TEXT_OK\n");
        }
        LBI_Close(h);
        return ok ? 0 : 4;
    }

    if (mode == "paste" && argc > 2) {
        wchar_t wtext[512] = L"";
        MultiByteToWideChar(CP_UTF8, 0, argv[2], -1, wtext, 512);
        bool ok = LBI_PasteText(h, wtext) != 0;
        if (!ok) {
            wchar_t buf[512] = L"";
            LBI_GetLastErrorW(buf, 512);
            PF("PASTE_FAILED: %ls\n", buf);
        } else {
            PF("PASTE_OK\n");
        }
        LBI_Close(h);
        return ok ? 0 : 4;
    }

    if (mode == "click" && argc > 3) {
        int x = atoi(argv[2]), y = atoi(argv[3]);
        bool ok = LBI_MouseClickAt(h, 1, x, y, 1) != 0;
        if (!ok) {
            wchar_t buf[512] = L"";
            LBI_GetLastErrorW(buf, 512);
            PF("CLICK_FAILED: %ls\n", buf);
        } else {
            PF("CLICK_OK x=%d y=%d\n", x, y);
        }
        LBI_Close(h);
        return ok ? 0 : 4;
    }

    if (mode == "wheel" && argc > 2) {
        bool ok = LBI_MouseWheel(h, atoi(argv[2])) != 0;
        PF(ok ? "WHEEL_OK\n" : "WHEEL_FAILED\n");
        LBI_Close(h);
        return ok ? 0 : 4;
    }

    if (mode == "keyname") {
        // 键名表全量输出（VM 侧核对）
        const wchar_t* names[] = {L"回车", L"删除", L"右Ctrl", L"Z", L"加号", L"F12", L"小键盘除"};
        for (const wchar_t* n : names) {
            int e0 = 0, sh = 0;
            int code = LBI_ScanFromName(n, &e0, &sh);
            wchar_t line[128];
            swprintf_s(line, L"%ls -> code=0x%02X e0=%d shift=%d", n, code, e0, sh);
            outUtf8(line);
        }
        LBI_Close(h);
        return 0;
    }

    PF("usage: vm_probe sysinfo|probe|text <s>|paste <s>|click <x> <y>|wheel <n>|keyname\n");
    LBI_Close(h);
    return 1;
}
