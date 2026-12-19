// 通用打码平台运行时：2Captcha 兼容（in.php/res.php）与 CapSolver 兼容（createTask/getTaskResult）。
// 全部 HTTP 走 WinHTTP；API Key 与 token 只驻内存，不写日志、不回显。
export const CAPTCHA_PLATFORM_RUNTIME = String.raw`
#ifndef LB_CAPTCHA_PLATFORM_RUNTIME_DEFINED
#define LB_CAPTCHA_PLATFORM_RUNTIME_DEFINED
#pragma comment(lib, "winhttp.lib")

namespace LB_CaptchaRuntime {
    struct Client {
        long long id = 0;
        int provider = 0;
        std::wstring baseUrl;
        std::wstring apiKey;
        int timeoutMs = 30000;
        int pollIntervalMs = 3000;
        int maxAttempts = 40;
        bool redact = true;
        int requestCount = 0;
        std::wstring lastError;
        std::wstring lastCost;
        std::mutex mutex;
    };

    static std::mutex& RegistryMutex() { static std::mutex value; return value; }
    static std::map<long long, std::shared_ptr<Client>>& Registry() { static std::map<long long, std::shared_ptr<Client>> value; return value; }
    static long long& NextId() { static long long value = 1; return value; }

    static std::shared_ptr<Client> Acquire(long long clientId) {
        std::lock_guard<std::mutex> lock(RegistryMutex());
        const auto found = Registry().find(clientId);
        return found == Registry().end() ? nullptr : found->second;
    }

    static void DestroyClient(long long clientId) {
        std::lock_guard<std::mutex> lock(RegistryMutex());
        Registry().erase(clientId);
    }

    static std::wstring Utf8ToWide(const std::string& text) {
        if (text.empty()) return L"";
        const int length = MultiByteToWideChar(CP_UTF8, 0, text.data(), static_cast<int>(text.size()), nullptr, 0);
        if (length <= 0) return L"";
        std::wstring out(static_cast<size_t>(length), L'\0');
        MultiByteToWideChar(CP_UTF8, 0, text.data(), static_cast<int>(text.size()), out.data(), length);
        return out;
    }

    static std::string WideToUtf8(const std::wstring& text) {
        if (text.empty()) return std::string();
        const int length = WideCharToMultiByte(CP_UTF8, 0, text.data(), static_cast<int>(text.size()), nullptr, 0, nullptr, nullptr);
        if (length <= 0) return std::string();
        std::string out(static_cast<size_t>(length), '\0');
        WideCharToMultiByte(CP_UTF8, 0, text.data(), static_cast<int>(text.size()), out.data(), length, nullptr, nullptr);
        return out;
    }

    static std::string Base64Encode(const std::vector<unsigned char>& bytes) {
        static const char table[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        std::string out;
        int accumulator = 0, bits = 0;
        for (unsigned char ch : bytes) {
            accumulator = (accumulator << 8) | ch;
            bits += 8;
            while (bits >= 6) {
                bits -= 6;
                out += table[(accumulator >> bits) & 0x3F];
            }
        }
        if (bits > 0) out += table[(accumulator << (6 - bits)) & 0x3F];
        while (out.size() % 4 != 0) out += '=';
        return out;
    }

    static std::string UrlEncode(const std::wstring& text) {
        const std::string utf8 = WideToUtf8(text);
        static const char* hex = "0123456789ABCDEF";
        std::string out;
        for (unsigned char ch : utf8) {
            if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '-' || ch == '_' || ch == '.' || ch == '~') {
                out.push_back(static_cast<char>(ch));
            } else {
                out.push_back('%');
                out.push_back(hex[(ch >> 4) & 0xF]);
                out.push_back(hex[ch & 0xF]);
            }
        }
        return out;
    }

    static unsigned int HexValue(wchar_t ch) {
        if (ch >= L'0' && ch <= L'9') return static_cast<unsigned int>(ch - L'0');
        if (ch >= L'a' && ch <= L'f') return static_cast<unsigned int>(ch - L'a' + 10);
        if (ch >= L'A' && ch <= L'F') return static_cast<unsigned int>(ch - L'A' + 10);
        return 0;
    }

    static void AppendCodePoint(unsigned int codePoint, std::wstring& out) {
        if (codePoint <= 0xFFFF) {
            out.push_back(static_cast<wchar_t>(codePoint));
        } else {
            codePoint -= 0x10000;
            out.push_back(static_cast<wchar_t>(0xD800 + (codePoint >> 10)));
            out.push_back(static_cast<wchar_t>(0xDC00 + (codePoint & 0x3FF)));
        }
    }

    static std::wstring ParseJsonStringAt(const std::wstring& json, size_t quotePosition) {
        std::wstring out;
        size_t position = quotePosition + 1;
        while (position < json.size()) {
            const wchar_t ch = json[position++];
            if (ch == L'"') break;
            if (ch != L'\\') { out.push_back(ch); continue; }
            if (position >= json.size()) break;
            const wchar_t escape = json[position++];
            switch (escape) {
                case L'n': out.push_back(L'\n'); break;
                case L'r': out.push_back(L'\r'); break;
                case L't': out.push_back(L'\t'); break;
                case L'b': out.push_back(L'\b'); break;
                case L'f': out.push_back(L'\f'); break;
                case L'u': {
                    unsigned int value = 0;
                    for (int index = 0; index < 4 && position < json.size(); ++index) value = value * 16 + HexValue(json[position++]);
                    AppendCodePoint(value, out);
                    break;
                }
                default: out.push_back(escape); break;
            }
        }
        return out;
    }

    // 在扁平 JSON 文本里查找 "key" 后的值；只用于平台固定响应形态，找不到返回空。
    static std::wstring JsonField(const std::wstring& json, const wchar_t* key) {
        const std::wstring marker = std::wstring(L"\"") + key + L"\"";
        const size_t keyPosition = json.find(marker);
        if (keyPosition == std::wstring::npos) return L"";
        size_t position = keyPosition + marker.size();
        while (position < json.size() && (json[position] == L' ' || json[position] == L'\t' || json[position] == L'\r' || json[position] == L'\n')) ++position;
        if (position >= json.size() || json[position] != L':') return L"";
        ++position;
        while (position < json.size() && (json[position] == L' ' || json[position] == L'\t' || json[position] == L'\r' || json[position] == L'\n')) ++position;
        if (position >= json.size()) return L"";
        if (json[position] == L'"') return ParseJsonStringAt(json, position);
        const size_t begin = position;
        while (position < json.size() && json[position] != L',' && json[position] != L'}' && json[position] != L']' && json[position] != L'\r' && json[position] != L'\n') ++position;
        std::wstring raw = json.substr(begin, position - begin);
        while (!raw.empty() && (raw.back() == L' ' || raw.back() == L'\t')) raw.pop_back();
        return raw;
    }

    // 取 "key": { ... } 的原始对象文本（花括号配对，忽略字符串内的括号）。
    static std::wstring JsonObjectField(const std::wstring& json, const wchar_t* key) {
        const std::wstring marker = std::wstring(L"\"") + key + L"\"";
        const size_t keyPosition = json.find(marker);
        if (keyPosition == std::wstring::npos) return L"";
        size_t position = json.find(L'{', keyPosition + marker.size());
        if (position == std::wstring::npos) return L"";
        const size_t begin = position;
        int depth = 0;
        bool inString = false, escaped = false;
        for (; position < json.size(); ++position) {
            const wchar_t ch = json[position];
            if (inString) {
                if (escaped) { escaped = false; continue; }
                if (ch == L'\\') { escaped = true; continue; }
                if (ch == L'"') inString = false;
                continue;
            }
            if (ch == L'"') { inString = true; continue; }
            if (ch == L'{') ++depth;
            else if (ch == L'}') {
                --depth;
                if (depth == 0) return json.substr(begin, position - begin + 1);
            }
        }
        return L"";
    }

    static bool CrackBaseUrl(const std::wstring& baseUrl, std::wstring& host, std::wstring& basePath, INTERNET_PORT& port, bool& secure) {
        URL_COMPONENTSW parts = {};
        parts.dwStructSize = sizeof(parts);
        parts.dwHostNameLength = static_cast<DWORD>(-1);
        parts.dwUrlPathLength = static_cast<DWORD>(-1);
        parts.dwSchemeLength = static_cast<DWORD>(-1);
        if (baseUrl.empty() || !WinHttpCrackUrl(baseUrl.c_str(), 0, 0, &parts) || parts.dwHostNameLength == 0) return false;
        host.assign(parts.lpszHostName, parts.dwHostNameLength);
        basePath = parts.dwUrlPathLength ? std::wstring(parts.lpszUrlPath, parts.dwUrlPathLength) : L"";
        while (!basePath.empty() && basePath.back() == L'/') basePath.pop_back();
        secure = parts.nScheme == INTERNET_SCHEME_HTTPS;
        port = parts.nPort;
        return true;
    }

    static bool HttpRequest(Client& client, const std::wstring& path, const std::string& body, const wchar_t* contentType,
                            std::string& response, int& statusCode, std::wstring& error) {
        response.clear();
        statusCode = 0;
        std::wstring host, basePath;
        INTERNET_PORT port = 0;
        bool secure = true;
        if (!CrackBaseUrl(client.baseUrl, host, basePath, port, secure)) {
            error = L"打码平台基础地址无效，应形如 https://api.example.com。";
            return false;
        }
        const std::wstring target = basePath + path;
        HINTERNET session = WinHttpOpen(L"LingBuilderCaptcha/1.0", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                                        WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
        if (!session) { error = L"打码 HTTP 会话创建失败。"; return false; }
        WinHttpSetTimeouts(session, client.timeoutMs, client.timeoutMs, client.timeoutMs, client.timeoutMs);
        HINTERNET connect = WinHttpConnect(session, host.c_str(), port, 0);
        if (!connect) { WinHttpCloseHandle(session); error = L"打码平台连接失败：" + host; return false; }
        const std::wstring method = body.empty() ? L"GET" : L"POST";
        HINTERNET request = WinHttpOpenRequest(connect, method.c_str(), target.c_str(), nullptr,
                                               WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, secure ? WINHTTP_FLAG_SECURE : 0);
        if (!request) { WinHttpCloseHandle(connect); WinHttpCloseHandle(session); error = L"打码 HTTP 请求创建失败。"; return false; }
        ++client.requestCount;
        bool ok = false;
        const std::wstring headers = contentType && *contentType ? std::wstring(L"Content-Type: ") + contentType + L"\r\n" : std::wstring();
        if (body.empty() || WinHttpSendRequest(request, headers.empty() ? WINHTTP_NO_ADDITIONAL_HEADERS : headers.c_str(),
                                                headers.empty() ? 0 : static_cast<DWORD>(-1L),
                                                body.empty() ? nullptr : const_cast<char*>(body.data()),
                                                static_cast<DWORD>(body.size()), static_cast<DWORD>(body.size()), 0)) {
            if (WinHttpReceiveResponse(request, nullptr)) {
                DWORD code = 0, size = sizeof(code);
                WinHttpQueryHeaders(request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                                    WINHTTP_HEADER_NAME_BY_INDEX, &code, &size, WINHTTP_NO_HEADER_INDEX);
                statusCode = static_cast<int>(code);
                DWORD available = 0;
                while (WinHttpQueryDataAvailable(request, &available) && available > 0) {
                    std::string chunk(available, '\0');
                    DWORD read = 0;
                    if (!WinHttpReadData(request, chunk.data(), available, &read) || read == 0) break;
                    chunk.resize(read);
                    response += chunk;
                }
                ok = true;
            } else {
                error = L"打码平台请求失败（网络或 TLS 错误）。";
            }
        } else {
            error = L"打码平台请求发送失败。";
        }
        WinHttpCloseHandle(request);
        WinHttpCloseHandle(connect);
        WinHttpCloseHandle(session);
        return ok;
    }

    static std::wstring Redact(const Client& client, const std::wstring& text) {
        if (!client.redact || text.empty()) return text;
        std::wstring result = text;
        if (!client.apiKey.empty()) {
            size_t position = 0;
            while ((position = result.find(client.apiKey, position)) != std::wstring::npos) {
                result.replace(position, client.apiKey.size(), L"***");
                position += 3;
            }
        }
        return result;
    }

    // ===== 2Captcha 兼容 =====
    static bool TwoCaptchaCreate(Client& client, const std::wstring& method, const std::vector<std::pair<std::wstring, std::wstring>>& fields,
                                 std::wstring& taskId, std::wstring& error) {
        std::string body = "key=" + UrlEncode(client.apiKey) + "&method=" + UrlEncode(method) + "&json=1";
        for (const auto& field : fields) body += "&" + UrlEncode(field.first) + "=" + UrlEncode(field.second);
        std::string response;
        int status = 0;
        if (!HttpRequest(client, L"/in.php", body, L"application/x-www-form-urlencoded", response, status, error)) return false;
        const std::wstring json = Utf8ToWide(response);
        if (JsonField(json, L"status") != L"1") {
            const std::wstring reason = JsonField(json, L"request");
            error = L"打码平台拒绝创建任务（HTTP " + std::to_wstring(status) + L"）：" + (reason.empty() ? L"未知原因" : Redact(client, reason));
            return false;
        }
        taskId = JsonField(json, L"request");
        if (taskId.empty()) { error = L"打码平台没有返回任务编号。"; return false; }
        return true;
    }

    static bool TwoCaptchaPoll(Client& client, const std::wstring& taskId, std::wstring& result, std::wstring& cost, std::wstring& error) {
        for (int attempt = 0; attempt < client.maxAttempts; ++attempt) {
            if (attempt > 0) Sleep(static_cast<DWORD>(client.pollIntervalMs));
            const std::wstring path = L"/res.php?key=" + Utf8ToWide(UrlEncode(client.apiKey)) + L"&action=get&id=" + taskId + L"&json=1";
            std::string response;
            int status = 0;
            if (!HttpRequest(client, path, std::string(), nullptr, response, status, error)) return false;
            const std::wstring json = Utf8ToWide(response);
            const std::wstring state = JsonField(json, L"status");
            if (state == L"1") {
                result = JsonField(json, L"request");
                cost = JsonField(json, L"cost");
                return !result.empty();
            }
            const std::wstring reason = JsonField(json, L"request");
            if (reason.find(L"NOT_READY") == std::wstring::npos && reason.find(L"CAPCHA_NOT_READY") == std::wstring::npos) {
                error = L"打码平台返回失败：" + Redact(client, reason.empty() ? L"未知原因" : reason);
                return false;
            }
        }
        error = L"打码任务在 " + std::to_wstring(client.maxAttempts) + L" 次轮询内未完成。";
        return false;
    }

    // ===== CapSolver 兼容 =====
    static bool CapSolverCreate(Client& client, const std::wstring& taskJson, std::wstring& taskId, std::wstring& error) {
        const std::string body = WideToUtf8(L"{\"clientKey\":\"" + client.apiKey + L"\",\"task\":" + taskJson + L"}");
        std::string response;
        int status = 0;
        if (!HttpRequest(client, L"/createTask", body, L"application/json", response, status, error)) return false;
        const std::wstring json = Utf8ToWide(response);
        if (JsonField(json, L"errorId") != L"0") {
            const std::wstring reason = JsonField(json, L"errorDescription");
            error = L"打码平台拒绝创建任务（HTTP " + std::to_wstring(status) + L"）：" + Redact(client, reason.empty() ? L"未知原因" : reason);
            return false;
        }
        taskId = JsonField(json, L"taskId");
        if (taskId.empty()) { error = L"打码平台没有返回任务编号。"; return false; }
        return true;
    }

    static bool CapSolverPoll(Client& client, const std::wstring& taskId, std::wstring& result, std::wstring& cost, std::wstring& error) {
        for (int attempt = 0; attempt < client.maxAttempts; ++attempt) {
            if (attempt > 0) Sleep(static_cast<DWORD>(client.pollIntervalMs));
            const std::string body = WideToUtf8(L"{\"clientKey\":\"" + client.apiKey + L"\",\"taskId\":\"" + taskId + L"\"}");
            std::string response;
            int status = 0;
            if (!HttpRequest(client, L"/getTaskResult", body, L"application/json", response, status, error)) return false;
            const std::wstring json = Utf8ToWide(response);
            if (JsonField(json, L"errorId") != L"0") {
                const std::wstring reason = JsonField(json, L"errorDescription");
                error = L"打码平台返回失败：" + Redact(client, reason.empty() ? L"未知原因" : reason);
                return false;
            }
            const std::wstring state = JsonField(json, L"status");
            if (state == L"ready") {
                const std::wstring solution = JsonObjectField(json, L"solution");
                result = JsonField(solution.empty() ? json : solution, L"token");
                if (result.empty()) result = JsonField(solution.empty() ? json : solution, L"gRecaptchaResponse");
                if (result.empty()) result = solution;
                cost = JsonField(json, L"cost");
                return !result.empty();
            }
        }
        error = L"打码任务在 " + std::to_wstring(client.maxAttempts) + L" 次轮询内未完成。";
        return false;
    }
}

long long 打码_创建客户端(int provider, const wchar_t* baseUrl, const wchar_t* apiKey, int timeoutMs) {
    const std::wstring address = baseUrl ? baseUrl : L"";
    const std::wstring key = apiKey ? apiKey : L"";
    if (provider != 0 && provider != 1) return 0;
    if (address.rfind(L"http://", 0) != 0 && address.rfind(L"https://", 0) != 0) return 0;
    if (key.empty()) return 0;
    auto client = std::make_shared<LB_CaptchaRuntime::Client>();
    client->provider = provider;
    client->baseUrl = address;
    client->apiKey = key;
    client->timeoutMs = timeoutMs >= 1000 && timeoutMs <= 120000 ? timeoutMs : 30000;
    std::lock_guard<std::mutex> lock(LB_CaptchaRuntime::RegistryMutex());
    client->id = LB_CaptchaRuntime::NextId()++;
    LB_CaptchaRuntime::Registry()[client->id] = client;
    return client->id;
}

void 打码_销毁客户端(long long clientId) { LB_CaptchaRuntime::DestroyClient(clientId); }

bool 打码_设置轮询(long long clientId, int intervalMs, int maxAttempts) {
    auto client = LB_CaptchaRuntime::Acquire(clientId);
    if (!client) return false;
    std::lock_guard<std::mutex> lock(client->mutex);
    if (intervalMs < 500 || intervalMs > 30000 || maxAttempts < 1 || maxAttempts > 600) {
        client->lastError = L"打码轮询间隔必须在 500 到 30000 毫秒、最大尝试必须在 1 到 600 次之间。";
        return false;
    }
    client->pollIntervalMs = intervalMs;
    client->maxAttempts = maxAttempts;
    return true;
}

bool 打码_设置脱敏(long long clientId, bool redact) {
    auto client = LB_CaptchaRuntime::Acquire(clientId);
    if (!client) return false;
    std::lock_guard<std::mutex> lock(client->mutex);
    client->redact = redact;
    return true;
}

static std::wstring LB_CaptchaRunTask(long long clientId, const std::wstring& taskKind, const std::wstring& taskJson,
                                      const std::wstring& imageMethod, const std::vector<std::pair<std::wstring, std::wstring>>& twoCaptchaFields) {
    auto client = LB_CaptchaRuntime::Acquire(clientId);
    if (!client) return LB_ReturnText(L"");
    std::lock_guard<std::mutex> lock(client->mutex);
    client->lastError.clear();
    client->lastCost.clear();
    std::wstring taskId, result, cost, error;
    bool created = false;
    if (client->provider == 0) {
        created = LB_CaptchaRuntime::TwoCaptchaCreate(*client, imageMethod, twoCaptchaFields, taskId, error);
    } else {
        created = LB_CaptchaRuntime::CapSolverCreate(*client, taskJson, taskId, error);
    }
    if (!created) { client->lastError = error; return LB_ReturnText(L""); }
    bool done = false;
    if (client->provider == 0) done = LB_CaptchaRuntime::TwoCaptchaPoll(*client, taskId, result, cost, error);
    else done = LB_CaptchaRuntime::CapSolverPoll(*client, taskId, result, cost, error);
    if (!done) {
        client->lastError = error.empty() ? L"打码任务失败。" : error;
        return LB_ReturnText(L"");
    }
    client->lastCost = LB_CaptchaRuntime::Redact(*client, cost);
    (void)taskKind;
    return LB_ReturnText(result);
}

static bool LB_CaptchaReadFile(const std::wstring& path, std::vector<unsigned char>& bytes) {
    HANDLE file = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, 0, nullptr);
    if (file == INVALID_HANDLE_VALUE) return false;
    LARGE_INTEGER size = {};
    if (!GetFileSizeEx(file, &size) || size.QuadPart <= 0 || size.QuadPart > 20 * 1024 * 1024) { CloseHandle(file); return false; }
    bytes.resize(static_cast<size_t>(size.QuadPart));
    DWORD read = 0;
    const bool ok = ReadFile(file, bytes.data(), static_cast<DWORD>(bytes.size()), &read, nullptr) != FALSE && read == bytes.size();
    CloseHandle(file);
    return ok;
}

const wchar_t* 打码_识别图片(long long clientId, const wchar_t* path, const wchar_t* captchaType) {
    auto client = LB_CaptchaRuntime::Acquire(clientId);
    if (!client) return LB_ReturnText(L"");
    std::vector<unsigned char> bytes;
    {
        std::lock_guard<std::mutex> lock(client->mutex);
        client->lastError.clear();
        if (!path || !*path) { client->lastError = L"图片路径不能为空。"; return LB_ReturnText(L""); }
        if (!LB_CaptchaReadFile(path, bytes)) { client->lastError = L"图片读取失败：文件不存在、为空或超过 20MB。"; return LB_ReturnText(L""); }
    }
    const std::string base64 = LB_CaptchaRuntime::Base64Encode(bytes);
    const std::wstring type = captchaType && *captchaType ? captchaType : L"ImageToTextTask";
    const std::wstring taskJson = L"{\"type\":\"" + type + L"\",\"body\":\"" + LB_CaptchaRuntime::Utf8ToWide(base64) + L"\"}";
    std::vector<std::pair<std::wstring, std::wstring>> fields = {{L"body", LB_CaptchaRuntime::Utf8ToWide(base64)}};
    return LB_ReturnText(LB_CaptchaRunTask(clientId, L"image", taskJson, L"base64", fields));
}

const wchar_t* 打码_识别图片字节集(long long clientId, const std::vector<unsigned char>& bytes, const wchar_t* captchaType) {
    auto client = LB_CaptchaRuntime::Acquire(clientId);
    if (!client) return LB_ReturnText(L"");
    {
        std::lock_guard<std::mutex> lock(client->mutex);
        client->lastError.clear();
        if (bytes.empty()) { client->lastError = L"图片字节集不能为空。"; return LB_ReturnText(L""); }
        if (bytes.size() > 20 * 1024 * 1024) { client->lastError = L"图片字节集不能超过 20MB。"; return LB_ReturnText(L""); }
    }
    const std::string base64 = LB_CaptchaRuntime::Base64Encode(bytes);
    const std::wstring type = captchaType && *captchaType ? captchaType : L"ImageToTextTask";
    const std::wstring taskJson = L"{\"type\":\"" + type + L"\",\"body\":\"" + LB_CaptchaRuntime::Utf8ToWide(base64) + L"\"}";
    std::vector<std::pair<std::wstring, std::wstring>> fields = {{L"body", LB_CaptchaRuntime::Utf8ToWide(base64)}};
    return LB_ReturnText(LB_CaptchaRunTask(clientId, L"image", taskJson, L"base64", fields));
}

static std::wstring LB_CaptchaBuildCapsolverTask(const wchar_t* type, const wchar_t* websiteUrl, const wchar_t* websiteKey,
                                                 const wchar_t* proxy, const wchar_t* userAgent) {
    std::wstring json = L"{\"type\":\"" + std::wstring(type) + L"\"";
    if (websiteUrl && *websiteUrl) json += L",\"websiteURL\":\"" + std::wstring(websiteUrl) + L"\"";
    if (websiteKey && *websiteKey) json += L",\"websiteKey\":\"" + std::wstring(websiteKey) + L"\"";
    if (proxy && *proxy) json += L",\"proxy\":\"" + std::wstring(proxy) + L"\"";
    if (userAgent && *userAgent) json += L",\"userAgent\":\"" + std::wstring(userAgent) + L"\"";
    json += L"}";
    return json;
}

const wchar_t* 打码_过Turnstile(long long clientId, const wchar_t* siteKey, const wchar_t* pageUrl, const wchar_t* proxy, const wchar_t* userAgent) {
    auto client = LB_CaptchaRuntime::Acquire(clientId);
    if (!client) return LB_ReturnText(L"");
    const bool hasProxy = proxy && *proxy;
    const std::wstring type = hasProxy ? L"AntiTurnstileTask" : L"AntiTurnstileTaskProxyLess";
    const std::wstring taskJson = LB_CaptchaBuildCapsolverTask(type.c_str(), pageUrl, siteKey, proxy, userAgent);
    std::vector<std::pair<std::wstring, std::wstring>> fields = {
        {L"sitekey", siteKey ? siteKey : L""},
        {L"pageurl", pageUrl ? pageUrl : L""}
    };
    if (hasProxy) fields.push_back({L"proxy", proxy});
    if (userAgent && *userAgent) fields.push_back({L"useragent", userAgent});
    return LB_ReturnText(LB_CaptchaRunTask(clientId, L"turnstile", taskJson, L"turnstile", fields));
}

const wchar_t* 打码_过Cloudflare(long long clientId, const wchar_t* pageUrl, const wchar_t* proxy, const wchar_t* userAgent) {
    auto client = LB_CaptchaRuntime::Acquire(clientId);
    if (!client) return LB_ReturnText(L"");
    const std::wstring taskJson = LB_CaptchaBuildCapsolverTask(L"AntiCloudflareTask", pageUrl, L"", proxy, userAgent);
    std::vector<std::pair<std::wstring, std::wstring>> fields = {{L"pageurl", pageUrl ? pageUrl : L""}};
    if (proxy && *proxy) fields.push_back({L"proxy", proxy});
    if (userAgent && *userAgent) fields.push_back({L"useragent", userAgent});
    return LB_ReturnText(LB_CaptchaRunTask(clientId, L"cloudflare", taskJson, L"cloudflare", fields));
}

const wchar_t* 打码_过Arkose(long long clientId, const wchar_t* publicKey, const wchar_t* pageUrl, const wchar_t* proxy, const wchar_t* userAgent) {
    auto client = LB_CaptchaRuntime::Acquire(clientId);
    if (!client) return LB_ReturnText(L"");
    const bool hasProxy = proxy && *proxy;
    const std::wstring type = hasProxy ? L"FunCaptchaTask" : L"FunCaptchaTaskProxyLess";
    const std::wstring taskJson = LB_CaptchaBuildCapsolverTask(type.c_str(), pageUrl, publicKey, proxy, userAgent);
    std::vector<std::pair<std::wstring, std::wstring>> fields = {
        {L"publickey", publicKey ? publicKey : L""},
        {L"pageurl", pageUrl ? pageUrl : L""}
    };
    if (hasProxy) fields.push_back({L"proxy", proxy});
    if (userAgent && *userAgent) fields.push_back({L"useragent", userAgent});
    return LB_ReturnText(LB_CaptchaRunTask(clientId, L"arkose", taskJson, L"funcaptcha", fields));
}

const wchar_t* 打码_取余额(long long clientId) {
    auto client = LB_CaptchaRuntime::Acquire(clientId);
    if (!client) return LB_ReturnText(L"");
    std::lock_guard<std::mutex> lock(client->mutex);
    client->lastError.clear();
    std::string response;
    int status = 0;
    std::wstring error;
    bool ok = false;
    if (client->provider == 0) {
        const std::wstring path = L"/res.php?key=" + LB_CaptchaRuntime::Utf8ToWide(LB_CaptchaRuntime::UrlEncode(client->apiKey)) + L"&action=getbalance&json=1";
        ok = LB_CaptchaRuntime::HttpRequest(*client, path, std::string(), nullptr, response, status, error);
        if (ok) {
            const std::wstring json = LB_CaptchaRuntime::Utf8ToWide(response);
            if (LB_CaptchaRuntime::JsonField(json, L"status") == L"1") return LB_ReturnText(LB_CaptchaRuntime::JsonField(json, L"request"));
            error = L"打码平台拒绝查询余额：" + LB_CaptchaRuntime::JsonField(json, L"request");
            ok = false;
        }
    } else {
        const std::string body = LB_CaptchaRuntime::WideToUtf8(L"{\"clientKey\":\"" + client->apiKey + L"\"}");
        ok = LB_CaptchaRuntime::HttpRequest(*client, L"/getBalance", body, L"application/json", response, status, error);
        if (ok) return LB_ReturnText(LB_CaptchaRuntime::Utf8ToWide(response));
    }
    if (!ok) client->lastError = error.empty() ? L"打码余额查询失败。" : error;
    return LB_ReturnText(L"");
}

const wchar_t* 打码_取最近费用(long long clientId) {
    auto client = LB_CaptchaRuntime::Acquire(clientId);
    if (!client) return LB_ReturnText(L"");
    std::lock_guard<std::mutex> lock(client->mutex);
    return LB_ReturnText(client->lastCost);
}

int 打码_取请求次数(long long clientId) {
    auto client = LB_CaptchaRuntime::Acquire(clientId);
    if (!client) return 0;
    std::lock_guard<std::mutex> lock(client->mutex);
    return client->requestCount;
}

const wchar_t* 打码_取错误(long long clientId) {
    auto client = LB_CaptchaRuntime::Acquire(clientId);
    if (!client) return LB_ReturnText(L"");
    std::lock_guard<std::mutex> lock(client->mutex);
    return LB_ReturnText(client->lastError);
}
#endif
`;
