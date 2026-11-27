import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

import { BUILTIN_MODULES } from '../src/services/modules/builtinModules';
import { validateModuleManifest } from '../src/services/modules/manifest';
import type { InstalledModule } from '../src/services/modules/types';
import { generateCryptoRuntime } from '../src/services/windowDesigner/cryptoRuntime';
import { generateLingCppNativeWin32Project } from '../src/services/windowDesigner/lingCppWin32Project';
import type { LingWindowProject } from '../src/services/windowDesigner/types';

/**
 * lingbuilder.crypto.hash 的 HMAC 命令族回归。
 *
 * 三处必须保持同一契约：模块命令表（dataMediaModules.ts）、运行时 C++（cryptoRuntime.ts 的
 * HASH_RUNTIME，Windows CNG）、以及真机冒烟 scripts/smoke-crypto-hmac-native.ts 的对拍基准。
 * 本文件只做不依赖 MSVC 的结构钉子；真实编译与运行结果由冒烟脚本负责。
 */

const HASH_MODULE_ID = 'lingbuilder.crypto.hash';
const PASSWORD_MODULE_ID = 'lingbuilder.crypto.password';
/** HMAC 族加入前该模块已有的命令数（7 种摘要 × 文本/字节集/文件 + 安全随机）。 */
const LEGACY_HASH_COMMAND_COUNT = 22;

type ContractEntry = { name: string; parameters: ReadonlyArray<readonly [string, string]>; returnType: string; signature: string };

/** 命令契约：名称、参数顺序与类型、返回类型都不得改。 */
const HMAC_COMMAND_CONTRACT: ContractEntry[] = [
  { name: '哈希_HMAC_SHA1', parameters: [['密钥', 'bytes'], ['数据', 'bytes']], returnType: 'bytes', signature: '哈希_HMAC_SHA1(密钥, 数据)' },
  { name: '哈希_HMAC_SHA256', parameters: [['密钥', 'bytes'], ['数据', 'bytes']], returnType: 'bytes', signature: '哈希_HMAC_SHA256(密钥, 数据)' },
  { name: '哈希_HMAC_SHA1文本', parameters: [['密钥', 'wideString'], ['数据', 'wideString']], returnType: 'wideString', signature: '哈希_HMAC_SHA1文本(密钥, 数据)' },
  { name: '哈希_HMAC_SHA256文本', parameters: [['密钥', 'wideString'], ['数据', 'wideString']], returnType: 'wideString', signature: '哈希_HMAC_SHA256文本(密钥, 数据)' },
  { name: '哈希_HMAC', parameters: [['算法', 'wideString'], ['密钥', 'bytes'], ['数据', 'bytes']], returnType: 'bytes', signature: '哈希_HMAC(算法, 密钥, 数据)' },
  { name: '哈希_取错误', parameters: [], returnType: 'wideString', signature: '哈希_取错误()' }
];

const HMAC_COMMAND_NAMES = HMAC_COMMAND_CONTRACT.map(entry => entry.name);
const HMAC_ALGORITHM_PROVIDER_CONSTANTS = ['BCRYPT_SHA1_ALGORITHM', 'BCRYPT_SHA256_ALGORITHM', 'BCRYPT_SHA384_ALGORITHM', 'BCRYPT_SHA512_ALGORITHM', 'BCRYPT_MD5_ALGORITHM'];

function builtin(id: string): InstalledModule {
  const manifest = BUILTIN_MODULES.find(item => item.id === id);
  if (!manifest) throw new Error(`缺少内置模块：${id}`);
  return { manifest, installPath: `builtin://${id}`, isBuiltin: true, isInstalled: true, isEnabledForProject: true, diagnostics: [] };
}

function hashManifest() {
  const manifest = BUILTIN_MODULES.find(item => item.id === HASH_MODULE_ID);
  assert.ok(manifest, `缺少内置模块：${HASH_MODULE_ID}`);
  return manifest;
}

function hashBindings() {
  return hashManifest().bindings?.commands ?? [];
}

