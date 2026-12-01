import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { requestWorkbenchAlert, requestWorkbenchConfirm } from '../services/workbench/workbenchConfirmService';
import { requestCloudAccountLogin } from '../services/workbench/cloudAccountLoginService';
import { formatProModuleRequiredError, isProOnlyModuleManifest } from '../services/lingCpp/proCommandAccess';
import { recoverPaidModuleAccess } from '../services/modules/paidModuleAccessRecovery';
import { installModuleWithPaidAccessRetry } from '../services/modules/paidModuleInstall';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  ChevronRight,
  Copy,
  Crown,
  Download,
  FileArchive,
  History,
  Inbox,
  Info,
  Layers,
  Link2,
  LockKeyhole,
  MoreHorizontal,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Store,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import {
  InstalledModule,
  MarketModule,
  ModuleHistoryEntry,
  ModuleInstallPreview
} from '../services/modules/types';
import {
  countModuleCommands,
  getModuleFamilyDefinition,
  getModuleFamilyModules,
  getModuleFamilySearchText,
  getModuleFamilyStandardModuleIds,
  isAnyModuleFamilyFeatureEnabled,
  isModuleHiddenByFamily,
  isModuleFamilyStandardEnabled,
  MODULE_FAMILIES,
  type ModuleFamilyDefinition
} from '../services/modules/moduleFamilies';
import {
  AI_MODULE_MANIFEST_FILE,
  formatAiModuleImportResultForClipboard,
  parseAiModuleOutputText,
  type AiModuleImportResultForClipboard
} from '../services/modules/aiModuleImportParser';
import { isLocalModulePackagePath } from '../services/modules/modulePackageIntakeService';
import {
  getModuleFavoriteIds,
  subscribeModuleFavorites,
  toggleModuleFavorite as toggleModuleFavoriteById
} from '../services/modules/moduleFavorites';
import { importAiModuleFilesToWorkspace, type AiModuleImportOutcome } from '../services/modules/aiModuleGenerationFlow';
import {
  MODULE_DETAIL_ACTION_EVENT,
  openModuleDetailView,
  type ModuleDetailActionRequest
} from '../services/modules/moduleDetailView';

/** 侧栏「…」菜单收纳的开发工具子视图；主列表只保留模块浏览与快操作（VS Code Extensions 式）。 */
type ModuleSubViewId = 'aiGenerate' | 'packageInstall' | 'packageExport' | 'developer' | 'market' | 'history';

interface ModuleInspectorProps {
  onAddLog: (log: string) => void;
  projectId: string;
  isDarkMode?: boolean;
  selectedModuleId?: string | null;
}

interface ModuleFamilyState {
  definition: ModuleFamilyDefinition;
  modules: InstalledModule[];
  standardEnabled: boolean;
  anyFeatureEnabled: boolean;
  searchText: string;
  categories: Set<string>;
}

export function formatModuleOperationError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const chineseStart = raw.search(/[\u3400-\u9fff]/u);
  if (chineseStart >= 0) return raw.slice(chineseStart).trim();
  if (/fetch failed|failed to fetch|econnrefused|network error|cloud-modules/iu.test(raw)) {
    return '无法连接模块授权服务，请确认 LingBuilder 云端 API 已启动，然后重新登录账号再试。';
  }
  if (/timeout|timed out|abort/iu.test(raw)) return '模块服务响应超时，请检查网络后重试。';
  return '模块操作失败，请稍后重试；如果问题持续，请检查云端 API 和登录状态。';
}

async function copyTextWithFallback(value: string): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return;
    }
  } catch {
    // Some Electron/WebView contexts expose navigator.clipboard but reject writes.
  }
  if (typeof document === 'undefined') throw new Error('当前环境不支持剪贴板。');
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.setAttribute('readonly', '');
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('剪贴板写入失败。');
}

