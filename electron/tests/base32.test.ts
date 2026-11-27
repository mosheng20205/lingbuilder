import test from 'node:test';
import assert from 'node:assert/strict';

import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import type { InstalledModule, LingBuilderModuleManifest, ModuleCommandBinding } from '../src/services/modules/types';
import { validateModuleManifest } from '../src/services/modules/manifest';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import { generateStandardLibraryRuntime } from '../src/services/windowDesigner/standardLibraryRuntime';
import type { LingWindowProject } from '../src/services/windowDesigner/types';

const ENCODING_MODULE_ID = 'lingbuilder.std.encoding';
/** “Hello World” 的 RFC 4648 Base32 结果；命令表示例与 scripts/smoke-base32-native.ts 用的是同一个值。 */
const BASE32_HELLO_WORLD = 'JBSWY3DPEBLW64TMMQ======';

interface Base32CommandContract {
  readonly command: string;
  readonly signature: string;
  readonly parameters: readonly (readonly [string, string])[];
  /** binding 层的 C++ ABI 类型。 */
  readonly returnType: string;
  /** contributes.commands 面向 .lcpp 的中文返回类型标签。 */
  readonly returnLabel: string;
}

/** 命令契约：名称、签名、参数名/类型/顺序、返回类型都不得改。 */
const BASE32_COMMAND_CONTRACT: readonly Base32CommandContract[] = [
  { command: '编码_Base32编码', signature: '编码_Base32编码(数据)', parameters: [['数据', 'bytes']], returnType: 'wideString', returnLabel: '文本型' },
  { command: '编码_Base32解码', signature: '编码_Base32解码(Base32文本)', parameters: [['Base32文本', 'wideString']], returnType: 'bytes', returnLabel: '字节集' },
  { command: '编码_是否Base32', signature: '编码_是否Base32(文本)', parameters: [['文本', 'wideString']], returnType: 'bool', returnLabel: '逻辑型' },
  { command: '编码_取错误', signature: '编码_取错误()', parameters: [], returnType: 'wideString', returnLabel: '文本型' }
];

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 第 6 节测试向量：原文 → Base32 文本。 */
const RFC_4648_VECTORS: readonly (readonly [string, string])[] = [
  ['', ''],
  ['f', 'MY======'],
  ['fo', 'MZXQ===='],
  ['foo', 'MZXW6==='],
  ['foob', 'MZXW6YQ='],
  ['fooba', 'MZXW6YTB'],
  ['foobar', 'MZXW6YTBOI======']
];

/**
 * 独立参考实现（当前 Node 的 Buffer 不提供 base32 编码，Buffer.isEncoding('base32') 为假）。
 * 与运行时 C++ 的「40 位块 + 移位」写法不同路：字节铺成位流后每 5 位取一组、末组低位补零，
 * 再把字符数补到 8 的倍数。
 */
function base32EncodeReference(text: string): string {
  const bits = Array.from(Buffer.from(text, 'utf8'), byte => byte.toString(2).padStart(8, '0')).join('');
  let output = '';
  for (let offset = 0; offset < bits.length; offset += 5) {
    output += BASE32_ALPHABET[Number.parseInt(bits.slice(offset, offset + 5).padEnd(5, '0'), 2)];
  }
  return output.padEnd(Math.ceil(output.length / 8) * 8, '=');
}

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

function encodingModule(): LingBuilderModuleManifest {
  const manifest = BUILTIN_MODULES.find(item => item.id === ENCODING_MODULE_ID);
  if (!manifest) throw new Error(`缺少内置模块：${ENCODING_MODULE_ID}`);
  return manifest;
}

function findBinding(manifest: LingBuilderModuleManifest, command: string): ModuleCommandBinding {
  const binding = manifest.bindings?.commands?.find(item => item.command === command);
  if (!binding) throw new Error(`编码模块缺少命令绑定：${command}`);
  return binding;
}