const project: LingWindowProject = {
  schemaVersion: 2,
  id: 'crypto-hmac-test',
  name: 'HMAC 命令生成测试',
  windows: [{
    id: 'main',
    fileName: 'MainWindow.xml',
    className: 'MainWindow',
    title: 'HMAC 命令生成测试',
    width: 420,
    height: 240,
    background: '#202028',
    description: '验证 HMAC 命令的 C++ 生成。',
    controls: []
  }]
};

/** 固定启用四个模块：窗口基座、通用控件、哈希模块，以及示例里引用的 字节集_从文本 / 字节集_到十六进制文本 所在的字节集模块。 */
function generateWithHashModule(statements: string[]) {
  const enabledModules = [builtin('lingbuilder.win32.basic'), builtin('lingbuilder.win32.common-controls'), builtin(HASH_MODULE_ID), builtin('lingbuilder.std.bytes')];
  const body = statements.flatMap(statement => statement.split('\n').map(line => `        ${line}`));
  const source = ['类 MainWindow', '    事件 _MainWindow_创建完毕()', ...body, '    结束', '结束类'].join('\n');
  return generateLingCppNativeWin32Project(project, { enabledModules, lingCppSourceCode: source });
}

function fileContent(generated: ReturnType<typeof generateLingCppNativeWin32Project>, relativePath: string): string {
  const file = generated.files.find(item => item.relativePath === relativePath);
  assert.ok(file, `生成产物缺少 ${relativePath}`);
  return file.content;
}

test('HMAC 命令表：六条命令的参数与返回类型符合契约，清单校验零诊断', () => {
  const manifest = hashManifest();
  const bindings = hashBindings();
  const indexOf = (name: string) => bindings.findIndex(item => item.command === name);
  assert.ok(bindings.length >= LEGACY_HASH_COMMAND_COUNT + HMAC_COMMAND_CONTRACT.length, `既有 ${LEGACY_HASH_COMMAND_COUNT} 条摘要命令不得丢失`);
  // HMAC 族整体排在既有摘要命令（最后一条是 哈希_安全随机十六进制）之后，六条顺序与契约一致。
  const legacyLastIndex = indexOf('哈希_安全随机十六进制');
  assert.ok(legacyLastIndex >= 0, '缺少既有命令 哈希_安全随机十六进制');
  const hmacIndexes = HMAC_COMMAND_NAMES.map(indexOf);
  assert.ok(hmacIndexes.every(index => index > legacyLastIndex), 'HMAC 族必须排在既有摘要命令之后');
  assert.deepEqual(hmacIndexes, [...hmacIndexes].sort((left, right) => left - right), 'HMAC 六条命令的登记顺序与契约不符');
  assert.deepEqual(manifest.contributes?.commands?.map(item => item.name), bindings.map(item => item.command), 'contributes.commands 与 bindings.commands 必须同名同序');

  for (const expected of HMAC_COMMAND_CONTRACT) {
    const binding = bindings.find(item => item.command === expected.name);
    assert.ok(binding, `缺少命令 ${expected.name}`);
    assert.deepEqual(binding.parameters?.map(parameter => [parameter.name, parameter.type]), expected.parameters, `${expected.name} 的参数名、类型或顺序与契约不符`);
    assert.equal(binding.returnType, expected.returnType, `${expected.name} 的返回类型与契约不符`);
    // 逐参数中文说明是硬性契约：新手模式命令提示面板直接读取该字段。
    for (const parameter of binding.parameters ?? []) assert.ok((parameter.description || '').trim(), `${expected.name} 的参数「${parameter.name}」缺少中文说明`);

    const contribution = manifest.contributes?.commands?.find(item => item.name === expected.name);
    assert.ok(contribution, `contributes.commands 缺少 ${expected.name}`);
    assert.equal(contribution.signature, expected.signature, `${expected.name} 的签名与契约不符`);
    assert.equal(contribution.returnType, expected.returnType === 'bytes' ? '字节集' : '文本型', `${expected.name} 的 .lcpp 返回类型标签不符`);
    assert.ok((contribution.description || '').trim(), `${expected.name} 缺少中文说明`);
  }
  // 文本命令入参按 UTF-8 编码、返回大写十六进制；字节集命令返回原始 MAC 字节集并指明 哈希_取错误。
  for (const name of ['哈希_HMAC_SHA1文本', '哈希_HMAC_SHA256文本']) {
    const description = manifest.contributes?.commands?.find(item => item.name === name)?.description || '';
    assert.ok(description.includes('UTF-8'), `${name} 的说明必须写明入参按 UTF-8 编码`);
    assert.ok(description.includes('大写十六进制'), `${name} 的说明必须写明返回大写十六进制`);
  }
  for (const name of ['哈希_HMAC_SHA1', '哈希_HMAC_SHA256', '哈希_HMAC']) {
    const description = manifest.contributes?.commands?.find(item => item.name === name)?.description || '';
    assert.ok(description.includes('原始 MAC 字节集'), `${name} 的说明必须写明返回原始 MAC 字节集`);
    assert.ok(description.includes('哈希_取错误'), `${name} 的说明必须指向 哈希_取错误`);
    assert.ok(description.includes('RFC 2104'), `${name} 的说明必须写明长密钥预处理`);
  }
  const descriptionOf = (name: string) => manifest.contributes?.commands?.find(item => item.name === name)?.description || '';
  assert.ok(descriptionOf('哈希_HMAC_SHA1').includes('20 字节'), '哈希_HMAC_SHA1 的说明必须写明 20 字节');
  assert.ok(descriptionOf('哈希_HMAC_SHA256').includes('32 字节'), '哈希_HMAC_SHA256 的说明必须写明 32 字节');
  // example 只登记在 bindings.commands 上（contributes.commands 不携带该字段）。
  assert.equal(hashBindings().find(item => item.command === '哈希_HMAC_SHA256文本')?.example, '哈希_HMAC_SHA256文本("Jefe", "what do ya want for nothing?")');
  assert.equal(descriptionOf('哈希_取错误'), '读取最近一次 HMAC 命令失败的中文错误；成功或尚未调用时为空文本。');

  assert.deepEqual(validateModuleManifest(manifest).diagnostics, []);
});

