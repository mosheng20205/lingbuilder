import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  powerMonitor,
  screen,
  session,
  safeStorage,
  shell,
  utilityProcess,
  UtilityProcess
} from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { diskBuildDiffersFromRunning, readBuildMetaFile, resolveBuildMetaPath } from './buildIdentity';
import { buildWorkspaceWindowSpawnPlan, DesktopWorkspaceService, findWorkspaceFileArgument, getArgumentValue } from './workspaceService';
import { CloudAccountService } from './cloudAccountService';
import {
  CLOUD_REFRESH_TOKEN_FILE_NAME,
  clearSharedCredential,
  migrateLegacyCloudCredentialIfNeeded,
  readSharedCredentialBytes,
  resolveSharedCloudCredentialDir,
  withCloudCredentialLock,
  writeSharedCredentialBytes
} from './cloudCredentialStore';
import { checkLatestVersion, type VersionCheckResult } from './versionCheckService';
import { UpdateDownloadService, verifyInstallerSha256, normalizeUpdaterSha256 } from './updateDownloadService';
import {
  clearUpdateAttemptMarker,
  evaluateUpdateAttempt,
  formatUpdateAttemptFailureMessage,
  planUpdateAttemptStartup,
  readUpdateAttemptMarker,
  writeUpdateAttemptMarker,
  type UpdateAttemptMarker
} from './updateAttemptService';
import { AiBridgeManagerService, type ManagedAiBridgePermission, type ManagedAiBridgeLifecycle } from './aiBridgeManagerService';
import { normalizeAiBridgeStartSettings, readAiBridgeStartSettings, resolveAiBridgeStartSettingsPath, writeAiBridgeStartSettings } from './aiBridgeStartSettings';
import { removeLegacyAgentRuntimeArtifacts } from './agentRuntimeLegacyCleanup';
import { LocalAuthorizationService, type LocalAuthorizationSnapshot } from './localAuthorizationService';
import { SkillKitService, resolveBundledSkillKitRoot } from './skillKit/skillKitService';
import { openPathWithExplorerFallback, selectShellWorkspaceRoot } from './shellPathService';
import { restoreModulePermits } from './modulePermitRestoreService';
import { ModulePermitMaintenanceService, type ModulePermitMaintenanceSweepResult } from './modulePermitMaintenanceService';
import { ModuleInfoWindowService } from './moduleInfoWindowService';
import { listModuleDemoIds, openModuleDemoInNewInstance, type ModuleDemoServiceOptions } from './moduleDemoService';
import {
  createLcppSourcePackageService,
  isLcppSourcePackagePath,
  LCPP_SOURCE_PACKAGE_EXTENSION,
  resolveProjectSourcePackagePath
} from './lcppSourcePackageService';
import { findLbmodArgument, isLbmodPath, MODULE_INSTALL_EVENT } from './modulePackageIntakeService';
import { DiagnosticLogService, type DiagnosticLogLevel } from './diagnosticLogService';

const DEV_SERVER_URL = process.env.ELECTRON_RENDERER_URL || 'http://127.0.0.1:3001/';
const SERVER_READY_PREFIX = 'LINGBUILDER_SERVER_READY ';
const SERVER_START_TIMEOUT_MS = 30_000;

interface ServerReadyInfo {
  host: string;
  port: number;
  origin: string;
  workspaceRoot: string;
  pid: number;
}

let mainWindow: BrowserWindow | null = null;
let rendererServer: UtilityProcess | null = null;
let rendererReadyInfo: ServerReadyInfo | null = null;
const intentionallyStoppedServers = new WeakSet<UtilityProcess>();
let rendererOrigin = DEV_SERVER_URL;
let rendererSessionToken = process.env.LINGBUILDER_SESSION_TOKEN || '';
let activeWorkspace = '';
let showWelcomeOnNextRendererLoad = true;
/**
 * 本次进程是由「双击 .lcpppkg / 把工作区拖到 exe 上」这类文件关联启动的。
 * 用户已经明确指定了要打开什么，冷启动不应该再拦一层欢迎页。
 */
let startupOpenedAssociatedWorkspace = false;

/** 从命令行参数里找出被双击的 `.lcpppkg`，与 `findLbmodArgument` 同一口径。 */
const findLcppSourcePackageArgument = (argv: readonly string[]): string | undefined =>
  argv.slice(1).find(value => value && !value.startsWith('-') && isLcppSourcePackagePath(value));
let isQuitting = false;
let shutdownPromise: Promise<void> | null = null;
let pendingModulePackagePath: string | undefined;
let workspaceService: DesktopWorkspaceService;
let aiBridgeManager: AiBridgeManagerService;
let localAuthorization: LocalAuthorizationService | null = null;
let moduleInfoWindow: ModuleInfoWindowService;
let modulePermitMaintenance: ModulePermitMaintenanceService | undefined;
const rendererConfirmedClose = new WeakSet<BrowserWindow>();

/** 黑屏取证诊断日志（userData/logs），仅记录生命周期事件，不写用户代码内容。 */
let diagnosticLog: DiagnosticLogService | null = null;

function logDiagnostic(level: DiagnosticLogLevel, category: string, message: string): void {
  diagnosticLog?.append(level, category, message);
}

function getDiagnosticLogDirectory(): string {
  return path.join(app.getPath('userData'), 'logs');
}

function getFocusedWindow() {
  return BrowserWindow.getFocusedWindow() || mainWindow;
}

function getShellWorkspaceRoot(): string {
  return selectShellWorkspaceRoot({
    rendererWorkspaceRoot: rendererReadyInfo?.workspaceRoot,
    configuredWorkspaceRoot: process.env.LINGBUILDER_WORKSPACE_ROOT,
    activeWorkspace
  });
}

function repoRoot(): string {
  return path.resolve(__dirname, '..', '..');
}

function serverEntryPath(): string {
  return path.join(__dirname, '..', 'dist', 'server.cjs');
}

function rendererStaticRoot(): string {
  return path.join(__dirname, '..', 'dist');
}

function defaultWorkspaceSource(): string | undefined {
  return app.isPackaged ? path.join(process.resourcesPath, 'default-workspace') : undefined;
}

function rulebookPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'docs', 'LingBuilder AI 规则手册.md')
    : path.join(repoRoot(), 'LingBuilder AI 规则手册.md');
}

function moduleManualPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'docs', '模块开发手册.md')
    : path.join(repoRoot(), 'docs', '模块开发手册.md');
}

function cliManualPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'docs', 'AI_BRIDGE_CLI_USAGE.md')
    : path.join(repoRoot(), 'docs', 'AI_BRIDGE_CLI_USAGE.md');
}

function aiModuleGuidePath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'docs', 'AI模块开发规范.md')
    : path.join(repoRoot(), 'docs', 'AI模块开发规范.md');
}

/**
 * 随 IDE 分发的模块例程库（module-demos 演示工作区）。打包后经 electron-builder
 * extraResources 落在 resources/module-demos（已剔除 AI 语料 JSON 等非工作区文件）；
 * 开发态直接用仓库 examples 目录，例程面板入口与打包版同一套链路。
 */
function moduleDemoSourceRoot(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'module-demos')
    : path.join(repoRoot(), 'examples', 'module-demos');
}

function moduleDemoServiceOptions(): ModuleDemoServiceOptions {
  return {
    demoSourceRoot: moduleDemoSourceRoot(),
    documentsPath: app.getPath('documents'),
    // 例程实例的独立 userData 放在主实例 userData 下：与主实例不竞争单实例锁、
    // 不共享设置，也不在用户目录另起炉灶（卸载残留可控）。
    demoUserDataRoot: path.join(app.getPath('userData'), 'module-demo-runtime')
  };
}

async function findCurrentSolutionEntryPath(workspaceRoot: string, solutionName: string): Promise<string> {
  const entries = await fs.readdir(workspaceRoot, { withFileTypes: true });
  let firstValidEntry = '';
  for (const entry of entries.filter(item => item.isFile() && item.name.toLowerCase().endsWith('.lbsln')).sort((a, b) => a.name.localeCompare(b.name))) {
    const candidate = path.join(workspaceRoot, entry.name);
    try {
      const parsed = JSON.parse(await fs.readFile(candidate, 'utf8')) as { kind?: unknown; solutionFile?: unknown; name?: unknown };
      if (parsed.kind !== 'lingbuilder-solution' || parsed.solutionFile !== '.lingbuilder/solution.json') continue;
      if (!firstValidEntry) firstValidEntry = candidate;
      if (parsed.name === solutionName) return candidate;
    } catch {
      // Ignore unrelated or damaged .lbsln files while locating the active solution entry.
    }
  }
  if (firstValidEntry) return firstValidEntry;
  throw new Error('当前工作区中没有可复制的 LingBuilder 解决方案文件。');
}

function cliEntryPath(): string {
  return app.isPackaged
    ? path.join(app.getAppPath(), 'dist', 'cli.cjs')
    : path.join(repoRoot(), 'electron', 'dist', 'cli.cjs');
}

/**
 * AI Bridge 随 IDE 启动自动拉起（2026-10-02）：连接中心只承担状态展示与「通用 MCP 配置」复制，
 * 用户不再需要每次进连接中心点「启动」。没有持久化 Token 时先落一个持久 Token 再启动，
 * 保证外部客户端里粘贴的 MCP 配置一次长期有效。任何失败都只进诊断日志与错误态徽标，不阻断 IDE。
 * 2026-10-29（issue#IKR4IP）：例程/录制实例（LINGBUILDER_REC_USER_DATA 独立 userData 的第二个
 * IDE 进程）不再自动拉起——17860 只有一个，自动启动会与主窗口的 Bridge 抢端口；需要时可在该
 * 窗口的连接中心手动启动（手动启动撞上主窗口 Bridge 时会得到点名 PID 的明确错误，不会被静默抢杀）。
 */
async function autoStartAiBridgeOnLaunch(): Promise<void> {
  if (process.argv.includes('--smoke-test')) return;
  if (process.env.LINGBUILDER_REC_USER_DATA) return;
  await startManagedAiBridgeWithPersistedSettings(getShellWorkspaceRoot(), false);
}

/**
 * 按持久化启动设置（端口/权限/Token，safeStorage 加密）把受管 Bridge 拉到指定工作区。
 * 随 IDE 启动与「换工作区自动重启」（2026-10-29，issue#IKR4IP）共用；失败只进诊断日志，
 * 不阻断调用方（IDE 启动 / 工作区切换）。
 */
async function startManagedAiBridgeWithPersistedSettings(workspaceRoot: string, afterWorkspaceSwitch: boolean): Promise<void> {
  try {
    const settingsPath = resolveAiBridgeStartSettingsPath(app.getPath('userData'));
    const settings = await readAiBridgeStartSettings(settingsPath, safeStorage);
    const port = settings?.port ?? 17860;
    // 持久化的权限即用户的显式选择；但 yolo 必须连同确认标记一起持久化过才允许自动拉起，
    // 否则降级为 preview（旧版本写入的 yolo 设置没有确认标记，首次自动启动按 preview 跑）。
    const permission = settings?.permission === 'yolo' && settings?.yoloConfirmed !== true ? 'preview' : settings?.permission ?? 'preview';
    if (settings?.permission === 'yolo' && permission === 'preview') {
      logDiagnostic('warn', 'ai-bridge', '持久化设置为 yolo 但缺少确认标记，本次自动启动按 preview 权限拉起；可在连接中心重新确认。');
    }
    let token = settings?.token || '';
    if (!token) {
      token = crypto.randomBytes(32).toString('hex');
      await writeAiBridgeStartSettings(settingsPath, {
        port,
        permission: settings?.permission ?? 'preview',
        lifecycle: 'workspace',
        token,
        // 外部 AI 授权默认开启：设置文件缺失/字段缺失都按开启落盘，只有显式 false 才保持关闭。
        externalModuleAccess: settings?.externalModuleAccess !== false,
        yoloConfirmed: settings?.yoloConfirmed === true
      }, safeStorage);
    }
    await aiBridgeManager.start({
      workspaceRoot,
      port,
      permission,
      lifecycle: 'workspace',
      token,
      moduleAccessState: Buffer.from(JSON.stringify(await readModulePermitCache()), 'utf8').toString('base64url')
    });
    logDiagnostic('info', 'ai-bridge', afterWorkspaceSwitch
      ? `工作区已切换，AI Bridge 已自动在新工作区重启（端口 ${port}，${permission} 权限）。`
      : `AI Bridge 已随 IDE 启动自动拉起（端口 ${port}，${permission} 权限）。`);
  } catch (reason) {
    // manager.start 失败时已把快照置为 error 态（连接中心可见），这里只补诊断日志。
    logDiagnostic('warn', 'ai-bridge', afterWorkspaceSwitch
      ? `工作区切换后 AI Bridge 自动重启失败：${reason instanceof Error ? reason.message : String(reason)}`
      : `AI Bridge 自动启动失败：${reason instanceof Error ? reason.message : String(reason)}`);
  }
}

/** 内嵌资源选择：逐个 realpath 归一化并确认是普通文件（拒绝断链符号链接与目录）。 */
async function resolvePickedFiles(filePaths: readonly string[]): Promise<string[]> {
  const resolved: string[] = [];
  for (const filePath of filePaths.slice(0, 64)) {
    const real = await fs.realpath(path.resolve(String(filePath))).catch(() => '');
    if (!real) throw new Error(`选择的文件不存在或无法访问：${path.basename(String(filePath))}`);
    const stat = await fs.stat(real);
    if (!stat.isFile()) throw new Error(`选择的路径不是普通文件：${path.basename(real)}`);
    resolved.push(real);
  }
  return resolved;
}

