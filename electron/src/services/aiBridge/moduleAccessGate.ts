import { ModuleAccessService } from '../modules/moduleAccessService';
import { requestLocalAuthorization, requestModuleAuthorizationExchange, type LocalModuleAuthorizationResult } from './localAuthorizationClient';

export type ModuleAccessBootstrap = 'env' | 'exchanged' | 'failed';

/** 结构化最小接口：真实 ModuleAccessService 与测试桩都按形状满足，门禁不关心 Permit 密码学细节。 */
export interface ModuleAccessGateAuthorizer {
  assertAccess(moduleId: string): void;
  sync(input: unknown): unknown;
}

export interface ModuleAccessGateOptions {
  authorizer: ModuleAccessGateAuthorizer;
  /** 宿主启动时取得模块授权状态的途径：env=IDE 注入；exchanged=启动时向本机代理换取成功；failed=启动时未取得。 */
  bootstrap: ModuleAccessBootstrap;
  /** bootstrap=failed 时的启动诊断（本机授权客户端返回的中文原因），拼进最终报错帮助定位。 */
  bootstrapMessage?: string;
  /** 仅供测试注入；缺省用本机授权代理客户端。 */
  requestExchange?: typeof requestLocalAuthorization;
  /** 按需换发（仅供测试注入）；缺省请 IDE 主进程用登录态向云端换发该模块 Permit 并回传最新状态。 */
  requestAuthorize?: (moduleId: string) => Promise<LocalModuleAuthorizationResult>;
  /** 同一模块两轮恢复之间的冷却窗口；窗口内不重复打本机授权代理，复用上一轮的权威结论。 */
  retryCooldownMs?: number;
  log?: (message: string) => void;
}

/**
 * 拒绝原因分类（2026-11-25）：决定处置指引，也是审计日志与外部 AI 拿到的结构化口径。
 * not-logged-in / no-entitlement / no-permit 是账号事实；unreachable / timeout / agent-error / cloud-error
 * 是环境与时序问题，绝不能报成「没购买」；permit-invalid 是过期/签名/信任锚等本地精确诊断。
 */
export type ModuleAccessDenialCategory =
  | 'not-logged-in'
  | 'no-entitlement'
  | 'no-permit'
  | 'unreachable'
  | 'timeout'
  | 'agent-error'
  | 'cloud-error'
  | 'permit-invalid';

export interface ModuleAccessDenial {
  moduleId: string;
  /** 底层错误码（MODULE_PAYMENT_REQUIRED / MODULE_FREE_WINDOW_ENDED 等），HTTP 语义仍按 402。 */
  code: string;
  category: ModuleAccessDenialCategory;
  /** 权威原因：来自 IDE / 云端 / 本地校验，不加工。 */
  reason: string;
  /** 处置步骤：按分类给出的中文指引。 */
  remediation: string;
}

export interface ModuleAccessCallOptions {
  /** 被拦截的工具名（如 lingbuilder.edit.apply），拼进报错头，让外部 AI 一眼看出是哪个工具被拒。 */
  action?: string;
}

export interface ModuleAccessGate {
  /** 硬门禁（写盘/构建/安装类入口）：任一模块无授权即抛出带稳定前缀的中文错误（402）。 */
  assert(moduleIds: readonly string[], options?: ModuleAccessCallOptions): Promise<void>;
  /**
   * 只读检查（diagnostics / edit.propose / modules.list 这类不落盘的工具）：同样走完整恢复，
   * 但不抛出，把仍无授权的模块返回给调用方随响应带回；空数组=全部可用。
   */
  inspect(moduleIds: readonly string[], options?: ModuleAccessCallOptions): Promise<ModuleAccessDenial[]>;
}

/** 所有授权拒绝文本的稳定前缀：MCP_INSTRUCTIONS 第 16 条与 SKILL.md 按它做关键词识别。 */
export const MODULE_ACCESS_DENIED_PREFIX = '收费模块授权未通过';