test('运行时片段：只启用 crypto.hash 时注入 HMAC 的 CNG 实现与中文错误文案', () => {
  const runtime = generateCryptoRuntime(new Set([HASH_MODULE_ID]));
  for (const fragment of ['BCRYPT_ALG_HANDLE_HMAC_FLAG', 'BCryptCreateHash', 'BCryptHashData', 'BCryptFinishHash', '哈希_HMAC_SHA1文本(', '哈希_HMAC_SHA256(', '哈希_取错误(', 'HMAC 密钥不能为空字节集。']) {
    assert.ok(runtime.includes(fragment), `运行时片段缺少 ${fragment}`);
  }
  for (const constant of HMAC_ALGORITHM_PROVIDER_CONSTANTS) assert.ok(runtime.includes(constant), `运行时片段缺少算法 ${constant}`);
  // 中文错误文案是契约的一部分：密钥为空、算法不支持、长密钥预处理失败、系统调用失败四类都必须能被 哈希_取错误 读到。
  for (const message of ['不支持的 HMAC 算法：“', '”；可用 SHA1、SHA256、SHA384、SHA512、MD5。', 'HMAC 长密钥预处理失败。', 'HMAC 计算失败（系统错误码 ']) {
    assert.ok(runtime.includes(message), `运行时片段缺少错误文案 ${message}`);
  }
});

