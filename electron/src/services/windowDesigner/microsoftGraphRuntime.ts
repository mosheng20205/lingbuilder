import { InstalledModule } from '../modules/types';

/**
 * lingbuilder.net.microsoft-graph 的生成式 C++ 运行时。
 *
 * 只在项目启用 lingbuilder.net.microsoft-graph 时注入 lingbuilder_runtime.h。
 * 实现边界：
 * - OAuth 2.0 授权码 + PKCE（S256），默认公共客户端作用域 offline_access User.Read Mail.ReadWrite Mail.Send；
 * - 本地环回回调监听 http://localhost:<port>，打开系统默认浏览器等待用户登录；
 * - Refresh Token 与 Access Token 以 DPAPI 当前用户密文保存，默认 %LOCALAPPDATA%\LingBuilder\MicrosoftGraph\session.bin；
 * - Graph v1.0 REST 调用全部走 WinHTTP，不依赖 HTTP 客户端模块；
 * - 发送附件：小文件直接附件接口，大文件自动走 createUploadSession，失败清理草稿；
 * - 测试可通过环境变量 LINGBUILDER_GRAPH_AUTH_BASE / LINGBUILDER_GRAPH_API_BASE 指向本地回环服务。
 */
export const MICROSOFT_GRAPH_RUNTIME = String.raw`
#pragma comment(lib, "winhttp.lib")
#pragma comment(lib, "crypt32.lib")
#pragma comment(lib, "bcrypt.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "ws2_32.lib")

namespace LB_GraphRuntime {

constexpr size_t kMaxJsonChars = 32u * 1024u * 1024u;
constexpr size_t kMaxJsonDepth = 256u;
constexpr size_t kMaxResponseBytes = 32u * 1024u * 1024u;
constexpr size_t kSimpleAttachmentLimit = 3u * 1024u * 1024u;
constexpr size_t kUploadChunkSize = 10u * 1024u * 1024u; // 32 * 320 KiB，满足 Graph 分块对齐要求
constexpr size_t kMaxAttachmentBytes = 100u * 1024u * 1024u;
constexpr DWORD kLoginTimeoutMilliseconds = 300000;
constexpr const wchar_t* kDefaultScope = L"offline_access User.Read Mail.ReadWrite Mail.Send";

static thread_local std::wstring g_error;

static void ClearError() { g_error.clear(); }
static bool Fail(const std::wstring& message) { g_error = message; return false; }

static std::wstring Trim(const std::wstring& value) {
    size_t first = 0, last = value.size();
    while (first < last && iswspace(value[first])) ++first;
    while (last > first && iswspace(value[last - 1])) --last;
    return value.substr(first, last - first);
}

static std::wstring ToLower(std::wstring value) {
    for (wchar_t& ch : value) ch = static_cast<wchar_t>(towlower(ch));
    return value;
}

static std::wstring ReplaceAll(std::wstring value, const std::wstring& from, const std::wstring& to) {
    if (from.empty()) return value;
    size_t position = 0;
    while ((position = value.find(from, position)) != std::wstring::npos) {
        value.replace(position, from.size(), to);
        position += to.size();
    }
    return value;
}

static std::vector<unsigned char> EncodeUtf8Bytes(const std::wstring& value) {
    if (value.empty()) return {};
    const int size = WideCharToMultiByte(CP_UTF8, 0, value.data(), static_cast<int>(value.size()), nullptr, 0, nullptr, nullptr);
    if (size <= 0) return {};
    std::vector<unsigned char> result(static_cast<size_t>(size));
    WideCharToMultiByte(CP_UTF8, 0, value.data(), static_cast<int>(value.size()), reinterpret_cast<char*>(result.data()), size, nullptr, nullptr);
    return result;
}

static std::string EncodeUtf8(const std::wstring& value) {
    const auto bytes = EncodeUtf8Bytes(value);
    return bytes.empty() ? std::string() : std::string(reinterpret_cast<const char*>(bytes.data()), bytes.size());
}

static std::wstring DecodeUtf8Bytes(const unsigned char* data, size_t size) {
    if (!data || size == 0) return {};
    const int length = MultiByteToWideChar(CP_UTF8, 0, reinterpret_cast<const char*>(data), static_cast<int>(size), nullptr, 0);
    if (length <= 0) return {};
    std::wstring result(static_cast<size_t>(length), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, reinterpret_cast<const char*>(data), static_cast<int>(size), result.data(), length);
    return result;
}

static std::wstring DecodeUtf8(const std::string& value) {
    return DecodeUtf8Bytes(reinterpret_cast<const unsigned char*>(value.data()), value.size());
}

static std::wstring UrlEncode(const std::wstring& value) {
    static constexpr wchar_t hex[] = L"0123456789ABCDEF";
    const std::string bytes = EncodeUtf8(value);
    std::wstring result;
    result.reserve(bytes.size() * 3);
    for (unsigned char ch : bytes) {
        const bool unreserved = (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z')
            || (ch >= '0' && ch <= '9') || ch == '-' || ch == '_' || ch == '.' || ch == '~';
        if (unreserved) {
            result.push_back(static_cast<wchar_t>(ch));
        } else {
            result.push_back(L'%');
            result.push_back(hex[(ch >> 4) & 15]);
            result.push_back(hex[ch & 15]);
        }
    }
    return result;
}

static int HexValue(wchar_t ch) {
    if (ch >= L'0' && ch <= L'9') return ch - L'0';
    if (ch >= L'a' && ch <= L'f') return ch - L'a' + 10;
    if (ch >= L'A' && ch <= L'F') return ch - L'A' + 10;
    return -1;
}

static std::string UrlDecodeBytes(const std::wstring& value) {
    std::string result;
    for (size_t index = 0; index < value.size(); ++index) {
        if (value[index] == L'+') { result.push_back(' '); continue; }
        if (value[index] == L'%' && index + 2 < value.size()) {
            const int high = HexValue(value[index + 1]), low = HexValue(value[index + 2]);
            if (high >= 0 && low >= 0) {
                result.push_back(static_cast<char>((high << 4) | low));
                index += 2;
                continue;
            }
        }
        const std::string encoded = EncodeUtf8(std::wstring(1, value[index]));
        result.append(encoded);
    }
    return result;
}

static std::wstring UrlDecode(const std::wstring& value) {
    return DecodeUtf8(UrlDecodeBytes(value));
}

static std::wstring Base64Encode(const unsigned char* data, size_t size) {
    static constexpr char alphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string output;
    output.reserve(((size + 2) / 3) * 4);
    for (size_t offset = 0; offset < size; offset += 3) {
        unsigned int block = static_cast<unsigned int>(data[offset]) << 16;
        if (offset + 1 < size) block |= static_cast<unsigned int>(data[offset + 1]) << 8;
        if (offset + 2 < size) block |= static_cast<unsigned int>(data[offset + 2]);
        output.push_back(alphabet[(block >> 18) & 63]);
        output.push_back(alphabet[(block >> 12) & 63]);
        output.push_back(offset + 1 < size ? alphabet[(block >> 6) & 63] : '=');
        output.push_back(offset + 2 < size ? alphabet[block & 63] : '=');
    }
    return DecodeUtf8(output);
}

static std::wstring Base64UrlEncode(const unsigned char* data, size_t size) {
    static constexpr char alphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    std::string output;
    output.reserve(((size + 2) / 3) * 4);
    for (size_t offset = 0; offset < size; offset += 3) {
        unsigned int block = static_cast<unsigned int>(data[offset]) << 16;
        if (offset + 1 < size) block |= static_cast<unsigned int>(data[offset + 1]) << 8;
        if (offset + 2 < size) block |= static_cast<unsigned int>(data[offset + 2]);
        output.push_back(alphabet[(block >> 18) & 63]);
        output.push_back(alphabet[(block >> 12) & 63]);
        if (offset + 1 < size) output.push_back(alphabet[(block >> 6) & 63]);
        if (offset + 2 < size) output.push_back(alphabet[block & 63]);
    }
    return DecodeUtf8(output);
}
static int Base64Value(char ch) {
    if (ch >= 'A' && ch <= 'Z') return ch - 'A';
    if (ch >= 'a' && ch <= 'z') return ch - 'a' + 26;
    if (ch >= '0' && ch <= '9') return ch - '0' + 52;
    if (ch == '+') return 62;
    if (ch == '/') return 63;
    return -1;
}

static bool Base64Decode(const std::string& input, std::vector<unsigned char>& output) {
    output.clear();
    if (input.size() % 4 != 0) return false;
    for (size_t offset = 0; offset < input.size(); offset += 4) {
        const int a = Base64Value(input[offset]);
        const int b = Base64Value(input[offset + 1]);
        const int c = input[offset + 2] == '=' ? -2 : Base64Value(input[offset + 2]);
        const int d = input[offset + 3] == '=' ? -2 : Base64Value(input[offset + 3]);
        if (a < 0 || b < 0 || c == -1 || d == -1 || (c == -2 && d != -2)) return false;
        const unsigned int block = (static_cast<unsigned int>(a) << 18) | (static_cast<unsigned int>(b) << 12)
            | (static_cast<unsigned int>((std::max)(0, c)) << 6) | static_cast<unsigned int>((std::max)(0, d));
        output.push_back(static_cast<unsigned char>((block >> 16) & 255));
        if (c >= 0) output.push_back(static_cast<unsigned char>((block >> 8) & 255));
        if (d >= 0) output.push_back(static_cast<unsigned char>(block & 255));
    }
    return true;
}

namespace Json {
enum class Kind { Null, Boolean, Number, String, Array, Object };

struct Value {
    Kind kind = Kind::Null;
    bool boolean = false;
    std::wstring number;
    std::wstring text;
    std::vector<Value> array;
    std::vector<std::pair<std::wstring, Value>> object;

    static Value MakeNull() { return {}; }
    static Value MakeBoolean(bool value) { Value result; result.kind = Kind::Boolean; result.boolean = value; return result; }
    static Value MakeNumber(std::wstring value) { Value result; result.kind = Kind::Number; result.number = std::move(value); return result; }
    static Value MakeString(std::wstring value) { Value result; result.kind = Kind::String; result.text = std::move(value); return result; }
    static Value MakeArray() { Value result; result.kind = Kind::Array; return result; }
    static Value MakeObject() { Value result; result.kind = Kind::Object; return result; }
};

static const Value* Find(const Value& value, const std::wstring& key) {
    if (value.kind != Kind::Object) return nullptr;
    for (auto iterator = value.object.rbegin(); iterator != value.object.rend(); ++iterator) {
        if (iterator->first == key) return &iterator->second;
    }
    return nullptr;
}

static void Set(Value& value, const std::wstring& key, Value replacement) {
    if (value.kind != Kind::Object) value = Value::MakeObject();
    for (auto iterator = value.object.rbegin(); iterator != value.object.rend(); ++iterator) {
        if (iterator->first == key) { iterator->second = std::move(replacement); return; }
    }
    value.object.emplace_back(key, std::move(replacement));
}

class Parser {
public:
    explicit Parser(const std::wstring& source) : source_(source) {}

    bool Parse(Value& output) {
        if (source_.size() > kMaxJsonChars) return Fail(L"JSON 文本超过 32 MiB 安全上限");
        SkipWhitespace();
        if (!ParseValue(output, 0)) return false;
        SkipWhitespace();
        if (index_ != source_.size()) return Fail(L"JSON 根值后包含无效字符");
        return true;
    }

    const std::wstring& Error() const { return error_; }

private:
    bool Fail(const wchar_t* message) {
        if (error_.empty()) error_ = std::wstring(message) + L"（位置 " + std::to_wstring(index_ + 1) + L"）。";
        return false;
    }

    void SkipWhitespace() {
        if (index_ == 0 && !source_.empty() && source_[0] == 0xfeff) ++index_;
        while (index_ < source_.size() && iswspace(source_[index_])) ++index_;
    }

    bool Take(wchar_t expected) {
        SkipWhitespace();
        if (index_ >= source_.size() || source_[index_] != expected) return false;
        ++index_;
        return true;
    }

    bool ParseValue(Value& output, size_t depth) {
        if (depth > kMaxJsonDepth) return Fail(L"JSON 嵌套层级超过 256 层安全上限");
        SkipWhitespace();
        if (index_ >= source_.size()) return Fail(L"JSON 缺少值");
        switch (source_[index_]) {
            case L'{': return ParseObject(output, depth + 1);
            case L'[': return ParseArray(output, depth + 1);
            case L'"': {
                std::wstring text;
                if (!ParseString(text)) return false;
                output = Value::MakeString(std::move(text));
                return true;
            }
            case L't': return ParseLiteral(L"true", Value::MakeBoolean(true), output);
            case L'f': return ParseLiteral(L"false", Value::MakeBoolean(false), output);
            case L'n': return ParseLiteral(L"null", Value::MakeNull(), output);
            default: return ParseNumber(output);
        }
    }

    bool ParseLiteral(const wchar_t* literal, Value value, Value& output) {
        const size_t length = wcslen(literal);
        if (source_.compare(index_, length, literal) != 0) return Fail(L"JSON 字面量无效");
        index_ += length;
        output = std::move(value);
        return true;
    }

    bool ParseHexUnit(unsigned int& value) {
        if (source_.size() - index_ < 4) return Fail(L"JSON Unicode 转义不完整");
        value = 0;
        for (size_t offset = 0; offset < 4; ++offset) {
            const int digit = HexValue(source_[index_ + offset]);
            if (digit < 0) return Fail(L"JSON Unicode 转义包含非十六进制字符");
            value = (value << 4) | static_cast<unsigned int>(digit);
        }
        index_ += 4;
        return true;
    }

    bool ParseString(std::wstring& output) {
        SkipWhitespace();
        if (index_ >= source_.size() || source_[index_++] != L'"') return Fail(L"JSON 字符串缺少起始引号");
        output.clear();
        while (index_ < source_.size()) {
            wchar_t character = source_[index_++];
            if (character == L'"') return true;
            if (character < 0x20) return Fail(L"JSON 字符串包含控制字符");
            if (character != L'\\') { output.push_back(character); continue; }
            if (index_ >= source_.size()) return Fail(L"JSON 字符串转义不完整");
            switch (source_[index_++]) {
                case L'"': output.push_back(L'"'); break;
                case L'\\': output.push_back(L'\\'); break;
                case L'/': output.push_back(L'/'); break;
                case L'b': output.push_back(L'\b'); break;
                case L'f': output.push_back(L'\f'); break;
                case L'n': output.push_back(L'\n'); break;
                case L'r': output.push_back(L'\r'); break;
                case L't': output.push_back(L'\t'); break;
                case L'u': {
                    unsigned int codeUnit = 0;
                    if (!ParseHexUnit(codeUnit)) return false;
                    if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
                        if (source_.size() - index_ < 6 || source_[index_] != L'\\' || source_[index_ + 1] != L'u') return Fail(L"JSON 高代理项缺少低代理项");
                        index_ += 2;
                        unsigned int low = 0;
                        if (!ParseHexUnit(low)) return false;
                        if (low < 0xdc00 || low > 0xdfff) return Fail(L"JSON 高代理项后的低代理项无效");
                        output.push_back(static_cast<wchar_t>(codeUnit));
                        output.push_back(static_cast<wchar_t>(low));
                    } else if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
                        return Fail(L"JSON 出现未配对的低代理项");
                    } else {
                        output.push_back(static_cast<wchar_t>(codeUnit));
                    }
                    break;
                }
                default: return Fail(L"JSON 字符串使用了不支持的转义字符");
            }
        }
        return Fail(L"JSON 字符串缺少结束引号");
    }

    bool ParseNumber(Value& output) {
        const size_t start = index_;
        if (source_[index_] == L'-') ++index_;
        if (index_ >= source_.size()) return Fail(L"JSON 数字不完整");
        if (source_[index_] == L'0') {
            ++index_;
            if (index_ < source_.size() && iswdigit(source_[index_])) return Fail(L"JSON 数字不允许前导零");
        } else {
            if (source_[index_] < L'1' || source_[index_] > L'9') return Fail(L"JSON 值不是合法数字");
            while (index_ < source_.size() && iswdigit(source_[index_])) ++index_;
        }
        if (index_ < source_.size() && source_[index_] == L'.') {
            ++index_;
            const size_t fractionStart = index_;
            while (index_ < source_.size() && iswdigit(source_[index_])) ++index_;
            if (fractionStart == index_) return Fail(L"JSON 小数点后缺少数字");
        }
        if (index_ < source_.size() && (source_[index_] == L'e' || source_[index_] == L'E')) {
            ++index_;
            if (index_ < source_.size() && (source_[index_] == L'+' || source_[index_] == L'-')) ++index_;
            const size_t exponentStart = index_;
            while (index_ < source_.size() && iswdigit(source_[index_])) ++index_;
            if (exponentStart == index_) return Fail(L"JSON 指数部分缺少数字");
        }
        output = Value::MakeNumber(source_.substr(start, index_ - start));
        return true;
    }

    bool ParseObject(Value& output, size_t depth) {
        if (!Take(L'{')) return Fail(L"JSON 对象缺少起始花括号");
        output = Value::MakeObject();
        SkipWhitespace();
        if (index_ < source_.size() && source_[index_] == L'}') { ++index_; return true; }
        while (true) {
            std::wstring key;
            if (!ParseString(key)) return false;
            if (!Take(L':')) return Fail(L"JSON 对象成员缺少冒号");
            Value item;
            if (!ParseValue(item, depth)) return false;
            Set(output, key, std::move(item));
            SkipWhitespace();
            if (index_ < source_.size() && source_[index_] == L'}') { ++index_; return true; }
            if (!Take(L',')) return Fail(L"JSON 对象成员之间缺少逗号");
            SkipWhitespace();
        }
    }

    bool ParseArray(Value& output, size_t depth) {
        if (!Take(L'[')) return Fail(L"JSON 数组缺少起始方括号");
        output = Value::MakeArray();
        SkipWhitespace();
        if (index_ < source_.size() && source_[index_] == L']') { ++index_; return true; }
        while (true) {
            Value item;
            if (!ParseValue(item, depth)) return false;
            output.array.push_back(std::move(item));
            SkipWhitespace();
            if (index_ < source_.size() && source_[index_] == L']') { ++index_; return true; }
            if (!Take(L',')) return Fail(L"JSON 数组元素之间缺少逗号");
            SkipWhitespace();
        }
    }

    const std::wstring& source_;
    size_t index_ = 0;
    std::wstring error_;
};

static bool Parse(const std::wstring& source, Value& output) {
    Parser parser(source);
    if (parser.Parse(output)) return true;
    g_error = parser.Error().empty() ? L"JSON 解析失败。" : parser.Error();
    return false;
}

static std::wstring String(const Value& object, const std::wstring& key, const std::wstring& fallback = L"") {
    const Value* value = Find(object, key);
    return value && value->kind == Kind::String ? value->text : fallback;
}

static long long Integer(const Value& object, const std::wstring& key, long long fallback = 0) {
    const Value* value = Find(object, key);
    if (!value) return fallback;
    if (value->kind == Kind::Number) {
        wchar_t* end = nullptr;
        const long long parsed = wcstoll(value->number.c_str(), &end, 10);
        return end && *end == 0 ? parsed : fallback;
    }
    if (value->kind == Kind::String) {
        wchar_t* end = nullptr;
        const long long parsed = wcstoll(value->text.c_str(), &end, 10);
        return end && *end == 0 ? parsed : fallback;
    }
    return fallback;
}

static bool Boolean(const Value& object, const std::wstring& key, bool fallback = false) {
    const Value* value = Find(object, key);
    return value && value->kind == Kind::Boolean ? value->boolean : fallback;
}
} // namespace Json
static std::wstring JsonEscape(const std::wstring& value) {
    std::wstring result;
    result.reserve(value.size() + 8);
    for (wchar_t ch : value) {
        switch (ch) {
            case L'"': result += L"\\\""; break;
            case L'\\': result += L"\\\\"; break;
            case L'\b': result += L"\\b"; break;
            case L'\f': result += L"\\f"; break;
            case L'\n': result += L"\\n"; break;
            case L'\r': result += L"\\r"; break;
            case L'\t': result += L"\\t"; break;
            default:
                if (ch < 0x20) {
                    static constexpr wchar_t hex[] = L"0123456789abcdef";
                    result += L"\\u00";
                    result.push_back(hex[(ch >> 4) & 15]);
                    result.push_back(hex[ch & 15]);
                } else {
                    result.push_back(ch);
                }
        }
    }
    return result;
}

static std::wstring JsonQuote(const std::wstring& value) {
    return L"\"" + JsonEscape(value) + L"\"";
}

static std::wstring TextToHtml(const std::wstring& text) {
    std::wstring result;
    for (size_t index = 0; index < text.size(); ++index) {
        const wchar_t ch = text[index];
        if (ch == L'\r') {
            if (index + 1 < text.size() && text[index + 1] == L'\n') ++index;
            result += L"<br>";
        } else if (ch == L'\n') {
            result += L"<br>";
        } else if (ch == L'&') {
            result += L"&amp;";
        } else if (ch == L'<') {
            result += L"&lt;";
        } else if (ch == L'>') {
            result += L"&gt;";
        } else if (ch == L'"') {
            result += L"&quot;";
        } else if (ch == L'\'') {
            result += L"&#39;";
        } else {
            result.push_back(ch);
        }
    }
    return result;
}

static bool RandomBytes(std::vector<unsigned char>& bytes) {
    if (bytes.empty()) return true;
    if (BCryptGenRandom(nullptr, bytes.data(), static_cast<ULONG>(bytes.size()), BCRYPT_USE_SYSTEM_PREFERRED_RNG) != 0) {
        return Fail(L"生成 OAuth 随机数失败（BCryptGenRandom）。");
    }
    return true;
}

static bool Sha256(const unsigned char* data, size_t size, std::array<unsigned char, 32>& digest) {
    BCRYPT_ALG_HANDLE algorithm = nullptr;
    BCRYPT_HASH_HANDLE hash = nullptr;
    bool ok = false;
    do {
        if (BCryptOpenAlgorithmProvider(&algorithm, BCRYPT_SHA256_ALGORITHM, nullptr, 0) != 0) break;
        if (BCryptCreateHash(algorithm, &hash, nullptr, 0, nullptr, 0, 0) != 0) break;
        if (size > 0 && BCryptHashData(hash, const_cast<PUCHAR>(data), static_cast<ULONG>(size), 0) != 0) break;
        if (BCryptFinishHash(hash, digest.data(), static_cast<ULONG>(digest.size()), 0) != 0) break;
        ok = true;
    } while (false);
    if (hash) BCryptDestroyHash(hash);
    if (algorithm) BCryptCloseAlgorithmProvider(algorithm, 0);
    if (!ok) return Fail(L"计算 OAuth PKCE 的 SHA-256 失败（BCrypt）。");
    return true;
}

static bool GeneratePkce(std::wstring& verifier, std::wstring& challenge, std::wstring& state) {
    std::vector<unsigned char> verifierBytes(32), stateBytes(16);
    if (!RandomBytes(verifierBytes) || !RandomBytes(stateBytes)) return false;
    std::array<unsigned char, 32> digest = {};
    if (!Sha256(verifierBytes.data(), verifierBytes.size(), digest)) return false;
    verifier = Base64UrlEncode(verifierBytes.data(), verifierBytes.size());
    challenge = Base64UrlEncode(digest.data(), digest.size());
    state = Base64UrlEncode(stateBytes.data(), stateBytes.size());
    return true;
}

static std::wstring EnvironmentValue(const wchar_t* name) {
    const DWORD needed = GetEnvironmentVariableW(name, nullptr, 0);
    if (needed <= 1) return {};
    std::wstring value(static_cast<size_t>(needed), L'\0');
    const DWORD written = GetEnvironmentVariableW(name, value.data(), needed);
    if (written == 0) return {};
    value.resize(static_cast<size_t>(written));
    return value;
}

static std::wstring TrimTrailingSlash(std::wstring value) {
    while (!value.empty() && (value.back() == L'/' || value.back() == L'\\')) value.pop_back();
    return value;
}

static std::wstring AuthBase() {
    const std::wstring overrideValue = TrimTrailingSlash(EnvironmentValue(L"LINGBUILDER_GRAPH_AUTH_BASE"));
    return overrideValue.empty() ? L"https://login.microsoftonline.com" : overrideValue;
}

static std::wstring ApiBase() {
    const std::wstring overrideValue = TrimTrailingSlash(EnvironmentValue(L"LINGBUILDER_GRAPH_API_BASE"));
    return overrideValue.empty() ? L"https://graph.microsoft.com/v1.0" : overrideValue;
}

static std::wstring DefaultTokenFile() {
    std::wstring base = EnvironmentValue(L"LOCALAPPDATA");
    if (base.empty()) base = L".";
    return base + L"\\LingBuilder\\MicrosoftGraph\\session.bin";
}
struct HttpResponse {
    int status = 0;
    std::vector<unsigned char> body;
};

static bool HttpRequest(const std::wstring& method, const std::wstring& url, const std::wstring& headers, const std::vector<unsigned char>& body, HttpResponse& response) {
    response = HttpResponse();
    URL_COMPONENTSW parts = {};
    parts.dwStructSize = sizeof(parts);
    parts.dwSchemeLength = static_cast<DWORD>(-1);
    parts.dwHostNameLength = static_cast<DWORD>(-1);
    parts.dwUrlPathLength = static_cast<DWORD>(-1);
    parts.dwExtraInfoLength = static_cast<DWORD>(-1);
    if (!WinHttpCrackUrl(url.c_str(), 0, 0, &parts) || (parts.nScheme != INTERNET_SCHEME_HTTP && parts.nScheme != INTERNET_SCHEME_HTTPS)) {
        return Fail(L"Microsoft Graph 网络请求地址无效：" + url);
    }
    const std::wstring host(parts.lpszHostName, parts.dwHostNameLength);
    std::wstring path = parts.dwUrlPathLength ? std::wstring(parts.lpszUrlPath, parts.dwUrlPathLength) : L"/";
    if (parts.dwExtraInfoLength && parts.lpszExtraInfo) path.append(parts.lpszExtraInfo, parts.dwExtraInfoLength);

    HINTERNET session = WinHttpOpen(L"LingBuilder Microsoft Graph/1.0", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    if (!session) {
        session = WinHttpOpen(L"LingBuilder Microsoft Graph/1.0", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    }
    if (!session) return Fail(L"Microsoft Graph 创建 WinHTTP 会话失败（错误码 " + std::to_wstring(GetLastError()) + L"）。");
    WinHttpSetTimeouts(session, 30000, 30000, 30000, 60000);

    HINTERNET connection = WinHttpConnect(session, host.c_str(), parts.nPort, 0);
    if (!connection) {
        const DWORD code = GetLastError();
        WinHttpCloseHandle(session);
        return Fail(L"Microsoft Graph 连接主机失败（WinHTTP 错误码 " + std::to_wstring(code) + L"）。");
    }
    HINTERNET request = WinHttpOpenRequest(connection, method.c_str(), path.c_str(), nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, parts.nScheme == INTERNET_SCHEME_HTTPS ? WINHTTP_FLAG_SECURE : 0);
    if (!request) {
        const DWORD code = GetLastError();
        WinHttpCloseHandle(connection);
        WinHttpCloseHandle(session);
        return Fail(L"Microsoft Graph 创建请求失败（WinHTTP 错误码 " + std::to_wstring(code) + L"）。");
    }
    DWORD redirectPolicy = WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
    WinHttpSetOption(request, WINHTTP_OPTION_REDIRECT_POLICY, &redirectPolicy, sizeof(redirectPolicy));

    const BOOL sent = WinHttpSendRequest(
        request,
        headers.empty() ? WINHTTP_NO_ADDITIONAL_HEADERS : headers.c_str(),
        headers.empty() ? 0 : static_cast<DWORD>(-1L),
        body.empty() ? WINHTTP_NO_REQUEST_DATA : const_cast<unsigned char*>(body.data()),
        static_cast<DWORD>(body.size()),
        static_cast<DWORD>(body.size()),
        0);
    if (!sent) {
        const DWORD code = GetLastError();
        WinHttpCloseHandle(request);
        WinHttpCloseHandle(connection);
        WinHttpCloseHandle(session);
        return Fail(L"Microsoft Graph 发送请求失败（WinHTTP 错误码 " + std::to_wstring(code) + L"）。");
    }
    if (!WinHttpReceiveResponse(request, nullptr)) {
        const DWORD code = GetLastError();
        WinHttpCloseHandle(request);
        WinHttpCloseHandle(connection);
        WinHttpCloseHandle(session);
        return Fail(L"Microsoft Graph 接收响应失败（WinHTTP 错误码 " + std::to_wstring(code) + L"）。");
    }

    DWORD status = 0;
    DWORD statusSize = sizeof(status);
    if (!WinHttpQueryHeaders(request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_HEADER_NAME_BY_INDEX, &status, &statusSize, WINHTTP_NO_HEADER_INDEX)) {
        const DWORD code = GetLastError();
        WinHttpCloseHandle(request);
        WinHttpCloseHandle(connection);
        WinHttpCloseHandle(session);
        return Fail(L"Microsoft Graph 读取 HTTP 状态码失败（WinHTTP 错误码 " + std::to_wstring(code) + L"）。");
    }
    response.status = static_cast<int>(status);

    std::array<unsigned char, 64 * 1024> buffer = {};
    for (;;) {
        DWORD available = 0;
        if (!WinHttpQueryDataAvailable(request, &available)) {
            const DWORD code = GetLastError();
            WinHttpCloseHandle(request);
            WinHttpCloseHandle(connection);
            WinHttpCloseHandle(session);
            return Fail(L"Microsoft Graph 查询响应正文失败（WinHTTP 错误码 " + std::to_wstring(code) + L"）。");
        }
        if (available == 0) break;
        if (response.body.size() + static_cast<size_t>(available) > kMaxResponseBytes) {
            WinHttpCloseHandle(request);
            WinHttpCloseHandle(connection);
            WinHttpCloseHandle(session);
            return Fail(L"Microsoft Graph 响应正文超过 32 MiB 安全上限。");
        }
        const DWORD toRead = (std::min)(available, static_cast<DWORD>(buffer.size()));
        DWORD read = 0;
        if (!WinHttpReadData(request, buffer.data(), toRead, &read)) {
            const DWORD code = GetLastError();
            WinHttpCloseHandle(request);
            WinHttpCloseHandle(connection);
            WinHttpCloseHandle(session);
            return Fail(L"Microsoft Graph 读取响应正文失败（WinHTTP 错误码 " + std::to_wstring(code) + L"）。");
        }
        if (read == 0) break;
        response.body.insert(response.body.end(), buffer.data(), buffer.data() + read);
    }
    WinHttpCloseHandle(request);
    WinHttpCloseHandle(connection);
    WinHttpCloseHandle(session);
    return true;
}
static std::wstring DescribeOAuthError(int status, const std::wstring& body, std::wstring& errorCode) {
    errorCode.clear();
    Json::Value root;
    if (!body.empty() && Json::Parse(body, root)) {
        const Json::Value* errorValue = Json::Find(root, L"error");
        if (errorValue && errorValue->kind == Json::Kind::String) errorCode = errorValue->text;
        const std::wstring description = Json::String(root, L"error_description");
        if (!errorCode.empty() || !description.empty()) {
            return L"Microsoft 登录失败（HTTP " + std::to_wstring(status) + L"）：" + errorCode + (description.empty() ? L"" : L"：" + description);
        }
    }
    const std::wstring tail = Trim(body.substr(0, (std::min)(body.size(), static_cast<size_t>(400))));
    return L"Microsoft 登录失败（HTTP " + std::to_wstring(status) + L"）：" + (tail.empty() ? L"登录服务未返回错误详情。" : tail);
}

static std::wstring DescribeGraphError(int status, const std::wstring& body) {
    Json::Value root;
    if (!body.empty() && Json::Parse(body, root)) {
        const Json::Value* errorValue = Json::Find(root, L"error");
        if (errorValue && errorValue->kind == Json::Kind::Object) {
            const std::wstring code = Json::String(*errorValue, L"code");
            const std::wstring message = Json::String(*errorValue, L"message");
            if (!code.empty() || !message.empty()) {
                return L"Microsoft Graph 请求失败（HTTP " + std::to_wstring(status) + L"）：" + code + (message.empty() ? L"" : L"：" + message);
            }
        }
        if (errorValue && errorValue->kind == Json::Kind::String) {
            const std::wstring description = Json::String(root, L"error_description");
            return L"Microsoft Graph 请求失败（HTTP " + std::to_wstring(status) + L"）：" + errorValue->text + (description.empty() ? L"" : L"：" + description);
        }
    }
    const std::wstring tail = Trim(body.substr(0, (std::min)(body.size(), static_cast<size_t>(400))));
    return L"Microsoft Graph 请求失败（HTTP " + std::to_wstring(status) + L"）：" + (tail.empty() ? L"服务端未返回错误详情。" : tail);
}

struct Session {
    std::wstring tokenFile;
    std::wstring clientId;
    std::wstring tenant;
    std::wstring scope;
    std::wstring accessToken;
    std::wstring refreshToken;
    long long expiresAt = 0;
    bool loaded = false;

    Session() : tokenFile(DefaultTokenFile()) {}
};

static Session& State() {
    static Session session;
    return session;
}

static std::mutex& StateMutex() {
    static std::mutex mutex;
    return mutex;
}

static bool ProtectBytes(const std::string& plain, std::vector<unsigned char>& output) {
    static const char entropyText[] = "LingBuilder.MicrosoftGraph.v1";
    DATA_BLOB input = {};
    input.pbData = reinterpret_cast<BYTE*>(const_cast<char*>(plain.data()));
    input.cbData = static_cast<DWORD>(plain.size());
    DATA_BLOB entropy = {};
    entropy.pbData = reinterpret_cast<BYTE*>(const_cast<char*>(entropyText));
    entropy.cbData = static_cast<DWORD>(sizeof(entropyText) - 1);
    DATA_BLOB encrypted = {};
    if (!CryptProtectData(&input, L"LingBuilder Microsoft Graph Token", &entropy, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &encrypted)) {
        return Fail(L"DPAPI 加密 Microsoft Graph 令牌失败（错误码 " + std::to_wstring(GetLastError()) + L"）。");
    }
    output.assign(encrypted.pbData, encrypted.pbData + encrypted.cbData);
    LocalFree(encrypted.pbData);
    return true;
}

static bool UnprotectBytes(const std::vector<unsigned char>& inputBytes, std::string& plain) {
    static const char entropyText[] = "LingBuilder.MicrosoftGraph.v1";
    DATA_BLOB input = {};
    input.pbData = reinterpret_cast<BYTE*>(const_cast<unsigned char*>(inputBytes.data()));
    input.cbData = static_cast<DWORD>(inputBytes.size());
    DATA_BLOB entropy = {};
    entropy.pbData = reinterpret_cast<BYTE*>(const_cast<char*>(entropyText));
    entropy.cbData = static_cast<DWORD>(sizeof(entropyText) - 1);
    DATA_BLOB decrypted = {};
    if (!CryptUnprotectData(&input, nullptr, &entropy, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &decrypted)) {
        return Fail(L"DPAPI 解密 Microsoft Graph 令牌失败（错误码 " + std::to_wstring(GetLastError()) + L"）；请重新调用 Graph_登录。");
    }
    plain.assign(reinterpret_cast<char*>(decrypted.pbData), decrypted.cbData);
    LocalFree(decrypted.pbData);
    return true;
}

static bool DeleteTokenFile(const std::wstring& path) {
    if (path.empty()) return true;
    if (!DeleteFileW(path.c_str())) {
        const DWORD code = GetLastError();
        if (code != ERROR_FILE_NOT_FOUND && code != ERROR_PATH_NOT_FOUND) {
            return Fail(L"删除 Microsoft Graph 令牌文件失败（错误码 " + std::to_wstring(code) + L"）。");
        }
    }
    return true;
}

static bool SaveSession(Session& session) {
    if (session.tokenFile.empty()) return Fail(L"Microsoft Graph 令牌文件路径为空。");
    std::wstring json = L"{";
    json += L"\"clientId\":" + JsonQuote(session.clientId);
    json += L",\"tenant\":" + JsonQuote(session.tenant);
    json += L",\"scope\":" + JsonQuote(session.scope);
    json += L",\"accessToken\":" + JsonQuote(session.accessToken);
    json += L",\"refreshToken\":" + JsonQuote(session.refreshToken);
    json += L",\"expiresAt\":" + std::to_wstring(session.expiresAt);
    json += L"}";
    const std::string plain = EncodeUtf8(json);
    std::vector<unsigned char> encrypted;
    if (!ProtectBytes(plain, encrypted)) return false;
    static constexpr char magic[] = "LBGRAPH1";
    std::vector<unsigned char> fileBytes(magic, magic + 8);
    fileBytes.insert(fileBytes.end(), encrypted.begin(), encrypted.end());

    std::filesystem::path target(session.tokenFile);
    std::error_code directoryError;
    if (target.has_parent_path()) std::filesystem::create_directories(target.parent_path(), directoryError);
    if (directoryError) return Fail(L"创建 Microsoft Graph 令牌目录失败。");
    const std::wstring temporary = session.tokenFile + L".tmp";
    {
        std::ofstream stream(std::filesystem::path(temporary), std::ios::binary | std::ios::trunc);
        if (!stream) return Fail(L"创建 Microsoft Graph 令牌临时文件失败。");
        stream.write(reinterpret_cast<const char*>(fileBytes.data()), static_cast<std::streamsize>(fileBytes.size()));
        if (!stream) return Fail(L"写入 Microsoft Graph 令牌临时文件失败。");
    }
    if (!MoveFileExW(temporary.c_str(), session.tokenFile.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
        const DWORD code = GetLastError();
        DeleteFileW(temporary.c_str());
        return Fail(L"保存 Microsoft Graph 令牌文件失败（错误码 " + std::to_wstring(code) + L"）。");
    }
    return true;
}

static bool LoadSession(Session& session) {
    const DWORD attributes = GetFileAttributesW(session.tokenFile.c_str());
    if (attributes == INVALID_FILE_ATTRIBUTES) {
        const DWORD code = GetLastError();
        if (code == ERROR_FILE_NOT_FOUND || code == ERROR_PATH_NOT_FOUND) return true;
        return Fail(L"读取 Microsoft Graph 令牌文件属性失败（错误码 " + std::to_wstring(code) + L"）。");
    }
    std::ifstream stream(std::filesystem::path(session.tokenFile), std::ios::binary);
    if (!stream) return Fail(L"打开 Microsoft Graph 令牌文件失败。");
    std::vector<unsigned char> bytes((std::istreambuf_iterator<char>(stream)), std::istreambuf_iterator<char>());
    static constexpr char magic[] = "LBGRAPH1";
    if (bytes.size() <= 8 || std::memcmp(bytes.data(), magic, 8) != 0) {
        return Fail(L"Microsoft Graph 令牌文件格式无效；请重新调用 Graph_登录。");
    }
    std::vector<unsigned char> encrypted(bytes.begin() + 8, bytes.end());
    std::string plain;
    if (!UnprotectBytes(encrypted, plain)) return false;
    Json::Value root;
    if (!Json::Parse(DecodeUtf8(plain), root) || root.kind != Json::Kind::Object) {
        return Fail(L"Microsoft Graph 令牌文件内容无效；请重新调用 Graph_登录。");
    }
    session.clientId = Json::String(root, L"clientId");
    session.tenant = Json::String(root, L"tenant");
    session.scope = Json::String(root, L"scope");
    session.accessToken = Json::String(root, L"accessToken");
    session.refreshToken = Json::String(root, L"refreshToken");
    session.expiresAt = Json::Integer(root, L"expiresAt", 0);
    return true;
}

static bool EnsureLoaded(Session& session) {
    if (session.loaded) return true;
    session.loaded = true;
    return LoadSession(session);
}
static std::wstring TokenEndpoint(const Session& session) {
    return AuthBase() + L"/" + UrlEncode(session.tenant) + L"/oauth2/v2.0/token";
}

static std::wstring BuildForm(const std::vector<std::pair<std::wstring, std::wstring>>& fields) {
    std::wstring result;
    for (size_t index = 0; index < fields.size(); ++index) {
        if (index) result.push_back(L'&');
        result += UrlEncode(fields[index].first) + L"=" + UrlEncode(fields[index].second);
    }
    return result;
}

static bool PostTokenRequest(Session& session, const std::vector<std::pair<std::wstring, std::wstring>>& fields, std::wstring& oauthError) {
    const std::wstring bodyText = BuildForm(fields);
    const std::string bodyUtf8 = EncodeUtf8(bodyText);
    const std::vector<unsigned char> body(bodyUtf8.begin(), bodyUtf8.end());
    HttpResponse response;
    if (!HttpRequest(L"POST", TokenEndpoint(session), L"Content-Type: application/x-www-form-urlencoded\r\nAccept: application/json\r\n", body, response)) return false;
    const std::wstring responseText = DecodeUtf8Bytes(response.body.data(), response.body.size());
    if (response.status < 200 || response.status >= 300) {
        g_error = DescribeOAuthError(response.status, responseText, oauthError);
        return false;
    }
    Json::Value root;
    if (responseText.empty() || !Json::Parse(responseText, root) || root.kind != Json::Kind::Object) {
        return Fail(L"Microsoft 登录服务返回了无法解析的令牌响应。");
    }
    const std::wstring accessToken = Json::String(root, L"access_token");
    if (accessToken.empty()) return Fail(L"Microsoft 登录响应缺少 access_token。");
    session.accessToken = accessToken;
    const std::wstring refreshToken = Json::String(root, L"refresh_token");
    if (!refreshToken.empty()) session.refreshToken = refreshToken;
    const long long expiresIn = Json::Integer(root, L"expires_in", 3600);
    session.expiresAt = static_cast<long long>(time(nullptr)) + (expiresIn > 0 ? expiresIn : 3600);
    const std::wstring scope = Json::String(root, L"scope");
    if (!scope.empty()) session.scope = scope;
    return true;
}

static bool RefreshAccessToken(Session& session, bool force) {
    if (!force && !session.accessToken.empty() && static_cast<long long>(time(nullptr)) + 60 < session.expiresAt) return true;
    if (session.refreshToken.empty()) return Fail(L"尚未登录 Microsoft Graph，请先调用 Graph_登录。");
    if (session.clientId.empty()) return Fail(L"Microsoft Graph 令牌文件缺少客户端 ID，请重新调用 Graph_登录。");
    std::wstring oauthError;
    const bool ok = PostTokenRequest(session, {
        { L"client_id", session.clientId },
        { L"grant_type", L"refresh_token" },
        { L"refresh_token", session.refreshToken },
        { L"scope", session.scope.empty() ? std::wstring(kDefaultScope) : session.scope }
    }, oauthError);
    if (ok) return SaveSession(session);
    if (oauthError == L"invalid_grant" || oauthError == L"interaction_required") {
        session.accessToken.clear();
        session.refreshToken.clear();
        session.expiresAt = 0;
        DeleteTokenFile(session.tokenFile);
        g_error = L"Microsoft Graph 登录已过期或已被撤销，请重新调用 Graph_登录。";
    }
    return false;
}

static bool ValidateClientId(const std::wstring& value, std::wstring& normalized) {
    normalized = Trim(value);
    if (normalized.empty()) return Fail(L"客户端ID 不能为空。");
    for (wchar_t ch : normalized) {
        if (!(iswalnum(ch) || ch == L'-' || ch == L'_')) return Fail(L"客户端ID 含有非法字符；请填写 Microsoft Entra 应用客户端 ID。");
    }
    return true;
}

static bool NormalizeTenant(const std::wstring& value, std::wstring& normalized) {
    normalized = Trim(value);
    if (normalized.empty()) normalized = L"common";
    for (wchar_t ch : normalized) {
        if (!(iswalnum(ch) || ch == L'-' || ch == L'.' || ch == L'_')) return Fail(L"租户标识含有非法字符。");
    }
    return true;
}

static bool EnsureWinsock() {
    static std::once_flag once;
    static bool initialized = false;
    std::call_once(once, []() {
        WSADATA data = {};
        initialized = WSAStartup(MAKEWORD(2, 2), &data) == 0;
    });
    if (!initialized) return Fail(L"初始化 Winsock 失败，无法监听 OAuth 回调。");
    return true;
}
struct SocketCloser {
    SOCKET& socket;
    explicit SocketCloser(SOCKET& value) : socket(value) {}
    ~SocketCloser() { if (socket != INVALID_SOCKET) { closesocket(socket); socket = INVALID_SOCKET; } }
};

static bool SendCallbackResponse(SOCKET client, int statusCode, const char* statusText, const std::string& html) {
    const std::string response = "HTTP/1.1 " + std::to_string(statusCode) + " " + statusText
        + "\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + std::to_string(html.size())
        + "\r\nConnection: close\r\n\r\n" + html;
    size_t sent = 0;
    while (sent < response.size()) {
        const int count = send(client, response.data() + sent, static_cast<int>(response.size() - sent), 0);
        if (count <= 0) break;
        sent += static_cast<size_t>(count);
    }
    return true;
}

static bool WaitForAuthorizationCode(SOCKET listenV4, SOCKET listenV6, const std::wstring& expectedState, std::wstring& code, int timeoutSeconds) {
    const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(timeoutSeconds);
    while (std::chrono::steady_clock::now() < deadline) {
        fd_set readSet;
        FD_ZERO(&readSet);
        if (listenV4 != INVALID_SOCKET) FD_SET(listenV4, &readSet);
        if (listenV6 != INVALID_SOCKET) FD_SET(listenV6, &readSet);
        timeval timeout = { 1, 0 };
        const int selected = select(0, &readSet, nullptr, nullptr, &timeout);
        if (selected < 0) return Fail(L"等待 Microsoft 登录回调失败（select 错误）。");
        if (selected == 0) continue;
        SOCKET listener = (listenV4 != INVALID_SOCKET && FD_ISSET(listenV4, &readSet)) ? listenV4 : listenV6;
        if (listener == INVALID_SOCKET) continue;
        SOCKET client = accept(listener, nullptr, nullptr);
        if (client == INVALID_SOCKET) continue;
        SocketCloser clientCloser(client);
        DWORD recvTimeout = 5000;
        setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<const char*>(&recvTimeout), sizeof(recvTimeout));
        std::string request;
        std::array<char, 4096> buffer = {};
        while (request.find("\r\n\r\n") == std::string::npos && request.size() < 32768) {
            const int count = recv(client, buffer.data(), static_cast<int>(buffer.size()), 0);
            if (count <= 0) break;
            request.append(buffer.data(), static_cast<size_t>(count));
        }
        const size_t lineEnd = request.find("\r\n");
        const std::string firstLine = lineEnd == std::string::npos ? request : request.substr(0, lineEnd);
        if (firstLine.rfind("GET ", 0) != 0) {
            SendCallbackResponse(client, 400, "Bad Request", "Microsoft Graph 登录回调请求无效。");
            continue;
        }
        const size_t targetEnd = firstLine.find(' ', 4);
        const std::string target = firstLine.substr(4, targetEnd == std::string::npos ? std::string::npos : targetEnd - 4);
        const size_t queryStart = target.find('?');
        const std::string pathPart = queryStart == std::string::npos ? target : target.substr(0, queryStart);
        if (pathPart != "/" && pathPart != "/callback") {
            SendCallbackResponse(client, 404, "Not Found", "Microsoft Graph 登录服务正在等待回调。");
            continue;
        }
        std::map<std::wstring, std::wstring> query;
        if (queryStart != std::string::npos) {
            const std::wstring queryWide = DecodeUtf8(target.substr(queryStart + 1));
            size_t offset = 0;
            while (offset <= queryWide.size()) {
                const size_t amp = queryWide.find(L'&', offset);
                const std::wstring item = queryWide.substr(offset, amp == std::wstring::npos ? std::wstring::npos : amp - offset);
                const size_t equals = item.find(L'=');
                if (equals != std::wstring::npos) query[item.substr(0, equals)] = UrlDecode(item.substr(equals + 1));
                if (amp == std::wstring::npos) break;
                offset = amp + 1;
            }
        }
        std::wstring errorCode; if (query.count(L"error")) errorCode = query[L"error"];
        std::wstring errorDescription; if (query.count(L"error_description")) errorDescription = query[L"error_description"];
        if (!errorCode.empty()) {
            SendCallbackResponse(client, 400, "Bad Request", "<!doctype html><meta charset=\"utf-8\"><title>登录失败</title><h2>Microsoft 登录失败</h2><p>可关闭此页面并返回灵码查看错误。</p>");
            return Fail(L"Microsoft 登录被取消或拒绝：" + errorCode + (errorDescription.empty() ? L"" : L"：" + errorDescription));
        }
        std::wstring state; if (query.count(L"state")) state = query[L"state"];
        std::wstring receivedCode; if (query.count(L"code")) receivedCode = query[L"code"];
        if (state != expectedState) {
            SendCallbackResponse(client, 400, "Bad Request", "<!doctype html><meta charset=\"utf-8\"><title>登录失败</title><h2>登录状态校验失败</h2><p>可关闭此页面并重新登录。</p>");
            return Fail(L"Microsoft 登录回调 state 不匹配，已拒绝本次登录。");
        }
        if (receivedCode.empty()) {
            SendCallbackResponse(client, 400, "Bad Request", "<!doctype html><meta charset=\"utf-8\"><title>登录失败</title><h2>回调缺少授权码</h2>");
            return Fail(L"Microsoft 登录回调缺少授权码。");
        }
        SendCallbackResponse(client, 200, "OK", "<!doctype html><meta charset=\"utf-8\"><title>登录完成</title><h2>Microsoft 登录完成</h2><p>可以关闭此页面并返回灵码。</p>");
        code = receivedCode;
        return true;
    }
    return Fail(L"等待 Microsoft 登录回调超时（" + std::to_wstring(timeoutSeconds) + L" 秒）。");
}

static bool InteractiveLogin(Session& session, const std::wstring& clientId, const std::wstring& tenant, int requestedPort) {
    if (requestedPort < 0 || requestedPort > 65535) return Fail(L"OAuth 回调监听端口必须在 0 到 65535 之间。");
    if (!EnsureWinsock()) return false;
    std::wstring verifier, challenge, state;
    if (!GeneratePkce(verifier, challenge, state)) return false;

    SOCKET listenV4 = INVALID_SOCKET;
    SOCKET listenV6 = INVALID_SOCKET;
    SocketCloser closerV4(listenV4);
    SocketCloser closerV6(listenV6);
    listenV4 = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (listenV4 == INVALID_SOCKET) return Fail(L"创建 OAuth 回调 IPv4 套接字失败。");
    BOOL reuse = TRUE;
    setsockopt(listenV4, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&reuse), sizeof(reuse));
    sockaddr_in address4 = {};
    address4.sin_family = AF_INET;
    address4.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    address4.sin_port = htons(static_cast<u_short>(requestedPort));
    if (bind(listenV4, reinterpret_cast<sockaddr*>(&address4), sizeof(address4)) != 0) return Fail(L"绑定 OAuth 回调端口失败（错误码 " + std::to_wstring(WSAGetLastError()) + L"）。");
    if (listen(listenV4, SOMAXCONN) != 0) return Fail(L"监听 OAuth 回调端口失败。");
    sockaddr_in bound4 = {};
    int boundLength = sizeof(bound4);
    if (getsockname(listenV4, reinterpret_cast<sockaddr*>(&bound4), &boundLength) != 0) return Fail(L"读取 OAuth 回调端口失败。");
    const int port = ntohs(bound4.sin_port);

    listenV6 = socket(AF_INET6, SOCK_STREAM, IPPROTO_TCP);
    if (listenV6 != INVALID_SOCKET) {
        int onlyV6 = 1;
        setsockopt(listenV6, IPPROTO_IPV6, IPV6_V6ONLY, reinterpret_cast<const char*>(&onlyV6), sizeof(onlyV6));
        sockaddr_in6 address6 = {};
        address6.sin6_family = AF_INET6;
        address6.sin6_addr = in6addr_loopback;
        address6.sin6_port = htons(static_cast<u_short>(port));
        if (bind(listenV6, reinterpret_cast<sockaddr*>(&address6), sizeof(address6)) != 0 || listen(listenV6, SOMAXCONN) != 0) {
            closesocket(listenV6);
            listenV6 = INVALID_SOCKET;
        }
    }

    const std::wstring redirectUri = L"http://localhost:" + std::to_wstring(port);
    const std::wstring scope = session.scope.empty() ? std::wstring(kDefaultScope) : session.scope;
    const std::wstring authorizeUrl = AuthBase() + L"/" + UrlEncode(tenant) + L"/oauth2/v2.0/authorize"
        + L"?client_id=" + UrlEncode(clientId)
        + L"&response_type=code&redirect_uri=" + UrlEncode(redirectUri)
        + L"&response_mode=query&scope=" + UrlEncode(scope)
        + L"&state=" + UrlEncode(state)
        + L"&code_challenge=" + UrlEncode(challenge)
        + L"&code_challenge_method=S256&prompt=select_account";
    const HINSTANCE launched = ShellExecuteW(nullptr, L"open", authorizeUrl.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
    if (reinterpret_cast<INT_PTR>(launched) <= 32) {
        return Fail(L"无法打开系统默认浏览器，请手动打开以下地址完成登录：" + authorizeUrl);
    }
    std::wstring code;
    if (!WaitForAuthorizationCode(listenV4, listenV6, state, code, static_cast<int>(kLoginTimeoutMilliseconds / 1000))) return false;

    session.clientId = clientId;
    session.tenant = tenant;
    session.scope = scope;
    session.accessToken.clear();
    session.refreshToken.clear();
    session.expiresAt = 0;
    session.loaded = true;
    std::wstring oauthError;
    const bool ok = PostTokenRequest(session, {
        { L"client_id", clientId },
        { L"grant_type", L"authorization_code" },
        { L"code", code },
        { L"redirect_uri", redirectUri },
        { L"code_verifier", verifier },
        { L"scope", scope }
    }, oauthError);
    if (!ok) return false;
    return SaveSession(session);
}

} // namespace LB_GraphRuntime
namespace LB_GraphRuntime {

static std::wstring DecodeResponseText(const HttpResponse& response) {
    return DecodeUtf8Bytes(response.body.data(), response.body.size());
}

static bool ApiRequest(Session& session, const std::wstring& method, const std::wstring& path, const std::vector<unsigned char>& body, const std::wstring& extraHeaders, HttpResponse& response, bool authenticated = true, bool retryUnauthorized = true) {
    if (authenticated && !RefreshAccessToken(session, false)) return false;
    const std::wstring url = ApiBase() + path;
    std::wstring headers;
    if (authenticated) headers += L"Authorization: Bearer " + session.accessToken + L"\r\n";
    headers += L"Accept: application/json\r\n";
    if (!body.empty()) headers += L"Content-Type: application/json\r\n";
    headers += extraHeaders;
    if (!HttpRequest(method, url, headers, body, response)) return false;
    if (authenticated && response.status == 401 && retryUnauthorized) {
        if (!RefreshAccessToken(session, true)) return false;
        return ApiRequest(session, method, path, body, extraHeaders, response, true, false);
    }
    if (response.status >= 200 && response.status < 300) return true;
    const std::wstring responseText = DecodeResponseText(response);
    g_error = DescribeGraphError(response.status, responseText);
    return false;
}

static bool ApiRequestJson(Session& session, const std::wstring& method, const std::wstring& path, const std::wstring& json, const std::wstring& extraHeaders, HttpResponse& response, bool authenticated = true, bool retryUnauthorized = true) {
    const std::string encoded = EncodeUtf8(json);
    const std::vector<unsigned char> body(encoded.begin(), encoded.end());
    return ApiRequest(session, method, path, body, extraHeaders, response, authenticated, retryUnauthorized);
}

struct Recipient {
    std::wstring name;
    std::wstring address;
};

static bool ParseRecipients(const std::wstring& input, std::vector<Recipient>& output, bool requireOne) {
    output.clear();
    size_t offset = 0;
    while (offset <= input.size()) {
        size_t end = offset;
        while (end < input.size() && input[end] != L';' && input[end] != L',' && input[end] != L'\r' && input[end] != L'\n') ++end;
        const std::wstring item = Trim(input.substr(offset, end - offset));
        if (!item.empty()) {
            Recipient recipient;
            const size_t left = item.find(L'<');
            const size_t right = item.rfind(L'>');
            if (left != std::wstring::npos && right != std::wstring::npos && right > left) {
                recipient.name = Trim(item.substr(0, left));
                if (recipient.name.size() >= 2 && recipient.name.front() == L'"' && recipient.name.back() == L'"') {
                    recipient.name = recipient.name.substr(1, recipient.name.size() - 2);
                }
                recipient.address = Trim(item.substr(left + 1, right - left - 1));
            } else {
                recipient.address = item;
            }
            const size_t at = recipient.address.find(L'@');
            bool valid = at != std::wstring::npos && at > 0 && at + 1 < recipient.address.size();
            for (wchar_t ch : recipient.address) {
                if (iswspace(ch) || ch < 0x20 || ch == L'<' || ch == L'>' || ch == L'"') { valid = false; break; }
            }
            if (!valid) return Fail(L"邮箱地址无效：" + item);
            output.push_back(std::move(recipient));
        }
        if (end >= input.size()) break;
        offset = end + 1;
    }
    if (requireOne && output.empty()) return Fail(L"收件人不能为空。");
    return true;
}

static std::wstring RecipientsJson(const std::vector<Recipient>& recipients) {
    std::wstring json = L"[";
    for (size_t index = 0; index < recipients.size(); ++index) {
        if (index) json.push_back(L',');
        json += L"{\"emailAddress\":{";
        if (!recipients[index].name.empty()) json += L"\"name\":" + JsonQuote(recipients[index].name) + L",";
        json += L"\"address\":" + JsonQuote(recipients[index].address) + L"}}";
    }
    json.push_back(L']');
    return json;
}

static std::wstring BuildMessageObject(const std::wstring& subject, const std::wstring& body, bool html, const std::wstring& toJson, const std::wstring& ccJson) {
    return L"{\"subject\":" + JsonQuote(subject)
        + L",\"body\":{\"contentType\":" + JsonQuote(html ? L"HTML" : L"Text") + L",\"content\":" + JsonQuote(body)
        + L"},\"toRecipients\":" + toJson + L",\"ccRecipients\":" + ccJson + L"}";
}

static bool SendMailDirect(Session& session, const std::wstring& toText, const std::wstring& ccText, const std::wstring& subject, const std::wstring& body, bool html) {
    std::vector<Recipient> toRecipients, ccRecipients;
    if (!ParseRecipients(toText, toRecipients, true)) return false;
    if (!ccText.empty() && !ParseRecipients(ccText, ccRecipients, false)) return false;
    const std::wstring message = BuildMessageObject(subject, body, html, RecipientsJson(toRecipients), RecipientsJson(ccRecipients));
    const std::wstring payload = L"{\"message\":" + message + L",\"saveToSentItems\":true}";
    HttpResponse response;
    return ApiRequestJson(session, L"POST", L"/me/sendMail", payload, L"", response);
}

static bool ReadWholeFile(const std::wstring& filePath, std::vector<unsigned char>& bytes, unsigned long long& size) {
    std::filesystem::path path(filePath);
    std::error_code error;
    if (!std::filesystem::is_regular_file(path, error) || error) return Fail(L"附件不存在或不是普通文件：" + filePath);
    size = static_cast<unsigned long long>(std::filesystem::file_size(path, error));
    if (error) return Fail(L"读取附件大小失败：" + filePath);
    if (size > kMaxAttachmentBytes) return Fail(L"单个附件不能超过 100 MiB：" + filePath);
    if (size > static_cast<unsigned long long>((std::numeric_limits<size_t>::max)())) return Fail(L"附件超过当前进程可分配大小：" + filePath);
    bytes.resize(static_cast<size_t>(size));
    std::ifstream stream(path, std::ios::binary);
    if (!stream) return Fail(L"打开附件失败：" + filePath);
    if (!bytes.empty()) {
        stream.read(reinterpret_cast<char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
        if (stream.gcount() != static_cast<std::streamsize>(bytes.size())) return Fail(L"读取附件内容失败：" + filePath);
    }
    return true;
}

static bool CreateDraft(Session& session, const std::wstring& messageObject, std::wstring& draftId) {
    HttpResponse response;
    if (!ApiRequestJson(session, L"POST", L"/me/messages", messageObject, L"", response)) return false;
    const std::wstring text = DecodeResponseText(response);
    Json::Value root;
    if (text.empty() || !Json::Parse(text, root)) return Fail(L"Graph 创建草稿响应缺少有效 JSON。");
    draftId = Json::String(root, L"id");
    if (draftId.empty()) return Fail(L"Graph 创建草稿响应缺少邮件 ID。");
    return true;
}

static void CleanupDraft(Session& session, const std::wstring& draftId, const std::wstring& originalError) {
    if (draftId.empty()) return;
    HttpResponse ignored;
    ApiRequest(session, L"DELETE", L"/me/messages/" + UrlEncode(draftId), {}, L"", ignored);
    g_error = originalError;
}

static bool AddSmallAttachment(Session& session, const std::wstring& draftId, const std::wstring& filePath, const std::vector<unsigned char>& bytes) {
    const std::wstring fileName = std::filesystem::path(filePath).filename().wstring();
    const std::wstring base64 = Base64Encode(bytes.empty() ? nullptr : bytes.data(), bytes.size());
    const std::wstring payload = L"{\"@odata.type\":\"#microsoft.graph.fileAttachment\",\"name\":" + JsonQuote(fileName) + L",\"contentBytes\":" + JsonQuote(base64) + L"}";
    HttpResponse response;
    return ApiRequestJson(session, L"POST", L"/me/messages/" + UrlEncode(draftId) + L"/attachments", payload, L"", response);
}

static bool AddLargeAttachment(Session& session, const std::wstring& draftId, const std::wstring& filePath, unsigned long long size) {
    const std::wstring fileName = std::filesystem::path(filePath).filename().wstring();
    const std::wstring createPayload = L"{\"AttachmentItem\":{\"attachmentType\":\"file\",\"name\":" + JsonQuote(fileName) + L",\"size\":" + std::to_wstring(size) + L"}}";
    HttpResponse sessionResponse;
    if (!ApiRequestJson(session, L"POST", L"/me/messages/" + UrlEncode(draftId) + L"/attachments/createUploadSession", createPayload, L"", sessionResponse)) return false;
    const std::wstring sessionText = DecodeResponseText(sessionResponse);
    Json::Value root;
    if (sessionText.empty() || !Json::Parse(sessionText, root)) return Fail(L"Graph 上传会话响应缺少有效 JSON。");
    const std::wstring uploadUrl = Json::String(root, L"uploadUrl");
    if (uploadUrl.empty()) return Fail(L"Graph 上传会话响应缺少 uploadUrl。");

    std::ifstream stream(std::filesystem::path(filePath), std::ios::binary);
    if (!stream) return Fail(L"打开大附件失败：" + filePath);
    unsigned long long offset = 0;
    while (offset < size) {
        const size_t count = static_cast<size_t>((std::min)(static_cast<unsigned long long>(kUploadChunkSize), size - offset));
        std::vector<unsigned char> chunk(count);
        stream.read(reinterpret_cast<char*>(chunk.data()), static_cast<std::streamsize>(count));
        if (stream.gcount() != static_cast<std::streamsize>(count)) return Fail(L"读取大附件分块失败：" + filePath);
        const std::wstring headers = L"Content-Type: application/octet-stream\r\nContent-Range: bytes "
            + std::to_wstring(offset) + L"-" + std::to_wstring(offset + count - 1) + L"/" + std::to_wstring(size) + L"\r\n";
        HttpResponse chunkResponse;
        if (!HttpRequest(L"PUT", uploadUrl, headers, chunk, chunkResponse)) return false;
        if (!(chunkResponse.status == 200 || chunkResponse.status == 201 || chunkResponse.status == 202)) {
            g_error = DescribeGraphError(chunkResponse.status, DecodeResponseText(chunkResponse));
            return false;
        }
        offset += count;
    }
    return true;
}

static bool SendDraftWithAttachments(Session& session, const std::wstring& toText, const std::wstring& ccText, const std::wstring& subject, const std::wstring& body, bool html, const std::vector<std::wstring>& attachments) {
    if (attachments.empty()) return SendMailDirect(session, toText, ccText, subject, body, html);
    std::vector<Recipient> toRecipients, ccRecipients;
    if (!ParseRecipients(toText, toRecipients, true)) return false;
    if (!ccText.empty() && !ParseRecipients(ccText, ccRecipients, false)) return false;
    const std::wstring messageObject = BuildMessageObject(subject, body, html, RecipientsJson(toRecipients), RecipientsJson(ccRecipients));
    std::wstring draftId;
    if (!CreateDraft(session, messageObject, draftId)) return false;
    for (const std::wstring& filePath : attachments) {
        std::vector<unsigned char> bytes;
        unsigned long long size = 0;
        if (!ReadWholeFile(filePath, bytes, size)) {
            const std::wstring originalError = g_error;
            CleanupDraft(session, draftId, originalError);
            return false;
        }
        const bool added = size <= kSimpleAttachmentLimit
            ? AddSmallAttachment(session, draftId, filePath, bytes)
            : AddLargeAttachment(session, draftId, filePath, size);
        if (!added) {
            const std::wstring originalError = g_error;
            CleanupDraft(session, draftId, originalError);
            return false;
        }
    }
    HttpResponse sendResponse;
    if (!ApiRequest(session, L"POST", L"/me/messages/" + UrlEncode(draftId) + L"/send", {}, L"", sendResponse)) {
        const std::wstring originalError = g_error;
        CleanupDraft(session, draftId, originalError);
        return false;
    }
    return true;
}

} // namespace LB_GraphRuntime
bool Graph_设置令牌文件(const wchar_t* filePath) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    std::wstring path = LB_GraphRuntime::Trim(LB_Wide(filePath));
    if (path.empty()) path = LB_GraphRuntime::DefaultTokenFile();
    session.clientId.clear();
    session.tenant.clear();
    session.scope.clear();
    session.accessToken.clear();
    session.refreshToken.clear();
    session.expiresAt = 0;
    session.tokenFile = path;
    session.loaded = false;
    return true;
}

bool Graph_登录(const wchar_t* clientId, const wchar_t* tenant, int listenPort) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    std::wstring normalizedClientId, normalizedTenant;
    if (!LB_GraphRuntime::ValidateClientId(LB_Wide(clientId), normalizedClientId)) return false;
    if (!LB_GraphRuntime::NormalizeTenant(LB_Wide(tenant), normalizedTenant)) return false;
    return LB_GraphRuntime::InteractiveLogin(session, normalizedClientId, normalizedTenant, listenPort);
}

bool Graph_登出() {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    const std::wstring tokenFile = session.tokenFile;
    session.clientId.clear();
    session.tenant.clear();
    session.scope.clear();
    session.accessToken.clear();
    session.refreshToken.clear();
    session.expiresAt = 0;
    session.loaded = true;
    return LB_GraphRuntime::DeleteTokenFile(tokenFile);
}

bool Graph_是否已登录() {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return false;
    if (!session.refreshToken.empty()) return true;
    return !session.accessToken.empty() && static_cast<long long>(time(nullptr)) + 60 < session.expiresAt;
}

bool Graph_刷新令牌() {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return false;
    return LB_GraphRuntime::RefreshAccessToken(session, true);
}

const wchar_t* Graph_取当前用户() {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return LB_ReturnText(L"");
    LB_GraphRuntime::HttpResponse response;
    if (!LB_GraphRuntime::ApiRequest(session, L"GET", L"/me?$select=id,displayName,userPrincipalName,mail", {}, L"", response)) return LB_ReturnText(L"");
    return LB_ReturnText(LB_GraphRuntime::DecodeResponseText(response));
}

const wchar_t* Graph_列出文件夹() {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return LB_ReturnText(L"");
    LB_GraphRuntime::HttpResponse response;
    if (!LB_GraphRuntime::ApiRequest(session, L"GET", L"/me/mailFolders?$top=100&$select=id,displayName,parentFolderId,totalItemCount,unreadItemCount", {}, L"", response)) return LB_ReturnText(L"");
    return LB_ReturnText(LB_GraphRuntime::DecodeResponseText(response));
}

const wchar_t* Graph_列出邮件(const wchar_t* folder, int count, int skip) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return LB_ReturnText(L"");
    std::wstring folderText = LB_GraphRuntime::Trim(LB_Wide(folder));
    if (folderText.empty()) folderText = L"inbox";
    const int top = count <= 0 ? 20 : (std::min)(count, 100);
    const int skipCount = (std::max)(skip, 0);
    const std::wstring path = L"/me/mailFolders/" + LB_GraphRuntime::UrlEncode(folderText)
        + L"/messages?$top=" + std::to_wstring(top) + L"&$skip=" + std::to_wstring(skipCount)
        + L"&$orderby=receivedDateTime%20desc&$select=id,subject,from,toRecipients,ccRecipients,receivedDateTime,sentDateTime,isRead,hasAttachments,bodyPreview,webLink";
    LB_GraphRuntime::HttpResponse response;
    if (!LB_GraphRuntime::ApiRequest(session, L"GET", path, {}, L"", response)) return LB_ReturnText(L"");
    return LB_ReturnText(LB_GraphRuntime::DecodeResponseText(response));
}

const wchar_t* Graph_搜索邮件(const wchar_t* keyword, int count) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return LB_ReturnText(L"");
    std::wstring search = LB_GraphRuntime::Trim(LB_Wide(keyword));
    if (search.empty()) { LB_GraphRuntime::Fail(L"搜索关键词不能为空。"); return LB_ReturnText(L""); }
    search = LB_GraphRuntime::ReplaceAll(search, L"\r", L" ");
    search = LB_GraphRuntime::ReplaceAll(search, L"\n", L" ");
    search = LB_GraphRuntime::ReplaceAll(search, L"\"", L"\\\"");
    const std::wstring encodedSearch = LB_GraphRuntime::UrlEncode(L"\"" + search + L"\"");
    const int top = count <= 0 ? 20 : (std::min)(count, 100);
    const std::wstring path = L"/me/messages?$search=" + encodedSearch + L"&$top=" + std::to_wstring(top)
        + L"&$select=id,subject,from,toRecipients,ccRecipients,receivedDateTime,sentDateTime,isRead,hasAttachments,bodyPreview,webLink";
    LB_GraphRuntime::HttpResponse response;
    if (!LB_GraphRuntime::ApiRequest(session, L"GET", path, {}, L"", response)) return LB_ReturnText(L"");
    return LB_ReturnText(LB_GraphRuntime::DecodeResponseText(response));
}

const wchar_t* Graph_取邮件(const wchar_t* messageId) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return LB_ReturnText(L"");
    const std::wstring id = LB_GraphRuntime::Trim(LB_Wide(messageId));
    if (id.empty()) { LB_GraphRuntime::Fail(L"邮件ID 不能为空。"); return LB_ReturnText(L""); }
    const std::wstring path = L"/me/messages/" + LB_GraphRuntime::UrlEncode(id)
        + L"?$select=id,subject,from,toRecipients,ccRecipients,bccRecipients,receivedDateTime,sentDateTime,isRead,hasAttachments,bodyPreview,body,webLink,internetMessageId,conversationId,parentFolderId";
    LB_GraphRuntime::HttpResponse response;
    if (!LB_GraphRuntime::ApiRequest(session, L"GET", path, {}, L"", response)) return LB_ReturnText(L"");
    return LB_ReturnText(LB_GraphRuntime::DecodeResponseText(response));
}

const wchar_t* Graph_取邮件正文(const wchar_t* messageId, bool html) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return LB_ReturnText(L"");
    const std::wstring id = LB_GraphRuntime::Trim(LB_Wide(messageId));
    if (id.empty()) { LB_GraphRuntime::Fail(L"邮件ID 不能为空。"); return LB_ReturnText(L""); }
    const std::wstring prefer = html ? L"Prefer: outlook.body-content-type=\"html\"\r\n" : L"Prefer: outlook.body-content-type=\"text\"\r\n";
    LB_GraphRuntime::HttpResponse response;
    if (!LB_GraphRuntime::ApiRequest(session, L"GET", L"/me/messages/" + LB_GraphRuntime::UrlEncode(id) + L"?$select=body", {}, prefer, response)) return LB_ReturnText(L"");
    const std::wstring responseText = LB_GraphRuntime::DecodeResponseText(response);
    LB_GraphRuntime::Json::Value root;
    if (responseText.empty() || !LB_GraphRuntime::Json::Parse(responseText, root)) {
        LB_GraphRuntime::Fail(L"Graph 正文响应不是有效 JSON。");
        return LB_ReturnText(L"");
    }
    const LB_GraphRuntime::Json::Value* body = LB_GraphRuntime::Json::Find(root, L"body");
    const LB_GraphRuntime::Json::Value* content = body ? LB_GraphRuntime::Json::Find(*body, L"content") : nullptr;
    if (!content || content->kind != LB_GraphRuntime::Json::Kind::String) {
        LB_GraphRuntime::Fail(L"Graph 响应缺少 body.content。");
        return LB_ReturnText(L"");
    }
    return LB_ReturnText(content->text);
}

const wchar_t* Graph_列出附件(const wchar_t* messageId) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return LB_ReturnText(L"");
    const std::wstring id = LB_GraphRuntime::Trim(LB_Wide(messageId));
    if (id.empty()) { LB_GraphRuntime::Fail(L"邮件ID 不能为空。"); return LB_ReturnText(L""); }
    LB_GraphRuntime::HttpResponse response;
    if (!LB_GraphRuntime::ApiRequest(session, L"GET", L"/me/messages/" + LB_GraphRuntime::UrlEncode(id) + L"/attachments?$select=id,name,contentType,size,isInline", {}, L"", response)) return LB_ReturnText(L"");
    return LB_ReturnText(LB_GraphRuntime::DecodeResponseText(response));
}

bool Graph_保存附件(const wchar_t* messageId, const wchar_t* attachmentId, const wchar_t* savePath) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return false;
    const std::wstring id = LB_GraphRuntime::Trim(LB_Wide(messageId));
    const std::wstring attachment = LB_GraphRuntime::Trim(LB_Wide(attachmentId));
    const std::wstring path = LB_Wide(savePath);
    if (id.empty()) return LB_GraphRuntime::Fail(L"邮件ID 不能为空。");
    if (attachment.empty()) return LB_GraphRuntime::Fail(L"附件ID 不能为空。");
    if (path.empty()) return LB_GraphRuntime::Fail(L"保存路径不能为空。");
    LB_GraphRuntime::HttpResponse response;
    if (!LB_GraphRuntime::ApiRequest(session, L"GET", L"/me/messages/" + LB_GraphRuntime::UrlEncode(id) + L"/attachments/" + LB_GraphRuntime::UrlEncode(attachment), {}, L"", response)) return false;
    const std::wstring responseText = LB_GraphRuntime::DecodeResponseText(response);
    LB_GraphRuntime::Json::Value root;
    if (responseText.empty() || !LB_GraphRuntime::Json::Parse(responseText, root)) return LB_GraphRuntime::Fail(L"Graph 附件响应不是有效 JSON。");
    const LB_GraphRuntime::Json::Value* content = LB_GraphRuntime::Json::Find(root, L"contentBytes");
    if (!content || content->kind != LB_GraphRuntime::Json::Kind::String) return LB_GraphRuntime::Fail(L"当前附件不是文件附件，无法保存 contentBytes。");
    std::vector<unsigned char> bytes;
    if (!LB_GraphRuntime::Base64Decode(LB_GraphRuntime::EncodeUtf8(content->text), bytes)) return LB_GraphRuntime::Fail(L"Graph 附件 contentBytes 不是有效 Base64。");
    std::ofstream stream(std::filesystem::path(path), std::ios::binary | std::ios::trunc);
    if (!stream) return LB_GraphRuntime::Fail(L"创建附件保存文件失败：" + path);
    if (!bytes.empty()) stream.write(reinterpret_cast<const char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
    if (!stream) return LB_GraphRuntime::Fail(L"写入附件保存文件失败：" + path);
    return true;
}
bool Graph_发送邮件(const wchar_t* to, const wchar_t* cc, const wchar_t* subject, const wchar_t* body, bool html) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return false;
    return LB_GraphRuntime::SendMailDirect(session, LB_Wide(to), LB_Wide(cc), LB_Wide(subject), LB_Wide(body), html);
}

bool Graph_发送附件邮件(const wchar_t* to, const wchar_t* cc, const wchar_t* subject, const wchar_t* body, bool html, const std::vector<std::wstring>& attachments) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return false;
    return LB_GraphRuntime::SendDraftWithAttachments(session, LB_Wide(to), LB_Wide(cc), LB_Wide(subject), LB_Wide(body), html, attachments);
}

bool Graph_回复邮件(const wchar_t* messageId, const wchar_t* body, bool html, bool replyAll) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return false;
    const std::wstring id = LB_GraphRuntime::Trim(LB_Wide(messageId));
    const std::wstring rawBody = LB_Wide(body);
    if (id.empty()) return LB_GraphRuntime::Fail(L"邮件ID 不能为空。");
    if (LB_GraphRuntime::Trim(rawBody).empty()) return LB_GraphRuntime::Fail(L"回复正文不能为空。");
    const std::wstring content = html ? rawBody : LB_GraphRuntime::TextToHtml(rawBody);
    const std::wstring payload = L"{\"comment\":" + LB_GraphRuntime::JsonQuote(content) + L"}";
    LB_GraphRuntime::HttpResponse response;
    const std::wstring path = L"/me/messages/" + LB_GraphRuntime::UrlEncode(id) + (replyAll ? L"/replyAll" : L"/reply");
    return LB_GraphRuntime::ApiRequestJson(session, L"POST", path, payload, L"", response);
}

bool Graph_转发邮件(const wchar_t* messageId, const wchar_t* to, const wchar_t* comment, bool html) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return false;
    const std::wstring id = LB_GraphRuntime::Trim(LB_Wide(messageId));
    if (id.empty()) return LB_GraphRuntime::Fail(L"邮件ID 不能为空。");
    std::vector<LB_GraphRuntime::Recipient> recipients;
    if (!LB_GraphRuntime::ParseRecipients(LB_Wide(to), recipients, true)) return false;
    const std::wstring rawComment = LB_Wide(comment);
    const std::wstring content = html ? rawComment : LB_GraphRuntime::TextToHtml(rawComment);
    const std::wstring payload = L"{\"comment\":" + LB_GraphRuntime::JsonQuote(content) + L",\"toRecipients\":" + LB_GraphRuntime::RecipientsJson(recipients) + L"}";
    LB_GraphRuntime::HttpResponse response;
    return LB_GraphRuntime::ApiRequestJson(session, L"POST", L"/me/messages/" + LB_GraphRuntime::UrlEncode(id) + L"/forward", payload, L"", response);
}

bool Graph_标记已读(const wchar_t* messageId, bool isRead) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return false;
    const std::wstring id = LB_GraphRuntime::Trim(LB_Wide(messageId));
    if (id.empty()) return LB_GraphRuntime::Fail(L"邮件ID 不能为空。");
    const std::wstring payload = L"{\"isRead\":" + std::wstring(isRead ? L"true" : L"false") + L"}";
    LB_GraphRuntime::HttpResponse response;
    return LB_GraphRuntime::ApiRequestJson(session, L"PATCH", L"/me/messages/" + LB_GraphRuntime::UrlEncode(id), payload, L"", response);
}

bool Graph_移动邮件(const wchar_t* messageId, const wchar_t* destinationFolder) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return false;
    const std::wstring id = LB_GraphRuntime::Trim(LB_Wide(messageId));
    const std::wstring destination = LB_GraphRuntime::Trim(LB_Wide(destinationFolder));
    if (id.empty()) return LB_GraphRuntime::Fail(L"邮件ID 不能为空。");
    if (destination.empty()) return LB_GraphRuntime::Fail(L"目标文件夹不能为空。");
    const std::wstring payload = L"{\"destinationId\":" + LB_GraphRuntime::JsonQuote(destination) + L"}";
    LB_GraphRuntime::HttpResponse response;
    return LB_GraphRuntime::ApiRequestJson(session, L"POST", L"/me/messages/" + LB_GraphRuntime::UrlEncode(id) + L"/move", payload, L"", response);
}

bool Graph_删除邮件(const wchar_t* messageId) {
    LB_GraphRuntime::ClearError();
    std::lock_guard<std::mutex> lock(LB_GraphRuntime::StateMutex());
    auto& session = LB_GraphRuntime::State();
    if (!LB_GraphRuntime::EnsureLoaded(session)) return false;
    const std::wstring id = LB_GraphRuntime::Trim(LB_Wide(messageId));
    if (id.empty()) return LB_GraphRuntime::Fail(L"邮件ID 不能为空。");
    LB_GraphRuntime::HttpResponse response;
    return LB_GraphRuntime::ApiRequest(session, L"DELETE", L"/me/messages/" + LB_GraphRuntime::UrlEncode(id), {}, L"", response);
}

const wchar_t* Graph_取错误() {
    return LB_ReturnText(LB_GraphRuntime::g_error);
}
`;