import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

/** 生效中的 Pro 会员状态（/v1/me 的 pro 字段；无会员时为 null，设置页与标题栏徽标消费）。 */
export interface CloudProStatus { tier: 'perpetual' | 'yearly'; source: string; startsAt?: string; endsAt?: string | null }

export interface CloudSessionSnapshot { authenticated: boolean; email?: string; balance?: { available: string; reserved: string }; pro?: CloudProStatus | null; error?: string }
type StreamListener = (requestKey: string, event: unknown) => void;

/** 单次云端 JSON 请求的上限：挂死的请求必须变成明确的中文失败，而不是让调用方无限等待。 */
const REQUEST_TIMEOUT_MS = 10_000;
/**
 * 按需换发模块 Permit 的总上限（含可能先行的登录令牌刷新）。AI Bridge 侧等按需换发最多 15 秒，
 * 这里必须更短，桥才能等到确定答复（成功或明确的中文原因），而不是自己先超时再把原因吞掉。
 */
const MODULE_PERMIT_DEADLINE_MS = 12_000;

export class CloudAccountService {
  private accessToken = ''; private refreshToken = ''; private email = ''; private readonly requests = new Map<string, AbortController>();
  private refreshInFlight: Promise<void> | null = null;
  // withCredentialLock：多实例（主窗口 /「在新窗口打开工作区」/例程）共享同一份凭据文件后的
  // 跨进程互斥锁，见 electron/cloudCredentialStore.ts。缺省直通保持单进程测试语义。
  constructor(
    private readonly origin: string,
    private readonly readRefresh: () => Promise<string>,
    private readonly writeRefresh: (value: string) => Promise<void>,
    private readonly withCredentialLock: <T>(work: () => Promise<T>) => Promise<T> = work => work(),
    /** 时限覆盖（仅测试需要缩短）；生产默认值见文件顶部常量。 */
    private readonly timeouts: { requestMs?: number; modulePermitDeadlineMs?: number } = {}
  ) {}
  // 刷新失败绝不在 initialize 里清除凭据：网络抖动/云端 5xx 只保留令牌下次重试，
  // 只有 refresh 内部判定云端明确 401 才 clear。错误向 main.ts 传播并写「系统 AI 账号恢复失败：<原因>」。
  async initialize() { this.refreshToken = await this.readRefresh(); if (this.refreshToken) await this.refresh(); }
  async register(email: string, password: string) { return await this.publicRequest('/v1/auth/register', { email, password }); }
  async verifyEmail(token: string) { return await this.publicRequest('/v1/auth/verify-email', { token }); }
  /** 找回密码第 1 步：云端按邮箱发送重置令牌（30 分钟有效）；无论邮箱是否存在都返回 ok。 */
  async forgotPassword(email: string) { return await this.publicRequest('/v1/auth/password/forgot', { email }); }
  /** 找回密码第 2 步：凭邮件令牌设置新密码；成功后云端吊销全部登录会话。 */
  async resetPassword(token: string, password: string) { return await this.publicRequest('/v1/auth/password/reset', { token, password }); }
  // 登录/退出与刷新同用一把跨进程锁：登录写入与退出清除都不许和另一实例的刷新写回交错，
  // 否则共享凭据文件会在两个会话之间漂移。锁不可重入，snapshot 必须放在锁外
  // （其内部在 access token 过期时会再走 refresh → 二次拿锁会等满超时）。
  async login(email: string, password: string) {
    await this.withCredentialLock(async () => {
      const value = await this.publicRequest('/v1/auth/login', { email, password, deviceName: 'LingBuilder IDE' });
      await this.acceptTokens(value, email);
    });
    return await this.snapshot();
  }
  async logout() {
    await this.withCredentialLock(async () => {
      if (this.refreshToken) await this.publicRequest('/v1/auth/logout', { refreshToken: this.refreshToken }).catch(() => undefined);
      await this.clear();
    });
    return { ok: true };
  }
  async snapshot(): Promise<CloudSessionSnapshot> {
    if (!this.accessToken && this.refreshToken) await this.refresh().catch(() => undefined);
    if (!this.accessToken) return { authenticated: false };
    try {
      const me = await this.request('/v1/me');
      this.email = me.user.email;
      const balance = await this.request('/v1/usage/balance');
      return { authenticated: true, email: this.email, balance: balance.balance, pro: me.pro || null };
    } catch (error) {
      // access token 过期时只有流式请求会自动刷新，其余调用会在这里误报“未登录”；
      // 因此这里用 refresh token 刷新一次后重试，刷新失败也不再清空令牌（网络抖动不应清除登录态）。
      if (!this.refreshToken) return { authenticated: false, error: error instanceof Error ? error.message : String(error) };
      const refreshed = await this.refresh().then(() => true).catch(() => false);
      if (!refreshed) return { authenticated: false, error: error instanceof Error ? error.message : String(error) };
      try {
        const me = await this.request('/v1/me');
        this.email = me.user.email;
        const balance = await this.request('/v1/usage/balance');
        return { authenticated: true, email: this.email, balance: balance.balance, pro: me.pro || null };
      } catch (retryError) {
        return { authenticated: false, error: retryError instanceof Error ? retryError.message : String(retryError) };
      }
    }
  }
  async models() { return await this.request('/v1/ai/models'); }
  async balance() { return await this.request('/v1/usage/balance'); }
  /** 取一个尽量可用的 access token 供更新检查等弱依赖场景：缺失时用 refresh token 刷新一次，失败返回空串，绝不抛错。 */
  async currentAccessToken(): Promise<string> {
    if (!this.accessToken && this.refreshToken) await this.refresh().catch(() => undefined);
    return this.accessToken;
  }
  /** 体验计划资格查询：未登录时返回 authenticated=false，由设置页引导登录。 */
  async betaEntitlement() {
    const token = await this.currentAccessToken();
    if (!token) return { ok: true, authenticated: false, enrolled: false, status: null, validUntil: null, previewSuspended: false, application: null };
    return await this.request('/v1/beta-program/entitlement');
  }
  async betaApply(message: string) {
    await this.requireAccessTokenForBetaProgram();
    return await this.request('/v1/beta-program/applications', { method: 'POST', body: JSON.stringify({ message }) });
  }
  async betaCancelApplication() {
    await this.requireAccessTokenForBetaProgram();
    return await this.request('/v1/beta-program/applications/active', { method: 'DELETE' });
  }
  private async requireAccessTokenForBetaProgram() {
    if (!this.accessToken && this.refreshToken) await this.refresh().catch(() => undefined);
    if (!this.accessToken) throw new Error('请先登录 LingBuilder 账号，再使用体验计划。');
  }
  async moduleCatalog() {
    if (!this.accessToken && this.refreshToken) await this.refresh().catch(() => undefined);
    if (!this.accessToken) return { ok: true, products: [], requiresLogin: true };
    return await this.request('/v1/modules/catalog');
  }
  async moduleEntitlements() { return await this.request('/v1/modules/entitlements'); }
  async modulePermit(moduleId: string) {
    return await this.withDeadline(this.timeouts.modulePermitDeadlineMs ?? MODULE_PERMIT_DEADLINE_MS, '模块授权换发超时：云端响应过慢，请检查网络后重试。', async () => {
      if (!this.accessToken && this.refreshToken) await this.refresh();
      if (!this.accessToken) throw new Error('请先注册并登录 LingBuilder 账号，再启用收费模块。');
      const [permit, key, catalog] = await Promise.all([
        this.request('/v1/modules/permit', { method: 'POST', body: JSON.stringify({ moduleId }) }),
        this.request('/v1/modules/permit-key'),
        this.request('/v1/modules/catalog')
      ]);
      return { permit: permit.permit, key: { keyId: key.keyId, algorithm: key.algorithm }, paidModuleIds: (catalog.products || []).map((product: any) => product.moduleId) };
    });
  }
  async createModuleOrder(offerId: string, provider: 'wechat'|'alipay', idempotencyKey: string) { return await this.request('/v1/module-orders', { method: 'POST', headers: { 'idempotency-key': idempotencyKey }, body: JSON.stringify({ offerId, provider }) }); }
  /** 本人模块/会籍订单列表（升级 Pro 购买后的支付状态轮询用）。 */
  async moduleOrders() { return await this.request('/v1/module-orders'); }
  async downloadModuleArtifact(moduleId: string, arch: 'win32'|'x64'|'any', workspaceRoot: string) {
    if (!this.accessToken && this.refreshToken) await this.refresh();
    if (!this.accessToken) throw new Error('请先登录 LingBuilder 账号，再下载收费模块。');
    const metadataResponse = await this.request(`/v1/modules/artifacts/latest?moduleId=${encodeURIComponent(moduleId)}&arch=${encodeURIComponent(arch)}`);
    const artifact = metadataResponse?.artifact;
    if (!artifact || artifact.moduleId !== moduleId || !/^[a-f0-9]{64}$/u.test(String(artifact.sha256 || '')) || !/^\d+\.\d+\.\d+/u.test(String(artifact.version || ''))) throw new Error('云端返回的模块制品元数据无效。');
    const sizeBytes = Number(artifact.sizeBytes);
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > 1024 * 1024 * 1024) throw new Error('云端模块制品大小无效或超过 1GB。');
    const publicKey = crypto.createPublicKey(String(artifact.publicKeyPem || ''));
    const publicDer = publicKey.export({ type: 'spki', format: 'der' });
    const keyId = crypto.createHash('sha256').update(publicDer).digest('hex').slice(0, 16);
    if (keyId !== artifact.keyId) throw new Error('模块制品签名密钥标识无效。');
    const signaturePayload = Buffer.from(['lingbuilder-module-artifact-v1', artifact.id, artifact.moduleId, artifact.version, artifact.arch, artifact.sha256, String(artifact.sizeBytes)].join('\n'), 'utf8');
    if (!crypto.verify(null, signaturePayload, publicKey, Buffer.from(String(artifact.signature || ''), 'base64url'))) throw new Error('模块制品元数据签名无效，已拒绝下载。');

