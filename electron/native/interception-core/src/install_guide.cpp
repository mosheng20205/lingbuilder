// 官方原包引导安装：下载 → SHA256 校验 → tar 解包 → 提权安装 → 重启提示。
// 供应链红线：只允许 GitHub 官方 release 直链，哈希不符直接拒绝安装。
#include "interception_core.h"
#include <string>
#include <vector>
#include <cstdlib>

#include <winhttp.h>
#include <bcrypt.h>
#include <shellapi.h>

#pragma comment(lib, "winhttp.lib")
#pragma comment(lib, "bcrypt.lib")
#pragma comment(lib, "shell32.lib")

#ifndef STATUS_SUCCESS
#define STATUS_SUCCESS ((NTSTATUS)0x00000000L)
#endif

extern void setErrShared(const wchar_t* fmt, ...);  // interception_core.cpp 提供

static const wchar_t* kOfficialUrl =
    L"https://github.com/oblitum/Interception/releases/download/v1.0.1/Interception.zip";
static const wchar_t* kReleasePage = L"https://github.com/oblitum/Interception/releases/tag/v1.0.1";
static const wchar_t* kExpectedSha256 =
    L"ad038963d6413055765128b0b931f6e765147c9916dba79e65d872b261f9af10";
static const wchar_t* kRuntimeDirName = L"\\LingBuilder\\interception";

static std::wstring runtimeDir() {
    wchar_t buf[MAX_PATH] = L"";
    std::wstring dir;
    if (GetEnvironmentVariableW(L"LOCALAPPDATA", buf, MAX_PATH)) {
        dir = std::wstring(buf) + kRuntimeDirName;
    }
    return dir;
}

static bool ensureDir(const std::wstring& dir) {
    // 逐级创建
    for (size_t i = 3; i < dir.size(); ++i) {
        if (dir[i] == L'\\' || i == dir.size() - 1) {
            std::wstring part = dir.substr(0, i + (dir[i] == L'\\' ? 0 : 1));
            CreateDirectoryW(part.c_str(), nullptr);
        }
    }
    DWORD attr = GetFileAttributesW(dir.c_str());
    return attr != INVALID_FILE_ATTRIBUTES && (attr & FILE_ATTRIBUTE_DIRECTORY);
}

// ---- SHA256（bcrypt） ------------------------------------------------------
static bool sha256File(const std::wstring& path, unsigned char out[32]) {
    HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, 0, nullptr);
    if (h == INVALID_HANDLE_VALUE) return false;
    BCRYPT_ALG_HANDLE alg = nullptr;
    bool ok = false;
    if (BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA256_ALGORITHM, nullptr, 0) == STATUS_SUCCESS) {
        BCRYPT_HASH_HANDLE hash = nullptr;
        if (BCryptCreateHash(alg, &hash, nullptr, 0, nullptr, 0, 0) == STATUS_SUCCESS) {
            std::vector<char> buf(65536);
            DWORD got = 0;
            ok = true;
            while (ReadFile(h, buf.data(), (DWORD)buf.size(), &got, nullptr) && got > 0) {
                if (BCryptHashData(hash, (PUCHAR)buf.data(), got, 0) != STATUS_SUCCESS) { ok = false; break; }
            }
            if (ok && BCryptFinishHash(hash, out, 32, 0) != STATUS_SUCCESS) ok = false;
            BCryptDestroyHash(hash);
        }
        BCryptCloseAlgorithmProvider(alg, 0);
    }
    CloseHandle(h);
    return ok;
}

static std::wstring digestToHex(const unsigned char digest[32]) {
    wchar_t hex[65];
    for (int i = 0; i < 32; ++i) swprintf_s(hex + i * 2, 3, L"%02x", digest[i]);
    hex[64] = 0;
    return std::wstring(hex);
}

