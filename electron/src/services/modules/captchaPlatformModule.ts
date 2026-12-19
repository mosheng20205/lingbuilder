import { LingBuilderModuleManifest, ModuleBindingValueType } from './types';
import { createStandardModule, StandardCommandSpec } from './standardLibraryModules';
import { createModuleBindingSnippetArgument } from './bindingValueType';

type Parameter = { name: string; type: ModuleBindingValueType; description: string };

function command(name: string, parameters: Parameter[], returnType: ModuleBindingValueType, description: string, example?: string): StandardCommandSpec {
  const argumentsText = parameters.map((parameter, index) => parameter.type === 'handler'
    ? createModuleBindingSnippetArgument(parameter, index)
    : parameter.type === 'wideString' || parameter.type === 'utf8String' ? `"$${index + 1}"` : parameter.type === 'bool' ? '假' : '0');
  return { name, signature: `${name}(${parameters.map(parameter => parameter.name).join(', ')})`, description, insertText: `${name}(${argumentsText.join(', ')})`, parameters, returnType, example };
}

const clientArg = '打码_创建客户端 返回的受管客户端 ID；销毁后失效。';

export const CAPTCHA_PLATFORM_MODULE: LingBuilderModuleManifest = createStandardModule({
  id: 'lingbuilder.captcha.platform',
  name: '通用打码平台模块',
  version: '1.0.0',
  category: '网络',
  description: '统一接入通用打码平台：图片验证码、Cloudflare Turnstile、Cloudflare cf_clearance、Arkose/FunCaptcha。支持 2Captcha 兼容协议（in.php/res.php）与 CapSolver 兼容协议（createTask/getTaskResult），内置轮询、错误分类、请求计数和敏感令牌脱敏（不写日志）。',
  tags: ['打码', '验证码', 'Captcha', 'Turnstile', 'Cloudflare', 'Arkose'],
  commands: [
    command('打码_创建客户端', [
      { name: '服务商', type: 'int', description: '0=2Captcha 兼容协议（in.php / res.php，表单提交）；1=CapSolver 兼容协议（createTask / getTaskResult，JSON 提交）。' },
      { name: '基础地址', type: 'wideString', description: '服务端根地址，只含协议与主机（可带端口），例如 https://api.2captcha.com 或 https://api.capsolver.com；命令自行拼接接口路径。' },
      { name: 'API密钥', type: 'wideString', description: '平台账号 API Key；只保存在进程内存，不写日志、不回显。' },
      { name: '超时毫秒', type: 'int', description: '单次 HTTP 请求超时，1000 到 120000，默认 30000。' }
    ], 'longLong', '创建打码客户端并返回受管客户端 ID；参数无效返回 0。', '局部 长整数型 打码 = 打码_创建客户端(0, "https://api.2captcha.com", "APIKEY", 30000)'),
    command('打码_销毁客户端', [{ name: '客户端', type: 'longLong', description: clientArg }], 'void', '销毁客户端并清空内存中的 API Key。'),
    command('打码_设置轮询', [
      { name: '客户端', type: 'longLong', description: clientArg },
      { name: '间隔毫秒', type: 'int', description: '两次查询结果之间的间隔，500 到 30000，默认 3000。' },
      { name: '最大尝试', type: 'int', description: '最多查询次数，1 到 600，默认 40；超过后返回空结果并写错误。' }
    ], 'bool', '设置同步识别命令的轮询节奏。'),
    command('打码_识别图片', [
      { name: '客户端', type: 'longLong', description: clientArg },
      { name: '图片路径', type: 'wideString', description: '本地图片完整路径（PNG/JPEG 等常见格式）。' },
      { name: '验证码类型', type: 'wideString', description: '平台图片任务类型提示；2Captcha 协议忽略该值，CapSolver 协议默认 ImageToTextTask，可传其他平台支持的类型。' }
    ], 'wideString', '提交本地图片并同步等待识别结果，返回识别文本；失败返回空文本，用 打码_取错误 读取中文原因。'),
    command('打码_识别图片字节集', [
      { name: '客户端', type: 'longLong', description: clientArg },
      { name: '图片字节集', type: 'bytes', description: '图片原始字节，按 base64 提交给平台。' },
      { name: '验证码类型', type: 'wideString', description: '同 打码_识别图片。' }
    ], 'wideString', '提交内存图片字节集并同步等待识别结果。'),
    command('打码_过Turnstile', [
      { name: '客户端', type: 'longLong', description: clientArg },
      { name: '站点密钥', type: 'wideString', description: '页面里的 data-sitekey / turnstile sitekey。' },
      { name: '页面地址', type: 'wideString', description: '出现验证码的完整页面 URL。' },
      { name: '代理', type: 'wideString', description: '可选，形如 http://user:pass@host:port 或 socks5://host:port；不需要时传空文本。' },
      { name: 'User-Agent', type: 'wideString', description: '可选，与页面浏览器一致的 User-Agent；传空由平台默认。' }
    ], 'wideString', '同步完成 Turnstile 验证，返回 token 文本；失败返回空文本并写错误。'),
    command('打码_过Cloudflare', [
      { name: '客户端', type: 'longLong', description: clientArg },
      { name: '页面地址', type: 'wideString', description: '要获取 cf_clearance 的完整页面 URL。' },
      { name: '代理', type: 'wideString', description: '可选，格式同 Turnstile。' },
      { name: 'User-Agent', type: 'wideString', description: '可选 User-Agent。' }
    ], 'wideString', '同步获取 Cloudflare cf_clearance，返回 JSON 文本（含 cookie 与 userAgent 等平台返回字段）；失败返回空文本并写错误。'),
    command('打码_过Arkose', [
      { name: '客户端', type: 'longLong', description: clientArg },
      { name: '公钥', type: 'wideString', description: 'Arkose/FunCaptcha 的 public key（sitekey）。' },
      { name: '页面地址', type: 'wideString', description: '出现验证码的完整页面 URL。' },
      { name: '代理', type: 'wideString', description: '可选代理，格式同 Turnstile。' },
      { name: 'User-Agent', type: 'wideString', description: '可选 User-Agent。' }
    ], 'wideString', '同步完成 Arkose/FunCaptcha 验证，返回 token 文本；失败返回空文本并写错误。'),
    command('打码_取余额', [{ name: '客户端', type: 'longLong', description: clientArg }], 'wideString', '查询平台余额文本；2Captcha 协议返回数字文本，CapSolver 协议返回 JSON 文本；失败返回空文本并写错误。'),
    command('打码_取最近费用', [{ name: '客户端', type: 'longLong', description: clientArg }], 'wideString', '返回最近一次成功任务里平台给出的费用字段（2Captcha 的 cost、CapSolver 的 cost）；平台未返回时为空文本。'),
    command('打码_取请求次数', [{ name: '客户端', type: 'longLong', description: clientArg }], 'int', '返回该客户端累计发出的 HTTP 请求次数（创建任务与轮询都计入），用于调用方审计与限流判断。'),
    command('打码_设置脱敏', [{ name: '客户端', type: 'longLong', description: clientArg }, { name: '脱敏', type: 'bool', description: '默认真：错误信息与费用记录绝不包含 token/apiKey 原文；假仅放宽错误详情，仍不写文件日志。' }], 'bool', '设置错误详情是否脱敏；默认开启。'),
    command('打码_取错误', [{ name: '客户端', type: 'longLong', description: clientArg }], 'wideString', '返回最近一次失败的中文原因（已脱敏）；无错误时为空文本。')
  ]
});