const DEFAULT_RETRY_COOLDOWN_MS = 3000;
const UNREACHABLE_REMEDIATION = '请保持 LingBuilder 运行并登录账号（「帮助 → AI Bridge 连接中心 → Bridge 启动设置」可检查「允许外部 AI 客户端使用本机授权」），然后重试；若刚改动过设置，请重启 AI 客户端或重连 MCP，让宿主重新取得本机授权。';
const TIMEOUT_REMEDIATION = '等待 3 秒以上后重试同一操作（重试会先重读 IDE 的最新授权状态）；网络较慢时多重试几次，仍然超时再检查网络。';
const DO_NOT_BYPASS = '不要绕过：不要改用客户端自带的文件工具直接写盘（.lcpp、window-designer.json、project-modules.json、solution.json），也不要未经用户确认就把界面换成不依赖该模块的控件。请把上面的原因与处置原样转告用户，等用户处理后再重试。';
const AUTHORITATIVE_REMEDIATION: Record<'not-logged-in' | 'no-entitlement' | 'cloud-error' | 'no-permit' | 'agent-error', string> = {
  'not-logged-in': '请用户在 LingBuilder IDE 注册并登录账号后重试；登录后宿主会自动按需换发授权，不需要先去模块面板手动启用。',
  'no-entitlement': '该账号没有这个模块的权益：请用户开通 Pro 会员或购买该模块后重试；只有在用户明确同意后，才可以改用不依赖该模块的免费控件。',
  'cloud-error': '云端或网络暂时不可用：请确认网络可用后重试。这不是未购买，不要建议用户重复购买。',
  'no-permit': '请确认当前登录的账号拥有该模块的权益（Pro 会员或已购买用户无需重复购买）；没有权益时需要购买，或等待限时免费活动。',
  'agent-error': '请重启 LingBuilder IDE 后重试；仍然不行时查看 IDE 的诊断日志。'
};

/**
 * 收费模块门禁的宿主侧包装（外部 AI 接入链路 P1，2026-09-21；按需换发 2026-10-18；分类与冷却复用 2026-11-25）。
 * stdio 宿主常由外部 AI 客户端拉起，可能先于用户在 IDE 打开「允许外部 AI 客户端使用本机授权」，
 * 启动时换不到授权 ≠ 用户没购买；一次握手时序错误不应惩罚整场会话。
 * 规则（三级恢复，绝不静默放行）：
 * ① assert 失败先重读一次最新授权状态（用户可能刚在 IDE 启用/续期）；拿到最新状态即热更新；
 * ② 仍拒绝则按需换发：请 IDE 主进程用登录态向云端换发该模块 Permit——用户登录了（Pro/已购/限免
 *    由云端判定）就现场换到，登录了即可用，不再要求先去模块面板手动启用；
 * ③ 终态按原因分类报出：IDE 给出的权威中文原因（未登录/无权益/云端失败）原样透出；换发请求没送达
 *    IDE 报代理不可达或等待超时（时序问题，不是未购买）；换发后最新状态里仍无凭据才按账号无权益拒绝。
 * 同一模块一轮被拒后进入冷却窗口：窗口内不再打本机授权代理，直接复用这一轮的权威结论——
 * 旧行为在冷却里跳过重读与换发后套用通用措辞，外部 AI 连着调用时第二次起就看不到真实原因，
 * 把「收费模块授权」读成「编辑授权不可用」后绕过 Bridge 直接写盘（2026-11-25 实锤）。
 */
