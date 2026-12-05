// interception-core 纯函数自测（不依赖驱动/运行时）。
// Build: cl /nologo /W4 /EHsc /utf-8 /I.. /I..\include tests\selftest.cpp /Fe:selftest.exe
// Run:   selftest.exe
#include "../src/interception_core.cpp"

static int g_failed = 0;

#define CHECK(cond) do { \
    if (!(cond)) { printf("FAIL line %d: %s\n", __LINE__, #cond); g_failed++; } \
} while (0)

static void expectScan(const wchar_t* name, int code, int e0, int shift) {
    int e0v = -1, shiftv = -1;
    int got = LBI_ScanFromName(name, &e0v, &shiftv);
    if (got != code || e0v != e0 || shiftv != shift) {
        printf("FAIL scan(%ls): got code=%d e0=%d shift=%d, want code=%d e0=%d shift=%d\n",
               name, got, e0v, shiftv, code, e0, shift);
        g_failed++;
    }
}

int main() {
    puts("SELFTEST START");
    fflush(stdout);
    // ---- 键名映射表 ----
    expectScan(L"回车", 0x1C, 0, 0);
    expectScan(L"Enter", 0x1C, 0, 0);
    expectScan(L"换行", 0x1C, 0, 0);
    expectScan(L"退格", 0x0E, 0, 0);
    expectScan(L"Tab", 0x0F, 0, 0);
    expectScan(L"空格", 0x39, 0, 0);
    expectScan(L"ESC", 0x01, 0, 0);
    expectScan(L"删除", 0x53, 1, 0);
    expectScan(L"插入", 0x52, 1, 0);
    expectScan(L"Home", 0x47, 1, 0);
    expectScan(L"End", 0x4F, 1, 0);
    expectScan(L"上页", 0x49, 1, 0);
    expectScan(L"下页", 0x51, 1, 0);
    expectScan(L"上", 0x48, 1, 0);
    expectScan(L"↓", 0x50, 1, 0);
    expectScan(L"左", 0x4B, 1, 0);
    expectScan(L"→", 0x4D, 1, 0);
    // 修饰键
    expectScan(L"Shift", 0x2A, 0, 0);
    expectScan(L"右Shift", 0x36, 0, 0);
    expectScan(L"Ctrl", 0x1D, 0, 0);
    expectScan(L"右Ctrl", 0x1D, 1, 0);
    expectScan(L"Alt", 0x38, 0, 0);
    expectScan(L"右Alt", 0x38, 1, 0);
    expectScan(L"Win", 0x5B, 1, 0);
    expectScan(L"右Win", 0x5C, 1, 0);
    // 功能键
    expectScan(L"F1", 0x3B, 0, 0);
    expectScan(L"F12", 0x58, 0, 0);
    expectScan(L"F24", 0x6F, 0, 0);
    // 字母（QWERTY 全表，大小写）
    {
        struct LC { wchar_t name; int code; };
        const LC table[] = {
            {L'Q',0x10},{L'W',0x11},{L'E',0x12},{L'R',0x13},{L'T',0x14},{L'Y',0x15},
            {L'U',0x16},{L'I',0x17},{L'O',0x18},{L'P',0x19},{L'A',0x1E},{L'S',0x1F},
            {L'D',0x20},{L'F',0x21},{L'G',0x22},{L'H',0x23},{L'J',0x24},{L'K',0x25},
            {L'L',0x26},{L'Z',0x2C},{L'X',0x2D},{L'C',0x2E},{L'V',0x2F},{L'B',0x30},
            {L'N',0x31},{L'M',0x32},
        };
        wchar_t lower[2] = {0,0}, upper[2] = {0,0};
        for (const LC& t : table) {
            lower[0] = t.name; upper[0] = t.name;
            lower[0] = (wchar_t)towlower(t.name);
            expectScan(lower, t.code, 0, 0);
            expectScan(upper, t.code, 0, 1);
        }
    }
    // 数字
    expectScan(L"5", 0x06, 0, 0);
    expectScan(L"0", 0x0B, 0, 0);
    expectScan(L"9", 0x0A, 0, 0);
    expectScan(L"1", 0x02, 0, 0);
    // 符号与 Shift 变体
    expectScan(L"-", 0x0C, 0, 0);
    expectScan(L"=", 0x0D, 0, 0);
    expectScan(L"!", 0x02, 0, 1);
    expectScan(L"@", 0x03, 0, 1);
    expectScan(L"*", 0x09, 0, 1);
    expectScan(L"(", 0x0A, 0, 1);
    expectScan(L")", 0x0B, 0, 1);
    expectScan(L"_", 0x0C, 0, 1);
    expectScan(L"+", 0x0D, 0, 1);
    expectScan(L"加号", 0x0D, 0, 1);
    expectScan(L"?", 0x35, 0, 1);
    expectScan(L":", 0x27, 0, 1);
    // 小键盘
    expectScan(L"小键盘0", 0x52, 0, 0);
    expectScan(L"小键盘7", 0x47, 0, 0);
    expectScan(L"小键盘加", 0x4E, 0, 0);
    expectScan(L"小键盘除", 0x35, 1, 0);
    expectScan(L"小键盘回车", 0x1C, 1, 0);
    expectScan(L"NumLock", 0x45, 0, 0);
    // 不识别
    {
        wchar_t buf[256] = L"";
        CHECK(LBI_ScanFromName(L"不存在的键", nullptr, nullptr) == 0);
        LBI_GetLastErrorW(buf, 256);
        CHECK(wcsstr(buf, L"不识别") != nullptr);
    }

    // ---- 组合键解析 ----
    puts("MARK: combo parse");
    fflush(stdout);
    {
        std::vector<std::wstring> parts;
        CHECK(parseComboParts(L"ctrl+shift+s", parts) && parts.size() == 3 &&
              parts[0] == L"ctrl" && parts[1] == L"shift" && parts[2] == L"s");
        CHECK(parseComboParts(L" ctrl + alt + delete ", parts) && parts.size() == 3 &&
              parts[0] == L"ctrl" && parts[2] == L"delete");
        CHECK(parseComboParts(L"win+加号", parts) && parts.size() == 2);
        CHECK(!parseComboParts(L"ctrl++", parts));     // 空段
        CHECK(!parseComboParts(L"ctrl", parts));       // 单键拒绝
        CHECK(!parseComboParts(L"", parts));           // 空串
    }

    // ---- 文本序列批量收集（2026-12-03 VM 真机回归：findKey 字母/数字分支返回 static
    // 指针，批量收集必须按值复制，否则世界 hello world 全打成最后一个字母 D） ----
    {
        std::vector<KeyDef> seq;
        CHECK(collectKeyTextSeq(L"aa d", seq) && seq.size() == 4);
        CHECK(seq.size() == 4 &&
              seq[0].code == 0x1E && seq[1].code == 0x1E &&
              seq[2].code == 0x39 && seq[3].code == 0x20);
        seq.clear();
        CHECK(collectKeyTextSeq(L"h1!", seq) && seq.size() == 3);
        CHECK(seq.size() == 3 &&
              seq[0].code == 0x23 && seq[0].shift == false &&
              seq[1].code == 0x02 && seq[1].shift == false &&
              seq[2].code == 0x02 && seq[2].shift == true);
        seq.clear();
        CHECK(collectKeyTextSeq(L"  finish", seq) && seq.size() == 8);
        CHECK(seq.size() == 8 && seq[0].code == 0x39 && seq[1].code == 0x39 && seq[7].code == 0x23);
        seq.clear();
        wchar_t bufErr[512] = L"";
        CHECK(!collectKeyTextSeq(L"中", seq));  // 非 ASCII 拒绝
        LBI_GetLastErrorW(bufErr, 512);
        CHECK(wcsstr(bufErr, L"不是 ASCII") != nullptr);
        CHECK(!collectKeyTextSeq(L"\x01", seq));  // 控制字符拒绝
    }

    // ---- 拦截事件格式化（二期，纯函数） ----
    {
        CapEvent ev = {};
        InterceptionKeyStroke* ks = (InterceptionKeyStroke*)&ev.stroke;
        wchar_t line[256];
        ev.device = INTERCEPTION_KEYBOARD(0);
        ev.keyboard = true;
        ks->code = 0x1C;
        ks->state = INTERCEPTION_KEY_DOWN;
        ev.keyboard = true;
        ev.device = 1;
        formatEventInfo(&ev, line, 256);
        CHECK(std::wstring(line) == L"键盘|设备=1|码=0x1C|按下");
        ks->state = INTERCEPTION_KEY_UP | INTERCEPTION_KEY_E0;
        formatEventInfo(&ev, line, 256);
        CHECK(std::wstring(line) == L"键盘|设备=1|码=0x1C|弹起(扩展)");
        ks->state = INTERCEPTION_KEY_DOWN | INTERCEPTION_KEY_E0;
        formatEventInfo(&ev, line, 256);
        CHECK(std::wstring(line) == L"键盘|设备=1|码=0x1C|按下(扩展)");
        // 鼠标按钮
        CapEvent mev = {};
        InterceptionMouseStroke* ms = (InterceptionMouseStroke*)&mev.stroke;
        mev.keyboard = false;
        mev.device = INTERCEPTION_MOUSE(0);
        ms->state = INTERCEPTION_MOUSE_LEFT_BUTTON_DOWN;
        ms->flags = 0;
        ms->x = 0;
        ms->y = 0;
        formatEventInfo(&mev, line, 256);
        CHECK(std::wstring(line) == L"鼠标|设备=11|左键按下|X=0|Y=0|相对");
        ms->state = INTERCEPTION_MOUSE_WHEEL;
        ms->rolling = 120;
        ms->flags = INTERCEPTION_MOUSE_MOVE_ABSOLUTE;
        ms->x = 960;
        ms->y = 540;
        formatEventInfo(&mev, line, 256);
        CHECK(std::wstring(line) == L"鼠标|设备=11|滚轮|X=960|Y=540|滚轮增量=120");
        ms->state = 0;
        ms->flags = INTERCEPTION_MOUSE_MOVE_ABSOLUTE;
        ms->x = 100;
        ms->y = 200;
        formatEventInfo(&mev, line, 256);
        CHECK(std::wstring(line) == L"鼠标|设备=11|移动|X=100|Y=200|绝对");
    }

    // ---- 像素→归一化换算 ----
    {
        int nx = -1, ny = -1;
        // 1920x1080：端点必须精确
        absPixelToNorm(0, 0, 1920, 1080, &nx, &ny);
        CHECK(nx == 0 && ny == 0);
        absPixelToNorm(1919, 1079, 1920, 1080, &nx, &ny);
        CHECK(nx == 65535 && ny == 65535);
        // 中点：同一映射的逆，误差 ≤1 像素
        absPixelToNorm(960, 540, 1920, 1080, &nx, &ny);
        CHECK((nx * 1919LL + 959) / 65535 - 960 >= -1 && (nx * 1919LL + 959) / 65535 - 960 <= 1);
        CHECK((ny * 1079LL + 539) / 65535 - 540 >= -1 && (ny * 1079LL + 539) / 65535 - 540 <= 1);
        // 夹取：越界收敛到边缘
        absPixelToNorm(99999, -500, 1920, 1080, &nx, &ny);
        CHECK(nx == 65535 && ny == 0);
        // 2560x1440 端点 + 中点
        absPixelToNorm(2559, 1439, 2560, 1440, &nx, &ny);
        CHECK(nx == 65535 && ny == 65535);
        absPixelToNorm(1280, 720, 2560, 1440, &nx, &ny);
        CHECK((nx * 2559LL + 1279) / 65535 - 1280 >= -1 && (nx * 2559LL + 1279) / 65535 - 1280 <= 1);
        CHECK((ny * 1439LL + 719) / 65535 - 720 >= -1 && (ny * 1439LL + 719) / 65535 - 720 <= 1);
        // 虚拟桌面 5760x2160（调用侧已减原点，这里测纯函数）
        absPixelToNorm(120, 45, 5760, 2160, &nx, &ny);
        CHECK((nx * 5759LL + 2879) / 65535 - 120 >= -1 && (nx * 5759LL + 2879) / 65535 - 120 <= 1);
        CHECK((ny * 2159LL + 1079) / 65535 - 45 >= -1 && (ny * 2159LL + 1079) / 65535 - 45 <= 1);
    }

    // ---- 驱动状态检测（本机未装，只断言不崩溃 + 未装=0） ----
    {
        wchar_t buf[256] = L"";
        int pending = LBI_DriverRegisteredPendingReboot();
        CHECK(pending == 0 || pending == 1);  // 本机未装应为 0，VM 装后为 0（已生效）
        int ready = LBI_RuntimeReady();
        CHECK(ready == 0 || ready == 1);
        if (!ready) {
            LBI_GetLastErrorW(buf, 256);
            CHECK(wcslen(buf) > 0);  // 运行时缺失要有中文错误
        }
    }

    // ---- 错误通道 ----
    {
        wchar_t bufSmall[4] = L"";
        int need = LBI_GetLastErrorW(bufSmall, 4);  // 截断安全
        CHECK(need >= 0);
        CHECK(LBI_GetLastErrorW(nullptr, 0) >= 1);
    }

    if (g_failed) {
        printf("SELFTEST FAILED: %d failures\n", g_failed);
        return 1;
    }
    printf("SELFTEST OK: all checks passed\n");
    return 0;
}
