import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createModuleAccessGate,
  formatModuleAccessDenials,
  type ModuleAccessBootstrap,
  type ModuleAccessGateAuthorizer
} from '../src/services/aiBridge/moduleAccessGate';
import type { LocalAuthorizationResult, LocalModuleAuthorizationResult } from '../src/services/aiBridge/localAuthorizationClient';

const PAID_MODULE = 'lingbuilder.new_emoji.ui';
const PURCHASE_ERROR = () => Object.assign(new Error('请先登录并购买该模块，或等待限时免费活动开始。'), { code: 'MODULE_PAYMENT_REQUIRED' });
const NOT_LOGGED_IN_MESSAGE = '请先注册并登录 LingBuilder 账号，再启用收费模块。';
const NO_ENTITLEMENT_MESSAGE = '当前账号尚未取得该收费模块的有效权益。';
const AUTHORIZE_TIMEOUT_MESSAGE = '本机授权换取失败：本机授权换取超时。';

type Rejection = NodeJS.ErrnoException & { status?: number; category?: string; moduleId?: string };

async function rejectionOf(work: () => Promise<unknown>): Promise<Rejection> {
  try {
    await work();
  } catch (error) {
    return error as Rejection;
  }
  throw new Error('预期被门禁拒绝，实际被放行。');
}

interface GateHarness {
  granted: Map<string, boolean>;
  exchangeResult: LocalAuthorizationResult;
  exchangeCalls: number;
  authorizeResult: LocalModuleAuthorizationResult;
  authorizeCalls: string[];
  logs: string[];
}

interface GateFixture {
  harness: GateHarness;
  gate: ReturnType<typeof createModuleAccessGate>;
  setExchange(value: unknown): void;
  setAuthorizeOutcome(outcome: Partial<LocalModuleAuthorizationResult> & { state?: unknown }): void;
}

function encodeState(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

/**
 * 桩授权器：sync 收到含 permit 的授权即登记为可访问；行为由 harness 控制，不牵涉 Permit 密码学。
 * exchangeResult / authorizeResult 可在 gate 创建后替换（同一对象引用，闭包内实时读取）。
 * authorizeResult 默认 reachable=false（IDE 代理不可达），换发请求等于没有发生。
 */
function createFixture(bootstrap: ModuleAccessBootstrap): GateFixture {
  const harness: GateHarness = {
    granted: new Map(),
    exchangeResult: { ok: false, value: '[]', message: '未找到正在运行的 LingBuilder 本机授权代理（LingBuilder 未启动，或已在「AI Bridge 连接中心」关闭外部 AI 授权）。请保持 LingBuilder 运行并登录账号后重试。' },
    exchangeCalls: 0,
    authorizeResult: { ok: false, value: '', message: '', reachable: false },
    authorizeCalls: [],
    logs: []
  };
  const authorizer: ModuleAccessGateAuthorizer = {
    assertAccess(moduleId: string): void {
      if (!harness.granted.get(moduleId)) throw PURCHASE_ERROR();
    },
    sync(input: unknown): unknown {
      const permit = (input as { permit?: { payload?: { moduleId?: string } } } | null)?.permit;
      const moduleId = permit?.payload?.moduleId;
      if (typeof moduleId === 'string' && moduleId) harness.granted.set(moduleId, true);
      return undefined;
    }
  };
  const gate = createModuleAccessGate({
    authorizer,
    bootstrap,
    bootstrapMessage: bootstrap === 'failed' ? harness.exchangeResult.message : undefined,
    requestExchange: async () => {
      harness.exchangeCalls += 1;
      return harness.exchangeResult;
    },
    requestAuthorize: async moduleId => {
      harness.authorizeCalls.push(moduleId);
      return harness.authorizeResult;
    },
    retryCooldownMs: 0,
    log: message => harness.logs.push(message)
  });
  return {
    harness,
    gate,
    setExchange(value: unknown) {
      harness.exchangeResult = { ok: true, value: encodeState(value), message: '' };
    },
    setAuthorizeOutcome(outcome) {
      const { state, ...rest } = outcome;
      harness.authorizeResult = {
        ok: rest.ok ?? false,
        value: state !== undefined ? encodeState(state) : rest.value ?? '',
        message: rest.message ?? '',
        reachable: rest.reachable ?? true
      };
    }
  };
}

test('门禁：宿主启动早于授权开关时，惰性重换取到凭据即热更新放行（同一次调用内生效）', async () => {
  const { harness, gate, setExchange } = createFixture('failed');
  setExchange([{ permit: { payload: { moduleId: PAID_MODULE } } }]);
  await gate.assert([PAID_MODULE]);
  assert.equal(harness.exchangeCalls, 1);
  assert.deepEqual(harness.authorizeCalls, [], '状态重换已放行时不得再触发按需换发');
  assert.match(harness.logs.join('\n'), /热更新模块授权/u);
});

test('门禁：状态重换拿不到、按需换发成功时，登录用户现场换到 Permit 即放行', async () => {
  const { harness, gate, setAuthorizeOutcome } = createFixture('failed');
  // 状态换取始终失败（代理不可达），但按需换发用 IDE 登录态换到了 Permit。
  setAuthorizeOutcome({ ok: true, state: [{ permit: { payload: { moduleId: PAID_MODULE } } }] });
  await gate.assert([PAID_MODULE]);
  assert.deepEqual(harness.authorizeCalls, [PAID_MODULE]);
  assert.match(harness.logs.join('\n'), /按需换发/u);
});

test('门禁：按需换发被 IDE 权威拒绝（未登录）时，原样透出登录指引，不伪装成未购买或时序问题', async () => {
  const { gate, setAuthorizeOutcome } = createFixture('env');
  setAuthorizeOutcome({ ok: false, message: NOT_LOGGED_IN_MESSAGE });
  await assert.rejects(
    () => gate.assert([PAID_MODULE]),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      assert.match(message, /自动授权未成功/u);
      assert.match(message, /请先注册并登录/u);
      assert.equal(/重启 AI 客户端/u.test(message), false, 'IDE 已给出权威原因时不得再报时序指引');
      assert.equal((error as { code?: string }).code, 'MODULE_PAYMENT_REQUIRED');
      return true;
    }
  );
});