export function createModuleAccessGate(options: ModuleAccessGateOptions): ModuleAccessGate {
  const requestExchange = options.requestExchange ?? requestLocalAuthorization;
  const requestAuthorize = options.requestAuthorize ?? requestModuleAuthorizationExchange;
  const cooldownMs = options.retryCooldownMs ?? DEFAULT_RETRY_COOLDOWN_MS;
  const log = options.log ?? (() => undefined);
  const lastDenials = new Map<string, { at: number; denial: ModuleAccessDenial }>();

  const syncAuthorizations = (value: string): boolean => {
    try {
      const authorizations = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
      if (!Array.isArray(authorizations)) return false;
      const sync = (options.authorizer.sync as (input: unknown) => unknown).bind(options.authorizer);
      authorizations.forEach(authorization => sync(authorization));
      return true;
    } catch {
      return false;
    }
  };

  const isAllowed = (moduleId: string): boolean => {
    try {
      options.authorizer.assertAccess(moduleId);
      return true;
    } catch {
      return false;
    }
  };

  const readLatestState = async (): Promise<boolean> => {
    const exchange = await requestExchange('module-access');
    return exchange.ok ? syncAuthorizations(exchange.value) : false;
  };

  /** 本地校验已经给出精确诊断（过期/签名/信任锚），不是「查无凭据」：恢复后仍如此时原样透出。 */
  const isPrecisePermitDiagnostic = (error: unknown): boolean => {
    const code = (error as NodeJS.ErrnoException | null)?.code || '';
    return Boolean(code) && code !== 'MODULE_PAYMENT_REQUIRED';
  };

  const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error);

  const permitInvalidRemediation = (error: unknown): string => {
    const code = (error as NodeJS.ErrnoException | null)?.code || '';
    return code === 'MODULE_FREE_WINDOW_ENDED' || code === 'MODULE_ENTITLEMENT_EXPIRED'
      ? '联网后重试同一操作，IDE 会自动尝试续期换发；也可在模块面板重新启用该模块刷新授权。'
      : '升级 LingBuilder 到最新版并重新登录后重试；仍然不行时到模块面板重新启用该模块。';
  };

  /** 终态分类：恢复走完后仍无授权，按这一轮的真实原因归类，不套通用措辞。 */
  const classify = (moduleId: string, latestDenied: unknown, outcome: LocalModuleAuthorizationResult): ModuleAccessDenial => {
    if (isPrecisePermitDiagnostic(latestDenied)) {
      return { moduleId, code: (latestDenied as NodeJS.ErrnoException).code, category: 'permit-invalid', reason: messageOf(latestDenied), remediation: permitInvalidRemediation(latestDenied) };
    }
    const message = outcome.message.trim();
    if (!outcome.ok && outcome.reachable) {
      if (/没有返回可用凭据|返回 HTTP \d+|不是合法 JSON/u.test(message)) {
        return { moduleId, code: 'MODULE_PAYMENT_REQUIRED', category: 'agent-error', reason: `本机授权代理返回异常：${message}`, remediation: AUTHORITATIVE_REMEDIATION['agent-error'] };
      }
      const category = /登录/u.test(message) ? 'not-logged-in' : /权益|购买|付费|未开通|权限/u.test(message) ? 'no-entitlement' : 'cloud-error';
      return { moduleId, code: 'MODULE_PAYMENT_REQUIRED', category, reason: `自动授权未成功：${message}`, remediation: AUTHORITATIVE_REMEDIATION[category] };
    }
    if (!outcome.ok) {
      // 换发请求没完成：按需换发要经 IDE 向云端换 Permit，IDE 可能仍在处理并稍后写入缓存——这是时序问题。
      if (/超时/u.test(message)) {
        return {
          moduleId, code: 'MODULE_PAYMENT_REQUIRED', category: 'timeout',
          reason: `向 IDE 按需换发授权时等待超时（${message}）。IDE 侧的换发多半仍在进行并会在稍后写入本机缓存，这是时序/网络问题，不是未购买。`,
          remediation: TIMEOUT_REMEDIATION
        };
      }
      return {
        moduleId, code: 'MODULE_PAYMENT_REQUIRED', category: 'unreachable',
        reason: options.bootstrap === 'failed'
          ? `收费模块「${moduleId}」需要本机授权，而本 AI 宿主启动时未取得授权，当前也仍未取得${options.bootstrapMessage ? `（启动时诊断：${options.bootstrapMessage}）` : ''}。常见原因是 LingBuilder 未在运行或外部 AI 授权开关已关闭。`
          : `本机授权代理不可达，按需换发请求没有送达 IDE${message ? `（${message}）` : ''}。宿主启动时取得的授权状态里没有该模块，之后也没能换到——通常是 LingBuilder 已退出，或「允许外部 AI 客户端使用本机授权」已关闭。`,
        remediation: UNREACHABLE_REMEDIATION
      };
    }
    // 换发成功（或代理回 ok 但没带失败原因）后最新状态里仍无该模块凭据：按账号无权益的原语义拒绝。
    return { moduleId, code: 'MODULE_PAYMENT_REQUIRED', category: 'no-permit', reason: messageOf(latestDenied), remediation: AUTHORITATIVE_REMEDIATION['no-permit'] };
  };

  /** 单模块一轮完整恢复（重读最新状态 → 按需换发 → 终态分类）；undefined=已放行。 */
  const recover = async (moduleId: string): Promise<ModuleAccessDenial | undefined> => {
    let latestDenied: unknown;
    try {
      options.authorizer.assertAccess(moduleId);
      return undefined;
    } catch (error) {
      latestDenied = error;
    }
    // ① 重读最新授权状态；「最新状态里确实没有凭据」先记下，②按需换发失败后再据此终判。
    if (await readLatestState()) {
      try {
        options.authorizer.assertAccess(moduleId);
        log(`已通过本机授权代理热更新模块授权：${moduleId}`);
        return undefined;
      } catch (stillDenied) {
        latestDenied = stillDenied;
      }
    }
    // ② 按需换发：登录了（Pro/已购/限免由云端判定）就现场换到 Permit。
    const authorizeOutcome = await requestAuthorize(moduleId);
    if (authorizeOutcome.ok && syncAuthorizations(authorizeOutcome.value)) {
      try {
        options.authorizer.assertAccess(moduleId);
        log(`已按需换发并热更新模块授权：${moduleId}`);
        return undefined;
      } catch (stillDenied) {
        latestDenied = stillDenied;
      }
    }
    // ③ 终态分类。
    return classify(moduleId, latestDenied, authorizeOutcome);
  };

  const evaluate = async (moduleId: string): Promise<ModuleAccessDenial | undefined> => {
    if (isAllowed(moduleId)) return undefined;
    const cached = lastDenials.get(moduleId);
    if (cached && Date.now() - cached.at < cooldownMs) return cached.denial;
    const denial = await recover(moduleId);
    if (denial) lastDenials.set(moduleId, { at: Date.now(), denial });
    else lastDenials.delete(moduleId);
    return denial;
  };

  return {
    async assert(moduleIds, callOptions) {
      const denials: ModuleAccessDenial[] = [];
      for (const moduleId of moduleIds) {
        const denial = await evaluate(moduleId);
        if (denial) denials.push(denial);
      }
      if (denials.length > 0) throw createModuleAccessDeniedError(denials, callOptions?.action);
    },
    async inspect(moduleIds) {
      const denials: ModuleAccessDenial[] = [];
      for (const moduleId of moduleIds) {
        const denial = await evaluate(moduleId);
        if (denial) denials.push(denial);
      }
      return denials;
    }
  };
}

