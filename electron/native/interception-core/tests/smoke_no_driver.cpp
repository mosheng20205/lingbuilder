// 本机（未装驱动）错误路径 smoke：验证驱动缺失三态 + 运行时缺失 + 错误通道全链中文。
// Build: build_smoke.cmd   Run: smoke_no_driver.exe
#include "../src/interception_core.cpp"

static int g_failed = 0;

static void expectTrue(bool cond, const char* what) {
    if (!cond) { printf("SMOKE FAIL: %s\n", what); g_failed++; }
}

int main() {
    wchar_t buf[512] = L"";

    // 1) 本机未装驱动：设备不可打开
    expectTrue(LBI_DriverDeviceOpenable() == 0, "DriverDeviceOpenable should be 0 on clean machine");

    // 2) 注册表未注册（vmkbd3 是 VMware 的，不是 interception 的 keyboard/mouse 服务名）
    expectTrue(LBI_DriverRegisteredPendingReboot() == 0, "PendingReboot should be 0 before install");

    // 3) 运行时缺失（本机没有 interception.dll，也没装）→ RuntimeReady=0 + 中文错误
    {
        int ready = LBI_RuntimeReady();
        if (ready != 0) {
            printf("SMOKE NOTE: 本机存在 interception.dll（ready=1），跳过运行时缺失断言\n");
        } else {
            LBI_GetLastErrorW(buf, 512);
            expectTrue(wcslen(buf) > 0, "runtime missing should set Chinese error");
            printf("运行时缺失错误: %ls\n", buf);
        }
    }

    // 4) 未装驱动时 LBI_Open 必须失败并给出中文诊断（不崩溃）
    {
        void* h = LBI_Open();
        if (h != nullptr) {
            printf("SMOKE NOTE: 本机驱动可打开（已装已重启？），跳过 Open 失败断言\n");
            LBI_Close(h);
        } else {
            LBI_GetLastErrorW(buf, 512);
            expectTrue(wcslen(buf) > 0, "Open failure must set Chinese error");
            printf("未装驱动打开错误: %ls\n", buf);
            // 判据：必须提到驱动或安装
            expectTrue(wcsstr(buf, L"驱动") != nullptr, "error should mention 驱动");
        }
    }

    // 5) 空句柄拒绝
    expectTrue(LBI_Close(nullptr) == 0, "Close(nullptr) must fail");
    LBI_GetLastErrorW(buf, 512);
    expectTrue(wcsstr(buf, L"句柄") != nullptr, "Close error should mention 句柄");

    // 6) 键名不识别中文诊断
    expectTrue(LBI_ScanFromName(L"不存在的键", nullptr, nullptr) == 0, "unknown key must fail");
    LBI_GetLastErrorW(buf, 512);
    expectTrue(wcsstr(buf, L"不识别") != nullptr, "scan error should mention 不识别");

    if (g_failed) {
        printf("SMOKE FAILED: %d failures\n", g_failed);
        return 1;
    }
    printf("SMOKE OK: 未装驱动错误路径全绿\n");
    return 0;
}