    const packageDir = path.resolve(workspaceRoot, '.lingbuilder', 'module-packages');
    const safeModule = moduleId.replace(/[^a-z0-9._-]/giu, '-');
    const safeVersion = String(artifact.version).replace(/[^0-9A-Za-z.+-]/gu, '-');
    const fileName = `${safeModule}-${safeVersion}-${artifact.arch}.lbmod`;
    const targetPath = path.join(packageDir, fileName);
    const temporaryPath = `${targetPath}.${crypto.randomBytes(6).toString('hex')}.partial`;
    await fs.mkdir(packageDir, { recursive: true });
    const response = await this.fetchCloud(String(artifact.downloadPath), { headers: { authorization: `Bearer ${this.accessToken}` } });
    if (!response.ok || !response.body) { const failure: any = await response.json().catch(() => ({})); throw new Error(failure.message || '收费模块下载失败。'); }
    const handle = await fs.open(temporaryPath, 'wx');
    const hash = crypto.createHash('sha256');
    let downloaded = 0;
    try {
      for await (const rawChunk of response.body as any) {
        const chunk = Buffer.from(rawChunk);
        downloaded += chunk.length;
        if (downloaded > sizeBytes) throw new Error('模块制品下载大小超过签名元数据。');
        hash.update(chunk);
        await handle.write(chunk);
      }
      await handle.close();
      if (downloaded !== sizeBytes || hash.digest('hex') !== artifact.sha256) throw new Error('模块制品 SHA-256 或文件大小校验失败。');
      await fs.rm(targetPath, { force: true });
      await fs.rename(temporaryPath, targetPath);
      return { ok: true, relativePath: `.lingbuilder/module-packages/${fileName}`, artifact: { id: artifact.id, moduleId, version: artifact.version, arch: artifact.arch, sha256: artifact.sha256 } };
    } catch (error) {
      await handle.close().catch(() => undefined);
      await fs.rm(temporaryPath, { force: true });
      throw error;
    }
  }
  async startAi(kind: 'chat'|'edit', payload: unknown, listener: StreamListener): Promise<string> { if (!this.accessToken) await this.refresh(); const requestKey = crypto.randomUUID(); const controller = new AbortController(); this.requests.set(requestKey, controller); void this.consumeStream(requestKey, kind, payload, controller, listener); return requestKey; }
  cancel(requestKey: string) { const controller = this.requests.get(requestKey); controller?.abort(); return Boolean(controller); }
  private async consumeStream(requestKey: string, kind: 'chat'|'edit', payload: unknown, controller: AbortController, listener: StreamListener) {
    // 访问令牌过期时刷新后自动重试一次，而不是要求用户手动重发。
    let refreshedOnce = false;
    let terminalEventSeen = false;
    try {
      for (;;) {
        const response = await fetch(`${this.origin}/v1/ai/${kind}/stream`, { method: 'POST', signal: controller.signal, headers: { authorization: `Bearer ${this.accessToken}`, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(payload) });
        if (response.status === 401 && this.refreshToken && !refreshedOnce) { refreshedOnce = true; await this.refresh(); continue; }
        if (!response.ok || !response.body) { const failure: any = await response.json().catch(() => ({})); throw new Error(failure.message || '系统 AI 请求失败。'); }
        for await (const event of parseSse(response.body)) {
          if (event && (event.type === 'completed' || event.type === 'error')) terminalEventSeen = true;
          listener(requestKey, event);
        }
        return;
      }
    } catch (error) {
      terminalEventSeen = true;
      listener(requestKey, { type: 'error', requestId: requestKey, code: controller.signal.aborted ? 'REQUEST_CANCELLED' : 'PROVIDER_FAILED', message: controller.signal.aborted ? 'AI 请求已取消。' : error instanceof Error ? error.message : String(error), retryable: !controller.signal.aborted });
    } finally {
      this.requests.delete(requestKey);
      // SSE 流意外中断（未收到 completed/error）时补发终态事件，避免渲染端输入框永久禁用。
      if (!terminalEventSeen) listener(requestKey, { type: 'error', requestId: requestKey, code: 'PROVIDER_FAILED', message: '系统 AI 连接已中断，请重试。', retryable: true });
    }
  }
  // 并发调用共享同一在途刷新（进程内）+ 跨进程凭据锁（多实例）：同一刷新令牌绝不能并发
  // 双发——云端轮换令牌后，旧令牌再次使用会被判定「重复使用」并撤销整个会话族
  // （auth.service refresh 的 reused 检测），登录态直接丢失。
  private async refresh() {
    if (!this.refreshToken) throw new Error('尚未登录系统 AI。');
    if (this.refreshInFlight) return this.refreshInFlight;
    this.refreshInFlight = this.withCredentialLock(() => this.doRefresh()).finally(() => { this.refreshInFlight = null; });
    return this.refreshInFlight;
  }
  private async doRefresh() {
    try {
      // 临界区第一步重读共享凭据：另一实例可能已轮换令牌，采纳最新值，
      // 绝不把内存里的旧令牌发给云端（那正是重复使用检测的触发条件）。
      const latest = await this.readRefresh();
      if (latest && latest !== this.refreshToken) { this.refreshToken = latest; this.accessToken = ''; }
      const value = await this.publicRequest('/v1/auth/refresh', { refreshToken: this.refreshToken });
      // 刷新在途期间用户已退出登录（clear 清空了令牌）：丢弃结果，避免把已注销的会话写回凭据文件。
      if (!this.refreshToken) return;
      await this.acceptTokens(value, this.email);
    } catch (error) {
      if (isCloudAuthInvalidError(error)) {
        console.warn('[cloud-account] 云端判定刷新令牌已失效（401），已清除本地登录凭据，需要重新登录。');
        await this.clear();
      } else {
        console.warn(`[cloud-account] 刷新登录会话失败（网络或云端暂不可用），本地登录凭据已保留，下次启动自动重试：${error instanceof Error ? error.message : String(error)}`);
      }
      throw error;
    }
  }
  private async acceptTokens(value: any, email: string) { if (!value?.accessToken || !value?.refreshToken) throw new Error('云端未返回有效登录令牌。'); this.accessToken = value.accessToken; this.refreshToken = value.refreshToken; this.email = email; await this.writeRefresh(this.refreshToken); }
  private async clear() { this.accessToken = ''; this.refreshToken = ''; this.email = ''; await this.writeRefresh(''); }
  private async request(path: string, init: RequestInit = {}): Promise<any> { const response = await this.fetchCloud(path, { ...init, signal: init.signal ?? AbortSignal.timeout(this.timeouts.requestMs ?? REQUEST_TIMEOUT_MS), headers: { authorization: `Bearer ${this.accessToken}`, 'content-type': 'application/json', ...init.headers } }); const value: any = await response.json().catch(() => ({})); if (!response.ok) throw cloudHttpError(response.status, value.message || cloudStatusMessage(response.status)); return value; }
  private async publicRequest(path: string, body: unknown): Promise<any> { const response = await this.fetchCloud(path, { method: 'POST', signal: AbortSignal.timeout(this.timeouts.requestMs ?? REQUEST_TIMEOUT_MS), headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const value: any = await response.json().catch(() => ({})); if (!response.ok) throw cloudHttpError(response.status, value.message || cloudStatusMessage(response.status)); return value; }
  private async fetchCloud(path: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await fetch(`${this.origin}${path}`, init);
    } catch (error) {
      // AbortSignal.timeout 触发时 undici 抛 TimeoutError，手工中止抛 AbortError：按超时报，不要说成「无法连接」。
      const name = (error as { name?: unknown } | null)?.name;
      if (name === 'TimeoutError' || name === 'AbortError') throw new Error(`连接 LingBuilder 云端服务超时（${this.origin}），请检查网络后重试。`);
      throw new Error(`无法连接 LingBuilder 云端服务（${this.origin}），请确认云端 API 已启动并检查网络设置。`);
    }
  }
  /**
   * 给一段云端调用加总时限：到点抛出 timeoutMessage，不再无限等待。超时后底层请求自行结束（各自带
   * 请求级超时），迟到的结果只影响调用方已经放弃的那次返回，不会留下无人处理的拒绝。
   */
  private async withDeadline<T>(timeoutMs: number, timeoutMessage: string, work: () => Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs); });
    try {
      return await Promise.race([work(), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }
}

function cloudStatusMessage(status: number): string {
  if (status === 401) return '登录状态已失效，请重新登录 LingBuilder 账号。';
  if (status === 403) return '当前账号没有执行此操作的权限。';
  if (status === 402) return '当前账号尚未取得该收费模块的有效权益。';
  if (status >= 500) return 'LingBuilder 云端服务暂时不可用，请稍后重试。';
  return `LingBuilder 云端请求失败（状态码 ${status}）。`;
}

/** 携带 HTTP 状态码的云端错误；刷新链路据此区分「令牌真失效（401）」与「网络/服务暂不可用」。 */
function cloudHttpError(status: number, message: string): Error & { status: number } {
  const error = new Error(message) as Error & { status: number };
  error.status = status;
  return error;
}

/** 云端对 /v1/auth/refresh 只在令牌失效、过期或被撤销（含重复使用检测撤销全会话族）时返回 401。 */
function isCloudAuthInvalidError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { status?: unknown }).status === 401;
}

async function* parseSse(stream: ReadableStream<Uint8Array>): AsyncGenerator<any> { const reader = stream.getReader(); const decoder = new TextDecoder(); let buffer = ''; try { while (true) { const { value, done } = await reader.read(); if (done) break; buffer += decoder.decode(value, { stream: true }); const events = buffer.split(/\r?\n\r?\n/u); buffer = events.pop() || ''; for (const raw of events) { const data = raw.split(/\r?\n/u).filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n'); if (data) yield JSON.parse(data); } } } finally { reader.releaseLock(); } }