export interface ModuleAccessDeniedError extends Error {
  status: 402;
  code: string;
  moduleId: string;
  category: ModuleAccessDenialCategory;
  denial: ModuleAccessDenial;
  denials: ModuleAccessDenial[];
}

export function createModuleAccessDeniedError(denials: readonly ModuleAccessDenial[], action?: string): ModuleAccessDeniedError {
  const [first] = denials;
  return Object.assign(new Error(formatModuleAccessDenials(denials, { action, mode: 'enforce' })), {
    status: 402 as const,
    code: first.code,
    moduleId: first.moduleId,
    category: first.category,
    denial: first,
    denials: [...denials]
  });
}

/**
 * 给外部 AI 看的整段说明。enforce=写盘/构建被拒（带禁止绕过红线）；
 * inspect=只读放行但后续 edit.apply 与构建会被拒。
 */
export function formatModuleAccessDenials(
  denials: readonly ModuleAccessDenial[],
  context: { action?: string; mode: 'enforce' | 'inspect' }
): string {
  const action = context.action?.trim() || '当前操作';
  const moduleLabel = denials.map(denial => `「${denial.moduleId}」`).join('、');
  const details = denials.map(denial => `原因：${denial.reason}\n处置：${denial.remediation}`).join('\n');
  if (context.mode === 'inspect') {
    return `${MODULE_ACCESS_DENIED_PREFIX}（只读放行）：${action} 已正常完成，但项目启用了收费模块${moduleLabel}，本机当前没有它的可用授权——接下来的 lingbuilder.edit.apply 与构建类工具会被拒绝。\n${details}\n请先把上面的原因与处置转告用户；不要为此绕过（直接写盘或擅自换掉该模块的控件）。`;
  }
  return `${MODULE_ACCESS_DENIED_PREFIX}：${action} 被拒绝——项目启用了收费模块${moduleLabel}，本机当前没有它的可用授权。\n${details}\n${DO_NOT_BYPASS}`;
}

/**
 * 把门禁接到 AiBridgeService 的依赖位：enforce（写盘/构建类工具）走硬门禁，
 * inspect（只读诊断/提案/模块清单）只查询不抛出、由响应带授权提示。cli 入口与测试共用这一份接线。
 */
export function adaptModuleAccessGateForBridge(gate: ModuleAccessGate) {
  return async (
    moduleIds: readonly string[],
    options?: ModuleAccessCallOptions & { mode: 'enforce' | 'inspect' }
  ): Promise<void | readonly ModuleAccessDenial[]> => options?.mode === 'inspect'
    ? gate.inspect(moduleIds, options)
    : gate.assert(moduleIds, options);
}

/** ModuleAccessService 满足门禁所需的最小接口（结构化赋值，避免门禁反向依赖具体类型）。 */
export function asModuleAccessGateAuthorizer(service: ModuleAccessService): ModuleAccessGateAuthorizer {
  return service;
}