test('生成物：.lcpp 调用 HMAC 命令可生成无阻断诊断的 Win32 工程，运行时头与 main.cpp 含 HMAC 实现', () => {
  const generated = generateWithHashModule([
    '调试输出(哈希_HMAC_SHA1文本("Jefe", "what do ya want for nothing?"))',
    '调试输出(字节集_到十六进制文本(哈希_HMAC_SHA256(字节集_从文本("Jefe"), 字节集_从文本("what do ya want for nothing?"))))'
  ]);
  assert.deepEqual(generated.blockingDiagnostics, []);
  const mainCpp = fileContent(generated, 'main.cpp');
  assert.ok(mainCpp.includes('哈希_HMAC_SHA1文本('), 'main.cpp 缺少 哈希_HMAC_SHA1文本 调用');
  assert.ok(mainCpp.includes('哈希_HMAC_SHA256('), 'main.cpp 缺少 哈希_HMAC_SHA256 调用');
  // 文本实参按宽字符字面量透传，运行时再统一转 UTF-8。
  assert.ok(mainCpp.includes('哈希_HMAC_SHA1文本(L"Jefe", L"what do ya want for nothing?")'));
  const runtimeHeader = fileContent(generated, 'lingbuilder_runtime.h');
  assert.ok(runtimeHeader.includes('BCRYPT_ALG_HANDLE_HMAC_FLAG'), '运行时头缺少 HMAC 的 CNG 标志');
  assert.ok(runtimeHeader.includes('const wchar_t* 哈希_取错误()'), '运行时头缺少 哈希_取错误');
  // HMAC 只依赖 CNG：bcrypt 头与库由运行时基座无条件带入，调用方工程无需另行配置。
  assert.ok(runtimeHeader.includes('#include <bcrypt.h>'), '运行时头缺少 bcrypt 头文件');
  assert.ok(runtimeHeader.includes('#pragma comment(lib, "bcrypt.lib")'), '运行时头没有链接 bcrypt.lib');
});

test('命令示例：HMAC 命令登记的 example 都是可直接生成的 .lcpp 调用', () => {
  const withExample = hashBindings()
    .filter(binding => HMAC_COMMAND_NAMES.includes(binding.command) && binding.example)
    .map(binding => ({ name: binding.command, example: binding.example || '' }));
  assert.equal(withExample.length, HMAC_COMMAND_NAMES.length - 1, '除 哈希_取错误 外的 HMAC 命令都应登记 example');
  for (const item of withExample) {
    assert.ok(!item.example.includes('$'), `${item.name} 的示例不应残留补全占位符`);
    assert.ok(item.example.includes(`${item.name}(`), `${item.name} 的示例必须调用该命令本身`);
  }
  const generated = generateWithHashModule(withExample.map(item => item.example));
  assert.deepEqual(generated.blockingDiagnostics, []);
  const mainCpp = fileContent(generated, 'main.cpp');
  for (const item of withExample) assert.ok(mainCpp.includes(`${item.name}(`), `${item.name} 的示例未进入生成物`);
});

test('RFC 4231 参考值：Node createHmac 现算值与公开向量一致（真机冒烟的对拍基准）', () => {
  const upperHex = (algorithm: string, key: string, data: string) => createHmac(algorithm, key).update(data).digest('hex').toUpperCase();
  // 同一组 key = "Jefe"、data = "what do ya want for nothing?"：HMAC-SHA256 取自 RFC 4231 Test Case 2，
  // HMAC-SHA1 取自 RFC 2202 Test Case 2（RFC 4231 不含 SHA-1 向量）。
  assert.equal(upperHex('sha256', 'Jefe', 'what do ya want for nothing?'), '5BDCC146BF60754E6A042426089575C75A003F089D2739839DEC58B964EC3843');
  assert.equal(upperHex('sha1', 'Jefe', 'what do ya want for nothing?'), 'EFFCDF6AE5EB2FA2D27416D5F184DF9C259A7C79');
});

test('未启用 crypto.hash 时不注入 HMAC 片段', () => {
  const runtime = generateCryptoRuntime(new Set([PASSWORD_MODULE_ID]));
  assert.ok(runtime.length > 0, '只启用 crypto.password 时仍应输出密码学公共片段');
  assert.ok(!runtime.includes('哈希_HMAC'), '未启用 crypto.hash 时不应注入 HMAC 实现');
  assert.ok(!runtime.includes('g_lbHashError'), '未启用 crypto.hash 时不应注入 HMAC 错误槽');
  assert.equal(generateCryptoRuntime(new Set()), '');
});