test('门禁：按需换发成功但最新状态里仍无该模块凭据时，维持「请先登录并购买」（fail-closed）', async () => {
  const { harness, gate, setExchange, setAuthorizeOutcome } = createFixture('env');
  setExchange([]);
  setAuthorizeOutcome({ ok: true, state: [] });
  await assert.rejects(
    () => gate.assert([PAID_MODULE]),
    (error: unknown) => {
      assert.match(error instanceof Error ? error.message : String(error), /请先登录并购买/u);
      return true;
    }
  );
  assert.deepEqual(harness.authorizeCalls, [PAID_MODULE]);
  assert.equal(harness.granted.get(PAID_MODULE), undefined);
});

test('门禁：启动早于开关且重换与换发都不可用时，报错指向保持 LingBuilder 运行/重连 MCP，不出现「请先登录并购买」', async () => {
  const { gate } = createFixture('failed');
  await assert.rejects(
    () => gate.assert([PAID_MODULE]),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      assert.match(message, /重启 AI 客户端或重连 MCP/u);
      assert.match(message, /允许外部 AI 客户端使用本机授权/u);
      assert.match(message, /保持 LingBuilder 运行并登录账号/u);
      assert.equal(/请先登录并购买/u.test(message), false, '启动时序类失败不得误报为未购买');
      return true;
    }
  );
});

test('门禁：启动时已拿到授权状态（env）但按需换发不可达时，如实报代理不可达，不误报未购买', async () => {
  const { harness, gate } = createFixture('env');
  const denied = await rejectionOf(() => gate.assert([PAID_MODULE]));
  assert.match(denied.message, /收费模块授权未通过/u);
  assert.match(denied.message, /本机授权代理不可达/u);
  assert.equal(denied.category, 'unreachable');
  assert.equal(/购买/u.test(denied.message), false, '换发请求没送达 IDE 是环境问题，不得报成未购买');
  // 失败路径仍会惰性重换一次（启动后用户可能刚购买），但换取结果为空不会改变拒绝语义。
  assert.equal(harness.exchangeCalls, 1);
});

test('门禁：过期/签名无效等既有精确诊断原样透出，不伪装成未购买或时序问题', async () => {
  // 夹具文案与 ModuleAccessService 的如实口径保持一致（过期的是本地离线授权，不代表活动已结束）。
  const expired = Object.assign(new Error('本地限时免费授权已于 2026-09-29 10:00:00 过期（限免活动可能仍在进行）。登录 LingBuilder 账号后 IDE 会自动换发授权。'), { code: 'MODULE_FREE_WINDOW_ENDED' });
  const gate = createModuleAccessGate({
    authorizer: { assertAccess: () => { throw expired; }, sync: () => undefined },
    bootstrap: 'env',
    requestExchange: async () => ({ ok: false, value: '', message: 'x' }),
    requestAuthorize: async () => ({ ok: false, value: '', message: '', reachable: false }),
    retryCooldownMs: 0
  });
  await assert.rejects(() => gate.assert([PAID_MODULE]), /本地限时免费授权已于/u);
});