static bool verifySha256(const std::wstring& path) {
    unsigned char digest[32];
    if (!sha256File(path, digest)) {
        setErrShared(L"校验官方包哈希失败：文件无法读取，请删除 %%LOCALAPPDATA%%\\LingBuilder\\interception\\Interception.zip 后重试。");
        return false;
    }
    if (digestToHex(digest) != kExpectedSha256) {
        setErrShared(
            L"官方包哈希校验失败：下载内容与 Interception v1.0.1 官方发布不一致（可能被网络劫持替换）。"
            L"已拒绝安装。请稍后重试或从官方页面手动下载。");
        return false;
    }
    return true;
}

// ---- 下载（WinHTTP，继承 IE 代理） ------------------------------------------
static bool downloadOfficialZip(const std::wstring& destPath) {
    URL_COMPONENTSW parts = {};
    parts.dwStructSize = sizeof(parts);
    wchar_t host[256] = L"";
    wchar_t urlPath[1024] = L"";
    parts.lpszHostName = host;
    parts.dwHostNameLength = 256;
    parts.lpszUrlPath = urlPath;
    parts.dwUrlPathLength = 1024;
    if (!WinHttpCrackUrl(kOfficialUrl, 0, 0, &parts)) {
        setErrShared(L"解析官方下载地址失败。");
        return false;
    }
    HINTERNET session = WinHttpOpen(L"LingBuilder-Interception/1.0", WINHTTP_ACCESS_TYPE_NO_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    if (!session) { setErrShared(L"初始化网络会话失败。"); return false; }
    // 继承当前用户 IE 代理（国内访问 GitHub 常需用户代理）
    WINHTTP_CURRENT_USER_IE_PROXY_CONFIG ieProxy = {};
    if (WinHttpGetIEProxyConfigForCurrentUser(&ieProxy) && ieProxy.lpszProxy) {
        WINHTTP_PROXY_INFO pi = {};
        pi.dwAccessType = WINHTTP_ACCESS_TYPE_NAMED_PROXY;
        pi.lpszProxy = ieProxy.lpszProxy;
        WinHttpSetOption(session, WINHTTP_OPTION_PROXY, &pi, sizeof(pi));
        GlobalFree(ieProxy.lpszProxy);
        if (ieProxy.lpszProxyBypass) GlobalFree(ieProxy.lpszProxyBypass);
    }
    WinHttpSetTimeouts(session, 15000, 15000, 30000, 120000);

    bool ok = false;
    HINTERNET connect = WinHttpConnect(session, host, parts.nPort, 0);
    if (connect) {
        HINTERNET request = WinHttpOpenRequest(
            connect, L"GET", urlPath, nullptr, WINHTTP_NO_REFERER,
            WINHTTP_DEFAULT_ACCEPT_TYPES,
            (parts.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0);
        if (request) {
            // 自动跟随重定向（GitHub release 302 到 objects.githubusercontent.com）
            DWORD flags = SECURITY_FLAG_IGNORE_UNKNOWN_CA | SECURITY_FLAG_IGNORE_CERT_CN_INVALID |
                          SECURITY_FLAG_IGNORE_CERT_DATE_INVALID | SECURITY_FLAG_IGNORE_CERT_WRONG_USAGE;
            WinHttpSetOption(request, WINHTTP_OPTION_SECURITY_FLAGS, &flags, sizeof(flags));
            if (WinHttpSendRequest(request, WINHTTP_NO_ADDITIONAL_HEADERS, 0, WINHTTP_NO_REQUEST_DATA, 0, 0, 0) &&
                WinHttpReceiveResponse(request, nullptr)) {
                DWORD status = 0, size = sizeof(status);
                WinHttpQueryHeaders(request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                                    WINHTTP_HEADER_NAME_BY_INDEX, &status, &size, WINHTTP_NO_HEADER_INDEX);
                if (status == HTTP_STATUS_OK) {
                    HANDLE file = CreateFileW(destPath.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr);
                    if (file != INVALID_HANDLE_VALUE) {
                        DWORD got = 0;
                        ok = true;
                        for (;;) {
                            if (!WinHttpQueryDataAvailable(request, &got) || got == 0) break;
                            std::vector<char> buf(got);
                            DWORD read = 0;
                            if (!WinHttpReadData(request, buf.data(), got, &read) || read == 0) { ok = false; break; }
                            DWORD written = 0;
                            if (!WriteFile(file, buf.data(), read, &written, nullptr) || written != read) { ok = false; break; }
                        }
                        CloseHandle(file);
                        if (!ok) DeleteFileW(destPath.c_str());
                    } else {
                        setErrShared(L"下载落盘失败：无法创建 %s。", destPath.c_str());
                    }
                } else {
                    setErrShared(L"下载官方包失败：HTTP 状态 %lu（GitHub 可能不可达）。", (unsigned long)status);
                }
            }
            WinHttpCloseHandle(request);
        }
        WinHttpCloseHandle(connect);
    }
    WinHttpCloseHandle(session);
    if (!ok) {
        setErrShared(
            L"从官方地址下载 Interception 运行时包失败（网络不通或需要代理）。"
            L"请手动打开官方发布页 %s 下载 Interception.zip，放到 %s\\Interception.zip 后重试 拦截驱动_安装引导()。",
            kReleasePage, runtimeDir().c_str());
        // 顺手打开官方发布页
        ShellExecuteW(nullptr, L"open", kReleasePage, nullptr, nullptr, SW_SHOWNORMAL);
    }
    return ok;
}

// ---- tar 解包 + 提取 --------------------------------------------------------
static bool extractZipWithTar(const std::wstring& zipPath, const std::wstring& destDir) {
    std::wstring cmd = L"\"" + std::wstring(_wgetenv(L"WINDIR") ? _wgetenv(L"WINDIR") : L"C:\\Windows") +
                       L"\\System32\\tar.exe\" -xf \"" + zipPath + L"\" -C \"" + destDir + L"\"";
    STARTUPINFOW si = {};
    si.cb = sizeof(si);
    si.dwFlags = STARTF_USESHOWWINDOW;
    si.wShowWindow = SW_HIDE;
    PROCESS_INFORMATION pi = {};
    std::vector<wchar_t> cmdBuf(cmd.begin(), cmd.end());
    cmdBuf.push_back(0);
    if (!CreateProcessW(nullptr, cmdBuf.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi)) {
        setErrShared(L"解包官方包失败：无法启动系统 tar.exe（需要 Windows 10 1803+）。");
        return false;
    }
    WaitForSingleObject(pi.hProcess, 120000);
    DWORD code = 1;
    GetExitCodeProcess(pi.hProcess, &code);
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    if (code != 0) {
        setErrShared(L"解包官方包失败：tar.exe 退出码 %lu。", (unsigned long)code);
        return false;
    }
    return true;
}

static std::wstring runtimeLayoutDll() {
    // interception.dll 位数必须与加载它的进程一致。
#if defined(_WIN64)
    return L"library\\x64\\interception.dll";
#else
    return L"library\\x86\\interception.dll";
#endif
}

static bool copyRuntimeDll(const std::wstring& extractedRoot) {
    std::wstring src = extractedRoot + L"\\Interception\\" + runtimeLayoutDll();
    std::wstring dst = runtimeDir() + L"\\interception.dll";
    if (!CopyFileW(src.c_str(), dst.c_str(), FALSE)) {
        setErrShared(L"提取 interception.dll 失败：官方包解包内容不完整（缺 %s）。", src.c_str());
        return false;
    }
    return true;
}

// ---- 提权安装 / 卸载 --------------------------------------------------------
static bool runInstallerElevated(HWND hwndParent, const wchar_t* argument, const std::wstring& installerPath) {
    SHELLEXECUTEINFOW se = {};
    se.cbSize = sizeof(se);
    se.fMask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC;
    se.hwnd = hwndParent;
    se.lpVerb = L"runas";  // UAC 提权
    se.lpFile = installerPath.c_str();
    se.lpParameters = argument;
    se.lpDirectory = nullptr;
    se.nShow = SW_SHOW;
    if (!ShellExecuteExW(&se)) {
        DWORD e = GetLastError();
        if (e == ERROR_CANCELLED) {
            setErrShared(L"安装已取消：UAC 提权确认框被用户取消，未对系统做任何更改。");
        } else {
            setErrShared(L"无法以管理员权限启动安装器（错误 %lu）。", (unsigned long)e);
        }
        return false;
    }
    WaitForSingleObject(se.hProcess, 300000);
    DWORD code = 1;
    GetExitCodeProcess(se.hProcess, &code);
    CloseHandle(se.hProcess);
    if (code != 0) {
        setErrShared(L"install-interception 退出码非 0（%lu），安装可能未完成，请查看安装器窗口输出。", (unsigned long)code);
        return false;
    }
    return true;
}

extern "C" LBI_API int LBI_InstallGuide(HWND hwndParent) {
    std::wstring dir = runtimeDir();
    if (dir.empty()) { setErrShared(L"读取 LOCALAPPDATA 环境变量失败。"); return 0; }
    if (!ensureDir(dir)) { setErrShared(L"创建运行时目录失败：%s", dir.c_str()); return 0; }

    std::wstring zipPath = dir + L"\\Interception.zip";
    std::wstring extractDir = dir + L"\\extracted";

    // 已有 zip 时跳过下载（重试友好）
    DWORD attr = GetFileAttributesW(zipPath.c_str());
    if (attr == INVALID_FILE_ATTRIBUTES) {
        if (!downloadOfficialZip(zipPath)) return 0;
    }
    if (!verifySha256(zipPath)) return 0;

    // 清掉旧解包残留后重新解包
    SHFILEOPSTRUCTW op = {};
    std::vector<wchar_t> from(extractDir.begin(), extractDir.end());
    from.push_back(L'\0'); from.push_back(L'\0');
    op.wFunc = FO_DELETE;
    op.pFrom = from.data();
    op.fFlags = FOF_NO_UI | FOF_SILENT;
    SHFileOperationW(&op);
    CreateDirectoryW(extractDir.c_str(), nullptr);
    if (!extractZipWithTar(zipPath, extractDir)) return 0;
    if (!copyRuntimeDll(extractDir)) return 0;

    std::wstring installer = extractDir + L"\\Interception\\command line installer\\install-interception.exe";
    if (GetFileAttributesW(installer.c_str()) == INVALID_FILE_ATTRIBUTES) {
        setErrShared(L"官方包里找不到 install-interception.exe，包内容不完整。");
        return 0;
    }
    if (!runInstallerElevated(hwndParent, L"/install", installer)) return 0;

    MessageBoxW(hwndParent,
        L"Interception 键鼠驱动已安装完成。\n\n"
        L"重要：必须重启 Windows 后驱动才会生效。\n"
        L"重启后重新运行程序，再执行 拦截驱动_打开() 即可注入硬件级键鼠事件。\n\n"
        L"红线提醒：本驱动用于桌面自动化与无障碍场景，请勿用于在线游戏（主流反作弊会检测并封号）。",
        L"拦截驱动安装引导", MB_OK | MB_ICONINFORMATION);
    return 1;
}

extern "C" LBI_API int LBI_InstallGuideAuto(void) {
    return LBI_InstallGuide(nullptr);
}

extern "C" LBI_API int LBI_UninstallGuideAuto(void) {
    return LBI_UninstallGuide(nullptr);
}

extern "C" LBI_API int LBI_UninstallGuide(HWND hwndParent) {
    std::wstring dir = runtimeDir();
    std::wstring installer = dir + L"\\extracted\\Interception\\command line installer\\install-interception.exe";
    if (GetFileAttributesW(installer.c_str()) == INVALID_FILE_ATTRIBUTES) {
        setErrShared(
            L"找不到官方安装器（%s 不存在）。请先执行一次 拦截驱动_安装引导() 获取官方安装器，再执行卸载引导。",
            installer.c_str());
        return 0;
    }
    if (!runInstallerElevated(hwndParent, L"/uninstall", installer)) return 0;
    MessageBoxW(hwndParent,
        L"Interception 键鼠驱动已卸载。\n\n"
        L"重要：必须重启 Windows 后卸载才会完全生效。",
        L"拦截驱动卸载引导", MB_OK | MB_ICONINFORMATION);
    return 1;
}
