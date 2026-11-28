import { useEffect, useState } from 'react';
import {
  AppWindow,
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clapperboard,
  Clock3,
  FolderOpen,
  FolderPlus,
  Github,
  Heart,
  Keyboard,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Package,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Terminal,
  Trash2,
  UserRound,
  X,
  type LucideIcon
} from 'lucide-react';
import { motion } from 'motion/react';
import lingBuilderIcon from '../../../image/lingbuilder-ide-icon-v1.png';
import {
  LINGBUILDER_AI_GUIDE_URL,
  LINGBUILDER_COMMANDS_URL,
  LINGBUILDER_DISPLAY_VERSION,
  LINGBUILDER_DOCS_URL,
  LINGBUILDER_GITHUB_URL,
  LINGBUILDER_SPONSORS_URL,
  LINGBUILDER_UPDATES_URL,
  LINGBUILDER_VIDEO_TUTORIALS_URL
} from '../services/product/productInfo';
import ProjectTypeDialog from './ProjectTypeDialog';
import BuildStampLabel from './BuildStampLabel';
import CreateModuleDialog from './CreateModuleDialog';
import RecentWorkspacesDialog, { workspaceLabel } from './RecentWorkspacesDialog';
import { requestCloudAccountLogin } from '../services/workbench/cloudAccountLoginService';
import {
  getCloudAccountSessionState,
  signOutCloudAccount,
  subscribeCloudAccountSession
} from '../services/workbench/cloudAccountSessionStore';

export interface WelcomePageProps {
  isDarkMode: boolean;
  isMaximized: boolean;
  recentWorkspaces: string[];
  currentWorkspacePath?: string;
  onMinimize: () => void | Promise<void>;
  onToggleMaximize: () => void | Promise<void>;
  onClose: () => void | Promise<void>;
  onCreateProject: (projectType: 'windows-ui' | 'windows-dll' | 'windows-console') => void;
  onOpenWorkspace: () => void | Promise<void>;
  onOpenRecentWorkspace: (workspacePath: string) => void | Promise<void>;
  onForgetWorkspace: (workspacePath: string) => void | Promise<void>;
  onContinue: () => void;
  onOpenHelp: () => void;
  onOpenCliGuide: () => void;
  onToggleTheme?: () => void;
}

/**
 * 欢迎页底部官网导航：文案与路径对齐官网导航（cloud/admin/src/websiteNav.ts）。
 * 图标为 lucide 线性图标（2026-11-21 审核后替换 emoji，统一工作台图标语言），纯装饰不进无障碍名称。
 */
const WELCOME_SITE_LINKS: ReadonlyArray<{ label: string; url: string; icon: LucideIcon }> = [
  { label: '使用手册', url: LINGBUILDER_DOCS_URL, icon: BookOpen },
  { label: '视频教程', url: LINGBUILDER_VIDEO_TUTORIALS_URL, icon: Clapperboard },
  { label: '命令查找', url: LINGBUILDER_COMMANDS_URL, icon: Search },
  { label: 'AI 教程', url: LINGBUILDER_AI_GUIDE_URL, icon: Bot },
  { label: '更新记录', url: LINGBUILDER_UPDATES_URL, icon: ClipboardList },
  { label: '赞助列表', url: LINGBUILDER_SPONSORS_URL, icon: Heart },
  { label: 'GitHub 开源地址', url: LINGBUILDER_GITHUB_URL, icon: Github }
];