test('门禁：换取结果非法（非 JSON 数组）时不得放行，按启动时序给出指引', async () => {
  const harness: GateHarness = { granted: new Map(), exchangeResult: { ok: true, value: Buffer.from('garbage-not-json', 'utf8').toString('base64url'), message: '' }, exchangeCalls: 0, authorizeResult: { ok: false, value: '', message: '', reachable: false }, authorizeCalls: [], logs: [] };
  const gate = createModuleAccessGate({
    authorizer: { assertAccess: () => { throw PURCHASE_ERROR(); }, sync: () => undefined },
    bootstrap: 'failed',
    requestExchange: async () => {
      harness.exchangeCalls += 1;
      return harness.exchangeResult;
    },
    requestAuthorize: async moduleId => {
      harness.authorizeCalls.push(moduleId);
      return harness.authorizeResult;
    },
    retryCooldownMs: 0
  });
  await assert.rejects(() => gate.assert([PAID_MODULE]), /需要本机授权|请先登录并购买/u);
  assert.equal(harness.granted.get(PAID_MODULE), undefined, '非法换取结果绝不产生任何授权');
});

test('门禁：冷却窗口内不重复按需换发，避免对 IDE 代理打爆请求', async () => {
  const harness: GateHarness = { granted: new Map(), exchangeResult: { ok: false, value: '[]', message: 'x' }, exchangeCalls: 0, authorizeResult: { ok: true, value: encodeState([]), message: '', reachable: true }, authorizeCalls: [], logs: [] };
  const gate = createModuleAccessGate({
    authorizer: {
      assertAccess: moduleId => { if (!harness.granted.get(moduleId)) throw PURCHASE_ERROR(); },
      sync: input => {
        const moduleId = (input as { permit?: { payload?: { moduleId?: string } } } | null)?.permit?.payload?.moduleId;
        if (typeof moduleId === 'string') harness.granted.set(moduleId, true);
        return undefined;
      }
    },
    bootstrap: 'failed',
    requestExchange: async () => ({ ok: false, value: '', message: 'x' }),
    requestAuthorize: async moduleId => {
      harness.authorizeCalls.push(moduleId);
      return harness.authorizeResult;
    },
    retryCooldownMs: 60_000
  });
  const first = await rejectionOf(() => gate.assert([PAID_MODULE]));
  assert.match(first.message, /请先登录并购买/u);
  // 第二次断言全部恢复路径都在冷却中：换发不再发生，报错与第一轮逐字一致。
  assert.equal((await rejectionOf(() => gate.assert([PAID_MODULE]))).message, first.message);
  assert.equal(harness.authorizeCalls.length, 1, '冷却窗口内第二次断言不得再次换发');
});

test('门禁：冷却窗口内的后续调用零网络请求，报错逐字复用上一轮的权威原因（未登录连续两次）', async () => {
  let exchangeCalls = 0;
  let authorizeCalls = 0;
  const gate = createModuleAccessGate({
    authorizer: { assertAccess: () => { throw PURCHASE_ERROR(); }, sync: () => undefined },
    bootstrap: 'env',
    requestExchange: async () => { exchangeCalls += 1; return { ok: true, value: encodeState([]), message: '' }; },
    requestAuthorize: async () => { authorizeCalls += 1; return { ok: false, value: '', message: NOT_LOGGED_IN_MESSAGE, reachable: true }; },
    retryCooldownMs: 60_000
  });
  const first = await rejectionOf(() => gate.assert([PAID_MODULE], { action: 'lingbuilder.lingcpp.diagnostics' }));
  const callsAfterFirst = `${exchangeCalls}/${authorizeCalls}`;
  const second = await rejectionOf(() => gate.assert([PAID_MODULE], { action: 'lingbuilder.edit.apply' }));
  // 报错头点名本次被拒的工具，其后的原因与处置必须与第一轮逐字一致。
  assert.match(second.message, /^收费模块授权未通过：lingbuilder\.edit\.apply 被拒绝/u);
  const reasonsAndRemedies = (message: string) => message.slice(message.indexOf('原因：'));
  assert.equal(reasonsAndRemedies(second.message), reasonsAndRemedies(first.message), '冷却窗口内不得换成通用措辞');
  assert.equal(`${exchangeCalls}/${authorizeCalls}`, callsAfterFirst, '冷却窗口内不得再打本机授权代理');
});

test('门禁：按需换发等待超时按「时序问题」报出，不伪装成未购买', async () => {
  const gate = createModuleAccessGate({
    authorizer: { assertAccess: () => { throw PURCHASE_ERROR(); }, sync: () => undefined },
    bootstrap: 'env',
    requestExchange: async () => ({ ok: true, value: encodeState([]), message: '' }),
    requestAuthorize: async (): Promise<LocalModuleAuthorizationResult> => ({ ok: false, value: '', message: AUTHORIZE_TIMEOUT_MESSAGE, reachable: false }),
    retryCooldownMs: 0
  });
  const denied = await rejectionOf(() => gate.assert([PAID_MODULE], { action: 'lingbuilder.edit.apply' }));
  assert.equal(denied.category, 'timeout');
  assert.match(denied.message, /等待超时/u);
  assert.match(denied.message, /不是未购买/u);
  assert.match(denied.message, /等待 3 秒以上后重试/u);
  assert.equal(/请先登录并购买|购买该模块后重试/u.test(denied.message), false);
  assert.equal(denied.code, 'MODULE_PAYMENT_REQUIRED');
});