/** 内嵌资源选择：realpath 归一化并确认是目录，供「选择文件夹…」递归展开。 */
async function resolvePickedDirectory(directoryPath: string): Promise<string> {
  const real = await fs.realpath(path.resolve(String(directoryPath))).catch(() => '');
  if (!real) throw new Error('选择的文件夹不存在或无法访问。');
  const stat = await fs.stat(real);
  if (!stat.isDirectory()) throw new Error('选择的路径不是文件夹。');
  return real;
}

function credentialPath(): string { return path.join(app.getPath('userData'), 'credentials', 'ai-api-key.bin'); }
async function readAiCredential(): Promise<string> { try { if (!safeStorage.isEncryptionAvailable()) return ''; const encrypted = await fs.readFile(credentialPath()); return safeStorage.decryptString(encrypted); } catch { return ''; } }
async function writeAiCredential(value: string): Promise<void> { if (!safeStorage.isEncryptionAvailable()) throw new Error('当前系统不支持安全凭据存储。'); const file = credentialPath(); await fs.mkdir(path.dirname(file), { recursive: true }); if (!value) { await fs.rm(file, { force: true }); return; } const temporary = `${file}.${crypto.randomUUID()}.tmp`; await fs.writeFile(temporary, safeStorage.encryptString(value)); await fs.rename(temporary, file); }
const startupFbroVipKey = String(process.env.LINGBUILDER_FBRO_VIP_KEY || '').trim();
function fbroVipCredentialPath(): string { return path.join(app.getPath('userData'), 'credentials', 'fbro-vip-key.bin'); }
async function readFbroVipCredential(): Promise<string> { try { if (!safeStorage.isEncryptionAvailable()) return ''; return safeStorage.decryptString(await fs.readFile(fbroVipCredentialPath())).trim(); } catch { return ''; } }
async function writeFbroVipCredential(value: string): Promise<void> { if (!safeStorage.isEncryptionAvailable()) throw new Error('当前系统不支持安全凭据存储。'); const file = fbroVipCredentialPath(); await fs.mkdir(path.dirname(file), { recursive: true }); if (!value) { await fs.rm(file, { force: true }); return; } const temporary = `${file}.${crypto.randomUUID()}.tmp`; await fs.writeFile(temporary, safeStorage.encryptString(value)); await fs.rename(temporary, file); }
async function resolveFbroVipCredential(): Promise<{ value: string; source: 'secure-storage' | 'environment' | 'none' }> { const stored = await readFbroVipCredential(); if (stored) return { value: stored, source: 'secure-storage' }; if (startupFbroVipKey) return { value: startupFbroVipKey, source: 'environment' }; return { value: '', source: 'none' }; }
function publishFbroVipCredential(value: string): void { rendererServer?.postMessage({ type: 'lingbuilder:fbro-vip-key', value }); aiBridgeManager?.setFbroVipKey(value); }
/**
 * 收费模块按需换发唯一出口：云端换 Permit → 落本机缓存 → 尽力同步渲染层模块授权。
 * cloud-modules:authorize（IDE 模块面板启用门禁）与本机授权代理的 authorizeModuleIds 共用，
 * 禁止再各写一套换发链；渲染层同步失败不回滚缓存（Bridge 门禁只依赖缓存）。
 */
async function authorizePaidModuleAndCache(moduleId: string): Promise<{ ok: boolean; authorization?: unknown; rendererResponse?: unknown; message?: string }> {
  try {
    const authorization = await cloudAccountService.modulePermit(String(moduleId || ''));
    const cached = (await readModulePermitCache()).filter(item => item?.permit?.payload?.moduleId !== moduleId);
    cached.push(authorization);
    await writeModulePermitCache(cached);
    const rendererResponse = await requestRendererApi('/api/module-access/sync', { method: 'POST', body: JSON.stringify(authorization) }).catch(() => null);
    return { ok: true, authorization, rendererResponse };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, message: /[\u3400-\u9fff]/u.test(message) ? message : '模块授权检查失败，请确认网络可用后重试。' };
  }
}
/**
 * 本机授权代理：随 IDE 启动默认开启（可在「AI Bridge 连接中心」显式关闭）后监听回环端口，
 * 供外部 AI 客户端自动拉起的 stdio 宿主换取/按需换发模块 Permit 与浏览器凭据。
 */
async function syncLocalAuthorizationService(): Promise<LocalAuthorizationSnapshot | null> {
  const settings = await readAiBridgeStartSettings(resolveAiBridgeStartSettingsPath(app.getPath('userData')), safeStorage);
  if (settings?.externalModuleAccess === false) {
    if (localAuthorization) {
      await localAuthorization.stop();
      localAuthorization = null;
    }
    return null;
  }
  if (!localAuthorization) {
    localAuthorization = new LocalAuthorizationService({
      userDataDir: app.getPath('userData'),
      enabled: true,
      readModulePermitCache,
      resolveFbroVipKey: async () => (await resolveFbroVipCredential()).value,
      authorizeModule: async moduleId => {
        const result = await authorizePaidModuleAndCache(moduleId);
        return result.ok ? { ok: true } : { ok: false, message: result.message || '模块授权换发失败，请稍后重试。' };
      },
      log: message => logDiagnostic('info', 'ai-bridge', message)
    });
  }
  try {
    return await localAuthorization.start();
  } catch (error) {
    logDiagnostic('error', 'ai-bridge', `本机授权代理启动失败：${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
let skillKit: SkillKitService | null = null;
/** 灵码 Skill 正文取物：安装包内置快照兜底，联网时以云端签名清单为最新。 */
function skillKitService(): SkillKitService {
  if (!skillKit) {
    skillKit = new SkillKitService({
      userDataDir: app.getPath('userData'),
      bundledRoot: resolveBundledSkillKitRoot({
        packaged: app.isPackaged,
        resourcesPath: process.resourcesPath,
        electronRoot: path.join(repoRoot(), 'electron')
      }),
      ideVersion: app.getVersion(),
      environment: process.env
    });
  }
  return skillKit;
}
// 登录凭据存储（2026-10-11 起迁到机器级共享目录，见 cloudCredentialStore.ts）：
// 「在新窗口打开工作区」/例程实例带 LINGBUILDER_REC_USER_DATA 独立 userData，
// 凭据留在 userData 内它们打开即未登录；机器级共享 + 跨进程刷新锁让一处登录处处登录，
// 且同一刷新令牌绝不被两个实例先后发给云端（云端重复使用检测会撤销全会话族）。
// 旧 userData 内的凭据在首次读取时一次性迁移（move）；cloudRefreshPath 仅作迁移源保留。
function cloudRefreshPath(): string { return path.join(app.getPath('userData'), 'credentials', 'cloud-refresh-token.bin'); }
function sharedCloudCredentialDir(): string { return resolveSharedCloudCredentialDir(app.isPackaged); }
async function readCloudRefresh(): Promise<string> {
  if (!safeStorage.isEncryptionAvailable()) return '';
  let bytes = await readSharedCredentialBytes(sharedCloudCredentialDir(), CLOUD_REFRESH_TOKEN_FILE_NAME);
  if (!bytes) {
    await migrateLegacyCloudCredentialIfNeeded(sharedCloudCredentialDir(), cloudRefreshPath());
    bytes = await readSharedCredentialBytes(sharedCloudCredentialDir(), CLOUD_REFRESH_TOKEN_FILE_NAME);
  }
  if (!bytes) return '';
  try { return safeStorage.decryptString(bytes); } catch { return ''; }
}
async function writeCloudRefresh(value: string): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('当前系统不支持安全账号凭据存储。');
  // 写入/清除的跨进程互斥由 CloudAccountService 的 withCredentialLock 在调用侧保证（刷新/登录/退出临界区）。
  if (!value) { await clearSharedCredential(sharedCloudCredentialDir(), CLOUD_REFRESH_TOKEN_FILE_NAME); return; }
  await writeSharedCredentialBytes(sharedCloudCredentialDir(), CLOUD_REFRESH_TOKEN_FILE_NAME, safeStorage.encryptString(value));
}
function modulePermitCachePath(): string { return path.join(app.getPath('userData'), 'credentials', 'module-permits.bin'); }
// Pro 会员授权状态落盘（镜像 src/services/modules/proAccessStateFile.ts 的文件名与格式；
// 主进程 tsconfig rootDir 不含 src，只能镜像——与 ideVersion 同一口径）：
// 本地服务（F5 构建）与 AI Bridge 在构建时读取它判定 Pro 专享命令权限；
// 启动/登录/退出/Permit 30 分钟巡检时重写，72h 离线宽限随之续期。
const PRO_ACCESS_STATE_FILE_NAME = 'pro-access-state.json';
function writeProAccessStateMirror(pro: { active?: boolean; endsAt?: string | null } | null | undefined): void {
  try {
    const target = path.join(app.getPath('userData'), 'credentials', PRO_ACCESS_STATE_FILE_NAME);
    mkdirSync(path.dirname(target), { recursive: true });
    const active = Boolean(pro && pro.active === true);
    const payload = {
      active,
      endsAt: (pro && pro.endsAt) || null,
      offlineUntil: active ? new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString() : null,
      writtenAt: new Date().toISOString()
    };
    const temporary = `${target}.${process.pid}.tmp`;
    writeFileSync(temporary, JSON.stringify(payload, null, 2), 'utf8');
    renameSync(temporary, target);
  } catch (error) {
    console.warn(`[pro-access] 会员状态文件写入失败：${error instanceof Error ? error.message : String(error)}`);
  }
}
function refreshProAccessStateMirror(): Promise<void> {
  return cloudAccountService.snapshot()
    .then(session => writeProAccessStateMirror(session.authenticated ? session.pro : { active: false }))
    .catch(() => undefined);
}

// Pro 专享命令远程开关：启动 + Permit 巡检（30 分钟）从云端公开端点拉取规则并落盘，
// 本地服务与 AI 桥构建时读取（moduleService.getEnabledProjectModules 统一合并进清单标记）。
// 拉取失败保留上次缓存；文件格式镜像 src/services/modules/proAccessStateFile.ts。
function writeProCommandRulesMirror(rules: Record<string, string[]>, updatedAt: string): void {
  try {
    const target = path.join(app.getPath('userData'), 'credentials', 'pro-command-rules.json');
    mkdirSync(path.dirname(target), { recursive: true });
    const payload = { rules, updatedAt, writtenAt: new Date().toISOString() };
    const temporary = `${target}.${process.pid}.tmp`;
    writeFileSync(temporary, JSON.stringify(payload, null, 2), 'utf8');
    renameSync(temporary, target);
  } catch (error) {
    console.warn(`[pro-access] 远程命令规则文件写入失败：${error instanceof Error ? error.message : String(error)}`);
  }
}
async function refreshProCommandRulesMirror(): Promise<void> {
  try {
    const response = await fetch(`${cloudApiOrigin()}/v1/site/pro-commands`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`状态码 ${response.status}`);
    const payload = await response.json() as { ok?: boolean; rules?: Record<string, string[]>; updatedAt?: string };
    if (!payload?.rules || typeof payload.rules !== 'object') throw new Error('响应缺少 rules 字段');
    writeProCommandRulesMirror(payload.rules, String(payload.updatedAt || ''));
  } catch (error) {
    console.warn(`[pro-access] 远程 Pro 命令规则拉取失败（保留上次缓存）：${error instanceof Error ? error.message : String(error)}`);
  }
}
async function readModulePermitCache(): Promise<any[]> {
  if (!safeStorage.isEncryptionAvailable()) return [];
  let encrypted: Buffer;
  try {
    encrypted = await fs.readFile(modulePermitCachePath());
  } catch {
    // 文件不存在 = 本机从没换发过收费模块授权，属正常空缓存。
    return [];
  }
  try {
    const value = JSON.parse(safeStorage.decryptString(encrypted));
    return Array.isArray(value) ? value : [];
  } catch (error) {
    // 有缓存但解不开（换 Windows 用户 / 更换机器 / 加密绑定变化）时静默当空，
    // 会让 Pro 会员与已购用户在安装收费模块时被「请先购买」误导；这里留诊断，
    // 授权由下载 / 安装 / F5 构建入口按需换发（recoverPaidModuleAccess）。
    logDiagnostic('warn', 'module-access', `本机模块授权缓存无法解密，已按空缓存处理并在需要时重新换发：${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}
async function writeModulePermitCache(values: any[]): Promise<void> { if (!safeStorage.isEncryptionAvailable()) return; const file = modulePermitCachePath(); await fs.mkdir(path.dirname(file), { recursive: true }); const temporary = `${file}.${crypto.randomUUID()}.tmp`; await fs.writeFile(temporary, safeStorage.encryptString(JSON.stringify(values.slice(-32)))); await fs.rename(temporary, file); }
function cloudApiOrigin(): string {
  const explicit = process.env.LINGBUILDER_CLOUD_API_URL?.trim();
  if (explicit && (!app.isPackaged || explicit.startsWith('https://'))) return explicit.replace(/\/$/u, '');
  if (explicit && app.isPackaged) console.error('安装版拒绝使用非 HTTPS 的 LINGBUILDER_CLOUD_API_URL。');
  if (!app.isPackaged) return 'http://127.0.0.1:17900';
  try {
    const config = JSON.parse(readFileSync(path.join(process.resourcesPath, 'cloud-release.json'), 'utf8')) as { cloudMode?: unknown; cloudApiOrigin?: unknown };
    if (config.cloudMode === 'offline') return 'https://cloud-offline.invalid';
    if (config.cloudMode !== 'online') throw new Error('云端发布模式无效。');
    const origin = String(config.cloudApiOrigin || '').replace(/\/$/u, '');
    if (!origin.startsWith('https://')) throw new Error('正式云端地址不是 HTTPS。');
    return origin;
  } catch (error) {
    console.error('LingBuilder 安装包缺少有效的 cloud-release.json。', error);
    return 'https://cloud-config-missing.invalid';
  }
}
const cloudAccountService = new CloudAccountService(
  cloudApiOrigin(),
  readCloudRefresh,
  writeCloudRefresh,
  // 多实例共享凭据的跨进程互斥锁：刷新/登录/退出的「重读→请求→写回」整体临界区。
  <T>(work: () => Promise<T>) => withCloudCredentialLock(sharedCloudCredentialDir(), work)
);
let lastVersionCheck: VersionCheckResult | null = null;
/** 应用内更新下载器：安装包落在 userData/updates，进度经 app-update:progress 广播到所有窗口。 */
const updateDownloadService = new UpdateDownloadService({
  updatesDir: path.join(app.getPath('userData'), 'updates'),
  isPackaged: app.isPackaged,
  resourcesPath: app.isPackaged ? process.resourcesPath : undefined,
  allowInsecureUrl: !app.isPackaged,
  onProgress: progress => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.webContents.send('app-update:progress', progress);
    }
  }
});

async function startManagedRendererServer(workspaceRoot: string): Promise<ServerReadyInfo> {
  await stopRendererServer();
  rendererSessionToken = crypto.randomBytes(32).toString('hex');
  const fbroVipCredential = await resolveFbroVipCredential();

  const child = utilityProcess.fork(serverEntryPath(), [], {
    cwd: app.isPackaged ? workspaceRoot : path.join(repoRoot(), 'electron'),
    serviceName: 'LingBuilder Local Service',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: app.isPackaged ? 'production' : 'development',
      HOST: '127.0.0.1',
      PORT: '0',
      LINGBUILDER_WORKSPACE_ROOT: workspaceRoot,
      LINGBUILDER_RESOURCE_ROOT: app.isPackaged ? process.resourcesPath : path.join(repoRoot(), 'electron'),
      // SDK 缓存目录不再随 userData 注入：由 server 端 resolveSdkCacheRoot() 统一解析为
      // 机器级共享目录（%LOCALAPPDATA%\LingBuilder\sdk-cache），主窗口、「在新窗口打开工作区」/
      // 例程实例（独立 userData）与 AI Bridge ai-server 全部同源，SDK 只下载一次全机生效。
      LINGBUILDER_USER_SETTINGS_PATH: path.join(app.getPath('userData'), 'settings.json'),
      LINGBUILDER_STATIC_ROOT: rendererStaticRoot(),
      LINGBUILDER_RULEBOOK_PATH: rulebookPath(),
      LINGBUILDER_AI_MODULE_SPEC_PATH: aiModuleGuidePath(),
      LINGBUILDER_SESSION_TOKEN: rendererSessionToken,
      LINGBUILDER_DEV_NO_AUTH: 'false',
      LINGBUILDER_AI_BRIDGE_ENABLED: 'false',
      LINGBUILDER_SERVER_AUTOSTART: 'true',
      // 生产安装包必须让本地服务启用已验签的云端 SDK 清单；此前未透传该模式，
      // 导致 sdkCatalogRemote.resolveSdkCatalogEndpoint() 返回 null，始终回退内置清单。
      ...(app.isPackaged ? {
        LINGBUILDER_CLOUD_RELEASE_MODE: 'online',
        LINGBUILDER_CLOUD_API_URL: cloudApiOrigin()
      } : {}),
      ...(fbroVipCredential.value ? { LINGBUILDER_FBRO_VIP_KEY: fbroVipCredential.value } : {})
    }
  });
  rendererServer = child;

  child.stderr?.on('data', chunk => {
    const message = String(chunk).trim();
    if (message) {
      console.error(`[local-service] ${message}`);
      logDiagnostic('warn', 'local-service', message.slice(0, 300));
    }
  });
  child.on('exit', code => {
    if (rendererServer === child) rendererServer = null;
    if (!intentionallyStoppedServers.has(child) && !isQuitting) {
      console.error(`LingBuilder local service exited unexpectedly with code ${code}.`);
      logDiagnostic('error', 'local-service', `本地服务意外退出，退出码 ${code}。`);
      dialog.showErrorBox('LingBuilder 本地服务已停止', '本地 API 服务意外退出，请重新启动 LingBuilder。');
    }
  });

  return await new Promise<ServerReadyInfo>((resolve, reject) => {
    let stdoutBuffer = '';
    let settled = false;
    const timeout = setTimeout(() => finish(new Error('等待 LingBuilder 本地服务启动超时。')), SERVER_START_TIMEOUT_MS);

    const finish = (error?: Error, ready?: ServerReadyInfo) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      child.off('exit', onEarlyExit);
      if (error) reject(error);
      else resolve(ready!);
    };
    const onEarlyExit = (code: number) => finish(new Error(`LingBuilder 本地服务启动失败，退出码 ${code}。`));
    child.once('exit', onEarlyExit);
    child.stdout?.on('data', chunk => {
      stdoutBuffer += String(chunk);
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith(SERVER_READY_PREFIX)) continue;
        try {
          const ready = JSON.parse(line.slice(SERVER_READY_PREFIX.length)) as ServerReadyInfo;
          if (ready.host !== '127.0.0.1' || !Number.isInteger(ready.port) || ready.port <= 0) {
            finish(new Error('LingBuilder 本地服务返回了无效监听地址。'));
            return;
          }
          rendererReadyInfo = ready;
          logDiagnostic('info', 'local-service', `本地服务已启动（pid ${ready.pid}，监听 ${ready.origin}）。`);
          finish(undefined, ready);
        } catch (error) {
          finish(error instanceof Error ? error : new Error(String(error)));
        }
      }
    });
  });
}