function findCommand(manifest: LingBuilderModuleManifest, name: string) {
  const command = manifest.contributes?.commands?.find(item => item.name === name);
  if (!command) throw new Error(`编码模块缺少命令：${name}`);
  return command;
}

const project: LingWindowProject = {
  id: 'base32-runtime-test',
  name: 'Base32 运行时测试',
  windows: [{
    id: 'main-window',
    fileName: 'MainWindow.xml',
    className: 'MainWindow',
    title: 'Base32 运行时测试',
    width: 480,
    height: 320,
    background: '#202020',
    description: '编码转换模块 Base32 命令生成测试。',
    controls: []
  }]
};

const source = [
  '类 MainWindow',
  '    事件 _MainWindow_创建完毕()',
  '        调试输出(编码_Base32编码(编码_文本转字节集("Hello World", "UTF-8")))',
  '        调试输出(编码_是否Base32("JBSWY3DPEBLW64TMMQ======"))',
  '        调试输出(编码_字节集转文本(编码_Base32解码("JBSWY3DPEBLW64TMMQ======"), "UTF-8"))',
  '        局部 字节集 数据',
  '        数据 = 编码_Base32解码("JBSWY3DPEBLW64TMMQ======")',
  '        调试输出(编码_Base32编码(数据))',
  '        调试输出(编码_取错误())',
  '    结束',
  '结束类'
].join('\n');

function generate(enabledModules: InstalledModule[]) {
  return generateLingCppNativeWin32Project(project, { activeWindowId: 'main-window', lingCppSourceCode: source, enabledModules });
}

function fileContent(files: readonly { relativePath: string; content: string }[], relativePath: string): string {
  const file = files.find(item => item.relativePath === relativePath);
  if (!file) throw new Error(`生成物缺少 ${relativePath}`);
  return file.content;
}

test('编码模块清单登记 Base32 四命令，参数名/类型/顺序与返回类型逐项符合契约', () => {
  const manifest = encodingModule();
  assert.equal(validateModuleManifest(manifest).diagnostics.length, 0);
  assert.match(manifest.description, /Base32/u, '模块描述必须写明 Base32');
  assert.ok(manifest.tags.includes('Base32'), '模块标签必须包含 Base32');
  const contributed = manifest.contributes?.commands || [];
  // 四条命令追加在命令表末尾，顺序固定：编码、解码、校验、取错误。
  assert.deepEqual(
    contributed.slice(-BASE32_COMMAND_CONTRACT.length).map(command => command.name),
    BASE32_COMMAND_CONTRACT.map(item => item.command)
  );
  for (const expected of BASE32_COMMAND_CONTRACT) {
    const binding = findBinding(manifest, expected.command);
    assert.deepEqual(
      (binding.parameters || []).map(parameter => [parameter.name, parameter.type]),
      expected.parameters,
      `${expected.command} 的参数名/类型/顺序与契约不符`
    );
    assert.equal(binding.returnType, expected.returnType, `${expected.command} 的 binding 返回类型不符`);
    assert.equal(binding.runtimeName, expected.command, `${expected.command} 的运行时函数名必须与命令名一致`);
    const command = findCommand(manifest, expected.command);
    assert.equal(command.signature, expected.signature, `${expected.command} 的签名不符`);
    assert.equal(command.returnType, expected.returnLabel, `${expected.command} 的 .lcpp 返回类型标签不符`);
    // 逐参数中文说明是硬性契约（新手模式命令提示面板直接读取）。
    for (const parameter of binding.parameters || []) {
      assert.ok(parameter.description && parameter.description.trim().length > 0, `${expected.command} 的参数「${parameter.name}」缺少中文说明`);
    }
  }
  // 追加后命令与 binding 仍逐项对应。
  assert.deepEqual(manifest.bindings?.commands?.map(binding => binding.command), contributed.map(command => command.name));
});