test('门禁：冷却结束后重试，IDE 已写入缓存的授权会被重读取到并放行', async () => {
  const granted = new Set<string>();
  let exchangeValue = encodeState([]);
  let authorizeCalls = 0;
  const gate = createModuleAccessGate({
    authorizer: {
      assertAccess: moduleId => { if (!granted.has(moduleId)) throw PURCHASE_ERROR(); },
      sync: input => {
        const moduleId = (input as { permit?: { payload?: { moduleId?: string } } } | null)?.permit?.payload?.moduleId;
        if (typeof moduleId === 'string' && moduleId) granted.add(moduleId);
      }
    },
    bootstrap: 'env',
    requestExchange: async () => ({ ok: true, value: exchangeValue, message: '' }),
    requestAuthorize: async (): Promise<LocalModuleAuthorizationResult> => {
      authorizeCalls += 1;
      return { ok: false, value: '', message: AUTHORIZE_TIMEOUT_MESSAGE, reachable: false };
    },
    retryCooldownMs: 40
  });
  assert.equal((await rejectionOf(() => gate.assert([PAID_MODULE]))).category, 'timeout');
  // IDE 侧换发在桥放弃之后才完成并写入缓存：冷却结束后重试，状态重换即拿到凭据，不再触发换发。
  exchangeValue = encodeState([{ permit: { payload: { moduleId: PAID_MODULE } } }]);
  await new Promise(resolve => setTimeout(resolve, 80));
  await gate.assert([PAID_MODULE]);
  assert.equal(authorizeCalls, 1, '状态重换已放行时不得再触发按需换发');
});

test('门禁：报错头点名被拒的工具与模块，并带禁止绕过红线', async () => {
  const gate = createModuleAccessGate({
    authorizer: { assertAccess: () => { throw PURCHASE_ERROR(); }, sync: () => undefined },
    bootstrap: 'env',
    requestExchange: async () => ({ ok: true, value: encodeState([]), message: '' }),
    requestAuthorize: async (): Promise<LocalModuleAuthorizationResult> => ({ ok: false, value: '', message: NOT_LOGGED_IN_MESSAGE, reachable: true }),
    retryCooldownMs: 0
  });
  const denied = await rejectionOf(() => gate.assert([PAID_MODULE], { action: 'lingbuilder.edit.apply' }));
  assert.match(denied.message, /^收费模块授权未通过：lingbuilder\.edit\.apply 被拒绝——项目启用了收费模块「lingbuilder\.new_emoji\.ui」/u);
  assert.match(denied.message, /原因：自动授权未成功：请先注册并登录/u);
  assert.match(denied.message, /不要绕过/u);
  assert.equal(denied.status, 402);
  assert.equal(denied.moduleId, PAID_MODULE);
});

test('门禁：inspect 只读检查不抛出，返回仍无授权的模块与分类；授权齐全时为空数组', async () => {
  let granted = false;
  const gate = createModuleAccessGate({
    authorizer: { assertAccess: () => { if (!granted) throw PURCHASE_ERROR(); }, sync: () => undefined },
    bootstrap: 'env',
    requestExchange: async () => ({ ok: false, value: '', message: 'x' }),
    requestAuthorize: async (): Promise<LocalModuleAuthorizationResult> => ({ ok: false, value: '', message: NO_ENTITLEMENT_MESSAGE, reachable: true }),
    retryCooldownMs: 0
  });
  const denials = await gate.inspect([PAID_MODULE], { action: 'lingbuilder.edit.propose' });
  assert.equal(denials.length, 1);
  assert.equal(denials[0].moduleId, PAID_MODULE);
  assert.equal(denials[0].category, 'no-entitlement', '云端判定无权益时按权益分类，不当作未登录');
  assert.match(denials[0].remediation, /开通 Pro 会员或购买该模块后重试/u);
  assert.match(denials[0].remediation, /用户明确同意/u);
  const notice = formatModuleAccessDenials(denials, { action: 'lingbuilder.edit.propose', mode: 'inspect' });
  assert.match(notice, /收费模块授权未通过（只读放行）：lingbuilder\.edit\.propose 已正常完成/u);
  assert.match(notice, /lingbuilder\.edit\.apply 与构建类工具会被拒绝/u);
  granted = true;
  assert.deepEqual(await gate.inspect([PAID_MODULE]), []);
});