export default function ModuleInspector({ projectId, onAddLog, isDarkMode = true, selectedModuleId: externalSelectedModuleId = null }: ModuleInspectorProps) {
  const [installedModules, setInstalledModules] = useState<InstalledModule[]>([]);
  const [marketModules, setMarketModules] = useState<MarketModule[]>([]);
  const [history, setHistory] = useState<ModuleHistoryEntry[]>([]);
  const [commerceProducts, setCommerceProducts] = useState<any[]>([]);
  const [showAdvancedApi, setShowAdvancedApi] = useState(() => window.localStorage.getItem('lingbuilder.modules.showAdvancedApi') === 'true');
  const [searchText, setSearchText] = useState('');
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(externalSelectedModuleId);
  const [categoryFilter, setCategoryFilter] = useState('全部');
  const [isLoading, setIsLoading] = useState(false);
  const [statusText, setStatusText] = useState('等待扫描模块。');
  const [packagePath, setPackagePath] = useState('');
  const [devSourcePath, setDevSourcePath] = useState('');
  const [exportModuleDir, setExportModuleDir] = useState('');
  const [exportTargetPath, setExportTargetPath] = useState('');
  const [developerOutDir, setDeveloperOutDir] = useState('');
  const [developerTemplate, setDeveloperTemplate] = useState('cpp-source');
  const [developerValidatePath, setDeveloperValidatePath] = useState('');
  const [developerMigrateConfig, setDeveloperMigrateConfig] = useState('');
  const [developerMigrateOut, setDeveloperMigrateOut] = useState('');
  const [developerMarketPackages, setDeveloperMarketPackages] = useState('');
  const [developerMarketOut, setDeveloperMarketOut] = useState('');
  const [installPreview, setInstallPreview] = useState<ModuleInstallPreview | null>(null);
  const [paymentQr, setPaymentQr] = useState<{ provider: 'wechat'|'alipay'; url: string; dataUrl: string; expiresAt?: string } | null>(null);
  const [validateResult, setValidateResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [isDragOverPackage, setIsDragOverPackage] = useState(false);
  const [showWorkspaceChoice, setShowWorkspaceChoice] = useState(false);
  const [subView, setSubView] = useState<ModuleSubViewId | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isCloudExpanded, setIsCloudExpanded] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => getModuleFavoriteIds());
  const [collapsedSections, setCollapsedSections] = useState<Record<'favorites' | 'enabled' | 'installed', boolean>>({
    favorites: false,
    enabled: false,
    installed: false
  });
  const [aiGuideCopyState, setAiGuideCopyState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');
  const aiGuideCopyTimerRef = useRef<number | null>(null);
  const [aiModulePasteText, setAiModulePasteText] = useState('');
  const [aiImportResult, setAiImportResult] = useState<AiModuleImportResultForClipboard | null>(null);
  const [aiImportCopyState, setAiImportCopyState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');
  const aiImportCopyTimerRef = useRef<number | null>(null);
  const [enableAfterInstall, setEnableAfterInstall] = useState(true);
  const onAddLogRef = useRef(onAddLog);
  const refreshRequestIdRef = useRef(0);

  useEffect(() => {
    onAddLogRef.current = onAddLog;
  }, [onAddLog]);

  useEffect(() => {
    setSelectedModuleId(externalSelectedModuleId);
  }, [externalSelectedModuleId]);

  // 常用模块收藏是用户级偏好：本面板、详情页与独立信息窗口都经 moduleFavorites 服务读写，
  // 同窗口走 CustomEvent、跨窗口（独立信息窗口）走 localStorage storage 事件。
  useEffect(() => subscribeModuleFavorites(() => setFavoriteIds(getModuleFavoriteIds())), []);

  const cardClass = isDarkMode
    ? 'bg-app-surface border-app-border/70 text-app-text'
    : 'bg-white border-slate-200 text-slate-800';
  const subtleClass = isDarkMode ? 'text-app-text-secondary' : 'text-slate-500';
  const inputClass = isDarkMode
    ? 'bg-app-surface/90 border-app-border/80 text-app-text-strong placeholder:text-app-text-muted focus:border-app-accent focus:ring-1 focus:ring-app-accent/40'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400';
  const actionButtonClass = 'cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-50';
  const divideClass = isDarkMode ? 'divide-app-divider/80' : 'divide-slate-200';
  const borderSubtleClass = isDarkMode ? 'border-app-border/70' : 'border-slate-200';
  const iconHoverClass = isDarkMode ? 'hover:bg-app-raised hover:text-app-text-strong' : 'hover:bg-slate-200 hover:text-slate-900';
  const fieldIdPrefix = useId();

  /** 刷新模块索引；返回最新模块列表供动作事件处理器在索引过期时取用。 */
  const refresh = useCallback(async (): Promise<InstalledModule[]> => {
    const requestId = ++refreshRequestIdRef.current;
    setIsLoading(true);
    setStatusText(`正在读取项目 ${projectId} 的模块引用和市场索引...`);
    try {
      const [installedRes, marketRes, historyRes] = await Promise.all([
        fetch(`/api/modules/installed?projectId=${encodeURIComponent(projectId)}`).then(res => res.json()),
        fetch(`/api/modules/market?projectId=${encodeURIComponent(projectId)}`).then(res => res.json()),
        fetch(`/api/modules/history?projectId=${encodeURIComponent(projectId)}`).then(res => res.json())
      ]);
      if (requestId !== refreshRequestIdRef.current) return [];
      if (!installedRes.ok) throw new Error(installedRes.error || '项目模块读取失败');
      const modules: InstalledModule[] = Array.isArray(installedRes.modules) ? installedRes.modules : [];
      setInstalledModules(modules);
      setMarketModules(Array.isArray(marketRes.modules) ? marketRes.modules : []);
      setHistory(Array.isArray(historyRes.history) ? historyRes.history : []);
      if (window.lingBuilder?.cloudAccount?.moduleCatalog) {
        const commerce = await window.lingBuilder.cloudAccount.moduleCatalog().catch(() => null);
        if (requestId === refreshRequestIdRef.current) setCommerceProducts(Array.isArray(commerce?.products) ? commerce.products : []);
      }
      setStatusText('模块索引已刷新。');
      onAddLogRef.current(`> [${new Date().toLocaleTimeString()}] 【模块】已刷新模块索引。`);
      return modules;
    } catch (error) {
      if (requestId !== refreshRequestIdRef.current) return [];
      setStatusText(`模块刷新失败：${formatModuleOperationError(error)}`);
      return [];
    } finally {
      if (requestId === refreshRequestIdRef.current) setIsLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    setInstalledModules([]);
    setMarketModules([]);
    setHistory([]);
    setInstallPreview(null);
    setSelectedModuleId(null);
    void refresh();
  }, [projectId, refresh]);

  const moduleFamilyStates = useMemo<ModuleFamilyState[]>(() => MODULE_FAMILIES.map(definition => {
    const modules = getModuleFamilyModules(installedModules, definition);
    return {
      definition,
      modules,
      standardEnabled: isModuleFamilyStandardEnabled(definition, modules),
      anyFeatureEnabled: isAnyModuleFamilyFeatureEnabled(modules),
      searchText: getModuleFamilySearchText(definition, modules),
      categories: new Set(modules.map(module => module.manifest.category))
    };
  }), [installedModules]);
  const moduleFamilyStateByRootId = useMemo(
    () => new Map(moduleFamilyStates.map(state => [state.definition.rootModuleId, state])),
    [moduleFamilyStates]
  );
  const visibleInstalledModules = useMemo(
    () => installedModules.filter(module => !isModuleHiddenByFamily(module.manifest.id)),
    [installedModules]
  );

  const filteredInstalledModules = useMemo(() => {
    const search = searchText.trim().toLowerCase();
    return visibleInstalledModules.filter(module => {
      const manifest = module.manifest;
      const familyState = moduleFamilyStateByRootId.get(manifest.id);
      const text = familyState
        ? familyState.searchText
        : [manifest.id, manifest.name, manifest.description, ...(manifest.tags || [])].join(' ').toLowerCase();
      const matchesSearch = !search || text.includes(search);
      const matchesCategory = categoryFilter === '全部'
        || manifest.category === categoryFilter
        || Boolean(familyState?.categories.has(categoryFilter));
      return matchesSearch && matchesCategory;
    });
  }, [visibleInstalledModules, moduleFamilyStateByRootId, searchText, categoryFilter]);

  const filteredMarketModules = useMemo(() => {
    const search = searchText.trim().toLowerCase();
    return marketModules.filter(module => {
      const text = [module.id, module.name, module.description, ...(module.tags || [])].join(' ').toLowerCase();
      const matchesSearch = !search || text.includes(search);
      const matchesCategory = categoryFilter === '全部' || module.category === categoryFilter;
      return matchesSearch && matchesCategory;
    });
  }, [marketModules, searchText, categoryFilter]);

  const openModuleDetail = useCallback((moduleId: string) => {
    setSelectedModuleId(moduleId);
    openModuleDetailView(moduleId);
  }, []);

  const resolvePackageInputPath = async (rawValue: string): Promise<string | null> => {
    const pathValue = rawValue.trim();
    if (!pathValue) {
      setStatusText('请先填写或拖入 .lbmod 模块包路径。');
      return null;
    }
    if (isAllowedWorkspacePath(pathValue, '.lingbuilder/module-packages')) return pathValue;
    if (isLocalModulePackagePath(pathValue)) {
      const importApi = window.lingBuilder?.modules?.importPackage;
      if (!importApi) {
        setStatusText('网页版只能预览 .lingbuilder/module-packages 下的工作区相对路径；桌面版可直接填写本机绝对路径（自动复制到工作区）。');
        return null;
      }
      setStatusText('检测到本机绝对路径，正在把模块包安全复制到当前工作区…');
      const imported = await importApi(pathValue);
      if (!imported.ok || !imported.relativePath) {
        setStatusText(`模块包导入失败：${imported.error || '未返回工作区路径'}`);
        return null;
      }
      setPackagePath(imported.relativePath);
      return imported.relativePath;
    }
    setStatusText('模块包路径必须是 .lingbuilder/module-packages 下的工作区相对路径，或本机 .lbmod 绝对路径。');
    return null;
  };

  const previewPackage = async (pathValue: string) => {
    const resolvedPath = await resolvePackageInputPath(pathValue);
    if (!resolvedPath) return;
    setIsLoading(true);
    try {
      setStatusText('正在读取模块包……');
      setStatusText('正在检查模块清单……\n正在检查压缩包路径……\n正在检查平台依赖……');
      const response = await fetch('/api/modules/package/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, packagePath: resolvedPath })
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || '模块包预览失败');
      setInstallPreview(result.preview);
      setStatusText(result.preview.canInstall ? '模块包预览通过，等待确认安装。' : '模块包预览未通过，请查看诊断。');
      onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块包】已完成安装预览：${resolvedPath}`);
    } catch (error) {
      setStatusText(`模块包预览失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const installPreviewPackage = async () => {
    if (!installPreview) return;
    setIsLoading(true);
    setStatusText('正在复制模块文件……\n正在写入模块清单……\n正在刷新模块索引……');
    try {
      const requestInstall = async () => {
        const response = await fetch('/api/modules/package/install', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            previewId: installPreview.previewId,
            projectId,
            enableForProject: enableAfterInstall
          })
        });
        return await response.json();
      };
      const previewModuleId = installPreview.manifest?.id || '';
      if (isProOnlyModuleManifest(installPreview.manifest) && !await ensureProOnlyModuleAccess(previewModuleId, installPreview.manifest?.name || moduleDisplayName(previewModuleId), '安装')) return;
      // 402 不等于「没买」：云端已授权（Pro/已购）但本机还没缓存 Permit 时同样会走到这里
      // （换机、重装、登录后首次安装）。统一由服务层走共享恢复流换发并重试一次原安装请求。
      const result = await installModuleWithPaidAccessRetry({
        moduleId: previewModuleId,
        moduleName: installPreview.manifest?.name || moduleDisplayName(previewModuleId),
        install: requestInstall,
        recoverAccess: (moduleId, moduleName) => requestPaidModuleAccess(moduleId, moduleName, '安装'),
        onBlocked: response => setStatusText(`模块安装被授权门禁拦下：${response.error || '本机缺少该模块的授权'}；正在自动换发授权…`),
        onRecovered: () => setStatusText('模块授权已就绪，正在重新安装……')
      });
      if (!result.ok) throw new Error(result.error || '模块安装失败');
      setInstallPreview(null);
      setPackagePath('');
      const compatibilityMessage = Array.isArray(result.messages) ? result.messages.join('；') : '';
      setStatusText(`模块 ${result.result.moduleName} 已安装。${compatibilityMessage ? ` ${compatibilityMessage}` : ''}`);
      onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块】已安装 ${result.result.moduleName}。`);
      if (compatibilityMessage) onAddLog(`> [${new Date().toLocaleTimeString()}] 【构建配置】${compatibilityMessage}`);
      dispatchModulesChanged(projectId, result.result.moduleId, 'project');
      await refresh();
    } catch (error) {
      setStatusText(`模块安装失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const isPaidModule = (moduleId: string) =>
    moduleId === 'lingbuilder.new_emoji.ui' || commerceProducts.some(product => product.moduleId === moduleId);

  /** 模块显示名：优先云端商品名，其次已安装清单里的中文名。 */
  const moduleDisplayName = (moduleId: string) =>
    commerceProducts.find(product => product.moduleId === moduleId)?.name
    || installedModules.find(item => item.manifest.id === moduleId)?.manifest.name
    || moduleId;

  /** 收费模块授权门禁的唯一实现：未登录弹登录框（成功即继续），无权益给购买引导；返回 false 表示中止本次操作。
   *  登录+换发授权走共享恢复流 recoverPaidModuleAccess（F5 构建链路同源），这里只保留购买引导。
   *  actionLabel 只影响文案：同一套门禁服务「启用」「下载」「安装」三个入口。
   *  背景：云端「账号已授权」（Pro/已购）只代表云端有权益，本机还要有 Permit 才放行安装；
   *  换机、重装、登录后首次安装都会出现「云端已授权、本机无 Permit」，必须在这里现场换发。 */
  const requestPaidModuleAccess = async (moduleId: string, moduleName: string, actionLabel = '启用'): Promise<boolean> => {
    if (!window.lingBuilder?.cloudAccount?.authorizeModule) {
      setStatusText('收费模块必须在 LingBuilder 桌面端登录后使用。');
      return false;
    }
    const outcome = await recoverPaidModuleAccess(moduleId, { moduleName });
    if (outcome.cancelled) {
      setStatusText(`已取消登录，未完成${actionLabel}「${moduleName}」。登录后可再次点击${actionLabel}。`);
      return false;
    }
    if (outcome.recovered) {
      setStatusText(`「${moduleName}」模块授权已就绪。`);
      return true;
    }
    const reason = outcome.message || '当前账号没有该模块的有效权益。';
    const offer = commerceProducts.find(product => product.moduleId === moduleId)?.offers?.[0];
    if (offer) {
      const purchaseConfirmed = await requestWorkbenchConfirm({
        title: '需要模块授权',
        description: `${reason}\n\n是否立即创建微信支付订单（${offer.name || '标准授权'} ¥${(Number(offer.priceMinor) / 100).toFixed(2)}）？付款完成后回到本页重新点击${actionLabel}。`,
        confirmLabel: '去购买',
        cancelLabel: '稍后再说'
      });
      if (purchaseConfirmed) await purchaseModule(moduleId, 'wechat');
    } else {
      await requestWorkbenchAlert({
        title: '需要模块授权',
        description: `${reason}\n\n该模块暂未配置在线购买渠道，请在“本地模块”列表该模块条目下查看授权说明，或联系模块作者获取权益。`
      });
    }
    return false;
  };

  /** 整模块 Pro 会员专享门禁：仅生效中的 Pro 会员可启用/安装（未登录弹登录框，已登录非 Pro 弹出开通指引）。 */
  const ensureProOnlyModuleAccess = async (moduleId: string, moduleName: string, actionLabel = '启用'): Promise<boolean> => {
    const cloudAccount = window.lingBuilder?.cloudAccount;
    if (!cloudAccount?.session) {
      await requestWorkbenchAlert({
        title: '需要 Pro 会员授权',
        description: formatProModuleRequiredError(moduleName || moduleId, actionLabel)
      });
      return false;
    }
    let session = await cloudAccount.session().catch(() => null);
    if (!session?.authenticated) {
      const login = await requestCloudAccountLogin({
        description: `「${moduleName || moduleId}」是 Pro 会员专享模块，请先登录 LingBuilder 账号以校验 Pro 会员状态。`
      });
      if (!login.authenticated) {
        setStatusText(`已取消登录，未完成${actionLabel}「${moduleName || moduleId}」。`);
        return false;
      }
      session = await cloudAccount.session().catch(() => null);
    }
    if (session?.authenticated && session.pro) return true;
    const message = formatProModuleRequiredError(moduleName || moduleId, actionLabel);
    setStatusText(message);
    await requestWorkbenchAlert({
      title: '需要 Pro 会员授权',
      description: message
    });
    return false;
  };

  /** 本地模块列表的启用门禁。 */
  const ensurePaidModuleAccess = async (module: InstalledModule): Promise<boolean> =>
    await requestPaidModuleAccess(module.manifest.id, module.manifest.name);

  const toggleProjectModule = async (module: InstalledModule) => {
    const enabled = Boolean(module.isEnabledForProject);
    const endpoint = enabled ? '/api/modules/project/disable' : '/api/modules/project/enable';
    setIsLoading(true);
    try {
      if (!enabled && isProOnlyModuleManifest(module.manifest) && !await ensureProOnlyModuleAccess(module.manifest.id, module.manifest.name, '启用')) return;
      if (!enabled && isPaidModule(module.manifest.id) && !await ensurePaidModuleAccess(module)) return;
      const planResponse = await fetch('/api/modules/project/change-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, moduleId: module.manifest.id, action: enabled ? 'disable' : 'enable' })
      });
      const planResult = await planResponse.json();
      if (!planResult.ok) throw new Error(planResult.error || '模块依赖计划生成失败');
      const dependencyModuleIds: string[] = planResult.plan?.dependencyModuleIds || [];
      const dependentModuleIds: string[] = planResult.plan?.dependentModuleIds || [];
      if (!enabled && dependencyModuleIds.length > 0 && !await requestWorkbenchConfirm({
        title: '将启用依赖模块',
        description: `启用“${module.manifest.name}”还会原子启用以下依赖：\n${dependencyModuleIds.join('\n')}\n\n是否继续？`,
        confirmLabel: '继续',
        cancelLabel: '取消'
      })) return;
      const cascade = enabled && dependentModuleIds.length > 0;
      if (cascade && !await requestWorkbenchConfirm({
        title: '级联禁用确认',
        description: `以下模块依赖“${module.manifest.name}”，必须一并禁用：\n${dependentModuleIds.join('\n')}\n\n是否级联禁用？`,
        confirmLabel: '级联禁用',
        cancelLabel: '取消'
      })) return;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, moduleId: module.manifest.id, cascade })
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || '项目模块状态更新失败');
      onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块】${enabled ? '禁用' : '启用'} ${module.manifest.name}。`);
      if (!enabled && dependencyModuleIds.length > 0) {
        onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块依赖】已自动启用 ${dependencyModuleIds.join('、')}。`);
      }
      if (cascade) {
        onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块依赖】已级联禁用 ${dependentModuleIds.join('、')}。`);
      }
      const compatibilityMessage = Array.isArray(result.messages) ? result.messages.join('；') : '';
      if (compatibilityMessage) {
        setStatusText(compatibilityMessage);
        onAddLog(`> [${new Date().toLocaleTimeString()}] 【构建配置】${compatibilityMessage}`);
      }
      dispatchModulesChanged(projectId, module.manifest.id, 'project');
      await refresh();
    } catch (error) {
      setStatusText(`项目模块状态更新失败：${formatModuleOperationError(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const toggleModuleFamily = async (familyState: ModuleFamilyState) => {
    const { definition, modules, standardEnabled } = familyState;
    const coreModule = modules.find(module => module.manifest.id === definition.rootModuleId);
    if (!coreModule) {
      setStatusText(`${definition.displayName} 核心模块未安装，无法更新功能状态。`);
      return;
    }
    if (standardEnabled) {
      await toggleProjectModule(coreModule);
      return;
    }

    const standardModuleIds = getModuleFamilyStandardModuleIds(definition);
    setIsLoading(true);
    try {
      const planResponse = await fetch('/api/modules/project/change-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, moduleIds: standardModuleIds, action: 'enable' })
      });
      const planResult = await planResponse.json();
      if (!planResult.ok) throw new Error(planResult.error || `${definition.displayName} 标准功能启用计划生成失败`);
      const response = await fetch('/api/modules/project/enable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, moduleIds: standardModuleIds })
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || `${definition.displayName} 标准功能启用失败`);
      const addedModuleIds: string[] = result.plan?.addedModuleIds || [];
      setStatusText(`${definition.displayName} 标准功能已启用；高级功能可在详情页的“接口”分区按需开启。`);
      onAddLog(`> [${new Date().toLocaleTimeString()}] 【${definition.displayName}】已原子启用标准功能：${addedModuleIds.join('、') || '无需新增引用'}。`);
      const compatibilityMessage = Array.isArray(result.messages) ? result.messages.join('；') : '';
      if (compatibilityMessage) onAddLog(`> [${new Date().toLocaleTimeString()}] 【构建配置】${compatibilityMessage}`);
      dispatchModulesChanged(projectId, definition.rootModuleId, 'project');
      await refresh();
    } catch (error) {
      setStatusText(`${definition.displayName} 标准功能更新失败：${formatModuleOperationError(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const purchaseModule = async (moduleId: string, provider: 'wechat'|'alipay') => {
    const product = commerceProducts.find(item => item.moduleId === moduleId);
    const offer = product?.offers?.[0];
    if (!offer) { setStatusText('当前模块尚未配置可购买报价。'); return; }
    const cloudModules = window.lingBuilder?.cloudAccount;
    if (!cloudModules?.createModuleOrder) { setStatusText('请在 LingBuilder 桌面端登录后购买模块。'); return; }
    setIsLoading(true);
    try {
      const result = await cloudModules.createModuleOrder({ offerId: offer.id, provider, idempotencyKey: crypto.randomUUID() });
      if (!result?.order?.paymentUrl) throw new Error('支付渠道未返回付款地址。');
      const dataUrl = await QRCode.toDataURL(result.order.paymentUrl, { width: 320, margin: 2, errorCorrectionLevel: 'M' });
      setPaymentQr({ provider, url: result.order.paymentUrl, dataUrl, expiresAt: result.order.expiresAt });
      setStatusText(`已创建${provider === 'wechat' ? '微信支付' : '支付宝'}订单，请扫码付款后刷新模块状态。`);
    } catch (error) { setStatusText(`创建模块订单失败：${error instanceof Error ? error.message : String(error)}`); }
    finally { setIsLoading(false); }
  };

  const downloadModule = async (moduleId: string) => {
    const cloudModules = window.lingBuilder?.cloudAccount;
    if (!cloudModules?.downloadModule) { setStatusText('请在 LingBuilder 桌面端登录后下载收费模块。'); return; }
    setIsLoading(true);
    try {
      // 云端「已授权」（Pro/已购）只代表云端有权益：下载后安装仍要求本机有 Permit，
      // 所以下载前先在共享恢复流里换发一次，避免下载完才在安装步骤被 402 拦下。
      if (isPaidModule(moduleId) && !await requestPaidModuleAccess(moduleId, moduleDisplayName(moduleId), '下载')) return;
      const result = await cloudModules.downloadModule({ moduleId, arch: 'any' });
      if (!result?.ok || !result.relativePath) throw new Error('云端未返回有效模块包路径。');
      setPackagePath(result.relativePath);
      setStatusText(`模块 ${moduleId}@${result.artifact.version} 已完成权益校验、签名校验和下载，正在生成安装预览。`);
      await previewPackage(result.relativePath);
    } catch (error) {
      setStatusText(`收费模块下载失败：${formatModuleOperationError(error)}`);
    } finally { setIsLoading(false); }
  };

  const uninstallModule = async (module: InstalledModule) => {
    if (module.isBuiltin) {
      setStatusText('内置模块不能卸载。');
      return;
    }
    setIsLoading(true);
    try {
      const response = await fetch('/api/modules/uninstall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, moduleId: module.manifest.id })
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || '模块卸载失败');
      onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块】已卸载 ${module.manifest.name}。`);
      dispatchModulesChanged(projectId, module.manifest.id, 'workspace');
      await refresh();
    } catch (error) {
      setStatusText(`模块卸载失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  /** 清单损坏/校验未通过时的一键自愈：用安装包随包副本整体重建该模块目录。 */
  const repairBundledModule = async (module: InstalledModule) => {
    setIsLoading(true);
    try {
      const response = await fetch('/api/modules/repair-bundled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduleId: module.manifest.id })
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || '修复重装失败');
      onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块】已用随包副本修复重装 ${result.moduleName || module.manifest.name}@${result.version || ''}。`);
      setStatusText(`已用随包副本修复重装「${result.moduleName || module.manifest.name}」；模块索引已刷新。`);
      dispatchModulesChanged(projectId, module.manifest.id, 'workspace');
      await refresh();
    } catch (error) {
      setStatusText(`修复重装失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const linkDevSource = async () => {
    const sourcePath = devSourcePath.trim();
    if (!isAllowedWorkspacePath(sourcePath)) {
      setStatusText('开发源目录必须是工作区内相对路径，例如 .lingbuilder/module-build/my.module。');
      return;
    }
    setIsLoading(true);
    try {
      const response = await fetch('/api/modules/developer/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourcePath })
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || '模块开发源链接失败');
      onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块】已链接开发源 ${result.link.moduleId} → ${result.link.sourcePath}。`);
      setStatusText(`已链接开发源 ${result.link.moduleId}。源目录改动后补全、诊断与 F5 构建即时生效，无需重新打包安装。`);
      setDevSourcePath('');
      dispatchModulesChanged(projectId, result.link.moduleId, 'workspace');
      await refresh();
    } catch (error) {
      setStatusText(`开发源链接失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const unlinkDevSource = async (module: InstalledModule) => {
    setIsLoading(true);
    try {
      const response = await fetch('/api/modules/developer/unlink', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduleId: module.manifest.id })
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || '取消开发源链接失败');
      onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块】已取消开发源链接 ${module.manifest.id}（源目录文件未改动）。`);
      setStatusText(`已取消 ${module.manifest.id} 的开发源链接。`);
      dispatchModulesChanged(projectId, module.manifest.id, 'workspace');
      await refresh();
    } catch (error) {
      setStatusText(`取消开发源链接失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const exportModulePackage = async () => {
    if (!exportModuleDir.trim() || !exportTargetPath.trim()) {
      setStatusText('请填写模块目录和 .lbmod 导出路径。');
      return;
    }
    if (!isAllowedWorkspacePath(exportModuleDir, '.lingbuilder/module-build') || !isAllowedWorkspacePath(exportTargetPath, '.lingbuilder/module-packages')) {
      setStatusText('模块目录和导出文件必须分别位于 .lingbuilder/module-build 与 .lingbuilder/module-packages。');
      return;
    }
    setIsLoading(true);
    try {
      const response = await fetch('/api/modules/package/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, moduleDir: exportModuleDir.trim(), targetPath: exportTargetPath.trim() })
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || '模块包导出失败');
      setStatusText('模块包已导出。');
      onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块包】已导出 ${exportTargetPath.trim()}。`);
      await refresh();
    } catch (error) {
      setStatusText(`模块包导出失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const createDeveloperTemplate = async () => {
    if (!developerOutDir.trim()) {
      setStatusText('请填写模块模板输出目录。');
      return;
    }
    if (!isAllowedWorkspacePath(developerOutDir, '.lingbuilder/module-build')) {
      setStatusText('模块模板必须输出到 .lingbuilder/module-build 下的工作区相对路径。');
      return;
    }
    setIsLoading(true);
    try {
      const response = await fetch('/api/modules/developer/template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, template: developerTemplate, outDir: developerOutDir.trim() })
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || '模块模板创建失败');
      setStatusText(`已创建模块模板：${result.manifest.name}`);
      onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块开发】已创建模板 ${result.manifest.id}。`);
    } catch (error) {
      setStatusText(`模块模板创建失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const validateDeveloperModule = async () => {
    if (!developerValidatePath.trim()) {
      const message = '请填写要校验的模块目录或 manifest 路径。';
      setStatusText(message);
      setValidateResult({ ok: false, message });
      return;
    }
    if (!isAllowedWorkspacePath(developerValidatePath, '.lingbuilder/module-build')) {
      const message = '只能校验 .lingbuilder/module-build 下的模块目录。';
      setStatusText(message);
      setValidateResult({ ok: false, message });
      return;
    }
    setIsLoading(true);
    try {
      const response = await fetch('/api/modules/developer/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, modulePath: developerValidatePath.trim() })
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || '模块校验失败');
      const diagnostics = result.result?.diagnostics || [];
      const ok = diagnostics.length === 0;
      const message = ok
        ? '模块校验通过：manifest v2、命令绑定、文档与平台 target 均符合规范，可以导出 .lbmod。'
        : diagnostics.join('\n');
      setValidateResult({ ok, message });
      setStatusText(ok ? '模块校验通过。' : `模块校验未通过：${diagnostics.join('；')}`);
    } catch (error) {
      const message = `模块校验失败：${error instanceof Error ? error.message : String(error)}`;
      setStatusText(message);
      setValidateResult({ ok: false, message });
    } finally {
      setIsLoading(false);
    }
  };

  const migrateDeveloperCpp = async () => {
    if (!developerMigrateConfig.trim() || !developerMigrateOut.trim()) {
      setStatusText('请填写 C++ 迁移配置和输出目录。');
      return;
    }
    if (!isAllowedWorkspacePath(developerMigrateConfig) || !isAllowedWorkspacePath(developerMigrateOut, '.lingbuilder/module-build')) {
      setStatusText('迁移配置必须是工作区相对路径，输出目录必须位于 .lingbuilder/module-build。');
      return;
    }
    setIsLoading(true);
    try {
      const response = await fetch('/api/modules/developer/migrate-cpp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, configPath: developerMigrateConfig.trim(), outDir: developerMigrateOut.trim() })
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || 'C++ 模块迁移失败');
      setStatusText(`已生成 C++ 迁移模块：${result.manifest.name}`);
      onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块开发】已迁移 C++ 模块 ${result.manifest.id}。`);
    } catch (error) {
      setStatusText(`C++ 模块迁移失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const createDeveloperMarketIndex = async () => {
    const packagePaths = developerMarketPackages.split(/\r?\n/u).map(item => item.trim()).filter(Boolean);
    if (packagePaths.length === 0 || !developerMarketOut.trim()) {
      setStatusText('请填写 .lbmod 路径列表和市场索引输出路径。');
      return;
    }
    if (packagePaths.some(item => !isAllowedWorkspacePath(item, '.lingbuilder/module-packages'))
      || !isAllowedWorkspacePath(developerMarketOut, '.lingbuilder')
      || normalizeWorkspacePath(developerMarketOut).split('/').length !== 2
      || !developerMarketOut.trim().toLowerCase().endsWith('.json')) {
      setStatusText('市场包必须位于 .lingbuilder/module-packages，索引必须是 .lingbuilder 下的 JSON 文件。');
      return;
    }
    setIsLoading(true);
    try {
      const response = await fetch('/api/modules/developer/market-index', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, packagePaths, outPath: developerMarketOut.trim() })
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || '模块市场索引生成失败');
      setStatusText('模块市场索引已生成。');
    } catch (error) {
      setStatusText(`模块市场索引生成失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const openDeveloperManual = async () => {
    try {
      const docsApi = window.lingBuilder?.docs;
      if (docsApi?.openModuleManual) {
        const result = await docsApi.openModuleManual();
        if (result) throw new Error(result);
        setStatusText('已打开模块开发手册。');
        onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块开发】已打开模块开发手册。`);
        return;
      }
      setStatusText('请在 LingBuilder 桌面版中打开模块开发手册。');
    } catch (error) {
      setStatusText(`打开模块开发手册失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  useEffect(() => () => {
    if (aiGuideCopyTimerRef.current !== null) window.clearTimeout(aiGuideCopyTimerRef.current);
    if (aiImportCopyTimerRef.current !== null) window.clearTimeout(aiImportCopyTimerRef.current);
  }, []);

  const copyAiModuleGuide = async () => {
    const docsApi = window.lingBuilder?.docs;
    if (!docsApi?.readAiModuleGuide) {
      setAiGuideCopyState('failed');
      setStatusText('网页版暂不支持一键复制，请安装 LingBuilder 桌面版或直接打开规范文档手动复制。');
      return;
    }
    setAiGuideCopyState('copying');
    try {
      const guideText = await docsApi.readAiModuleGuide();
      if (!guideText) throw new Error('未读取到 AI 模块开发规范内容。');
      await copyTextWithFallback(guideText);
      setAiGuideCopyState('copied');
      setStatusText('已复制 AI 模块开发规范；粘贴给任意 AI，并用中文描述你想要的模块即可。');
      onAddLogRef.current(`> [${new Date().toLocaleTimeString()}] 【模块开发】已复制 AI 模块开发规范到剪贴板。`);
      if (aiGuideCopyTimerRef.current !== null) window.clearTimeout(aiGuideCopyTimerRef.current);
      aiGuideCopyTimerRef.current = window.setTimeout(() => setAiGuideCopyState('idle'), 2500);
    } catch (error) {
      setAiGuideCopyState('failed');
      setStatusText(`复制 AI 模块开发规范失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const copyAiImportResult = async () => {
    const result = aiImportResult;
    if (!result) return;
    setAiImportCopyState('copying');
    try {
      await copyTextWithFallback(formatAiModuleImportResultForClipboard(result));
      setAiImportCopyState('copied');
      setStatusText('已复制 AI 模块错误详情，可直接粘贴给 AI。');
      if (aiImportCopyTimerRef.current !== null) window.clearTimeout(aiImportCopyTimerRef.current);
      aiImportCopyTimerRef.current = window.setTimeout(() => setAiImportCopyState('idle'), 2500);
    } catch {
      setAiImportCopyState('failed');
      setStatusText('复制 AI 模块错误详情失败，请选中错误文本后手动复制。');
    }
  };

  const copyAiImportDiagnostics = async () => {
    if (parsedAiFiles.diagnostics.length === 0) return;
    setAiImportCopyState('copying');
    try {
      await copyTextWithFallback(formatAiModuleImportResultForClipboard({
        ok: false,
        message: 'AI 模块解析诊断：',
        diagnostics: parsedAiFiles.diagnostics
      }));
      setAiImportCopyState('copied');
      setStatusText('已复制 AI 模块解析诊断，可直接粘贴给 AI。');
      if (aiImportCopyTimerRef.current !== null) window.clearTimeout(aiImportCopyTimerRef.current);
      aiImportCopyTimerRef.current = window.setTimeout(() => setAiImportCopyState('idle'), 2500);
    } catch {
      setAiImportCopyState('failed');
      setStatusText('复制 AI 模块解析诊断失败，请选中错误文本后手动复制。');
    }
  };

  const openAiModuleGuide = async () => {
    try {
      const docsApi = window.lingBuilder?.docs;
      if (docsApi?.openAiModuleGuide) {
        const result = await docsApi.openAiModuleGuide();
        if (result) throw new Error(result);
        setStatusText('已打开 AI 模块开发规范文档。');
        onAddLog(`> [${new Date().toLocaleTimeString()}] 【模块开发】已打开 AI 模块开发规范文档。`);
        return;
      }
      setStatusText('请在 LingBuilder 桌面版中打开 AI 模块开发规范文档。');
    } catch (error) {
      setStatusText(`打开 AI 模块开发规范失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const parsedAiFiles = useMemo(
    () => parseAiModuleOutputText(aiModulePasteText),
    [aiModulePasteText]
  );
  const canImportAiFiles = parsedAiFiles.files.length > 0
    && parsedAiFiles.files.some(file => file.path === AI_MODULE_MANIFEST_FILE)
    && parsedAiFiles.diagnostics.length === 0;

  // 手动粘贴导入是「AI 生成模块」的入口：解析「### 文件：」契约 → 写入 module-build → 校验。
  // 生成由外部 AI 经 AI Bridge MCP 的模块封装链（module.scaffold/writeFiles/validate）完成，
  // 本组件不自带模型通道，导出 .lbmod 与安装仍由本面板承担。
  const applyAiModuleImportOutcome = (imported: AiModuleImportOutcome): string[] => {
    const moduleDir: string = imported.outDir;
    const diagnostics: string[] = imported.diagnostics;
    const importSucceeded = diagnostics.length === 0;
    setAiImportResult({
      ok: importSucceeded,
      moduleDir,
      diagnostics,
      message: `${importSucceeded ? '已导入' : 'AI 模块导入未通过'} ${imported.moduleName}（${imported.moduleId}）到 ${moduleDir}，共 ${imported.fileCount} 个文件。${importSucceeded ? '导入后校验通过。' : '导入后校验未通过，请查看诊断。'}${imported.overwrittenExisting ? '目标目录原本已存在，本次覆盖了同名文件；旧目录中多余的文件未删除。' : ''}`
    });
    if (importSucceeded) {
      setDeveloperValidatePath(moduleDir);
      setExportModuleDir(moduleDir);
      setStatusText(`${imported.overwrittenExisting ? 'AI 模块已导入并覆盖同名文件' : 'AI 模块已导入'}到 ${moduleDir}；“模块包制作”和“校验模块”路径已自动填好。`);
      onAddLogRef.current(`> [${new Date().toLocaleTimeString()}] 【模块开发】已从 AI 输出导入 ${imported.moduleId} 到 ${moduleDir}（${imported.fileCount} 个文件）。`);
    } else {
      setStatusText(`AI 模块导入未通过：${diagnostics.join('；')}`);
    }
    return diagnostics;
  };

  const importAiFilesFromPaste = async () => {
    if (!canImportAiFiles) {
      setAiImportResult({
        ok: false,
        diagnostics: parsedAiFiles.diagnostics.length ? parsedAiFiles.diagnostics : ['未识别到可导入的模块文件。'],
        message: '解析未通过，请确认粘贴了 AI 回复的完整内容。'
      });
      return;
    }
    setIsLoading(true);
    setAiImportCopyState('idle');
    try {
      const outcome = await importAiModuleFilesToWorkspace(parsedAiFiles.files);
      if (!outcome.ok) throw new Error(outcome.error);
      applyAiModuleImportOutcome(outcome.imported);
    } catch (error) {
      const message = `AI 模块导入失败：${error instanceof Error ? error.message : String(error)}`;
      setAiImportResult({ ok: false, diagnostics: [], message });
      setStatusText(message);
    } finally {
      setIsLoading(false);
    }
  };

  const onDropPackage = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const file = event.dataTransfer.files?.[0];
    const nextPath = file ? window.lingBuilder?.modules?.getDroppedFilePath(file) : '';
    if (nextPath) {
      const resolvedPath = await resolvePackageInputPath(nextPath);
      if (!resolvedPath) return;
      setPackagePath(resolvedPath);
      await previewPackage(resolvedPath);
    }
  };

  const selectPackage = async () => {
    const result = await window.lingBuilder?.modules?.selectPackage();
    if (result?.ok && result.relativePath) { setPackagePath(result.relativePath); await previewPackage(result.relativePath); }
    else if (result && !result.canceled) setStatusText(`模块包导入失败：${result.error || '未知错误'}`);
  };

  useEffect(() => {
    const unsubscribe = window.lingBuilder?.modules?.onInstallRequest(request => {
      if (request.packagePath) { setSubView('packageInstall'); setPackagePath(request.packagePath); void previewPackage(request.packagePath); }
      else if (request.error) { setStatusText(request.error); if (request.error.includes('工作区')) setShowWorkspaceChoice(true); }
    });
    return unsubscribe;
  }, [projectId]);

  // 模块详情页（主区页签）发来的动作请求：启停/卸载/修复/购买等流程单一出口仍在本组件。
  const detailActionsRef = useRef({
    installedModules,
    moduleFamilyStateByRootId,
    toggleProjectModule,
    toggleModuleFamily,
    uninstallModule,
    unlinkDevSource,
    repairBundledModule,
    downloadModule,
    purchaseModule
  });
  detailActionsRef.current = {
    installedModules,
    moduleFamilyStateByRootId,
    toggleProjectModule,
    toggleModuleFamily,
    uninstallModule,
    unlinkDevSource,
    repairBundledModule,
    downloadModule,
    purchaseModule
  };

  useEffect(() => {
    const handler = (event: Event) => {
      const request = (event as CustomEvent<ModuleDetailActionRequest>).detail;
      if (!request?.moduleId) return;
      const actions = detailActionsRef.current;
      const run = (module: InstalledModule) => {
        switch (request.type) {
          case 'toggle': {
            const familyState = actions.moduleFamilyStateByRootId.get(module.manifest.id);
            if (familyState) void actions.toggleModuleFamily(familyState);
            else void actions.toggleProjectModule(module);
            break;
          }
          case 'uninstall': void actions.uninstallModule(module); break;
          case 'unlink': void actions.unlinkDevSource(module); break;
          case 'repair': void actions.repairBundledModule(module); break;
          case 'download': void actions.downloadModule(module.manifest.id); break;
          case 'purchase': void actions.purchaseModule(module.manifest.id, request.provider || 'wechat'); break;
        }
      };
      const target = actions.installedModules.find(item => item.manifest.id === request.moduleId);
      if (target) { run(target); return; }
      // 索引里暂时找不到（刚安装/刚刷新）：先刷新再执行一次。
      void refresh().then(modules => {
        const fresh = modules.find(item => item.manifest.id === request.moduleId);
        if (fresh) run(fresh);
        else setStatusText(`未找到模块 ${request.moduleId}，请刷新模块索引后重试。`);
      });
    };
    window.addEventListener(MODULE_DETAIL_ACTION_EVENT, handler);
    return () => window.removeEventListener(MODULE_DETAIL_ACTION_EVENT, handler);
  }, [refresh]);

  const isModuleEffectivelyEnabled = useCallback((module: InstalledModule) => {
    const familyState = moduleFamilyStateByRootId.get(module.manifest.id);
    return Boolean(familyState?.standardEnabled || module.isEnabledForProject || module.manifest.id === 'lingbuilder.win32.basic');
  }, [moduleFamilyStateByRootId]);

  const enabledInstalledModules = useMemo(
    () => filteredInstalledModules.filter(module => isModuleEffectivelyEnabled(module)),
    [filteredInstalledModules, isModuleEffectivelyEnabled]
  );
  const disabledInstalledModules = useMemo(
    () => filteredInstalledModules.filter(module => !isModuleEffectivelyEnabled(module)),
    [filteredInstalledModules, isModuleEffectivelyEnabled]
  );

  /** 常用模块 = 收藏 ID 顺序（新收藏在前）∩ 当前可见模块；随搜索/分类过滤一致收敛。 */
  const favoriteModules = useMemo(() => {
    if (favoriteIds.length === 0) return [];
    const filteredById = new Map(filteredInstalledModules.map(module => [module.manifest.id, module]));
    return favoriteIds
      .map(moduleId => filteredById.get(moduleId))
      .filter((module): module is InstalledModule => Boolean(module));
  }, [favoriteIds, filteredInstalledModules]);

  const toggleFavoriteModule = (module: InstalledModule) => {
    const favorite = toggleModuleFavoriteById(module.manifest.id);
    setStatusText(favorite
      ? `已把「${module.manifest.name}」加入常用模块，可在「常用模块」分组快速找到。`
      : `已把「${module.manifest.name}」从常用模块移除。`);
  };

  const subViewMeta: Record<ModuleSubViewId, { title: string; desc: string; icon: React.ReactNode }> = {
    aiGenerate: { title: 'AI 生成模块', desc: '复制规范给任意外部 AI（或让其经 AI Bridge MCP 直接生成），再把回复粘贴回本页导入校验。', icon: <Bot size={16} /> },
    packageInstall: { title: '安装 .lbmod', desc: '拖入 .lbmod 文件，或填写本机绝对路径 / 工作区相对路径预览安装（桌面版自动把外部包复制进工作区）。', icon: <FileArchive size={16} /> },
    packageExport: { title: '模块包制作', desc: '把校验通过的模块目录打包为可分发的 .lbmod。', icon: <Archive size={16} /> },
    developer: { title: '模块开发者中心', desc: '面向会 C++ 的模块作者：模板、校验、迁移和本地市场索引。', icon: <Upload size={16} /> },
    market: { title: '模块市场', desc: '从本地、官方或企业市场源读取模块索引；安装仍走同一套预览确认流程。', icon: <Store size={16} /> },
    history: { title: '操作历史', desc: '记录安装、卸载、启用、禁用和导出动作。', icon: <History size={16} /> }
  };

  const backToModuleList = useCallback(() => setSubView(null), []);

  const renderModuleRow = (module: InstalledModule) => {
    const familyState = moduleFamilyStateByRootId.get(module.manifest.id);
    return (
      <ModuleRow
        key={module.manifest.id}
        module={module}
        isDarkMode={isDarkMode}
        isSelected={selectedModuleId === module.manifest.id}
        statusLabel={familyState
          ? familyState.standardEnabled ? '标准功能已启用' : familyState.anyFeatureEnabled ? '部分功能已启用' : undefined
          : undefined}
        capabilityText={familyState
          ? `${countModuleCommands(familyState.modules)} 条命令 · ${familyState.definition.features.length} 个功能域`
          : undefined}
        descriptionOverride={familyState?.definition.managerDescription}
        toggleLabel={familyState && !familyState.standardEnabled && familyState.anyFeatureEnabled ? '补全启用' : undefined}
        onToggle={() => familyState ? toggleModuleFamily(familyState) : toggleProjectModule(module)}
        onUninstall={() => uninstallModule(module)}
        onUnlinkDevSource={() => unlinkDevSource(module)}
        isFavorite={favoriteIds.includes(module.manifest.id)}
        onToggleFavorite={() => toggleFavoriteModule(module)}
        onOpen={() => openModuleDetail(module.manifest.id)}
      />
    );
  };

  return (
    <div
      className={`h-full min-w-0 flex flex-col overflow-hidden ${isDarkMode ? 'bg-app-bg text-app-text' : 'bg-slate-50 text-slate-900'}`}
      onDragOver={event => event.preventDefault()}
      onDrop={event => { event.stopPropagation(); void onDropPackage(event); }}
    >
      <div className={`min-w-0 border-b px-3 py-3 ${isDarkMode ? 'border-app-border/70 bg-app-panel' : 'border-slate-200 bg-white'}`}>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Layers size={18} className="text-sky-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold">模块生态</div>
              <div className={`text-xs leading-4 line-clamp-3 break-words ${subtleClass}`}>{statusText}</div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              onClick={refresh}
              disabled={isLoading}
              className={`h-8 w-8 inline-flex items-center justify-center rounded border border-sky-500/40 text-sky-300 hover:bg-sky-500/10 hover:text-white ${actionButtonClass}`}
              title="刷新模块索引"
              aria-label="刷新模块索引"
            >
              <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsMenuOpen(open => !open)}
                disabled={subView !== null}
                className={`h-8 w-8 inline-flex items-center justify-center rounded border ${isDarkMode ? 'border-white/10 text-slate-300' : 'border-slate-300 text-slate-600'} hover:bg-white/10 hover:text-white disabled:opacity-40 ${actionButtonClass}`}
                title="更多模块工具"
                aria-label="更多模块工具"
                aria-expanded={isMenuOpen}
                aria-haspopup="menu"
              >
                <MoreHorizontal size={16} />
              </button>
              {isMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" role="presentation" onClick={() => setIsMenuOpen(false)} />
                  <div
                    role="menu"
                    aria-label="模块工具菜单"
                    className={`absolute right-0 top-9 z-50 w-56 overflow-hidden rounded-md border py-1 shadow-xl ${cardClass}`}
                  >
                    {(Object.keys(subViewMeta) as ModuleSubViewId[]).map(viewId => (
                      <button
                        key={viewId}
                        type="button"
                        role="menuitem"
                        onClick={() => { setIsMenuOpen(false); setSubView(viewId); }}
                        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors ${isDarkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}
                      >
                        <span className="shrink-0 text-sky-400">{subViewMeta[viewId].icon}</span>
                        <span className="min-w-0 flex-1 truncate">{subViewMeta[viewId].title}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="mt-3 grid min-w-0 grid-cols-1 gap-2">
          <label className={`flex min-h-8 items-center gap-2 rounded border px-2 text-xs ${inputClass}`}>
            <input type="checkbox" checked={showAdvancedApi} onChange={event => {
              const value = event.target.checked;
              setShowAdvancedApi(value);
              window.localStorage.setItem('lingbuilder.modules.showAdvancedApi', String(value));
              window.dispatchEvent(new CustomEvent('lingbuilder-module-api-visibility-changed', { detail: { showAdvancedApi: value } }));
            }} />
            显示底层高级 API（底层直调命令）
          </label>
          <div className="flex gap-2">
            <div className={`h-8 min-w-0 flex-1 px-2 flex items-center gap-2 rounded border ${inputClass}`}>
              <Search size={14} />
              <input
                value={searchText}
                onChange={event => setSearchText(event.target.value)}
                className="min-w-0 flex-1 bg-transparent outline-none text-xs"
                placeholder="搜索模块、说明、标签..."
              />
            </div>
            <select
              value={categoryFilter}
              onChange={event => setCategoryFilter(event.target.value)}
              className={`h-8 rounded border px-1.5 text-xs outline-none ${inputClass}`}
              aria-label="按分类筛选模块"
            >
              {['全部', '界面', '系统', '网络', '数据库', '图像', 'AI', '构建', '其他'].map(category => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="min-w-0 flex-1 overflow-auto p-3 space-y-3">
        {subView === null ? (
          <>
            <CollapsibleSection
              className={cardClass}
              icon={<LockKeyhole size={16} />}
              title="云端模块"
              desc={`${commerceProducts.length} 个账号授权的收费模块；购买、下载更新与限时免费都在这里。`}
              isOpen={isCloudExpanded}
              onToggle={() => setIsCloudExpanded(expanded => !expanded)}
              isDarkMode={isDarkMode}
            >
              {commerceProducts.length === 0 ? (
                <div className="p-3 text-xs text-slate-500">登录 LingBuilder 账号并刷新后，这里会显示可购买的收费模块。</div>
              ) : (
                <div className="border-b bg-sky-500/5 p-3 space-y-2" aria-label="账号收费模块">
                  {commerceProducts.map(product => {
                    const installed = installedModules.find(item => item.manifest.id === product.moduleId);
                    const offer = product.offers?.[0];
                    const marketEntry = marketModules.find(item => item.id === product.moduleId);
                    const installedVersion = installed?.manifest.version || '';
                    const latestVersion = typeof marketEntry?.version === 'string' ? marketEntry.version : '';
                    const hasUpdate = Boolean(installed && installedVersion && latestVersion && compareModuleVersion(latestVersion, installedVersion) > 0);
                    return <div key={product.moduleId} className={`rounded border p-2.5 text-xs ${borderSubtleClass}`}>
                      <div className="flex flex-wrap items-center gap-2"><strong>{product.name}</strong><span className="text-[10px] text-slate-400">{product.moduleId}</span>{product.access?.allowed && <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">账号已授权</span>}</div>
                      <div className="mt-1 text-[11px] leading-4 text-slate-400">{product.description}</div>
                      {installed && <div className="mt-1 text-[10px] text-slate-400">已安装 v{installedVersion}{hasUpdate ? `，最新版本 v${latestVersion}` : ''}</div>}
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {product.access?.allowed ? (installed && !hasUpdate
                          ? <button disabled={isLoading} onClick={() => downloadModule(product.moduleId)} className={`col-span-2 h-8 rounded border text-[11px] inline-flex items-center justify-center gap-1.5 ${isDarkMode ? 'border-slate-500/40 text-slate-300 hover:bg-slate-500/10' : 'border-slate-300 text-slate-700 hover:bg-slate-500/10'} ${actionButtonClass}`} title={`当前已是最新版本 v${installedVersion}；如需覆盖重装可重新下载`}><Download size={14}/>重新下载安装</button>
                          : <button disabled={isLoading} onClick={() => downloadModule(product.moduleId)} className={`col-span-2 h-8 rounded bg-sky-600 text-white inline-flex items-center justify-center gap-1.5 hover:bg-sky-500 ${actionButtonClass}`}><Download size={14}/>{installed && hasUpdate ? `下载更新 v${installedVersion} → v${latestVersion} 并预览安装` : '下载并预览安装'}</button>) : <>
                          <button disabled={!offer || isLoading} onClick={() => purchaseModule(product.moduleId, 'wechat')} className={`h-8 rounded border text-xs inline-flex items-center justify-center gap-1 ${isDarkMode ? 'border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10' : 'border-emerald-500/50 text-emerald-700 hover:bg-emerald-500/10'} ${actionButtonClass}`}>微信支付{offer ? ` ¥${(Number(offer.priceMinor) / 100).toFixed(2)}` : ''}</button>
                          <button disabled={!offer || isLoading} onClick={() => purchaseModule(product.moduleId, 'alipay')} className={`h-8 rounded border text-xs inline-flex items-center justify-center gap-1 ${isDarkMode ? 'border-sky-500/40 text-sky-300 hover:bg-sky-500/10' : 'border-sky-500/50 text-sky-700 hover:bg-sky-500/10'} ${actionButtonClass}`}>支付宝{offer ? ` ¥${(Number(offer.priceMinor) / 100).toFixed(2)}` : ''}</button>
                        </>}
                      </div>
                    </div>;
                  })}
                </div>
              )}
            </CollapsibleSection>

            <ModuleListSection
              title="常用模块"
              count={favoriteModules.length}
              desc="自己收藏的常用模块与自封装模块；点模块行的 ★ 收藏。"
              isOpen={!collapsedSections.favorites}
              onToggle={() => setCollapsedSections(previous => ({ ...previous, favorites: !previous.favorites }))}
              isDarkMode={isDarkMode}
            >
              <div className={`divide-y ${divideClass}`}>
                {favoriteModules.length === 0
                  ? <Empty text="还没有常用模块；点击模块行右侧的 ★，把常用或自己封装的模块置顶到这里。" />
                  : favoriteModules.map(renderModuleRow)}
              </div>
            </ModuleListSection>

            <ModuleListSection
              title="已启用"
              count={enabledInstalledModules.length}
              desc="已引用到当前项目的模块。"
              isOpen={!collapsedSections.enabled}
              onToggle={() => setCollapsedSections(previous => ({ ...previous, enabled: !previous.enabled }))}
              isDarkMode={isDarkMode}
            >
              <div className={`divide-y ${divideClass}`}>
                {enabledInstalledModules.length === 0
                  ? <Empty text="没有已启用的模块；在下方「已安装」里点击启用开关。" />
                  : enabledInstalledModules.map(renderModuleRow)}
              </div>
            </ModuleListSection>

            <ModuleListSection
              title="已安装"
              count={disabledInstalledModules.length}
              desc="未引用到当前项目；内部依赖和只读 SDK 已自动收起。点击模块行在主区打开详情页。"
              isOpen={!collapsedSections.installed}
              onToggle={() => setCollapsedSections(previous => ({ ...previous, installed: !previous.installed }))}
              isDarkMode={isDarkMode}
            >
              <div className={`divide-y ${divideClass}`}>
                {disabledInstalledModules.length === 0
                  ? <Empty text="没有匹配的本地模块。" />
                  : disabledInstalledModules.map(renderModuleRow)}
              </div>
            </ModuleListSection>
          </>
        ) : (
          <SubViewShell
            icon={subViewMeta[subView].icon}
            title={subViewMeta[subView].title}
            desc={subViewMeta[subView].desc}
            onBack={backToModuleList}
            isDarkMode={isDarkMode}
          >
            {subView === 'aiGenerate' && (
              <div className="p-3 grid gap-2.5">
                <div
                  role="group"
                  aria-label="AI 生成模块入口"
                  className={`rounded border p-2.5 ${isDarkMode ? 'border-sky-500/25 bg-sky-500/5' : 'border-sky-500/30 bg-sky-500/5'}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Bot size={14} className="shrink-0 text-sky-400" aria-hidden="true" />
                    <span className="text-xs font-semibold">复制规范给任意外部 AI</span>
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${isDarkMode ? 'bg-sky-500/15 text-sky-300' : 'bg-sky-500/10 text-sky-700'}`}>复制粘贴导入</span>
                  </div>
                  <p className={`mt-1 text-[10px] leading-4 ${subtleClass}`}>
                    复制规范粘贴给 ChatGPT、Claude、Codex 等任意 AI（或让已连接 AI Bridge 的 CLI 经 MCP 工具直接生成），再用中文描述需求，最后把 AI 回复粘贴回下方导入。
                  </p>
                  <div className="mt-2 grid grid-cols-1 gap-2">
                    <button
                      onClick={copyAiModuleGuide}
                      disabled={aiGuideCopyState === 'copying'}
                      className={`h-9 w-full px-3 rounded text-xs inline-flex items-center justify-center gap-2 ${
                        aiGuideCopyState === 'copied'
                          ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                          : 'bg-sky-600 text-white hover:bg-sky-500'
                      } ${actionButtonClass}`}
                    >
                      {aiGuideCopyState === 'copied' ? <Check size={14} /> : <Copy size={14} />}
                      {aiGuideCopyState === 'copying' ? '正在复制…' : aiGuideCopyState === 'copied' ? '已复制，粘贴给 AI 即可' : aiGuideCopyState === 'failed' ? '复制失败，可打开文档手动复制' : '复制 AI 开发规范'}
                    </button>
                    <button onClick={openAiModuleGuide} className={`h-9 w-full px-3 rounded border text-xs inline-flex items-center justify-center gap-2 ${isDarkMode ? 'border-sky-500/40 text-sky-300' : 'border-sky-500/50 text-sky-700'} hover:bg-sky-500/10 ${actionButtonClass}`}>
                      <BookOpen size={14} />
                      打开规范文档
                    </button>
                  </div>
                </div>
                <div className={`rounded border p-2.5 ${isDarkMode ? 'border-white/15' : 'border-slate-300'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Download size={14} className="shrink-0 text-sky-400" aria-hidden="true" />
                    <span className="text-xs font-semibold">导入 AI 生成的文件</span>
                    {aiModulePasteText.trim() && (
                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${canImportAiFiles
                        ? isDarkMode ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-500/10 text-emerald-700'
                        : isDarkMode ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-500/10 text-amber-700'}`}>
                        已识别 {parsedAiFiles.files.length} 个文件
                      </span>
                    )}
                  </div>
                  <Field id={`${fieldIdPrefix}-ai-paste`} label="粘贴 AI 回复内容" hint="把 AI 输出的完整回复粘到这里（包含“### 文件：相对路径”标题和代码块），导入后会自动校验。" isDarkMode={isDarkMode}>
                    <textarea
                      id={`${fieldIdPrefix}-ai-paste`}
                      value={aiModulePasteText}
                      onChange={event => { setAiModulePasteText(event.target.value); setAiImportResult(null); setAiImportCopyState('idle'); }}
                      className={`min-h-28 min-w-0 rounded border px-3 py-2 text-xs outline-none ${inputClass}`}
                      placeholder={`### 文件：lingbuilder.module.json\n\`\`\`json\n…\n\`\`\`\n\n### 文件：include/xxx_bridge.h\n\`\`\`cpp\n…\n\`\`\`}`}
                      aria-label="粘贴 AI 回复内容"
                    />
                  </Field>
                  {aiModulePasteText.trim() && parsedAiFiles.files.length > 0 && (
                    <div className={`mt-1 break-all text-[10px] leading-4 ${subtleClass}`}>
                      {parsedAiFiles.files.slice(0, 6).map(file => file.path).join('、')}
                      {parsedAiFiles.files.length > 6 ? ` 等 ${parsedAiFiles.files.length} 个文件` : ''}
                    </div>
                  )}
                  {aiModulePasteText.trim() && parsedAiFiles.diagnostics.length > 0 && (
                    <div className={`mt-1 text-[10px] leading-4 whitespace-pre-wrap ${isDarkMode ? 'text-amber-300' : 'text-amber-700'}`}>
                      <div>{parsedAiFiles.diagnostics.join('\n')}</div>
                      <button
                        type="button"
                        onClick={() => void copyAiImportDiagnostics()}
                        disabled={aiImportCopyState === 'copying'}
                        className={`mt-1 inline-flex h-7 items-center gap-1.5 rounded border px-2 text-[10px] ${
                          aiImportCopyState === 'copied'
                            ? 'border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/10'
                            : 'border-amber-400/50 text-amber-200 hover:bg-amber-500/10'
                        } ${actionButtonClass}`}
                        aria-label="复制 AI 模块解析诊断"
                      >
                        {aiImportCopyState === 'copied' ? <Check size={12} /> : <Copy size={12} />}
                        {aiImportCopyState === 'copying' ? '正在复制…' : aiImportCopyState === 'copied' ? '已复制解析诊断' : aiImportCopyState === 'failed' ? '复制失败，请手动复制' : '复制解析诊断'}
                      </button>
                    </div>
                  )}
                  <button
                    onClick={importAiFilesFromPaste}
                    disabled={!canImportAiFiles || isLoading}
                    className={`mt-2 h-9 w-full px-3 rounded bg-sky-600 text-white text-xs inline-flex items-center justify-center gap-2 hover:bg-sky-500 ${actionButtonClass}`}
                  >
                    <Upload size={14} />
                    导入到 module-build
                  </button>
                  {aiImportResult && (
                    <div
                      role="status"
                      className={`mt-2 rounded border p-2 text-[11px] leading-4 whitespace-pre-wrap ${
                        aiImportResult.ok
                          ? isDarkMode ? 'border-emerald-500/40 text-emerald-300' : 'border-emerald-500/50 text-emerald-700'
                          : isDarkMode ? 'border-red-500/40 text-red-300' : 'border-red-400 text-red-600'
                      }`}
                    >
                      {formatAiModuleImportResultForClipboard(aiImportResult)}
                      {!aiImportResult.ok && (
                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => void copyAiImportResult()}
                            disabled={aiImportCopyState === 'copying'}
                            className={`inline-flex h-7 items-center gap-1.5 rounded border px-2 text-[10px] ${
                              aiImportCopyState === 'copied'
                                ? 'border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/10'
                                : 'border-red-400/50 text-red-200 hover:bg-red-500/10'
                            } ${actionButtonClass}`}
                            aria-label="复制 AI 模块错误详情"
                          >
                            {aiImportCopyState === 'copied' ? <Check size={12} /> : <Copy size={12} />}
                            {aiImportCopyState === 'copying' ? '正在复制…' : aiImportCopyState === 'copied' ? '已复制错误详情' : aiImportCopyState === 'failed' ? '复制失败，请手动复制' : '复制错误详情'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div className="grid gap-1">
                  <span className={`text-[11px] font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>使用步骤</span>
                  <ol className={`grid gap-1 text-[10px] leading-4 ${subtleClass}`}>
                    <li>1. 点击“复制 AI 开发规范”，粘贴给任意 AI（或让已连接 AI Bridge 的外部 CLI 经 MCP 工具直接生成）并用中文描述模块；把 AI 回复完整粘贴到“导入 AI 生成的文件”后点击导入，也可以手动保存到 .lingbuilder/module-build/&lt;模块ID&gt;/。</li>
                    <li>2. 校验通过后在“模块包制作”导出并安装（导入成功后路径会自动填好）；也可以通过 AI Bridge MCP 工具让 Claude Code / Codex 等直接生成、打包并安装。</li>
                  </ol>
                </div>
              </div>
            )}

            {subView === 'packageInstall' && (
              <div
                onDragOver={event => { event.preventDefault(); setIsDragOverPackage(true); }}
                onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragOverPackage(false); }}
                onDrop={() => setIsDragOverPackage(false)}
                aria-label="模块包拖放安装区"
                className={`m-3 grid min-w-0 grid-cols-1 gap-2 rounded border border-dashed p-3 transition-colors ${
                  isDragOverPackage
                    ? 'border-sky-400 bg-sky-500/10'
                    : isDarkMode ? 'border-white/15' : 'border-slate-300'
                }`}
              >
                <div className={`flex items-start gap-1.5 text-[10px] leading-4 ${subtleClass}`}>
                  <Download size={12} className="mt-0.5 shrink-0 text-sky-400" aria-hidden="true" />
                  <span>把 .lbmod 文件拖到这里，桌面版会自动复制进工作区；也可以直接填写下方路径。</span>
                </div>
                <Field id={`${fieldIdPrefix}-package-path`} label="模块包路径" hint="支持 .lingbuilder/module-packages 下的工作区相对路径；桌面版也可填写本机绝对路径，预览时自动复制到该目录。" isDarkMode={isDarkMode}>
                  <input
                    id={`${fieldIdPrefix}-package-path`}
                    value={packagePath}
                    onChange={event => setPackagePath(event.target.value)}
                    className={`h-9 min-w-0 rounded border px-3 text-xs outline-none ${inputClass}`}
                    placeholder=".lingbuilder/module-packages/demo.lbmod"
                  />
                </Field>
                <button onClick={() => previewPackage(packagePath)} className={`h-9 w-full px-3 rounded bg-sky-600 text-white text-xs inline-flex items-center justify-center gap-2 hover:bg-sky-500 ${actionButtonClass}`}>
                  <ShieldCheck size={14} />
                  预览安装
                </button>
                <button onClick={selectPackage} className={`h-9 w-full px-3 rounded border text-xs ${actionButtonClass}`}>选择 .lbmod 文件</button>
              </div>
            )}

            {subView === 'packageExport' && (
              <div className="p-3 grid min-w-0 grid-cols-1 gap-2">
                <Field id={`${fieldIdPrefix}-export-module-dir`} label="模块目录" hint="包含 lingbuilder.module.json 的目录，位于 .lingbuilder/module-build 下。" isDarkMode={isDarkMode}>
                  <input id={`${fieldIdPrefix}-export-module-dir`} value={exportModuleDir} onChange={event => setExportModuleDir(event.target.value)} className={`h-9 min-w-0 rounded border px-3 text-xs outline-none ${inputClass}`} placeholder=".lingbuilder/module-build/demo" />
                </Field>
                <Field id={`${fieldIdPrefix}-export-target-path`} label="导出路径" hint="导出的 .lbmod 文件路径，位于 .lingbuilder/module-packages 下。" isDarkMode={isDarkMode}>
                  <input id={`${fieldIdPrefix}-export-target-path`} value={exportTargetPath} onChange={event => setExportTargetPath(event.target.value)} className={`h-9 min-w-0 rounded border px-3 text-xs outline-none ${inputClass}`} placeholder=".lingbuilder/module-packages/demo.lbmod" />
                </Field>
                <button onClick={exportModulePackage} className={`h-9 w-full px-3 rounded bg-emerald-600 text-white text-xs inline-flex items-center justify-center gap-2 hover:bg-emerald-500 ${actionButtonClass}`}>
                  <Upload size={14} />
                  导出 .lbmod
                </button>
              </div>
            )}

            {subView === 'developer' && (
              <div>
                <div className={`m-3 rounded border p-3 space-y-2 ${borderSubtleClass}`} role="group" aria-label="链接模块开发源">
                  <p className={`text-[11px] leading-4 ${subtleClass}`}>
                    链接开发源（自建模块开发期）：填入工作区内模块源码目录（如 <code>.lingbuilder/module-build/my.module</code>）后，该模块的补全、诊断与 F5 构建直接消费源目录——改完清单或重编 DLL 即生效，无需重新打包安装；分发给他人的正式版仍走 .lbmod 安装。
                  </p>
                  <div className="flex gap-2">
                    <input
                      value={devSourcePath}
                      onChange={event => setDevSourcePath(event.target.value)}
                      placeholder=".lingbuilder/module-build/my.module"
                      className={`min-w-0 flex-1 rounded border px-2 py-1.5 text-xs outline-none ${inputClass}`}
                      aria-label="开发源目录（工作区相对路径）"
                    />
                    <button
                      type="button"
                      onClick={() => void linkDevSource()}
                      disabled={isLoading || !devSourcePath.trim()}
                      className={`h-8 shrink-0 rounded border border-amber-500/40 px-3 text-xs text-amber-300 inline-flex items-center gap-1.5 transition-colors hover:bg-amber-500/10 disabled:cursor-not-allowed disabled:opacity-40 ${actionButtonClass}`}
                    >
                      <Link2 size={14} aria-hidden="true" />
                      链接开发源
                    </button>
                  </div>
                </div>
                <div className={`border-b bg-sky-500/5 px-3 py-2.5 ${borderSubtleClass}`}>
                  <div className={`flex items-start gap-1.5 text-[10px] leading-4 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                    <Info size={12} className="mt-0.5 shrink-0 text-sky-400" aria-hidden="true" />
                    <span className="min-w-0 break-words">开发流程：① 创建模板 → ② 编写 C++ 与清单 → ③ 校验 → ④ 在“模块包制作”导出 .lbmod → ⑤ 生成市场索引分发。</span>
                  </div>
                </div>
                <DeveloperStep step={1} title="创建模块模板" desc="生成含 lingbuilder.module.json 的 v2 模块骨架。" isDarkMode={isDarkMode}>
                  <Field id={`${fieldIdPrefix}-developer-template`} label="模板类型" hint="cpp-source：C++ 源码模块；ui-control：设计器控件；dll-lib：DLL 封装；command-only：纯命令；empty：空模块。" isDarkMode={isDarkMode}>
                    <select id={`${fieldIdPrefix}-developer-template`} value={developerTemplate} onChange={event => setDeveloperTemplate(event.target.value)} className={`h-9 rounded border px-2 text-xs outline-none ${inputClass}`}>
                      {['cpp-source', 'dll-lib', 'ui-control', 'command-only', 'empty'].map(item => <option key={item}>{item}</option>)}
                    </select>
                  </Field>
                  <Field id={`${fieldIdPrefix}-developer-out-dir`} label="输出目录" hint="位于 .lingbuilder/module-build 下的工作区相对路径。" isDarkMode={isDarkMode}>
                    <input id={`${fieldIdPrefix}-developer-out-dir`} value={developerOutDir} onChange={event => setDeveloperOutDir(event.target.value)} className={`h-9 min-w-0 rounded border px-3 text-xs outline-none ${inputClass}`} placeholder=".lingbuilder/module-build/demo" />
                  </Field>
                  <button onClick={createDeveloperTemplate} className={`h-9 w-full px-3 rounded bg-sky-600 text-white text-xs inline-flex items-center justify-center gap-2 hover:bg-sky-500 ${actionButtonClass}`}>
                    <Package size={14} />
                    创建模板
                  </button>
                </DeveloperStep>
                <DeveloperStep step={2} title="编写 C++ 与清单" desc="在生成的目录里实现 C++ 逻辑、bindings.commands 命令映射和 contributes 中文补全，并按手册登记中文文档。" isDarkMode={isDarkMode}>
                  <button onClick={openDeveloperManual} className={`h-9 w-full px-3 rounded border border-amber-500/50 text-amber-200 text-xs inline-flex items-center justify-center gap-2 hover:bg-amber-500/10 hover:text-amber-100 ${actionButtonClass}`}>
                    <BookOpen size={14} />
                    打开模块开发手册
                  </button>
                </DeveloperStep>
                <DeveloperStep step={3} title="校验模块" desc="导出前检查 manifest v2、命令绑定、文档与平台 target。" isDarkMode={isDarkMode}>
                  <Field id={`${fieldIdPrefix}-developer-validate`} label="模块目录" hint="支持 lingbuilder.module.json 所在目录，位于 .lingbuilder/module-build 下。" isDarkMode={isDarkMode}>
                    <input id={`${fieldIdPrefix}-developer-validate`} value={developerValidatePath} onChange={event => setDeveloperValidatePath(event.target.value)} className={`h-9 min-w-0 rounded border px-3 text-xs outline-none ${inputClass}`} placeholder=".lingbuilder/module-build/demo" />
                  </Field>
                  <button onClick={validateDeveloperModule} className={`h-9 w-full px-3 rounded border text-xs inline-flex items-center justify-center gap-2 ${isDarkMode ? 'border-emerald-500/40 text-emerald-300' : 'border-emerald-500/50 text-emerald-700'} hover:bg-emerald-500/10 ${actionButtonClass}`}>
                    <ShieldCheck size={14} />
                    校验模块
                  </button>
                  {validateResult && (
                    <div
                      role="status"
                      className={`rounded border p-2 text-[11px] leading-4 whitespace-pre-wrap ${
                        validateResult.ok
                          ? isDarkMode ? 'border-emerald-500/40 text-emerald-300' : 'border-emerald-500/50 text-emerald-700'
                          : isDarkMode ? 'border-red-500/40 text-red-300' : 'border-red-400 text-red-600'
                      }`}
                    >
                      {validateResult.message}
                    </div>
                  )}
                </DeveloperStep>
                <DeveloperStep step={4} title="导出 .lbmod" desc="校验通过后，在“模块包制作”分区填写模块目录和导出路径生成 .lbmod 包。" isDarkMode={isDarkMode}>
                  <div className={`rounded border border-dashed p-2.5 text-[11px] leading-4 ${isDarkMode ? 'border-white/15 text-slate-400' : 'border-slate-300 text-slate-500'}`}>
                    导出后会写入 .lingbuilder/module-packages，可直接在“安装 .lbmod”或“模块市场”中分发安装。
                  </div>
                </DeveloperStep>
                <DeveloperStep step={5} title="迁移已有 C++ 库" desc="把现有 C++ 库按迁移配置生成为 v2 模块目录。" isDarkMode={isDarkMode}>
                  <Field id={`${fieldIdPrefix}-developer-migrate-config`} label="迁移配置" hint="描述头文件、源码与命令映射的 JSON 配置，工作区相对路径。" isDarkMode={isDarkMode}>
                    <input id={`${fieldIdPrefix}-developer-migrate-config`} value={developerMigrateConfig} onChange={event => setDeveloperMigrateConfig(event.target.value)} className={`h-9 min-w-0 rounded border px-3 text-xs outline-none ${inputClass}`} placeholder="config/module-migration.json" />
                  </Field>
                  <Field id={`${fieldIdPrefix}-developer-migrate-out`} label="输出目录" hint="迁移结果目录，位于 .lingbuilder/module-build 下。" isDarkMode={isDarkMode}>
                    <input id={`${fieldIdPrefix}-developer-migrate-out`} value={developerMigrateOut} onChange={event => setDeveloperMigrateOut(event.target.value)} className={`h-9 min-w-0 rounded border px-3 text-xs outline-none ${inputClass}`} placeholder=".lingbuilder/module-build/demo" />
                  </Field>
                  <button onClick={migrateDeveloperCpp} className={`h-9 w-full px-3 rounded border text-xs inline-flex items-center justify-center gap-2 ${isDarkMode ? 'border-sky-500/40 text-sky-300' : 'border-sky-500/50 text-sky-700'} hover:bg-sky-500/10 ${actionButtonClass}`}>
                    <FileArchive size={14} />
                    迁移 C++ 库
                  </button>
                </DeveloperStep>
                <DeveloperStep step={6} title="生成市场索引" desc="把多个 .lbmod 登记为本地市场索引，供“模块市场”读取。" isDarkMode={isDarkMode}>
                  <Field id={`${fieldIdPrefix}-developer-market-packages`} label=".lbmod 路径列表" hint="每行一个路径，必须位于 .lingbuilder/module-packages 下。" isDarkMode={isDarkMode}>
                    <textarea id={`${fieldIdPrefix}-developer-market-packages`} value={developerMarketPackages} onChange={event => setDeveloperMarketPackages(event.target.value)} className={`min-h-20 min-w-0 rounded border px-3 py-2 text-xs outline-none ${inputClass}`} placeholder="每行一个 .lingbuilder/module-packages/*.lbmod" />
                  </Field>
                  <Field id={`${fieldIdPrefix}-developer-market-out`} label="索引输出路径" hint=".lingbuilder 下的 JSON 文件，例如 .lingbuilder/module-market.json。" isDarkMode={isDarkMode}>
                    <input id={`${fieldIdPrefix}-developer-market-out`} value={developerMarketOut} onChange={event => setDeveloperMarketOut(event.target.value)} className={`h-9 min-w-0 rounded border px-3 text-xs outline-none ${inputClass}`} placeholder=".lingbuilder/module-market.json" />
                  </Field>
                  <button onClick={createDeveloperMarketIndex} className={`h-9 w-full px-3 rounded border text-xs inline-flex items-center justify-center gap-2 ${isDarkMode ? 'border-sky-500/40 text-sky-300' : 'border-sky-500/50 text-sky-700'} hover:bg-sky-500/10 ${actionButtonClass}`}>
                    <Store size={14} />
                    生成市场索引
                  </button>
                </DeveloperStep>
              </div>
            )}

            {subView === 'market' && (
              <div className={`divide-y ${divideClass}`}>
                {filteredMarketModules.length === 0 ? (
                  <Empty text="未发现市场模块。可在 .lingbuilder/module-market.json 中添加本地索引。" />
                ) : filteredMarketModules.map(module => (
                  <div key={`${module.sourceId}-${module.id}`} className="min-w-0 p-3 flex flex-col gap-3">
                    <div className="min-w-0">
                      <div className="break-words text-sm font-semibold leading-5">{module.name}</div>
                      <div className={`break-all text-[11px] leading-4 ${subtleClass}`}>{module.id} · {module.version} · {module.category}</div>
                      <div className={`mt-1 break-words text-xs leading-5 ${subtleClass}`}>{module.description}</div>
                    </div>
                    <button
                      disabled={!module.packagePath}
                      onClick={() => module.packagePath && previewPackage(module.packagePath)}
                      className={`h-8 w-full px-3 rounded border text-xs inline-flex items-center justify-center gap-2 ${isDarkMode ? 'border-emerald-500/40 text-emerald-300 hover:text-emerald-100' : 'border-emerald-500/50 text-emerald-700'} hover:bg-emerald-500/10 ${actionButtonClass}`}
                    >
                      <Download size={14} />
                      {module.installedVersion ? '重新安装' : '安装'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {subView === 'history' && (
              <div className={`divide-y ${divideClass}`}>
                {history.length === 0 ? (
                  <Empty text="暂无模块操作历史。" />
                ) : history.slice(0, 12).map(item => (
                  <div key={item.id} className="p-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="break-words text-xs font-semibold">{item.summary}</span>
                      <span className={`text-[10px] ${subtleClass}`}>{new Date(item.time).toLocaleString()}</span>
                    </div>
                    <div className={`mt-1 text-[11px] whitespace-pre-wrap ${subtleClass}`}>{item.details}</div>
                  </div>
                ))}
              </div>
            )}
          </SubViewShell>
        )}
      </div>

      {installPreview && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className={`w-full max-w-2xl rounded-md border shadow-xl ${cardClass}`}>
            <div className={`p-4 border-b flex items-center justify-between ${borderSubtleClass}`}>
              <div>
                <div className="text-sm font-semibold">模块安装预览</div>
                <div className={`text-xs ${subtleClass}`}>{installPreview.packagePath}</div>
              </div>
              <button onClick={() => setInstallPreview(null)} aria-label="关闭安装预览" className={`p-1 rounded ${iconHoverClass} ${actionButtonClass}`}><X size={16} /></button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <PreviewLine label="模块" value={installPreview.manifest ? `${installPreview.manifest.name} (${installPreview.manifest.id})` : '未识别'} />
              <PreviewLine label="版本" value={installPreview.manifest?.version || '-'} />
              <PreviewLine label="文件" value={`${installPreview.fileCount} 个文件，${formatBytes(installPreview.totalBytes)}`} />
              <PreviewLine label="SHA256" value={installPreview.sha256} />
              <PreviewLine label="升级" value={installPreview.willUpgrade ? `将替换现有版本 ${installPreview.existingVersion}` : '否'} />
              <div>
                <div className="font-semibold mb-1">安全检查</div>
                <div className={`rounded border p-2 whitespace-pre-wrap ${
                  installPreview.canInstall
                    ? isDarkMode ? 'border-emerald-500/40 text-emerald-300' : 'border-emerald-500/50 text-emerald-700'
                    : isDarkMode ? 'border-red-500/40 text-red-300' : 'border-red-400 text-red-600'
                }`}>
                  {installPreview.diagnostics.length ? installPreview.diagnostics.join('\n') : '检查通过，可以安装。'}
                </div>
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={enableAfterInstall} onChange={event => setEnableAfterInstall(event.target.checked)} />
                安装完成后加入当前项目
              </label>
            </div>
            <div className={`p-4 border-t flex justify-end gap-2 ${borderSubtleClass}`}>
              <button onClick={() => setInstallPreview(null)} className={`h-8 px-3 rounded border text-xs ${isDarkMode ? 'border-white/15 hover:bg-white/10 hover:text-white' : 'border-slate-300 hover:bg-slate-100 hover:text-slate-900'} ${actionButtonClass}`}>取消</button>
              <button
                disabled={!installPreview.canInstall || isLoading}
                onClick={installPreviewPackage}
                className={`h-8 px-3 rounded bg-sky-600 text-white text-xs hover:bg-sky-500 ${actionButtonClass}`}
              >
                确认安装
              </button>
            </div>
          </div>
        </div>
      )}
      {showWorkspaceChoice && (
        <div className="fixed inset-0 z-[55] bg-black/60 flex items-center justify-center p-4">
          <div className={`w-full max-w-md rounded-md border p-5 shadow-xl ${cardClass}`}>
            <div className="text-sm font-semibold">请选择模块安装到哪里：</div>
            <div className="mt-4 grid gap-2 text-xs">
              <button className={`h-9 rounded border ${actionButtonClass}`} onClick={() => setShowWorkspaceChoice(false)}>当前工作区</button>
              <button className={`h-9 rounded border ${actionButtonClass}`} onClick={async () => { const result = await window.lingBuilder?.workspace?.open(); if (result?.ok) setShowWorkspaceChoice(false); }}>打开已有工作区</button>
              <button className={`h-9 rounded border ${actionButtonClass}`} onClick={async () => { const result = await window.lingBuilder?.workspace?.openNewWindow(); if (result?.ok) setShowWorkspaceChoice(false); }}>新建工作区</button>
            </div>
          </div>
        </div>
      )}
      {paymentQr && (
        <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="模块支付二维码">
          <div className={`w-full max-w-sm rounded-md border p-5 text-center shadow-xl ${cardClass}`}>
            <div className="flex items-center justify-between"><div className="text-sm font-semibold">{paymentQr.provider === 'wechat' ? '微信支付' : '支付宝'}扫码付款</div><button aria-label="关闭支付二维码" onClick={() => setPaymentQr(null)} className={`rounded p-1 ${iconHoverClass} cursor-pointer transition-colors`}><X size={17}/></button></div>
            <img src={paymentQr.dataUrl} alt={`${paymentQr.provider === 'wechat' ? '微信支付' : '支付宝'}付款二维码`} className="mx-auto mt-4 w-72 max-w-full rounded bg-white p-2"/>
            <p className={`mt-3 text-xs leading-5 ${subtleClass}`}>请使用{paymentQr.provider === 'wechat' ? '微信' : '支付宝'}扫描二维码。付款完成后关闭此窗口并点击“刷新”。{paymentQr.expiresAt ? ` 订单有效至 ${new Date(paymentQr.expiresAt).toLocaleTimeString()}。` : ''}</p>
            <button onClick={() => window.open(paymentQr.url, '_blank', 'noopener,noreferrer')} className={`mt-3 h-9 w-full rounded border text-xs ${isDarkMode ? 'border-sky-500/40 text-sky-300' : 'border-sky-500/50 text-sky-700'} hover:bg-sky-500/10 cursor-pointer transition-colors`}>在本机支付应用中打开</button>
          </div>
        </div>
      )}
    </div>
  );
}

function dispatchModulesChanged(projectId: string, moduleId: string, scope: 'project' | 'workspace'): void {
  window.dispatchEvent(new CustomEvent('lingbuilder-modules-changed', {
    detail: { projectId, moduleId, scope }
  }));
}

function CollapsibleSection({
  className,
  icon,
  title,
  desc,
  isOpen,
  onToggle,
  isDarkMode = true,
  children
}: {
  className: string;
  icon: React.ReactNode;
  title: string;
  desc: string;
  isOpen: boolean;
  onToggle: () => void;
  isDarkMode?: boolean;
  children: React.ReactNode;
}) {
  const dividerClass = isDarkMode ? 'border-white/10' : 'border-slate-200';
  const hoverClass = isDarkMode ? 'hover:bg-white/5' : 'hover:bg-slate-500/5';
  return (
    <section className={`min-w-0 rounded-md border ${className}`}>
      <button
        type="button"
        onClick={onToggle}
        className={`w-full min-w-0 p-3 flex items-start gap-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 focus-visible:ring-inset ${hoverClass} ${isOpen ? `border-b ${dividerClass}` : ''}`}
        aria-expanded={isOpen}
        title={isOpen ? `折叠${title}` : `展开${title}`}
      >
        <span className="mt-0.5 shrink-0 text-sky-400">{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{title}</div>
          <div className="text-[11px] leading-4 text-slate-500">{desc}</div>
        </div>
        <span className={`mt-0.5 shrink-0 rounded p-0.5 text-slate-400 transition-transform duration-200 ease-out motion-reduce:transition-none ${isOpen ? 'rotate-90' : ''}`}>
          <ChevronRight size={16} aria-hidden="true" />
        </span>
      </button>
      <div
        className={`grid transition-[grid-template-rows,visibility] duration-200 ease-out motion-reduce:transition-none ${
          isOpen ? 'grid-rows-[1fr] visible' : 'grid-rows-[0fr] invisible'
        }`}
      >
        <div className="min-h-0 overflow-hidden">{children}</div>
      </div>
    </section>
  );
}

/** VS Code Extensions 式列表分组头：折叠箭头 + 标题 + 计数徽标。 */
function ModuleListSection({
  title,
  count,
  desc,
  isOpen,
  onToggle,
  isDarkMode = true,
  children
}: {
  title: string;
  count: number;
  desc?: string;
  isOpen: boolean;
  onToggle: () => void;
  isDarkMode?: boolean;
  children: React.ReactNode;
}) {
  const dividerClass = isDarkMode ? 'border-app-divider/80' : 'border-slate-200';
  const hoverClass = isDarkMode ? 'hover:bg-app-raised/60' : 'hover:bg-slate-500/5';
  return (
    <section className={`min-w-0 rounded-lg border ${isDarkMode ? 'border-app-border/70 bg-app-surface text-app-text' : 'border-slate-200 bg-white text-slate-800'}`}>
      <button
        type="button"
        onClick={onToggle}
        className={`w-full min-w-0 px-3 py-2 flex items-center gap-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 focus-visible:ring-inset ${hoverClass} ${isOpen ? `border-b ${dividerClass}` : ''}`}
        aria-expanded={isOpen}
        title={isOpen ? `折叠${title}` : `展开${title}`}
      >
        <span className={`shrink-0 text-slate-400 transition-transform duration-200 ease-out motion-reduce:transition-none ${isOpen ? 'rotate-90' : ''}`}>
          <ChevronRight size={14} aria-hidden="true" />
        </span>
        <span className="min-w-0 text-xs font-semibold uppercase tracking-wide">{title}</span>
        <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] ${isDarkMode ? 'bg-white/10 text-slate-300' : 'bg-slate-200 text-slate-700'}`}>{count}</span>
        {desc && <span className="ml-1 hidden min-w-0 flex-1 truncate text-[10px] text-slate-500 sm:block" title={desc}>{desc}</span>}
      </button>
      {isOpen && <div className="min-h-0">{children}</div>}
    </section>
  );
}

/** 「…」菜单子视图的外壳：返回按钮 + 标题描述 + 内容。 */
function SubViewShell({
  icon,
  title,
  desc,
  onBack,
  isDarkMode = true,
  children
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  onBack: () => void;
  isDarkMode?: boolean;
  children: React.ReactNode;
}) {
  const borderClass = isDarkMode ? 'border-app-border/70' : 'border-slate-200';
  const hoverClass = isDarkMode ? 'hover:bg-app-raised hover:text-app-text-strong' : 'hover:bg-slate-200 hover:text-slate-900';
  return (
    <section className={`min-w-0 rounded-lg border ${isDarkMode ? 'border-app-border/70 bg-app-surface text-app-text' : 'border-slate-200 bg-white text-slate-800'}`}>
      <div className={`flex items-start gap-2 border-b p-3 ${borderClass}`}>
        <button
          type="button"
          onClick={onBack}
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded border ${borderClass} transition-colors ${hoverClass}`}
          title="返回模块列表"
          aria-label="返回模块列表"
        >
          <ArrowLeft size={14} />
        </button>
        <span className="mt-1 shrink-0 text-sky-400">{icon}</span>
        <div className="min-w-0">
          <div className="text-sm font-semibold">{title}</div>
          <div className="text-[11px] leading-4 text-slate-500">{desc}</div>
        </div>
      </div>
      {children}
    </section>
  );
}

function Field({ id, label, hint, isDarkMode, children }: {
  id: string;
  label: string;
  hint?: string;
  isDarkMode: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className={`text-[11px] font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>{label}</label>
      {children}
      {hint && <span className="text-[10px] leading-4 text-slate-500">{hint}</span>}
    </div>
  );
}

function DeveloperStep({ step, title, desc, isDarkMode, children }: {
  step: number;
  title: string;
  desc?: string;
  isDarkMode: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={`第 ${step} 步：${title}`}
      className={`grid gap-2 border-t px-3 py-3 ${isDarkMode ? 'border-white/10' : 'border-slate-200'}`}
    >
      <div className="flex items-center gap-2">
        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${isDarkMode ? 'bg-sky-500/15 text-sky-300' : 'bg-sky-500/10 text-sky-700'}`}>{step}</span>
        <span className="text-xs font-semibold">{title}</span>
      </div>
      {desc && <p className={`text-[10px] leading-4 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>{desc}</p>}
      {children}
    </div>
  );
}

function ModuleRow({ module, isDarkMode, isSelected, statusLabel, capabilityText, descriptionOverride, toggleLabel, isFavorite, onToggleFavorite, onToggle, onUninstall, onUnlinkDevSource, onOpen }: {
  module: InstalledModule;
  isDarkMode: boolean;
  isSelected?: boolean;
  statusLabel?: string;
  capabilityText?: string;
  descriptionOverride?: string;
  toggleLabel?: string;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onToggle: () => void;
  onUninstall: () => void;
  onUnlinkDevSource: () => void;
  onOpen: () => void;
}) {
  const manifest = module.manifest;
  const subtleClass = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const categoryBadgeClass = isDarkMode ? 'bg-sky-500/15 text-sky-300' : 'bg-sky-500/10 text-sky-700';
  const builtinBadgeClass = isDarkMode ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-500/10 text-emerald-700';
  const statusBadgeClass = isDarkMode ? 'bg-violet-500/15 text-violet-300' : 'bg-violet-500/10 text-violet-700';
  const isBasicModule = manifest.id === 'lingbuilder.win32.basic';
  const isEnabled = Boolean(module.isEnabledForProject);
  const capabilityCount = (manifest.contributes?.commands?.length || 0)
    + (manifest.contributes?.types?.length || 0)
    + (manifest.contributes?.designerControls?.length || 0);
  const hasDiagnostics = module.diagnostics.length > 0;
  const description = descriptionOverride || manifest.description;
  const capabilityTextFinal = capabilityText || `能力 ${capabilityCount} 项`;
  const rowHoverBgClass = isDarkMode ? 'hover:bg-white/5' : 'hover:bg-slate-500/5';
  const rowSelectedBgClass = isDarkMode ? 'bg-sky-500/10' : 'bg-sky-500/5';
  const compactButtonBase = 'h-6 w-6 shrink-0 rounded border text-xs inline-flex items-center justify-center cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <div className={`min-w-0 p-2 ${isSelected ? rowSelectedBgClass : ''}`}>
      <div
        role="button"
        tabIndex={0}
        aria-label={`打开模块详情：${manifest.name}`}
        onClick={onOpen}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onOpen();
          }
        }}
        className={`min-w-0 cursor-pointer select-none rounded outline-none focus-visible:ring-1 focus-visible:ring-sky-500/60 ${rowHoverBgClass}`}
        title={`打开「${manifest.name}」详情页`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="min-w-0 truncate text-[13px] font-semibold leading-5" title={manifest.name}>{manifest.name}</span>
          {hasDiagnostics && <AlertTriangle size={12} className="shrink-0 text-amber-400" aria-label="模块存在诊断信息" />}
          <span className={`shrink-0 whitespace-nowrap text-[10px] px-1.5 py-0.5 rounded ${categoryBadgeClass}`}>{manifest.category}</span>
          {isProOnlyModuleManifest(manifest) && <span className={`shrink-0 whitespace-nowrap text-[10px] font-semibold px-1.5 py-0.5 rounded ${isDarkMode ? 'bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/40' : 'bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/40'}`} title="Pro 会员专享模块：需登录并持有生效中的 Pro 会员方可使用与构建"><Crown size={10} className="mr-0.5 inline" aria-hidden="true" />Pro 专享</span>}
          {module.isBuiltin && <span className={`shrink-0 whitespace-nowrap text-[10px] px-1.5 py-0.5 rounded ${builtinBadgeClass}`}>内置</span>}
          {module.isDevLink && <span className={`shrink-0 whitespace-nowrap text-[10px] px-1.5 py-0.5 rounded ${isDarkMode ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-500/10 text-amber-700'}`} title={`开发源 · 实时生效\n${module.installPath}`}>开发源</span>}
          {statusLabel && <span className={`shrink-0 whitespace-nowrap text-[10px] px-1.5 py-0.5 rounded ${statusBadgeClass}`}>{statusLabel}</span>}
          <span className="ml-auto shrink-0 flex items-center gap-1" onClick={event => event.stopPropagation()}>
            <button
              onClick={onToggleFavorite}
              title={isFavorite ? '从常用模块移除' : '加入常用模块'}
              aria-label={`${isFavorite ? '从常用模块移除' : '加入常用模块'}：${manifest.name}`}
              aria-pressed={isFavorite}
              className={`${compactButtonBase} ${isFavorite
                ? `border-amber-500/40 text-amber-300 hover:bg-amber-500/10 ${isDarkMode ? 'hover:text-amber-100' : 'hover:text-amber-700'}`
                : `${isDarkMode ? 'border-white/10 text-slate-400 hover:bg-white/10 hover:text-amber-200' : 'border-slate-300 text-slate-500 hover:bg-slate-200 hover:text-amber-700'}`}`}
            >
              <Star size={12} className={isFavorite ? 'fill-amber-300' : ''} />
            </button>
            <button
              onClick={onToggle}
              disabled={isBasicModule}
              title={isBasicModule ? 'Win32窗口基础模块是普通项目的默认基础能力，不能禁用。' : toggleLabel || (isEnabled ? '禁用' : '启用')}
              aria-label={`${isEnabled && !isBasicModule ? '禁用' : '启用'} ${manifest.name}`}
              className={`${compactButtonBase} border-sky-500/40 text-sky-300 hover:bg-sky-500/10 ${isDarkMode ? 'hover:text-white' : 'hover:text-slate-900'}`}
            >
              {isBasicModule || !isEnabled ? <Check size={12} /> : <X size={12} />}
            </button>
            {module.isDevLink ? (
              <button onClick={onUnlinkDevSource} title="取消链接开发源（只移除链接，不删除源目录文件）" aria-label={`取消链接 ${manifest.name}`} className={`${compactButtonBase} border-amber-500/40 text-amber-300 hover:bg-amber-500/10 ${isDarkMode ? 'hover:text-amber-100' : 'hover:text-amber-700'}`}>
                <Link2 size={12} />
              </button>
            ) : (
              <button onClick={onUninstall} disabled={module.isBuiltin} title={module.isBuiltin ? '内置模块不能卸载。' : '卸载'} aria-label={`卸载 ${manifest.name}`} className={`${compactButtonBase} border-red-500/40 text-red-300 hover:bg-red-500/10 ${isDarkMode ? 'hover:text-red-100' : 'hover:text-red-700'}`}>
                <Trash2 size={12} />
              </button>
            )}
          </span>
        </div>
        <div className="flex items-center gap-2 min-w-0 pl-0">
          <span className={`min-w-0 truncate text-[11px] leading-4 ${subtleClass}`} title={description}>{description}</span>
          <span className={`ml-auto shrink-0 whitespace-nowrap text-[10px] leading-4 ${subtleClass}`}>{manifest.version} · {capabilityTextFinal}</span>
        </div>
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5 p-6 text-center text-xs text-slate-500">
      <Inbox size={18} className="opacity-50" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

function PreviewLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[72px_1fr] gap-2">
      <span className="text-slate-500">{label}</span>
      <span className="break-all">{value}</span>
    </div>
  );
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function normalizeWorkspacePath(value: string): string {
  return value.trim().replace(/\\/g, '/').replace(/^\.\//u, '').replace(/\/{2,}/gu, '/');
}

function isAllowedWorkspacePath(value: string, allowedRoot?: string): boolean {
  const normalized = normalizeWorkspacePath(value);
  if (!normalized || normalized.startsWith('/') || /^[a-zA-Z]:\//u.test(normalized)) return false;
  const parts = normalized.split('/');
  if (parts.some(part => !part || part === '..')) return false;
  if (!allowedRoot) return true;
  return normalized === allowedRoot || normalized.startsWith(`${allowedRoot}/`);
}

/** 与 moduleService.compareModuleVersions 同口径：数字段逐级比较，预发布版本低于同号正式版。 */
function compareModuleVersion(left: string, right: string): number {
  const numericParts = (value: string) => value.split('-', 1)[0].split('.').map(part => Number.parseInt(part, 10) || 0);
  const leftParts = numericParts(left);
  const rightParts = numericParts(right);
  const length = Math.max(leftParts.length, rightParts.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (difference !== 0) return difference < 0 ? -1 : 1;
  }
  const leftPrerelease = left.includes('-');
  const rightPrerelease = right.includes('-');
  if (leftPrerelease === rightPrerelease) return 0;
  return leftPrerelease ? -1 : 1;
}