async function stopRendererServer(): Promise<void> {
  const child = rendererServer;
  rendererReadyInfo = null;
  if (!child) return;
  rendererServer = null;
  intentionallyStoppedServers.add(child);
  const pid = child.pid;
  child.kill();
  if (!pid) return;
  if (await waitForProcessExit(pid, 5_000)) return;
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // The service may have exited between the timeout and the force-kill.
  }
  if (!await waitForProcessExit(pid, 2_000)) {
    throw new Error(`LingBuilder 本地服务进程 ${pid} 未能退出。`);
  }
}

async function waitForProcessExit(pid: number, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) return true;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return !isProcessAlive(pid);
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function shutdownAndExit(code: number): Promise<void> {
  if (shutdownPromise) return shutdownPromise;
  isQuitting = true;
  logDiagnostic('info', 'app', `LingBuilder 正在退出（退出码 ${code}）。`);
  shutdownPromise = (async () => {
    let exitCode = code;
    try {
      modulePermitMaintenance?.stop();
      await aiBridgeManager?.stop('LingBuilder 正在退出');
    } catch (error) {
      exitCode = 1;
      console.error(error);
    }
    try {
      // 退出必须撤掉本机授权代理并删除发现文件，避免陈旧端口被后来者误用。
      await localAuthorization?.stop();
      localAuthorization = null;
    } catch (error) {
      exitCode = 1;
      console.error(error);
    }
    try {
      await stopRendererServer();
    } catch (error) {
      exitCode = 1;
      console.error(error);
    }
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.destroy();
    }
    app.exit(exitCode);
  })();
  return shutdownPromise;
}

function configureRendererSession(origin: string, token: string): void {
  session.defaultSession.webRequest.onBeforeSendHeaders(null);
  if (!token) return;
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [`${origin}/*`] }, (details, callback) => {
    callback({
      requestHeaders: {
        ...details.requestHeaders,
        'X-LingBuilder-Session': token
      }
    });
  });
}

async function requestRendererApi(apiPath: string, init: RequestInit): Promise<unknown> {
  const response = await fetch(new URL(apiPath, rendererOrigin), {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(rendererSessionToken ? { 'X-LingBuilder-Session': rendererSessionToken } : {}),
      ...(init.headers || {})
    }
  });
  const result = await response.json().catch(() => ({})) as { error?: unknown; details?: unknown };
  if (!response.ok) {
    const reason = typeof result.error === 'string' ? result.error : `LingBuilder 本地服务请求失败：HTTP ${response.status}`;
    // 上游错误细节（fetch failed / 401 / 超时）必须一起报出来，否则面板只剩「AI 连接失败」四个字。
    throw new Error(typeof result.details === 'string' && result.details ? `${reason}：${result.details}` : reason);
  }
  return result;
}

/** 模块授权运行期续期的用户可见出口：只有状态从「不可用」翻转为「可用」才发输出面板提示，其余静默。 */
async function handlePermitMaintenanceSweep(result: ModulePermitMaintenanceSweepResult): Promise<void> {
  const restored = result.renewed.filter(item => item.restored);
  for (const item of restored) {
    const message = `【模块授权】${item.message}`;
    console.info(`[module-access] ${message}`);
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('module-access:notice', message);
  }
  // 续期不再重启 AI Bridge：运行中的宿主由门禁三级恢复（重读状态/按需换发）热更新，外部 AI 会话不中断。
}

/** 渲染进程崩溃重载防循环：60 秒窗口内连续崩溃达到 3 次后停止自动重载，只留日志。 */
const rendererCrashTimestamps: number[] = [];
let rendererConsoleErrorTimestamps: number[] = [];

// 渲染层诊断（心跳 + 内存轨迹）：渲染进程崩溃后其内部状态全部丢失，
// 主进程留存最后心跳与近期内存采样，崩溃日志才能指认「崩在哪个页面、堆有多大」。
const RENDERER_MEMORY_WARN_MB = 2500;
let lastRendererStatus: { at: number; message: string } | null = null;
const recentTabMemoryMb: number[] = [];
let lastHighMemoryWarnAt = 0;

function describeRendererStatus(): string {
  if (!lastRendererStatus) return '（渲染层尚未上报状态）';
  const ageSeconds = Math.max(0, Math.round((Date.now() - lastRendererStatus.at) / 1000));
  return `最后渲染层状态（${ageSeconds} 秒前）：${lastRendererStatus.message}`;
}

const rendererCrashExitCodeHints: Record<number, string> = {
  [-1073741795]: '非法指令（Chromium 自毁指令，最常见于 V8 JS 堆内存耗尽）',
  [-1073741819]: '内存访问违例',
  [-1073741571]: '栈溢出',
  [-1073740791]: '栈缓冲区溢出保护（fail-fast）'
};

function attachDiagnosticHandlers(window: BrowserWindow): void {
  const contents = window.webContents;
  contents.on('render-process-gone', (_event, details) => {
    const now = Date.now();
    while (rendererCrashTimestamps.length && now - rendererCrashTimestamps[0] > 60_000) rendererCrashTimestamps.shift();
    rendererCrashTimestamps.push(now);
    const repeated = rendererCrashTimestamps.length >= 3;
    const exitCodeHint = rendererCrashExitCodeHints[details.exitCode];
    const memoryTrail = recentTabMemoryMb.length ? `；崩溃前内存轨迹：${recentTabMemoryMb.join('→')}MB` : '';
    logDiagnostic('error', 'renderer', `渲染进程意外退出：原因 ${details.reason}，退出码 ${details.exitCode}${exitCodeHint ? `（${exitCodeHint}）` : ''}${repeated ? '（60 秒内第 3 次，已停止自动重载）' : ''}。${memoryTrail ? `${memoryTrail}。` : ''}${describeRendererStatus()}。`);
    if (!repeated && !window.isDestroyed()) {
      void dialog.showMessageBox(window, {
        type: 'warning',
        title: 'LingBuilder 界面无响应',
        message: '界面进程意外崩溃，正在自动恢复。',
        detail: '若反复黑屏，请通过「帮助 → 导出本地日志…」把日志发给开发者分析。',
        buttons: ['知道了'],
        defaultId: 0,
        noLink: true
      }).catch(() => undefined);
      setTimeout(() => { if (!window.isDestroyed()) window.webContents.reload(); }, 1_000);
    }
  });
  contents.on('unresponsive', () => logDiagnostic('warn', 'renderer', '渲染进程无响应（可能被系统挂起或高负载）。'));
  contents.on('responsive', () => logDiagnostic('info', 'renderer', '渲染进程恢复响应。'));
  contents.on('did-fail-load', (_event, errorCode, errorDescription, validatedUrl, isMainFrame) => {
    logDiagnostic('error', 'renderer', `页面加载失败：${errorDescription}（错误码 ${errorCode}，URL ${validatedUrl}，主框架 ${isMainFrame ? '是' : '否'}）。`);
  });
  contents.on('did-finish-load', () => logDiagnostic('info', 'renderer', '页面加载完成。'));
  contents.on('console-message', (_event, ...args: unknown[]) => {
    // 新 Electron 运行时传 MessageDetails 对象，旧签名是位置参数（level 0-3：verbose/info/warning/error），两种都要兼容。
    const [second, third, fourth, fifth] = args as any[];
    const details = typeof second === 'object' && second
      ? second
      : { level: second, message: third, lineNumber: fourth, source: fifth };
    if (Number(details?.level) !== 3) return;
    const now = Date.now();
    rendererConsoleErrorTimestamps = rendererConsoleErrorTimestamps.filter(t => now - t < 60_000);
    if (rendererConsoleErrorTimestamps.length >= 30) return;
    rendererConsoleErrorTimestamps.push(now);
    const source = String(details.sourceUrl || details.source || '未知');
    logDiagnostic('error', 'renderer-console', `${details.message}（来源 ${source}:${details.lineNumber ?? 0}）`);
  });
}