export default function WelcomePage({
  isDarkMode,
  isMaximized,
  recentWorkspaces,
  currentWorkspacePath,
  onMinimize,
  onToggleMaximize,
  onClose,
  onCreateProject,
  onOpenWorkspace,
  onOpenRecentWorkspace,
  onForgetWorkspace,
  onContinue,
  onOpenHelp,
  onOpenCliGuide,
  onToggleTheme
}: WelcomePageProps) {
  const [showProjectTypeDialog, setShowProjectTypeDialog] = useState(false);
  const [showCreateModuleDialog, setShowCreateModuleDialog] = useState(false);
  const [workspaceQuery, setWorkspaceQuery] = useState('');
  const [showAllWorkspacesDialog, setShowAllWorkspacesDialog] = useState(false);
  const [accountSession, setAccountSession] = useState(getCloudAccountSessionState);
  useEffect(() => subscribeCloudAccountSession(() => setAccountSession(getCloudAccountSessionState())), []);

  const lastWorkspace = currentWorkspacePath || recentWorkspaces[0];
  const workspaceKeyword = workspaceQuery.trim().toLowerCase();
  const filteredWorkspaces = workspaceKeyword
    ? recentWorkspaces.filter(workspacePath => workspacePath.toLowerCase().includes(workspaceKeyword))
    : recentWorkspaces;
  // 去重（2026-11-21 审核）：默认视图下「继续上次工作」卡片已展示最近工作区，
  // 右侧列表不再重复同一项；用户主动搜索时保留全量匹配结果。列表仍最多展示 6 条。
  const visibleWorkspaces = workspaceKeyword
    ? filteredWorkspaces
    : filteredWorkspaces.filter(workspacePath => workspacePath !== lastWorkspace).slice(0, 6);

  return (
    <div className={`workbench-shell ${isDarkMode ? 'theme-dark' : 'theme-light'} flex h-screen w-screen flex-col overflow-hidden font-sans select-none bg-app-bg text-app-text`}>
      {/* 顶部标题栏统一为 h-9 商业质感 */}
      <div
        onDoubleClick={() => { void onToggleMaximize(); }}
        className="window-drag-region flex h-9 shrink-0 items-center justify-between border-b border-app-border/60 bg-app-titlebar px-3 text-[12px] text-app-text-secondary transition-colors"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src={lingBuilderIcon}
            alt="LingBuilder"
            draggable={false}
            className="h-5 w-5 shrink-0 rounded-[5px] object-contain shadow-xs"
          />
          <div className="truncate font-bold tracking-wide text-app-accent flex items-center gap-1.5">
            <span>LingBuilder</span>
            <span className="font-normal text-app-text-secondary text-[11px]">{LINGBUILDER_DISPLAY_VERSION}</span>
            <BuildStampLabel className="font-normal text-app-text-muted text-[11px]" />
          </div>
        </div>

        <div className="window-no-drag flex h-full items-stretch">
          {onToggleTheme && (
            <button
              type="button"
              title={isDarkMode ? '切换至亮色模式' : '切换至暗色模式'}
              aria-label={isDarkMode ? '切换至亮色模式' : '切换至暗色模式'}
              onClick={onToggleTheme}
              className="flex w-10 cursor-pointer items-center justify-center text-app-text-secondary transition-colors hover:bg-app-raised hover:text-app-text-strong"
            >
              {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            title="最小化"
            aria-label="最小化"
            onClick={() => { void onMinimize(); }}
            className="flex w-11 cursor-pointer items-center justify-center text-app-text-secondary transition-colors hover:bg-app-raised hover:text-app-text-strong"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={isMaximized ? '还原' : '最大化'}
            aria-label={isMaximized ? '还原' : '最大化'}
            onClick={() => { void onToggleMaximize(); }}
            className="flex w-11 cursor-pointer items-center justify-center text-app-text-secondary transition-colors hover:bg-app-raised hover:text-app-text-strong"
          >
            {isMaximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            title="关闭"
            aria-label="关闭"
            onClick={() => { void onClose(); }}
            className="flex w-11 cursor-pointer items-center justify-center text-app-text-secondary transition-colors hover:bg-rose-600 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <main className="lb-hero-mesh min-h-0 flex-1 overflow-auto">
        <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-6 py-10 lg:px-12 lg:py-12">
          <div className="grid flex-1 gap-10 lg:grid-cols-[minmax(0,1.08fr)_minmax(380px,0.92fr)] lg:items-start lg:gap-14">
            {/* 左侧 Hero 区 */}
            <section className="flex min-h-[360px] flex-col justify-center">
              <div className="mb-6 flex items-center gap-3.5">
                <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-app-accent/30 bg-app-accent-soft shadow-md shadow-app-accent/5 backdrop-blur-sm">
                  <div className="absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/10" />
                  <img src={lingBuilderIcon} alt="" draggable={false} className="h-9 w-9 rounded-xl object-contain drop-shadow-sm" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-app-text-muted">LINGBUILDER IDE</span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-app-accent/30 bg-app-accent-soft px-2 py-0.5 text-[10px] font-medium text-app-accent">
                      <Sparkles className="h-3 w-3" />
                      v{LINGBUILDER_DISPLAY_VERSION}
                    </span>
                  </div>
                  <div className="mt-0.5 text-base font-semibold text-app-text-strong">中文 C++ 集成开发环境</div>
                </div>
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-app-text-strong sm:text-4xl">欢迎使用 LingBuilder</h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-app-text-secondary">
                从一个工作区开始，创建、打开或继续你的中文 C++ 项目。
              </p>

              {/* 三大主动作按钮 */}
              <div className="mt-8 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => setShowProjectTypeDialog(true)}
                  className="group relative inline-flex h-10 cursor-pointer items-center gap-2 overflow-hidden rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-sm font-semibold text-white shadow-md shadow-blue-500/20 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-blue-500/30 focus:outline-none focus:ring-2 focus:ring-app-accent"
                >
                  <div className="absolute inset-0 bg-white/10 opacity-0 transition-opacity group-hover:opacity-100" />
                  <FolderPlus className="h-4 w-4" />
                  新建项目
                </button>
                <button
                  type="button"
                  onClick={() => { void onOpenWorkspace(); }}
                  className="group inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-app-border bg-app-surface px-4 text-sm font-semibold text-app-text transition-all duration-200 hover:-translate-y-0.5 hover:border-app-accent/60 hover:bg-app-raised hover:text-app-text-strong hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-app-accent"
                >
                  <FolderOpen className="h-4 w-4 text-app-accent" />
                  打开工作区
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateModuleDialog(true)}
                  className="group inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-app-border bg-app-surface px-4 text-sm font-semibold text-app-text transition-all duration-200 hover:-translate-y-0.5 hover:border-app-accent/60 hover:bg-app-raised hover:text-app-text-strong hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-app-accent"
                >
                  <Package className="h-4 w-4 text-app-accent" />
                  新建模块
                </button>
              </div>

              {/* 快速创建三联模板卡片 */}
              <div className="mt-6 max-w-xl">
                <div className="mb-2 text-xs font-semibold text-app-text-muted">快速创建项目</div>
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onCreateProject('windows-ui')}
                    className="group flex flex-col items-start gap-1 rounded-lg border border-app-border bg-app-surface p-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-app-accent/60 hover:bg-app-raised hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-app-accent"
                  >
                    <div className="flex h-7 w-7 items-center justify-center rounded-md border border-blue-400/20 bg-blue-500/10 text-blue-400">
                      <AppWindow className="h-4 w-4" />
                    </div>
                    <span className="text-xs font-semibold text-app-text-strong group-hover:text-app-accent">Windows 界面</span>
                    <span className="text-[11px] text-app-text-muted line-clamp-1">图形窗口与设计器</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onCreateProject('windows-dll')}
                    className="group flex flex-col items-start gap-1 rounded-lg border border-app-border bg-app-surface p-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-app-accent/60 hover:bg-app-raised hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-app-accent"
                  >
                    <div className="flex h-7 w-7 items-center justify-center rounded-md border border-emerald-400/20 bg-emerald-500/10 text-emerald-400">
                      <Package className="h-4 w-4" />
                    </div>
                    <span className="text-xs font-semibold text-app-text-strong group-hover:text-app-accent">Windows DLL</span>
                    <span className="text-[11px] text-app-text-muted line-clamp-1">动态链接库与注入</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onCreateProject('windows-console')}
                    className="group flex flex-col items-start gap-1 rounded-lg border border-app-border bg-app-surface p-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-app-accent/60 hover:bg-app-raised hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-app-accent"
                  >
                    <div className="flex h-7 w-7 items-center justify-center rounded-md border border-amber-400/20 bg-amber-500/10 text-amber-400">
                      <Terminal className="h-4 w-4" />
                    </div>
                    <span className="text-xs font-semibold text-app-text-strong group-hover:text-app-accent">Windows 控制台</span>
                    <span className="text-[11px] text-app-text-muted line-clamp-1">命令行与后台工具</span>
                  </button>
                </div>
              </div>

              {/* 继续上次工作焦点卡片 */}
              <button
                type="button"
                onClick={onContinue}
                className="group relative mt-6 flex max-w-xl cursor-pointer items-center gap-3 overflow-hidden rounded-xl border border-app-border bg-app-surface/90 p-3.5 text-left shadow-xs backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-app-accent/60 hover:bg-app-raised hover:shadow-md focus:outline-none focus:ring-2 focus:ring-app-accent"
              >
                {/* 左侧强调条 */}
                <div className="absolute left-0 top-0 bottom-0 w-1 bg-amber-500 transition-all group-hover:w-1.5" />
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500 ml-1">
                  <RotateCcw className="h-4 w-4" />
                </div>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-app-text-strong group-hover:text-app-accent transition-colors">继续上次工作</span>
                  <span className="mt-0.5 block truncate text-xs text-app-text-muted" title={lastWorkspace || '当前默认工作区'}>
                    {lastWorkspace || '当前默认工作区'}
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-app-text-muted transition-transform duration-200 group-hover:translate-x-1 group-hover:text-app-accent" />
              </button>
            </section>

            {/* 右侧最近工作区区 */}
            <section className="space-y-4">
              <div className="border-b border-app-border/60 pb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-app-text-strong">
                  <Clock3 className="h-4 w-4 text-app-accent" />
                  最近工作区
                </div>
                <div className="mt-1 text-xs text-app-text-secondary">选择一个项目继续编辑。</div>
              </div>

              <div className="space-y-2.5">
                {recentWorkspaces.length > 0 && (
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-app-text-muted" />
                    <input
                      type="text"
                      value={workspaceQuery}
                      onChange={event => setWorkspaceQuery(event.target.value)}
                      placeholder="搜索工作区名称或路径…"
                      aria-label="搜索最近工作区"
                      data-welcome-workspace-search
                      className="h-9 w-full rounded-lg border border-app-border bg-app-surface pl-9 pr-8 text-xs text-app-text placeholder:text-app-text-muted focus:border-app-accent focus:outline-none focus:ring-2 focus:ring-app-accent/30 transition-colors"
                    />
                    {workspaceQuery && (
                      <button
                        type="button"
                        title="清空搜索"
                        aria-label="清空工作区搜索"
                        onClick={() => setWorkspaceQuery('')}
                        className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-app-text-muted transition-colors hover:bg-app-raised hover:text-app-text-strong"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {recentWorkspaces.length > 0 ? (
                  visibleWorkspaces.length > 0 ? visibleWorkspaces.map((workspacePath, index) => (
                    <motion.div
                      key={workspacePath}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, delay: Math.min(index * 0.025, 0.15) }}
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        title={workspacePath}
                        data-welcome-recent-workspace={workspacePath}
                        onClick={() => { void onOpenRecentWorkspace(workspacePath); }}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            void onOpenRecentWorkspace(workspacePath);
                          }
                        }}
                        className="group relative flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg border border-app-border/80 bg-app-surface/90 px-3.5 py-2.5 text-left backdrop-blur-sm transition-all duration-150 hover:border-app-accent/70 hover:bg-app-raised hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-app-accent"
                      >
                        <FolderOpen className="h-4 w-4 shrink-0 text-app-text-muted group-hover:text-app-accent transition-colors" />
                        <span className="min-w-0 flex-1 pr-1">
                          <span className="block truncate text-sm font-medium text-app-text-strong group-hover:text-app-accent transition-colors">
                            {workspaceLabel(workspacePath)}
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-app-text-muted">{workspacePath}</span>
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            title={`从最近列表移除 ${workspaceLabel(workspacePath)}`}
                            aria-label={`从最近列表移除 ${workspaceLabel(workspacePath)}`}
                            onClick={e => {
                              e.stopPropagation();
                              void onForgetWorkspace(workspacePath);
                            }}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-app-text-muted opacity-0 transition-opacity hover:bg-rose-500/10 hover:text-rose-500 focus:opacity-100 group-hover:opacity-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                          <ChevronRight className="h-4 w-4 shrink-0 text-app-text-muted group-hover:translate-x-0.5 group-hover:text-app-accent transition-transform duration-150" />
                        </div>
                      </div>
                    </motion.div>
                  )) : (
                    workspaceKeyword ? (
                      <div className="rounded-lg border border-dashed border-app-border/80 px-4 py-8 text-center text-xs text-app-text-muted">
                        没有匹配「{workspaceQuery.trim()}」的工作区
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-app-border/80 px-4 py-6 text-center text-xs text-app-text-secondary">
                        最近的工作区已显示在左侧「继续上次工作」。
                      </div>
                    )
                  )
                ) : (
                  <div className="rounded-lg border border-dashed border-app-border/80 px-4 py-8 text-center text-xs text-app-text-muted">
                    暂无最近工作区
                  </div>
                )}

                {recentWorkspaces.length > 6 && (
                  <button
                    type="button"
                    data-welcome-show-all-workspaces
                    onClick={() => setShowAllWorkspacesDialog(true)}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-app-border/80 px-3 py-2.5 text-xs font-medium text-app-text-secondary transition-colors hover:border-app-accent/60 hover:bg-app-raised hover:text-app-accent focus:outline-none focus:ring-2 focus:ring-app-accent"
                  >
                    查看全部（共 {recentWorkspaces.length} 个）…
                  </button>
                )}
              </div>

              <div className="border-t border-app-border/60 pt-4">
                <div className="mb-1.5 text-[11px] font-semibold text-app-text-muted">快速上手</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onOpenHelp}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-transparent px-3 py-2 text-xs font-medium text-app-text-secondary transition-colors hover:border-app-border/60 hover:bg-app-surface hover:text-app-text-strong"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-app-accent" />
                    帮助文档
                  </button>
                  <button
                    type="button"
                    onClick={onOpenCliGuide}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-transparent px-3 py-2 text-xs font-medium text-app-text-secondary transition-colors hover:border-app-border/60 hover:bg-app-surface hover:text-app-text-strong"
                  >
                    <Keyboard className="h-3.5 w-3.5 text-app-accent" />
                    快捷键与命令
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-app-text-muted">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                本地工作区已准备就绪
              </div>
            </section>
          </div>

          <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-app-border/60 pt-4 text-[11px] text-app-text-muted">
            <nav aria-label="官网导航" className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {WELCOME_SITE_LINKS.map(link => (
                <button
                  type="button"
                  key={link.url}
                  title={link.url}
                  onClick={() => window.open(link.url, '_blank', 'noopener,noreferrer')}
                  className="flex cursor-pointer items-center gap-1 text-app-text-secondary transition-colors hover:text-app-accent hover:underline focus:outline-none focus-visible:text-app-accent focus-visible:underline"
                >
                  <link.icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {link.label}
                </button>
              ))}
            </nav>
            {window.lingBuilder?.cloudAccount && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {accountSession.authenticated ? (
                  <>
                    <span className="flex items-center gap-1.5 text-app-text-secondary" title={accountSession.email}>
                      <UserRound className="h-3 w-3" aria-hidden="true" />
                      <span className="max-w-[16rem] truncate">{accountSession.email}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void signOutCloudAccount()}
                      className="cursor-pointer items-center gap-1 text-app-text-secondary transition-colors hover:text-app-accent hover:underline focus:outline-none focus-visible:text-app-accent focus-visible:underline"
                    >
                      退出
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void requestCloudAccountLogin({ initialMode: 'login', description: '登录后可购买或启用收费模块；还没有账号可点「注册新账号」。' })}
                      className="flex cursor-pointer items-center gap-1 text-app-text-secondary transition-colors hover:text-app-accent hover:underline focus:outline-none focus-visible:text-app-accent focus-visible:underline"
                    >
                      <UserRound className="h-3 w-3" aria-hidden="true" />
                      登录账号
                    </button>
                    <button
                      type="button"
                      onClick={() => void requestCloudAccountLogin({ initialMode: 'register' })}
                      className="cursor-pointer items-center gap-1 text-app-text-secondary transition-colors hover:text-app-accent hover:underline focus:outline-none focus-visible:text-app-accent focus-visible:underline"
                    >
                      注册账号
                    </button>
                  </>
                )}
              </div>
            )}
            <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />本地模式</span>
          </footer>
        </div>
      </main>

      <RecentWorkspacesDialog
        open={showAllWorkspacesDialog}
        isDarkMode={isDarkMode}
        recentWorkspaces={recentWorkspaces}
        initialQuery={workspaceQuery}
        onOpenWorkspace={workspacePath => {
          setShowAllWorkspacesDialog(false);
          void onOpenRecentWorkspace(workspacePath);
        }}
        onForgetWorkspace={workspacePath => { void onForgetWorkspace(workspacePath); }}
        onClose={() => setShowAllWorkspacesDialog(false)}
      />

      <ProjectTypeDialog
        open={showProjectTypeDialog}
        isDarkMode={isDarkMode}
        onSelectWindowsUi={() => {
          setShowProjectTypeDialog(false);
          onCreateProject('windows-ui');
        }}
        onSelectWindowsDll={() => {
          setShowProjectTypeDialog(false);
          onCreateProject('windows-dll');
        }}
        onSelectWindowsConsole={() => {
          setShowProjectTypeDialog(false);
          onCreateProject('windows-console');
        }}
        onClose={() => setShowProjectTypeDialog(false)}
      />

      <CreateModuleDialog
        open={showCreateModuleDialog}
        isDarkMode={isDarkMode}
        onClose={() => setShowCreateModuleDialog(false)}
      />
    </div>
  );
}