test('Base32 命令说明写明容忍规则与 编码_取错误 报错口径', () => {
  const manifest = encodingModule();
  const decode = findCommand(manifest, '编码_Base32解码');
  for (const keyword of ['大小写', '空白', '连字符', '等号', '空字节集', '编码_取错误']) {
    assert.ok(decode.description.includes(keyword), `编码_Base32解码 的说明缺少「${keyword}」`);
  }
  assert.ok(findCommand(manifest, '编码_Base32编码').description.includes('等号'), '编码_Base32编码 的说明必须写明等号补齐');
  const check = findCommand(manifest, '编码_是否Base32');
  assert.ok(check.description.includes('编码_Base32解码'), '编码_是否Base32 的说明必须指向与解码相同的校验规则');
  assert.ok(check.description.includes('不写入 编码_取错误'), '编码_是否Base32 的说明必须写明不写入 编码_取错误');
  assert.ok(findCommand(manifest, '编码_取错误').description.includes('编码_Base32解码'), '编码_取错误 的说明必须点名 编码_Base32解码');
});

test('标准库运行时片段包含 Base32 编码、解码、校验与取错误的 C++ 实现', () => {
  const runtime = generateStandardLibraryRuntime([builtin(ENCODING_MODULE_ID)]);
  for (const fragment of [
    'const wchar_t* 编码_取错误() { return LB_ReturnText(g_lbEncodingError); }',
    'std::vector<unsigned char> 编码_Base32解码(const wchar_t* text) {',
    'const wchar_t* 编码_Base32编码(const std::vector<unsigned char>& bytes) {',
    'bool 编码_是否Base32(const wchar_t* text) {',
    'L"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"',
    'Base32 文本的等号只能出现在末尾。',
    'Base32 文本含非法字符“',
    'Base32 文本长度无效：去掉空白、连字符和等号后为 ',
    ' 个字符，除以 8 的余数不能是 1、3 或 6。'
  ]) {
    assert.ok(runtime.includes(fragment), `编码运行时片段缺少：${fragment}`);
  }
  // 每次解码先清空错误状态；校验命令只做判定，不碰错误状态。
  assert.match(runtime, /std::vector<unsigned char> 编码_Base32解码\(const wchar_t\* text\) \{\r?\n    g_lbEncodingError\.clear\(\);/u);
  assert.match(runtime, /bool 编码_是否Base32\(const wchar_t\* text\) \{\r?\n    std::wstring digits, reason;\r?\n    return LB_Base32Normalize\(text, digits, reason\) && !digits\.empty\(\);/u);
  // 长度按 8 取余的拒绝集合与补齐个数。
  assert.ok(runtime.includes('if (remainder == 1 || remainder == 3 || remainder == 6) {'), '长度余数拒绝集合必须是 1、3、6');
  assert.ok(runtime.includes('const int digits = remain == 1 ? 2 : remain == 2 ? 4 : remain == 3 ? 5 : 7;'), '尾组补齐前的字符数必须是 2/4/5/7');
  assert.ok(runtime.includes("output.append(8 - digits, L'=');"), '尾组必须补等号到 8 的字符');
  // 未启用编码模块时不下发 Base32 运行时；全部内置模块一起生成时定义只有一份。
  assert.equal(generateStandardLibraryRuntime([]).includes('编码_Base32'), false);
  assert.equal(generateStandardLibraryRuntime([builtin('lingbuilder.std.text')]).includes('编码_Base32'), false);
  const everything = generateStandardLibraryRuntime(BUILTIN_MODULES.map(item => builtin(item.id)));
  assert.equal(everything.split('std::vector<unsigned char> 编码_Base32解码(const wchar_t* text) {').length - 1, 1);
});

test('Win32 生成物把 .lcpp 的 Base32 调用翻译为真实 C++ 且无阻断诊断', () => {
  const generated = generate([
    builtin('lingbuilder.win32.basic'),
    builtin('lingbuilder.win32.common-controls'),
    builtin(ENCODING_MODULE_ID)
  ]);
  assert.deepEqual(generated.blockingDiagnostics, []);
  const mainCpp = fileContent(generated.files, 'main.cpp');
  assert.ok(mainCpp.includes('编码_Base32编码('), 'main.cpp 必须包含 编码_Base32编码( 调用');
  assert.ok(mainCpp.includes('编码_Base32解码('), 'main.cpp 必须包含 编码_Base32解码( 调用');
  // 文本字面量实参转宽字符字面量；字节集返回值嵌套调用直传，不套 LingCppWideArg。
  assert.ok(mainCpp.includes('调试输出(编码_Base32编码(编码_文本转字节集(L"Hello World", L"UTF-8")));'));
  assert.ok(mainCpp.includes('调试输出(编码_是否Base32(L"JBSWY3DPEBLW64TMMQ======"));'));
  assert.ok(mainCpp.includes('调试输出(编码_字节集转文本(编码_Base32解码(L"JBSWY3DPEBLW64TMMQ======"), L"UTF-8"));'));
  // 字节集变量形态：解码结果先落局部变量，再交给编码命令。
  assert.ok(mainCpp.includes('数据 = 编码_Base32解码(L"JBSWY3DPEBLW64TMMQ======");'));
  assert.ok(mainCpp.includes('调试输出(编码_Base32编码(数据));'));
  assert.ok(mainCpp.includes('调试输出(编码_取错误());'));
  assert.equal(mainCpp.includes('LingCppWideArg(编码_Base32解码('), false, '字节集返回值不得被包装成宽字符实参');
  const runtimeHeader = fileContent(generated.files, 'lingbuilder_runtime.h');
  assert.ok(runtimeHeader.includes('std::vector<unsigned char> 编码_Base32解码(const wchar_t* text) {'));
  assert.ok(runtimeHeader.includes('const wchar_t* 编码_Base32编码(const std::vector<unsigned char>& bytes) {'));
  assert.ok(runtimeHeader.includes('bool 编码_是否Base32(const wchar_t* text) {'));
  assert.ok(runtimeHeader.includes('const wchar_t* 编码_取错误() { return LB_ReturnText(g_lbEncodingError); }'));

  // 未启用编码模块时同一份源码必须被阻断：Base32 命令只由 lingbuilder.std.encoding 提供。
  const withoutEncoding = generate([builtin('lingbuilder.win32.basic'), builtin('lingbuilder.win32.common-controls')]);
  assert.ok(
    withoutEncoding.blockingDiagnostics.some(diagnostic => diagnostic.includes('编码_Base32编码')),
    '未启用编码模块时调用 编码_Base32编码 必须产生阻断诊断'
  );
});

test('Base32 参考实现复算 RFC 4648 七个向量与 Hello World 期望值', () => {
  for (const [text, expected] of RFC_4648_VECTORS) {
    assert.equal(base32EncodeReference(text), expected, `RFC 4648 向量 ${JSON.stringify(text)} 不符`);
  }
  assert.equal(base32EncodeReference('Hello World'), BASE32_HELLO_WORLD);
  // 多字节 UTF-8：6 字节 = 5 字节整块 + 1 字节尾组（2 个字符 + 6 个等号）。
  assert.equal(base32EncodeReference('你好'), '4S62BZNFXU======');
  // 命令表示例（由 createStandardModule 挂在 binding 上）与生成物用的就是这个经参考实现复算过的期望值。
  assert.ok(findBinding(encodingModule(), '编码_Base32解码').example?.includes(BASE32_HELLO_WORLD));
  assert.ok(findBinding(encodingModule(), '编码_是否Base32').example?.includes(BASE32_HELLO_WORLD));
  assert.equal(findBinding(encodingModule(), '编码_Base32编码').example, '编码_Base32编码(编码_文本转字节集("Hello World", "UTF-8"))');
});