async function createMainWindow(): Promise<void> {
  showWelcomeOnNextRendererLoad = !startupOpenedAssociatedWorkspace;
  const smokeTest = process.argv.includes('--smoke-test');
  const savedWindowState = await workspaceService.getWindowState();
  const usableBounds = savedWindowState && screen.getAllDisplays().some(display => intersects(display.workArea, savedWindowState))
    ? savedWindowState
    : undefined;
  const developmentWindowIcon = !app.isPackaged && process.platform === 'win32'
    ? path.join(repoRoot(), 'image', 'lingbuilder-ide-icon-v1.ico')
    : undefined;
  mainWindow = new BrowserWindow({
    width: usableBounds?.width || 1440,
    height: usableBounds?.height || 900,
    ...(usableBounds ? { x: usableBounds.x, y: usableBounds.y } : {}),
    minWidth: 1024,
    minHeight: 680,
    title: 'LingBuilder',
    backgroundColor: '#0d0f14',
    frame: false,
    autoHideMenuBar: true,
    show: false,
    ...(developmentWindowIcon ? { icon: developmentWindowIcon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (savedWindowState?.maximized) mainWindow?.maximize();
    if (!smokeTest) mainWindow?.show();
  });
  // 兜底：ready-to-show 依赖首帧绘制，个别启动形态下会永不触发（GPU 受限、子进程被
  // CREATE_NO_WINDOW 拉起等），窗口停在 show:false 成为不可见进程并占住单实例锁，
  // 后续同 userData 的启动全部秒退。超时仍未可见就强制显示，把这类故障从「永久隐藏」
  // 降级为「晚几秒出窗口」；正常启动 ready-to-show 远早于此触发，兜底不参与。
  setTimeout(() => {
    if (smokeTest) return;
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      logDiagnostic('warn', 'app', 'ready-to-show 未触发，已兜底显示主窗口。');
      if (savedWindowState?.maximized) mainWindow.maximize();
      mainWindow.show();
    }
  }, 10000);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.on('close', event => {
    if (isQuitting || !mainWindow || rendererConfirmedClose.has(mainWindow)) return;
    event.preventDefault();
    mainWindow.webContents.send('window:close-requested');
  });
  attachDiagnosticHandlers(mainWindow);

  if (smokeTest) await writePackagedSmokeProgress('load-url:start');
  await mainWindow.loadURL(rendererOrigin);
  if (pendingModulePackagePath) {
    const packagePath = pendingModulePackagePath;
    pendingModulePackagePath = undefined;
    mainWindow.webContents.send(MODULE_INSTALL_EVENT, { packagePath });
  }
  if (smokeTest) await writePackagedSmokeProgress('load-url:done');
  // 消费构建自愈标记：上一次退出是「旧构建让位给新构建」，这里读掉并留痕，
  // 标题栏的构建时间戳（欢迎页/工作台顶栏）即用户可见的新旧判据。
  try {
    const markerPath = path.join(app.getPath('userData'), 'build-self-heal-marker.json');
    const markerRaw = await fs.readFile(markerPath, 'utf8');
    await fs.rm(markerPath, { force: true });
    console.info('[build-self-heal] 已从旧构建自动切换到当前安装的构建：', markerRaw.slice(0, 400));
  } catch {
    // 无标记（常规启动）属常态。
  }
  if (!app.isPackaged && process.env.LINGBUILDER_OPEN_DEVTOOLS === 'true') {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }
  if (smokeTest) await runPackagedSmokeTest(mainWindow);
}

async function runPackagedSmokeTest(window: BrowserWindow): Promise<void> {
  const resultPath = getArgumentValue(process.argv, '--smoke-result');
  try {
    await writePackagedSmokeProgress('renderer-smoke:start');
    const rendererResult = await window.webContents.executeJavaScript(`(async () => {
      const withTimeout = (promise, label, timeoutMs = 15000) => Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error(label + '超时。')), timeoutMs))
      ]);
      const timedFetch = (label, input, init) => withTimeout(fetch(input, init), label, 15000);
      const healthResponse = await timedFetch('本地服务健康检查', '/api/health');
      const modulesResponse = await timedFetch('已安装模块读取', '/api/modules/installed?projectId=lingbuilder-ui-project');
      const bridgeResponse = await timedFetch('共享 Bridge 路由隔离检查', '/api/ai-bridge/health');
      let managedBridgeStatus = 0;
      let managedMcpStatus = 0;
      let managedBridgeStopped = false;
      let managedBridgeError = '';
      try {
        const bridgeApi = window.lingBuilder?.aiBridge;
        if (!bridgeApi) throw new Error('安装版 preload 未暴露 AI Bridge API。');
        let started = null;
        for (let port = 17869; port <= 17879 && !started; port += 1) {
          try {
            started = await withTimeout(bridgeApi.start({ port, permission: 'preview', lifecycle: 'workspace' }), '启动受管 AI Bridge');
          } catch (error) {
            managedBridgeError = error instanceof Error ? error.message : String(error);
          }
        }
        if (!started) throw new Error(managedBridgeError || '没有可用的 AI Bridge 冒烟端口。');
        const token = await withTimeout(bridgeApi.revealToken(), '读取受管 AI Bridge Token');
        const refreshed = await withTimeout(bridgeApi.status(), '读取受管 AI Bridge 状态');
        managedBridgeStatus = started.state === 'running' && started.httpUrl && token.length >= 24 ? 200 : 0;
        managedMcpStatus = refreshed.state === 'running' && refreshed.mcpUrl && !refreshed.error ? 200 : 0;
        const stopped = await withTimeout(bridgeApi.stop(), '停止受管 AI Bridge');
        managedBridgeStopped = stopped.state === 'stopped';
        managedBridgeError = '';
      } catch (error) {
        managedBridgeError = error instanceof Error ? error.message : String(error);
        try {
          const stopped = await withTimeout(window.lingBuilder?.aiBridge?.stop(), '清理受管 AI Bridge');
          managedBridgeStopped = stopped?.state === 'stopped';
        } catch {
          // Preserve the original Bridge failure.
        }
      }
      const terminalCreateResponse = await timedFetch('创建终端会话', '/api/terminal/sessions', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ profile: 'cmd', cols: 80, rows: 24 })
      });
      const terminalCreate = await terminalCreateResponse.json();
      let terminalSnapshot = null;
      let terminalResizeStatus = 0;
      let terminalCloseStatus = 0;
      if (terminalCreateResponse.ok && terminalCreate.session?.id) {
        await timedFetch('写入终端会话', '/api/terminal/sessions/' + encodeURIComponent(terminalCreate.session.id) + '/input', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ data: 'echo LINGBUILDER_PACKAGED_PTY_OK\\r' })
        });
        for (let attempt = 0; attempt < 120; attempt += 1) {
          const list = await (await timedFetch('读取终端会话', '/api/terminal/sessions')).json();
          terminalSnapshot = list.sessions?.find(session => session.id === terminalCreate.session.id) || null;
          if (terminalSnapshot?.buffer?.includes('LINGBUILDER_PACKAGED_PTY_OK')) break;
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        terminalResizeStatus = (await timedFetch('调整终端尺寸', '/api/terminal/sessions/' + encodeURIComponent(terminalCreate.session.id) + '/resize', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cols: 100, rows: 30 })
        })).status;
        terminalCloseStatus = (await timedFetch('关闭终端会话', '/api/terminal/sessions/' + encodeURIComponent(terminalCreate.session.id), { method: 'DELETE' })).status;
      }
      const health = await healthResponse.json();
      const modules = await modulesResponse.json();
      return {
        ok: healthResponse.ok
          && modulesResponse.ok
          && bridgeResponse.status === 404
          && managedBridgeStatus === 200
          && managedMcpStatus === 200
          && managedBridgeStopped
          && health.status === 'ok'
          && Array.isArray(modules.modules)
          && terminalCreateResponse.status === 201
          && terminalSnapshot?.buffer?.includes('LINGBUILDER_PACKAGED_PTY_OK')
          && terminalResizeStatus === 200
          && terminalCloseStatus === 200,
        healthStatus: healthResponse.status,
        modulesStatus: modulesResponse.status,
        bridgeStatus: bridgeResponse.status,
        managedBridgeStatus,
        managedMcpStatus,
        managedBridgeStopped,
        managedBridgeError,
        terminalStatus: terminalCreateResponse.status,
        terminalResizeStatus,
        terminalCloseStatus,
        terminalPtyOutput: Boolean(terminalSnapshot?.buffer?.includes('LINGBUILDER_PACKAGED_PTY_OK')),
        terminalBuffer: terminalSnapshot?.buffer || '',
        moduleCount: Array.isArray(modules.modules) ? modules.modules.length : 0,
        title: document.title,
        hasRoot: Boolean(document.getElementById('root'))
      };
    })()`);
    await writePackagedSmokeProgress('renderer-smoke:done');
    const serviceInfo = rendererReadyInfo;
    await stopRendererServer();
    const result = {
      ...rendererResult,
      workspacePath: activeWorkspace,
      serviceStopped: true,
      serviceOrigin: serviceInfo?.origin,
      servicePid: serviceInfo?.pid
    };
    if (resultPath) await fs.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
    await shutdownAndExit(result.ok ? 0 : 1);
  } catch (error) {
    try {
      await stopRendererServer();
    } catch {
      // The original smoke failure remains the primary diagnostic.
    }
    if (resultPath) {
      await fs.writeFile(resultPath, JSON.stringify({
        ok: false,
        serviceStopped: rendererServer === null,
        error: error instanceof Error ? error.message : String(error)
      }, null, 2), 'utf8');
    }
    await shutdownAndExit(1);
  }
}

async function writePackagedSmokeProgress(stage: string): Promise<void> {
  const resultPath = getArgumentValue(process.argv, '--smoke-result');
  if (!resultPath) return;
  await fs.writeFile(`${resultPath}.progress`, JSON.stringify({ stage, updatedAt: new Date().toISOString() }), 'utf8');
}

async function switchWorkspace(workspacePath: string): Promise<void> {
  const candidateWorkspace = await workspaceService.validateWorkspace(workspacePath);
  // 旧 Bridge 绑定的是旧工作区，切换前必须停掉；2026-10-29（issue#IKR4IP）起，切换前在运行的
  // Bridge 会在切换完成后按持久化设置自动在新工作区重启——此前换项目后 Bridge 保持停止，
  // 外部 MCP 客户端必断线，还得手动去连接中心拉起，这正是「mcp 更换项目就出问题」的主因之一。
  const bridgeWasRunning = aiBridgeManager
    ? (aiBridgeManager.snapshot().state === 'running' || aiBridgeManager.snapshot().state === 'starting')
    : false;
  if (aiBridgeManager?.snapshot().state !== 'stopped') await aiBridgeManager.stop('工作区即将切换');
  const result = await requestRendererApi('/api/workspace/switch', {
    method: 'POST',
    body: JSON.stringify({ workspacePath: candidateWorkspace })
  }) as { workspacePath?: string; version?: number };
  activeWorkspace = await workspaceService.rememberWorkspace(result.workspacePath || candidateWorkspace);
  if (rendererReadyInfo) rendererReadyInfo = { ...rendererReadyInfo, workspaceRoot: activeWorkspace };
  showWelcomeOnNextRendererLoad = false;
  mainWindow?.webContents.send('workspace:changed', {
    workspacePath: activeWorkspace,
    version: result.version
  });
  if (bridgeWasRunning && !process.argv.includes('--smoke-test')) {
    void startManagedAiBridgeWithPersistedSettings(getShellWorkspaceRoot(), true);
  }
}

async function importModulePackage(sourcePath: string) {
  try {
    if (!activeWorkspace) throw new Error('当前没有已打开的工作区。');
    const source = await fs.realpath(String(sourcePath || ''));
    const stat = await fs.stat(source);
    if (!stat.isFile()) throw new Error('拖入目标不是文件。');
    if (!isLbmodPath(source)) throw new Error('只能导入 .lbmod 模块包。');
    if (stat.size > 100 * 1024 * 1024) throw new Error('模块包超过 100MB 限制。');
    const packageDir = path.join(path.resolve(activeWorkspace), '.lingbuilder', 'module-packages');
    await fs.mkdir(packageDir, { recursive: true });
    const parsed = path.parse(source);
    let target = path.join(packageDir, `${parsed.name}${parsed.ext}`);
    try { await fs.access(target); target = path.join(packageDir, `${parsed.name}-${Date.now()}${parsed.ext}`); } catch { /* new file */ }
    await fs.copyFile(source, target);
    return { ok: true, canceled: false, relativePath: path.relative(activeWorkspace, target).replace(/\\/gu, '/') };
  } catch (error) { return { ok: false, canceled: false, error: error instanceof Error ? error.message : String(error) }; }
}

function registerIpcHandlers(): void {
  ipcMain.handle('startup:should-show-welcome', () => showWelcomeOnNextRendererLoad);
  ipcMain.handle('window:minimize', () => getFocusedWindow()?.minimize());
  ipcMain.handle('window:toggle-maximize', () => {
    const window = getFocusedWindow();
    if (!window) return false;
    if (window.isMaximized()) {
      window.unmaximize();
      return false;
    }
    window.maximize();
    return true;
  });
  ipcMain.handle('window:is-maximized', () => getFocusedWindow()?.isMaximized() ?? false);
  ipcMain.handle('window:close', () => getFocusedWindow()?.webContents.send('window:close-requested'));
  ipcMain.handle('window:confirm-close', async () => {
    const window = getFocusedWindow();
    if (!window) return;
    const bounds = window.getNormalBounds();
    await workspaceService.rememberWindowState({ ...bounds, maximized: window.isMaximized() });
    rendererConfirmedClose.add(window);
    window.close();
  });
  ipcMain.handle('shell:open-path', async (_event, targetPath: string) => targetPath ? shell.openPath(targetPath) : 'missing-path');
  ipcMain.handle('app:check-update', async (_event, payload?: { channel?: 'stable' | 'preview' }) => {
    // 渠道显式化：默认 stable；preview 只在用户开启体验渠道时请求，云端校验体验资格，无资格静默降级 stable。
    const channel = payload?.channel === 'preview' ? 'preview' : 'stable';
    const accessToken = channel === 'preview' ? await cloudAccountService.currentAccessToken() : '';
    lastVersionCheck = await checkLatestVersion(cloudApiOrigin(), app.getVersion(), { channel, accessToken });
    return lastVersionCheck;
  });
  ipcMain.handle('beta-program:entitlement', () => cloudAccountService.betaEntitlement());
  ipcMain.handle('beta-program:apply', (_event, message?: unknown) => cloudAccountService.betaApply(String(message ?? '').slice(0, 500)));
  ipcMain.handle('beta-program:cancel-application', () => cloudAccountService.betaCancelApplication());
  ipcMain.handle('app:update:download', () => {
    if (!lastVersionCheck?.latestVersion || !lastVersionCheck.hasUpdate) return Promise.resolve({ ok: false, error: '请先检查更新，再下载更新包。' });
    return updateDownloadService.download(lastVersionCheck);
  });
  ipcMain.handle('app:update:cancel', () => ({ ok: updateDownloadService.cancel() }));
  ipcMain.handle('app:update:status', () => updateDownloadService.status());
  ipcMain.handle('app:update:install', async () => {
    const result = await updateDownloadService.install();
    if (result.ok) {
      // 安装器已拉起、IDE 即将退出：写入「安装尝试」标记，供下次启动比对版本判断更新是否真正生效
      //（安装器对被锁核心文件可能假成功——外部 AI 客户端复活的 MCP 宿主会锁住 exe/app.asar）。
      const progress = updateDownloadService.status();
      if (progress.installerPath && progress.version) {
        await writeUpdateAttemptMarker(app.getPath('userData'), {
          version: progress.version,
          installerPath: progress.installerPath,
          sha256: normalizeUpdaterSha256(lastVersionCheck?.sha256) || '',
          at: new Date().toISOString()
        }).catch(() => undefined);
      }
      void shutdownAndExit(0);
    }
    return result;
  });
  ipcMain.handle('app:update:verify-attempt', async () => {
    const marker = await readUpdateAttemptMarker(app.getPath('userData')).catch(() => null);
    const status = evaluateUpdateAttempt(app.getVersion(), marker);
    if (!status.pending || status.tookEffect || !marker) return status;
    const retained = Boolean(marker.installerPath)
      && await fs.stat(marker.installerPath).then(stat => stat.isFile()).catch(() => false);
    return { ...status, message: formatUpdateAttemptFailureMessage(marker, retained ? marker.installerPath : '') };
  });
  ipcMain.handle('payments:open-page', async (_event, url: string) => {
    try {
      const target = new URL(String(url || ''));
      if (target.protocol !== 'https:' || !['api.lingbuilder.com', 'lingbuilder.com'].includes(target.hostname)) return '支付链接无效。';
      await shell.openExternal(target.toString());
      return '';
    } catch (error) {
      return `无法打开支付页面：${error instanceof Error ? error.message : String(error)}`;
    }
  });
  ipcMain.handle('community:open-qq-group', async () => {
    try {
      await shell.openExternal('https://qm.qq.com/q/q2VNHZXLXy');
      return '';
    } catch (error) {
      return `无法打开交流QQ群链接：${error instanceof Error ? error.message : String(error)}`;
    }
  });
  // 反馈渠道 URL 白名单固定在主进程，renderer 只允许传目标键，不接受任意 URL。
  const COMMUNITY_ISSUE_URLS: Record<string, string> = {
    gitee: 'https://gitee.com/MoSheng2020/lingbuilder/issues/IKJT45',
    github: 'https://github.com/mosheng20205/lingbuilder/issues',
  };
  ipcMain.handle('community:open-issue', async (_event, target: string) => {
    const url = COMMUNITY_ISSUE_URLS[String(target || '')];
    if (!url) return '未知的反馈渠道类型。';
    try {
      await shell.openExternal(url);
      return '';
    } catch (error) {
      return `无法打开反馈页面链接：${error instanceof Error ? error.message : String(error)}`;
    }
  });
  ipcMain.handle('logs:reveal', async () => shell.openPath(getDiagnosticLogDirectory()));
  ipcMain.handle('logs:export', async () => {
    const owner = getFocusedWindow();
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const options: Electron.SaveDialogOptions = {
      title: '导出本地诊断日志',
      defaultPath: path.join(app.getPath('downloads'), `LingBuilder诊断日志-${stamp}.log`),
      filters: [{ name: '日志文件', extensions: ['log'] }]
    };
    const result = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    try {
      diagnosticLog?.exportBundle(result.filePath);
      logDiagnostic('info', 'logs', `诊断日志已导出：${result.filePath}`);
      return { ok: true, filePath: result.filePath };
    } catch (error) {
      return { ok: false, error: `导出日志失败：${error instanceof Error ? error.message : String(error)}` };
    }
  });
  ipcMain.handle('logs:delete', async () => {
    const owner = getFocusedWindow();
    const options: Electron.MessageBoxOptions = {
      type: 'warning',
      title: '删除本地日志',
      message: '确定要删除全部本地诊断日志吗？',
      detail: '将清空 userData/logs 下的全部诊断日志文件，不影响设置、工作区和项目文件。',
      buttons: ['删除', '取消'],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    };
    const choice = owner ? await dialog.showMessageBox(owner, options) : await dialog.showMessageBox(options);
    if (choice.response !== 0) return { ok: false, canceled: true };
    const deleted = diagnosticLog?.deleteAllLogs() ?? 0;
    logDiagnostic('info', 'logs', `用户已删除本地日志（${deleted} 个文件）。`);
    return { ok: true, deleted };
  });
  ipcMain.on('diagnostic:report', (_event, payload: unknown) => {
    const entry = (payload || {}) as { level?: unknown; category?: unknown; message?: unknown };
    const level = entry.level === 'error' || entry.level === 'warn' ? entry.level : 'info';
    const category = String(entry.category || 'renderer').slice(0, 40);
    const message = String(entry.message || '').slice(0, 1000);
    if (!message) return;
    // 渲染层每分钟心跳：落日志的同时存底，供崩溃日志与内存告警引用（见 describeRendererStatus）。
    if (category === 'renderer-status') {
      lastRendererStatus = { at: Date.now(), message };
    }
    logDiagnostic(level, category, message);
  });
  ipcMain.handle('shell:reveal-workspace-path', async (_event, targetPath: string) => {
    try {
      if (!String(targetPath || '').trim()) return '没有可定位的路径。';
      const shellWorkspaceRoot = getShellWorkspaceRoot();
      const trustedWorkspaceCandidates = [
        shellWorkspaceRoot,
        activeWorkspace,
        rendererReadyInfo?.workspaceRoot,
        process.env.LINGBUILDER_WORKSPACE_ROOT
      ].filter((candidate): candidate is string => Boolean(candidate));
      if (trustedWorkspaceCandidates.length === 0) return '当前没有已打开的工作区。';
      const requestedTarget = String(targetPath).trim();
      const [trustedWorkspaceRoots, resolvedTarget] = await Promise.all([
        Promise.all(trustedWorkspaceCandidates.map(candidate => fs.realpath(candidate))),
        fs.realpath(path.isAbsolute(requestedTarget)
          ? requestedTarget
          : path.resolve(shellWorkspaceRoot, requestedTarget))
      ]);
      const isInsideTrustedWorkspace = trustedWorkspaceRoots.some(workspaceRoot => {
        const relativeTarget = path.relative(workspaceRoot, resolvedTarget);
        return !relativeTarget.startsWith('..') && !path.isAbsolute(relativeTarget);
      });
      if (!isInsideTrustedWorkspace) {
        return '目标路径超出当前工作区。';
      }
      return await openPathWithExplorerFallback(resolvedTarget, shell);
    } catch (error) {
      return `路径不存在或无法打开：${error instanceof Error ? error.message : String(error)}`;
    }
  });
  ipcMain.handle('shell:open-workspace-path', async (_event, relativePath = '.') => {
    const selectedWorkspaceRoot = getShellWorkspaceRoot();
    if (!selectedWorkspaceRoot) return '当前没有已打开的工作区。';
    const workspaceRoot = path.resolve(selectedWorkspaceRoot);
    const targetPath = path.resolve(workspaceRoot, relativePath || '.');
    const relativeTarget = path.relative(workspaceRoot, targetPath);
    if (relativeTarget.startsWith('..') || path.isAbsolute(relativeTarget)) return '目标目录超出当前工作区。';
    return await openPathWithExplorerFallback(targetPath, shell);
  });
  ipcMain.handle('shell:copy-full-path', async (_event, target: unknown) => {
    try {
      const selectedWorkspaceRoot = getShellWorkspaceRoot();
      if (!selectedWorkspaceRoot) throw new Error('当前没有已打开的工作区。');
      if (!target || typeof target !== 'object') throw new Error('复制路径目标无效。');

      const request = target as { kind?: unknown; relativePath?: unknown; solutionName?: unknown };
      const workspaceRoot = await fs.realpath(path.resolve(selectedWorkspaceRoot));
      let requestedPath: string;
      if (request.kind === 'solution') {
        const solutionName = typeof request.solutionName === 'string' ? request.solutionName.trim() : '';
        if (!solutionName) throw new Error('解决方案名称无效。');
        requestedPath = await findCurrentSolutionEntryPath(workspaceRoot, solutionName);
      } else if (request.kind === 'project') {
        const relativePath = typeof request.relativePath === 'string' ? request.relativePath.trim() : '';
        requestedPath = path.resolve(workspaceRoot, relativePath || '.');
      } else if (request.kind === 'file') {
        const relativePath = typeof request.relativePath === 'string' ? request.relativePath.trim() : '';
        if (!relativePath) throw new Error('文件相对路径无效。');
        requestedPath = path.resolve(workspaceRoot, relativePath);
      } else {
        throw new Error('不支持的复制路径目标。');
      }

      // 新建尚未落盘的文件也允许复制完整路径：realpath 失败时退回解析后的绝对路径。
      const resolvedPath = request.kind === 'file'
        ? await fs.realpath(requestedPath).catch(() => requestedPath)
        : await fs.realpath(requestedPath);
      const relativeTarget = path.relative(workspaceRoot, resolvedPath);
      if (relativeTarget.startsWith('..') || path.isAbsolute(relativeTarget)) {
        throw new Error('目标路径超出当前工作区。');
      }
      clipboard.writeText(resolvedPath);
      return { ok: true, path: resolvedPath };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('docs:open-module-manual', async () => shell.openPath(moduleManualPath()));
  ipcMain.handle('docs:open-cli-manual', async () => shell.openPath(cliManualPath()));
  ipcMain.handle('docs:open-ai-module-guide', async () => shell.openPath(aiModuleGuidePath()));
  ipcMain.handle('docs:read-ai-module-guide', async () => {
    try {
      return await fs.readFile(aiModuleGuidePath(), 'utf8');
    } catch {
      return '';
    }
  });
  ipcMain.handle('ai-bridge:status', async () => await aiBridgeManager.refreshRuntime());
  ipcMain.handle('ai-bridge:start', async (_event, request: unknown) => {
    const value = request && typeof request === 'object' ? request as Record<string, unknown> : {};
    const permission = String(value.permission || 'preview') as ManagedAiBridgePermission;
    if (permission === 'yolo' && value.approvedYolo !== true) throw new Error('启用 yolo 前必须确认外部 AI 可自动写入并执行受控构建。');
    const port = typeof value.port === 'number' ? value.port : Number(value.port || 17860);
    const lifecycle = String(value.lifecycle || 'workspace') as ManagedAiBridgeLifecycle;
    const token = typeof value.token === 'string' ? value.token : undefined;
    const snapshot = await aiBridgeManager.start({
      workspaceRoot: getShellWorkspaceRoot(),
      port,
      permission,
      lifecycle,
      token,
      moduleAccessState: Buffer.from(JSON.stringify(await readModulePermitCache()), 'utf8').toString('base64url')
    });
    // 记住上次成功启动的设置（含自定义 Token，safeStorage 加密），下次打开连接中心自动回填。
    let settingsError = '';
    try {
      const persisted = await readAiBridgeStartSettings(resolveAiBridgeStartSettingsPath(app.getPath('userData')), safeStorage);
      await writeAiBridgeStartSettings(resolveAiBridgeStartSettingsPath(app.getPath('userData')), {
        port: snapshot.port || port,
        permission,
        lifecycle,
        token: token || '',
        // 外部 AI 授权开关独立于启动动作，必须原样保留，否则一次启动就把用户设置抹平；字段缺失按默认开启。
        externalModuleAccess: persisted?.externalModuleAccess !== false,
        // yolo 确认随设置持久化：自动启动没有会话内确认框，靠这个标记决定是否按 yolo 拉起。
        yoloConfirmed: permission === 'yolo' ? value.approvedYolo === true : false
      }, safeStorage);
    } catch (reason) {
      // 设置保存失败不阻断启动，但必须让用户可见（否则会出现「启动成功却记不住」）。
      settingsError = reason instanceof Error ? reason.message : String(reason);
    }
    return settingsError ? { ...snapshot, settingsError } : snapshot;
  });
  ipcMain.handle('ai-bridge:start-settings:load', async () => {
    const settings = await readAiBridgeStartSettings(resolveAiBridgeStartSettingsPath(app.getPath('userData')), safeStorage) ?? null;
    return { settings, localAuthorization: localAuthorization?.snapshot() ?? null };
  });
  ipcMain.handle('ai-bridge:local-auth-status', async () => localAuthorization?.snapshot() ?? null);
  ipcMain.handle('skill-kit:status', async () => await skillKitService().snapshot());
  ipcMain.handle('skill-kit:check-update', async () => await skillKitService().checkForUpdates());
  ipcMain.handle('ai-bridge:start-settings:save', async (_event, settings: unknown) => {
    const normalized = normalizeAiBridgeStartSettings(settings);
    if (!normalized) return { ok: false, error: '设置无效：端口需为 1024–65535，权限与生命周期取内置枚举，Token 需 24–256 个不含空白的可见 ASCII 字符。' };
    try {
      await writeAiBridgeStartSettings(resolveAiBridgeStartSettingsPath(app.getPath('userData')), normalized, safeStorage);
      // 外部 AI 授权开关立即生效：开启即监听回环端口并写发现文件，关闭即停监听并清理。
      const localAuth = await syncLocalAuthorizationService();
      return { ok: true, localAuthorization: localAuth };
    } catch (reason) {
      return { ok: false, error: reason instanceof Error ? reason.message : String(reason) };
    }
  });
  ipcMain.handle('ai-bridge:stop', async () => await aiBridgeManager.stop('用户停止'));
  ipcMain.handle('ai-bridge:rotate-token', async () => await aiBridgeManager.rotateToken());
  ipcMain.handle('ai-bridge:reveal-token', async () => aiBridgeManager.revealToken());
  // 「导入 MSBuild/CMake 工程」：原生文件对话框与区外工程复制进工作区（桌面版专属通道）。
  ipcMain.handle('solution-import:pick-project', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '选择要导入的 C++ 工程',
      properties: ['openFile'],
      filters: [
        { name: 'C++ 工程（.vcxproj / .sln / CMakeLists.txt）', extensions: ['vcxproj', 'sln', 'txt'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    };
    const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
    try {
      const selected = await fs.realpath(result.filePaths[0]);
      const lower = selected.toLowerCase();
      const base = path.basename(lower);
      if (base !== 'cmakelists.txt' && !lower.endsWith('.vcxproj') && !lower.endsWith('.sln')) {
        return { ok: false, canceled: false, error: '只能导入 CMakeLists.txt、.vcxproj 或 .sln 工程文件。' };
      }
      return { ok: true, canceled: false, filePath: selected };
    } catch (error) {
      return { ok: false, canceled: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  // 「新建解决方案项目 → 创建位置」：原生目录选择对话框（桌面版专属通道；网页版由渲染层隐藏入口）。
  ipcMain.handle('project-create:pick-location-directory', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '选择创建位置',
      properties: ['openDirectory', 'createDirectory']
    };
    const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) return { ok: true, canceled: true };
    try {
      return { ok: true, canceled: false, directoryPath: await fs.realpath(result.filePaths[0]) };
    } catch (error) {
      return { ok: false, canceled: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('solution-import:pick-source-directory', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '选择要导入的 C++ 源码目录',
      properties: ['openDirectory']
    };
    const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
    try {
      return { ok: true, canceled: false, filePath: await fs.realpath(result.filePaths[0]) };
    } catch (error) {
      return { ok: false, canceled: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('solution-import:copy-external-project', async (_event, projectFilePath: string) => {
    // 复制工作区外的工程到 <工作区>/external/<目录名>（排除构建产物与环境目录），
    // 返回复制后工程文件的工作区相对路径，供后续导入走同一条区内导入链路。
    const SKIPPED_DIRECTORIES = new Set([
      '.vs', '.git', '.svn', '.lingbuilder', '.lingbuilder-build', 'node_modules', 'packages',
      'obj', 'bin', 'build', 'builds', 'out', 'output', 'debug', 'release', 'x64', 'win32',
      'cmake-build-debug', 'cmake-build-release', '.cache', '.idea'
    ]);
    const MAX_FILE_COUNT = 20_000;
    const MAX_TOTAL_BYTES = 1024 * 1024 * 1024;
    try {
      if (!activeWorkspace) throw new Error('当前没有已打开的工作区。');
      const source = await fs.realpath(String(projectFilePath || ''));
      const lower = source.toLowerCase();
      const base = path.basename(lower);
      if (base !== 'cmakelists.txt' && !lower.endsWith('.vcxproj') && !lower.endsWith('.sln')) {
        throw new Error('只能复制 CMakeLists.txt、.vcxproj 或 .sln 工程文件所在目录。');
      }
      const sourceDir = path.dirname(source);
      const workspaceRoot = path.resolve(activeWorkspace);
      if (path.relative(workspaceRoot, sourceDir) === '' || (!path.relative(workspaceRoot, sourceDir).startsWith('..') && !path.isAbsolute(path.relative(workspaceRoot, sourceDir)))) {
        throw new Error('该工程已位于当前工作区内，无需复制。');
      }
      const externalRoot = path.join(workspaceRoot, 'external');
      await fs.mkdir(externalRoot, { recursive: true });
      let targetDir = path.join(externalRoot, path.basename(sourceDir));
      let suffix = 2;
      while (true) {
        try { await fs.access(targetDir); targetDir = path.join(externalRoot, `${path.basename(sourceDir)}-${suffix++}`); } catch { break; }
      }
      let fileCount = 0;
      let totalBytes = 0;
      const copyTree = async (from: string, to: string): Promise<void> => {
        const entries = await fs.readdir(from, { withFileTypes: true });
        await fs.mkdir(to, { recursive: true });
        for (const entry of entries) {
          if (fileCount >= MAX_FILE_COUNT) throw new Error(`工程文件数超过 ${MAX_FILE_COUNT} 上限，已中止复制。`);
          const sourcePath = path.join(from, entry.name);
          const targetPath = path.join(to, entry.name);
          if (entry.isDirectory()) {
            if (SKIPPED_DIRECTORIES.has(entry.name.toLowerCase())) continue;
            await copyTree(sourcePath, targetPath);
          } else if (entry.isFile()) {
            const stat = await fs.stat(sourcePath);
            totalBytes += stat.size;
            if (totalBytes > MAX_TOTAL_BYTES) throw new Error('工程体积超过 1GB 上限，已中止复制。请改为把工程目录移动到工作区内后重新打开。');
            fileCount += 1;
            await fs.copyFile(sourcePath, targetPath);
          }
        }
      };
      await copyTree(sourceDir, targetDir);
      const projectFileRelative = path.relative(workspaceRoot, path.join(targetDir, path.basename(source))).replace(/\\/gu, '/');
      return { ok: true, projectFileRelative, targetDir };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('modules:import-package', async (_event, sourcePath: string) => {
    try {
      if (!activeWorkspace) throw new Error('当前没有已打开的工作区。');
      const source = await fs.realpath(String(sourcePath || ''));
      const stat = await fs.stat(source);
      if (!stat.isFile()) throw new Error('拖入目标不是文件。');
      if (!source.toLowerCase().endsWith('.lbmod')) throw new Error('只能导入 .lbmod 模块包。');
      if (stat.size > 100 * 1024 * 1024) throw new Error('模块包超过 100MB 限制。');
      const packageDir = path.join(path.resolve(activeWorkspace), '.lingbuilder', 'module-packages');
      await fs.mkdir(packageDir, { recursive: true });
      const parsed = path.parse(source);
      let target = path.join(packageDir, `${parsed.name}${parsed.ext}`);
      try {
        await fs.access(target);
        target = path.join(packageDir, `${parsed.name}-${Date.now()}${parsed.ext}`);
      } catch {
        // 目标不存在时保留原文件名。
      }
      await fs.copyFile(source, target);
      return { ok: true, relativePath: path.relative(activeWorkspace, target).replace(/\\/gu, '/') };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('modules:select-package', async () => {
    const owner = getFocusedWindow();
    const result = owner
      ? await dialog.showOpenDialog(owner, { title: '选择 .lbmod 文件', properties: ['openFile'], filters: [{ name: 'LingBuilder 模块包', extensions: ['lbmod'] }] })
      : await dialog.showOpenDialog({ title: '选择 .lbmod 文件', properties: ['openFile'], filters: [{ name: 'LingBuilder 模块包', extensions: ['lbmod'] }] });
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
    return await importModulePackage(result.filePaths[0]);
  });
  ipcMain.handle('modules:open-info', async (_event, module: unknown) => {
    if (!module || typeof module !== 'object') throw new Error('模块信息无效。');
    await moduleInfoWindow.open(module as Record<string, unknown>);
  });
  ipcMain.handle('modules:list-demos', async () => {
    try {
      const moduleIds = await listModuleDemoIds(moduleDemoServiceOptions());
      return { ok: true, moduleIds };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('modules:open-demo', async (_event, moduleId: string) => {
    try {
      return await openModuleDemoInNewInstance(moduleDemoServiceOptions(), String(moduleId || ''), {
        isPackaged: app.isPackaged,
        execPath: process.execPath,
        appPath: app.getAppPath()
      });
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('source-packages:export-project', async (_event, projectId: string, suggestedName?: string) => {
    try {
      const workspaceRoot = getShellWorkspaceRoot();
      if (!workspaceRoot) throw new Error('当前没有已打开的工作区。');
      const owner = getFocusedWindow();
      const defaultName = `${String(suggestedName || 'LingBuilder源码').replace(/[<>:"/\\|?*\u0000-\u001f]+/gu, '-')}${LCPP_SOURCE_PACKAGE_EXTENSION}`;
      const exportRoot = path.join(path.resolve(workspaceRoot), 'exports');
      await fs.mkdir(exportRoot, { recursive: true });
      const options: Electron.SaveDialogOptions = {
        title: '一键导出 LCPP 源码包',
        defaultPath: path.join(exportRoot, defaultName),
        filters: [{ name: 'LingBuilder LCPP 源码包', extensions: [LCPP_SOURCE_PACKAGE_EXTENSION.slice(1)] }]
      };
      const selected = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
      if (selected.canceled || !selected.filePath) return { ok: false, canceled: true };
      const targetPath = resolveProjectSourcePackagePath(workspaceRoot, selected.filePath, defaultName);
      const result = await createLcppSourcePackageService(workspaceRoot).exportProject(String(projectId || ''), targetPath, app.getVersion());
      return { ...result, canceled: false };
    } catch (error) {
      return { ok: false, canceled: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('source-packages:open', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '打开 LCPP 源码包',
      properties: ['openFile'],
      filters: [{ name: 'LingBuilder LCPP 源码包', extensions: [LCPP_SOURCE_PACKAGE_EXTENSION.slice(1)] }]
    };
    const selected = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    if (selected.canceled || !selected.filePaths[0]) return { ok: false, canceled: true };
    try {
      const workspacePath = await workspaceService.resolveWorkspaceTarget(selected.filePaths[0]);
      await switchWorkspace(workspacePath);
      return { ok: true, canceled: false, workspacePath };
    } catch (error) {
      return { ok: false, canceled: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('designer-assets:select-image', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '选择图片资源',
      properties: ['openFile'],
      filters: [
        { name: '支持的图片', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif', 'tif', 'tiff'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    return result.canceled || !result.filePaths[0]
      ? { canceled: true }
      : { canceled: false, filePath: result.filePaths[0] };
  });
  ipcMain.handle('designer-assets:select-gif', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '选择 GIF 动态图像',
      properties: ['openFile'],
      filters: [
        { name: 'GIF 动态图像', extensions: ['gif'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    return result.canceled || !result.filePaths[0]
      ? { canceled: true }
      : { canceled: false, filePath: result.filePaths[0] };
  });
  ipcMain.handle('designer-assets:select-animation', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '选择 AVI 动画',
      properties: ['openFile'],
      filters: [
        { name: 'AVI 动画', extensions: ['avi'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    return result.canceled || !result.filePaths[0]
      ? { canceled: true }
      : { canceled: false, filePath: result.filePaths[0] };
  });
  ipcMain.handle('designer-assets:select-video', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '选择视频文件',
      properties: ['openFile'],
      filters: [
        { name: '支持的视频', extensions: ['mp4', 'wmv', 'avi', 'mov', 'm4v'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    return result.canceled || !result.filePaths[0]
      ? { canceled: true }
      : { canceled: false, filePath: result.filePaths[0] };
  });
  ipcMain.handle('designer-assets:select-icon', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '选择窗口图标',
      properties: ['openFile'],
      filters: [
        { name: 'Windows 图标', extensions: ['ico'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    return result.canceled || !result.filePaths[0]
      ? { canceled: true }
      : { canceled: false, filePath: result.filePaths[0] };
  });
  // 内嵌资源：只负责弹出本机选择框并把选中的路径做 realpath 归一化；
  // 复制进工作区、大小与逻辑名校验统一由 renderer 本地服务（/api/window-designer/embedded-resources/import）完成，
  // renderer 不直接接触 fs，主进程也不猜测工作区/项目目录结构。
  ipcMain.handle('designer-assets:select-embedded-files', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '选择要内嵌的资源文件',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '所有文件', extensions: ['*'] }]
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return { canceled: true, filePaths: [] as string[] };
    try {
      return { canceled: false, filePaths: await resolvePickedFiles(result.filePaths) };
    } catch (error) {
      return { canceled: false, filePaths: [] as string[], error: error instanceof Error ? error.message : String(error) };
    }
  });
  // 「添加 C++ 源码…」：本机多选 .h/.cpp 源码文件，由服务端复制进项目 cpp/ 目录。
  ipcMain.handle('designer-assets:select-cpp-source-files', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '选择要导入的 C++ 源码文件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'C++ 源码（.cpp / .cc / .cxx / .c / .h / .hpp）', extensions: ['cpp', 'cc', 'cxx', 'c', 'h', 'hpp', 'hh', 'hxx'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return { canceled: true, filePaths: [] as string[] };
    try {
      return { canceled: false, filePaths: await resolvePickedFiles(result.filePaths) };
    } catch (error) {
      return { canceled: false, filePaths: [] as string[], error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('designer-assets:select-embedded-folder', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '选择要内嵌的资源文件夹',
      properties: ['openDirectory']
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    try {
      return { canceled: false, directoryPath: await resolvePickedDirectory(result.filePaths[0]) };
    } catch (error) {
      return { canceled: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('credentials:ai:get', () => readAiCredential());
  ipcMain.handle('credentials:ai:set', (_event, value: string) => writeAiCredential(typeof value === 'string' ? value.slice(0, 16_384) : ''));
  ipcMain.handle('credentials:ai:delete', () => writeAiCredential(''));
  ipcMain.handle('credentials:fbro-vip:status', async () => { const credential = await resolveFbroVipCredential(); return { configured: Boolean(credential.value), source: credential.source }; });
  ipcMain.handle('credentials:fbro-vip:set', async (_event, value: string) => { const normalized = typeof value === 'string' ? value.trim() : ''; if (!normalized) throw new Error('FBro VIP Key 不能为空。'); if (normalized.length > 4096) throw new Error('FBro VIP Key 长度不能超过 4096 个字符。'); await writeFbroVipCredential(normalized); publishFbroVipCredential(normalized); return { configured: true, source: 'secure-storage' as const }; });
  ipcMain.handle('credentials:fbro-vip:delete', async () => { await writeFbroVipCredential(''); publishFbroVipCredential(startupFbroVipKey); return { configured: Boolean(startupFbroVipKey), source: startupFbroVipKey ? 'environment' as const : 'none' as const }; });
  ipcMain.handle('cloud-account:register', (_event, value: any) => cloudAccountService.register(String(value?.email || ''), String(value?.password || '')));
  ipcMain.handle('cloud-account:verify-email', (_event, token: string) => cloudAccountService.verifyEmail(String(token || '')));
  ipcMain.handle('cloud-account:forgot-password', (_event, value: any) => cloudAccountService.forgotPassword(String(value?.email || '')));
  ipcMain.handle('cloud-account:reset-password', (_event, value: any) => cloudAccountService.resetPassword(String(value?.token || ''), String(value?.password || '')));
  ipcMain.handle('cloud-account:login', async (_event, value: any) => {
    const result = await cloudAccountService.login(String(value?.email || ''), String(value?.password || ''));
    // 登录成功即接管运行期续期，并立即换发一轮（覆盖启动时未登录留下的过期/临期 Permit）。
    if (result?.authenticated) {
      modulePermitMaintenance?.start();
      void modulePermitMaintenance?.triggerSweep('登录成功');
    }
    void refreshProAccessStateMirror();
    return result;
  });
  ipcMain.handle('cloud-account:logout', async () => { modulePermitMaintenance?.stop(); const result = await cloudAccountService.logout(); await writeModulePermitCache([]); await requestRendererApi('/api/module-access/clear', { method: 'POST', body: '{}' }).catch(() => undefined); if (aiBridgeManager?.snapshot().state === 'running') await aiBridgeManager.stop('账号已退出，正在撤销收费模块授权'); writeProAccessStateMirror({ active: false }); return result; });
  ipcMain.handle('cloud-account:session', () => cloudAccountService.snapshot());
  ipcMain.handle('cloud-account:models', () => cloudAccountService.models());
  ipcMain.handle('cloud-account:balance', () => cloudAccountService.balance());
  ipcMain.handle('cloud-modules:catalog', () => cloudAccountService.moduleCatalog());
  ipcMain.handle('cloud-modules:entitlements', () => cloudAccountService.moduleEntitlements());
  ipcMain.handle('cloud-module-orders', () => cloudAccountService.moduleOrders());
  ipcMain.handle('cloud-modules:create-order', (_event, value: any) => cloudAccountService.createModuleOrder(String(value?.offerId || ''), value?.provider === 'alipay' ? 'alipay' : 'wechat', String(value?.idempotencyKey || '')));
  ipcMain.handle('cloud-modules:download', (_event, value: any) => cloudAccountService.downloadModuleArtifact(String(value?.moduleId || ''), ['win32', 'x64'].includes(value?.arch) ? value.arch : 'any', activeWorkspace));
  ipcMain.handle('cloud-modules:authorize', async (_event, moduleId: string) => {
    const result = await authorizePaidModuleAndCache(String(moduleId || ''));
    if (!result.ok) return { ok: false, error: result.message || '模块授权换发失败，请稍后重试。' };
    const response = (result.rendererResponse ?? null) as { ok?: boolean; error?: string } | null;
    if (!response?.ok) return { ok: false, error: String(response?.error || '本地模块授权同步失败，请重新启动 IDE 后重试。') };
    // 授权刷新不再停 Bridge：运行中的宿主由门禁三级恢复（重读状态/按需换发）热更新，外部 AI 会话不中断。
    return response;
  });
  ipcMain.handle('cloud-modules:network-restored', async () => {
    // 渲染层网络恢复在线（window online 事件）时立即巡检一轮；未登录/无到期时服务自行跳过。
    await modulePermitMaintenance?.triggerSweep('网络恢复在线');
    return { ok: true };
  });
  ipcMain.handle('cloud-ai:start', async (event, kind: 'chat'|'edit', payload: unknown) => cloudAccountService.startAi(kind, payload, (requestKey, streamEvent) => event.sender.send('cloud-ai:event', requestKey, streamEvent)));
  ipcMain.handle('cloud-ai:cancel', (_event, requestKey: string) => cloudAccountService.cancel(requestKey));
  ipcMain.handle('workspace:get-current', () => activeWorkspace);
  ipcMain.handle('workspace:list-recent', () => workspaceService.listRecentWorkspaces());
  ipcMain.handle('workspace:forget-recent', (_event, workspacePath: string) => workspaceService.forgetWorkspace(workspacePath));
  ipcMain.handle('workspace:close-current', async () => {
    const previousWorkspace = activeWorkspace;
    try {
      const freshWorkspace = await workspaceService.createFreshWorkspace();
      await switchWorkspace(freshWorkspace);
      await workspaceService.forgetWorkspace(previousWorkspace);
      return { ok: true, workspacePath: activeWorkspace };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('workspace:open-path', async (_event, targetPath: string, newWindow = false) => {
    try {
      const workspacePath = await workspaceService.resolveWorkspaceTarget(targetPath);
      if (newWindow) {
        launchWorkspaceWindow(workspacePath);
        return { ok: true, canceled: false, workspacePath, newWindow: true };
      }
      await switchWorkspace(workspacePath);
      return { ok: true, canceled: false, workspacePath: activeWorkspace, newWindow: false };
    } catch (error) {
      return { ok: false, canceled: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('workspace:open', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '打开 LingBuilder 解决方案',
      properties: ['openFile'],
      filters: [
        { name: 'LingBuilder LCPP 源码包', extensions: [LCPP_SOURCE_PACKAGE_EXTENSION.slice(1)] },
        { name: 'LingBuilder 解决方案', extensions: ['lbsln'] },
        { name: '兼容的工作区入口', extensions: ['lingbuilder', 'lbworkspace', 'sln'] }
      ]
    };
    options.filters = [
      { name: 'LingBuilder 工作区文件', extensions: [LCPP_SOURCE_PACKAGE_EXTENSION.slice(1), 'lbsln', 'lingbuilder', 'lbworkspace', 'sln', 'code-workspace', 'lcpp', 'e'] },
      { name: '所有文件', extensions: ['*'] }
    ];
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
    try {
      await switchWorkspace(await workspaceService.resolveWorkspaceTarget(result.filePaths[0]));
      return { ok: true, canceled: false, workspacePath: activeWorkspace };
    } catch (error) {
      return { ok: false, canceled: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('workspace:open-new-window', async () => {
    const owner = getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      title: '在新窗口打开 LingBuilder 解决方案',
      properties: ['openFile'],
      filters: [
        { name: 'LingBuilder LCPP 源码包', extensions: [LCPP_SOURCE_PACKAGE_EXTENSION.slice(1)] },
        { name: 'LingBuilder 解决方案', extensions: ['lbsln'] },
        { name: '兼容的工作区入口', extensions: ['lingbuilder', 'lbworkspace', 'sln'] }
      ]
    };
    options.filters = [
      { name: 'LingBuilder 工作区文件', extensions: [LCPP_SOURCE_PACKAGE_EXTENSION.slice(1), 'lbsln', 'lingbuilder', 'lbworkspace', 'sln', 'code-workspace', 'lcpp', 'e'] },
      { name: '所有文件', extensions: ['*'] }
    ];
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
    const workspacePath = await workspaceService.resolveWorkspaceTarget(result.filePaths[0]);
    launchWorkspaceWindow(workspacePath);
    return { ok: true, canceled: false, workspacePath, newWindow: true };
  });
}

function launchWorkspaceWindow(workspacePath: string): void {
  const launch = buildWorkspaceWindowSpawnPlan({
    packaged: app.isPackaged,
    executablePath: process.execPath,
    mainEntryPath: path.join(repoRoot(), 'electron', 'dist-electron', 'main.cjs'),
    workspacePath,
    windowUserDataRoot: path.join(app.getPath('userData'), 'workspace-window-runtime')
  });
  // 实例 userData 目录先落盘，避免首启时单实例锁文件无父目录可写。
  mkdirSync(launch.env.LINGBUILDER_REC_USER_DATA as string, { recursive: true });
  // windowsHide 绝不能加：CREATE_NO_WINDOW 会抑制 GUI 子进程首帧绘制（moduleDemoService 2026-09-30 实锤同坑）。
  const child = spawn(launch.command, launch.args, { detached: true, stdio: 'ignore', env: launch.env });
  child.on('error', error => {
    console.warn(`在新窗口打开工作区失败：${error instanceof Error ? error.message : String(error)}`);
  });
  child.unref();
}

function intersects(area: Electron.Rectangle, bounds: { x: number; y: number; width: number; height: number }): boolean {
  return bounds.x < area.x + area.width && bounds.x + bounds.width > area.x
    && bounds.y < area.y + area.height && bounds.y + bounds.height > area.y;
}

/** 进程级崩溃/电源事件取证 + 60 秒内存采样，全部只写诊断日志不打扰用户。 */
function attachAppDiagnosticListeners(): void {
  app.on('child-process-gone', (_event, details) => {
    logDiagnostic('error', 'app', `子进程意外退出：类型 ${details.type}，原因 ${details.reason}，退出码 ${details.exitCode}，名称 ${details.name || '未知'}。`);
  });
  powerMonitor.on('suspend', () => logDiagnostic('info', 'power', '系统进入挂起/休眠。'));
  powerMonitor.on('resume', () => logDiagnostic('info', 'power', '系统从挂起/休眠恢复。'));
  powerMonitor.on('unlock-screen', () => logDiagnostic('info', 'power', '屏幕解锁。'));
  setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || !diagnosticLog) return;
    try {
      const metrics = app.getAppMetrics().slice(0, 10);
      const parts = metrics.map(metric => `${metric.type}=${Math.round(metric.memory.workingSetSize / 1024)}MB`);
      diagnosticLog.info('memory', `进程内存：${parts.join(' ')}`);
      // Tab（渲染进程）内存轨迹 + 高水位告警：持续膨胀到 V8 堆上限会崩溃
      // （2026-10-15 客户案例：130MB/min 涨到 4.4GB 后每 33 分钟崩一次）。
      const tabMetrics = metrics.filter(metric => metric.type === 'Tab');
      if (tabMetrics.length) {
        const tabMb = Math.max(...tabMetrics.map(metric => Math.round(metric.memory.workingSetSize / 1024)));
        recentTabMemoryMb.push(tabMb);
        while (recentTabMemoryMb.length > 10) recentTabMemoryMb.shift();
        if (tabMb >= RENDERER_MEMORY_WARN_MB && Date.now() - lastHighMemoryWarnAt >= 10 * 60_000) {
          lastHighMemoryWarnAt = Date.now();
          diagnosticLog.warn('memory', `渲染进程内存偏高（${tabMb}MB ≥ ${RENDERER_MEMORY_WARN_MB}MB），持续增长将导致页面崩溃重载。${describeRendererStatus()}`);
        }
      }
    } catch {
      // 采样失败静默跳过。
    }
  }, 60_000);
  process.on('uncaughtException', error => {
    logDiagnostic('error', 'main-process', `主进程未捕获异常：${(error instanceof Error ? error.stack || error.message : String(error)).slice(0, 500)}`);
    console.error(error);
  });
  process.on('unhandledRejection', reason => {
    logDiagnostic('error', 'main-process', `主进程未处理的 Promise 拒绝：${String(reason instanceof Error ? reason.stack || reason.message : reason).slice(0, 500)}`);
  });
}

if (process.platform === 'win32') app.setAppUserModelId('cn.lingbuilder.ide');

// 录制/多实例隔离：设置 LINGBUILDER_REC_USER_DATA 后使用独立 userData，
// 与安装版互不抢占单实例锁，也不共享设置与最近工作区（见 录制/env.mjs）。
if (process.env.LINGBUILDER_REC_USER_DATA) {
  app.setPath('userData', process.env.LINGBUILDER_REC_USER_DATA);
}

const singleInstanceLock = app.requestSingleInstanceLock();
// 构建身份：本进程启动时的构建（asar 内 dist/build-meta.json）。second-instance 到来时
// 重读磁盘比对，不一致（升级或同版本重装）即自愈重启——否则单实例委托会让用户双击
// 新包图标却永远落在旧实例的旧渲染层（2026-09-20 修复）。
const runningBuildMeta = readBuildMetaFile(resolveBuildMetaPath(__dirname));
if (!singleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    // 构建自愈优先于工作区/文件委托：安装目录已不是本进程的构建时，旧实例自动让位。
    const diskBuildMeta = readBuildMetaFile(resolveBuildMetaPath(__dirname));
    if (diskBuildDiffersFromRunning(diskBuildMeta, runningBuildMeta)) {
      const markerPath = path.join(app.getPath('userData'), 'build-self-heal-marker.json');
      void fs.writeFile(markerPath, JSON.stringify({
        from: runningBuildMeta,
        to: diskBuildMeta,
        at: new Date().toISOString()
      }, null, 2) + '\n', 'utf8').catch(() => undefined);
      app.relaunch();
      app.exit(0);
      return;
    }
    const modulePath = findLbmodArgument(argv);
    if (modulePath) {
      void importModulePackage(modulePath).then(result => {
        if (result.ok && result.relativePath) {
          if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(MODULE_INSTALL_EVENT, { packagePath: result.relativePath });
          else pendingModulePackagePath = result.relativePath;
        } else if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(MODULE_INSTALL_EVENT, { packagePath: '', error: result.error });
      });
    }
    // IDE 已经开着时再双击 .lcpppkg：导入并切到新工作区，而不是只把窗口拉到前面。
    const packagePath = findLcppSourcePackageArgument(argv);
    if (packagePath && workspaceService) {
      void workspaceService.resolveWorkspaceTarget(packagePath)
        .then(workspacePath => switchWorkspace(workspacePath))
        .catch(error => {
          // 渲染端没有这条通道的监听器，失败必须用系统对话框告诉用户，不能静默吞掉。
          const reason = error instanceof Error ? error.message : String(error);
          dialog.showErrorBox('打开 LCPP 源码包失败', [packagePath, '', reason].join('\n'));
        });
    }
    // IDE 已经开着时再双击 .lbsln / .lcpp 等工作区类关联文件：与冷启动走同一套
    // resolveWorkspaceTarget 口径切换工作区；没有这个分支时双击只会触发下面的 focus。
    const workspaceFilePath = findWorkspaceFileArgument(argv);
    if (workspaceFilePath && workspaceService) {
      void workspaceService.resolveWorkspaceTarget(workspaceFilePath)
        .then(workspacePath => switchWorkspace(workspacePath))
        .catch(error => {
          const reason = error instanceof Error ? error.message : String(error);
          dialog.showErrorBox('打开工作区失败', [workspaceFilePath, '', reason].join('\n'));
        });
    }
    if (mainWindow && !mainWindow.isDestroyed()) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
  });
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  diagnosticLog = new DiagnosticLogService(getDiagnosticLogDirectory());
  logDiagnostic('info', 'app', `LingBuilder ${app.getVersion()} 启动（${process.platform} ${process.arch}，${app.isPackaged ? '安装版' : '开发版'}）。`);
  attachAppDiagnosticListeners();
  // 安装器「改名让位」修复可能留下被锁旧文件（.lb-stale）；此刻进程均已换新，best-effort 清理。
  for (const staleRelative of ['resources/app.asar.lb-stale', 'LingBuilder.exe.lb-stale']) {
    void fs.rm(path.join(path.dirname(process.execPath), staleRelative), { force: true }).catch(() => undefined);
  }
  // 更新安装尝试校验：上次点过「安装更新」但版本没变 ⇒ 安装未生效（核心文件被外部 AI 客户端
  // 复活的 MCP 宿主占用）。此时保留已下载安装包并收养为「已就绪」，界面给出明确错误与一键
  // 重试；而不是清掉 updates 目录让用户重新下载 200MB 进入死循环。
  const startupUpdateAttemptMarker: UpdateAttemptMarker | null = await readUpdateAttemptMarker(app.getPath('userData')).catch(() => null);
  const startupUpdateAttemptPlan = planUpdateAttemptStartup(app.getVersion(), startupUpdateAttemptMarker);
  if (startupUpdateAttemptPlan === 'cleanup-only') {
    void updateDownloadService.cleanupAbandoned();
  } else if (startupUpdateAttemptPlan === 'clear-marker-and-cleanup') {
    await clearUpdateAttemptMarker(app.getPath('userData'));
    void updateDownloadService.cleanupAbandoned();
  } else if (startupUpdateAttemptMarker) {
    void (async () => {
      const retainedPath = startupUpdateAttemptMarker.installerPath;
      const retainedUsable = Boolean(retainedPath)
        && await fs.stat(retainedPath).then(stat => stat.isFile()).catch(() => false)
        && (!startupUpdateAttemptMarker.sha256 || await verifyInstallerSha256(retainedPath, startupUpdateAttemptMarker.sha256));
      if (retainedUsable && retainedPath) {
        updateDownloadService.adoptRetainedInstaller(retainedPath, startupUpdateAttemptMarker.version);
      } else {
        // 安装包已丢失或校验不过：清标记走正常清理，界面回落到普通更新流程。
        await clearUpdateAttemptMarker(app.getPath('userData'));
        void updateDownloadService.cleanupAbandoned();
      }
    })();
  }
  const smokeDocumentsPath = process.argv.includes('--smoke-test')
    ? getArgumentValue(process.argv, '--smoke-documents-dir')
    : undefined;
  const startupModulePath = findLbmodArgument(process.argv);
  const workspaceArgv = startupModulePath ? process.argv.filter(argument => argument !== startupModulePath) : process.argv;
  workspaceService = new DesktopWorkspaceService({
    argv: workspaceArgv,
    documentsPath: smokeDocumentsPath || app.getPath('documents'),
    userDataPath: app.getPath('userData'),
    defaultWorkspaceSource: defaultWorkspaceSource(),
    seedVersion: app.getVersion(),
    profile: app.isPackaged ? 'packaged' : 'development'
  });
  activeWorkspace = await workspaceService.resolveInitialWorkspace(
    app.isPackaged ? undefined : (process.env.LINGBUILDER_WORKSPACE_ROOT || repoRoot())
  );
  // 双击 .lcpppkg 会在这里完成导入并把新工作区设为当前工作区；这条路径不经过
  // switchWorkspace，所以要在这里记下来，否则渲染端仍会停在欢迎页。
  startupOpenedAssociatedWorkspace = workspaceService.lastInitialWorkspaceSource === 'associated-file';
  if (startupModulePath) {
    const imported = await importModulePackage(startupModulePath);
    pendingModulePackagePath = imported.ok ? imported.relativePath : undefined;
  }
  aiBridgeManager = new AiBridgeManagerService({
    runtimeExecutable: process.execPath,
    cliEntryPath: cliEntryPath(),
    environment: {
      ...process.env,
      // Bridge 子进程据此在 health / workspace.list / MCP serverInfo 上回报 IDE 版本。
      LINGBUILDER_IDE_VERSION: app.getVersion(),
      // SDK 缓存目录不再随 userData 注入：ai-server 端 resolveSdkCacheRoot() 统一解析为
      // 机器级共享目录，与主窗口、「在新窗口打开工作区」/例程实例同源。
      // 供 protobufSdkLocation 等只读定位 IDE 随包资源（随包 Protobuf SDK 等）。
      LINGBUILDER_RESOURCE_ROOT: app.isPackaged ? process.resourcesPath : path.join(repoRoot(), 'electron')
    }
  });
  aiBridgeManager.setFbroVipKey((await resolveFbroVipCredential()).value);
  aiBridgeManager.subscribe(snapshot => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('ai-bridge:status-changed', snapshot);
  });
  // 外部 AI 授权开关是持久化设置，IDE 启动即按上次选择恢复监听状态。
  await syncLocalAuthorizationService();
  // AI Bridge 随 IDE 自动拉起：连接中心改为「配置一次、开箱即用」，不阻塞窗口创建。
  void autoStartAiBridgeOnLaunch();

  // 内嵌 Agent 运行时（DeepSeek Harness）已退场：后台静默清理安装目录与用户目录的
  // 全部残留（随包归档、旧版散文件树、已释放运行时、加密模型配置）。在安装器里删
  // 会被杀软逐个拦截、把「正在安装」进度条冻结在尾部数分钟（0.7.9 首包真机实测），
  // 必须留给应用启动 30 秒后异步删；清理失败绝不影响启动。
  void removeLegacyAgentRuntimeArtifacts({
    resourcesPath: app.isPackaged ? process.resourcesPath : '',
    userDataPath: app.getPath('userData'),
    delayMs: 30_000
  }).then(result => {
    if (result.removed.length) console.log(`[agent-runtime] 已清理内嵌 Agent 退场残留：${result.removed.length} 项`);
    for (const problem of result.problems) console.warn(`[agent-runtime] ${problem}`);
  }).catch(() => undefined);

  const managedDevelopmentServer = !app.isPackaged && process.argv.includes('--managed-dev-server');
  if (app.isPackaged || managedDevelopmentServer) {
    const ready = await startManagedRendererServer(activeWorkspace);
    rendererOrigin = ready.origin;
    configureRendererSession(rendererOrigin, rendererSessionToken);
  } else {
    rendererOrigin = DEV_SERVER_URL;
    configureRendererSession(rendererOrigin, rendererSessionToken);
  }

  await cloudAccountService.initialize().catch(error => console.warn(`系统 AI 账号恢复失败：${error instanceof Error ? error.message : String(error)}`));
  const cloudSession = await cloudAccountService.snapshot();
  writeProAccessStateMirror(cloudSession.authenticated ? cloudSession.pro : { active: false });
  void refreshProCommandRulesMirror();
  const runPermitRestore = async () => await restoreModulePermits({
    readCache: readModulePermitCache,
    writeCache: writeModulePermitCache,
    requestRendererApi,
    // 换发通道按调用时的登录态判定：补同步时可能刚好完成登录。
    refreshAuthorization: (await cloudAccountService.snapshot()).authenticated
      ? moduleId => cloudAccountService.modulePermit(moduleId)
      : undefined,
    log: (level, message) => level === 'warn'
      ? console.warn(`[module-access] ${message}`)
      : console.info(`[module-access] ${message}`)
  });
  const permitRestoreResult = await runPermitRestore();
  // 过期且本次未能换发的 Permit：主进程日志留档；用户可见的显性化由渲染层启动检查
  // （GET /api/module-access/status → 输出面板【模块授权】提示）与 F5/生成的共享授权恢复流承担。
  for (const notice of permitRestoreResult.staleNotices) console.warn(`[module-access] ${notice}`);
  if (!permitRestoreResult.rendererReady) {
    // 冷启动时本地服务（utilityProcess）可能超过恢复流的等待窗：一旦放弃，整场会话的内存里
    // 都没有 Permit，收费模块安装/启用会被误判成「未购买」。这里幂等补同步一次，
    // 仍失败则交给各入口的按需换发（下载/安装/启用/构建/MCP 门禁）。
    setTimeout(() => {
      void runPermitRestore()
        .then(result => console.info(`[module-access] 模块授权补同步完成：缓存 ${result.cachedCount} 个，同步 ${result.synchronizedCount} 个，换发 ${result.refreshedCount} 个。`))
        .catch(error => console.warn(`[module-access] 模块授权补同步失败：${error instanceof Error ? error.message : String(error)}`));
    }, 20_000).unref?.();
  }
  // 收费模块 Permit 运行期自动续期：长驻会话中 Permit 过期不再依赖重启/F5。
  // 30 分钟巡检临期（<12h）或已过期的缓存 Permit，换发出口与启动恢复流同为 cloudAccountService.modulePermit。
  modulePermitMaintenance = new ModulePermitMaintenanceService({
    readCache: readModulePermitCache,
    writeCache: writeModulePermitCache,
    requestRendererApi,
    isAuthenticated: async () => (await cloudAccountService.snapshot()).authenticated,
    refreshAuthorization: moduleId => cloudAccountService.modulePermit(moduleId),
    onSweep: result => {
      void handlePermitMaintenanceSweep(result);
      void refreshProAccessStateMirror();
      void refreshProCommandRulesMirror();
    },
    log: (level, message) => level === 'warn'
      ? console.warn(`[module-access] ${message}`)
      : console.info(`[module-access] ${message}`)
  });
  if (cloudSession.authenticated) modulePermitMaintenance.start();
  registerIpcHandlers();
  moduleInfoWindow = new ModuleInfoWindowService({
    preloadPath: path.join(__dirname, 'preload.cjs'),
    rendererOrigin: () => rendererOrigin,
    userDataPath: app.getPath('userData'),
    iconPath: !app.isPackaged && process.platform === 'win32' ? path.join(repoRoot(), 'image', 'lingbuilder-ide-icon-v1.ico') : undefined
  });
  await createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createMainWindow();
  });
}).catch(async error => {
  logDiagnostic('error', 'app', `启动失败：${error instanceof Error ? error.stack || error.message : String(error)}`);
  dialog.showErrorBox('LingBuilder 启动失败', error instanceof Error ? error.message : String(error));
  await shutdownAndExit(1);
});

app.on('before-quit', event => {
  if (shutdownPromise) return;
  event.preventDefault();
  void shutdownAndExit(0);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
