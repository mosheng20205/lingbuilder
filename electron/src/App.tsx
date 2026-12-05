import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import lingBuilderIcon from '../../image/lingbuilder-ide-icon-v1.png';
import {
  FolderCode,
  Layers,
  Terminal,
  Sun,
  Moon,
  Upload,
  Play,
  Square,
  CheckCircle,
  HelpCircle,
  FileUp,
  Cpu,
  RefreshCw,
  X,
  ChevronRight,
  Hammer,
  Package,
  Code,
  Sparkles,
  FolderPlus,
  FolderOpen,
  Save,
  Undo2,
  Redo2,
  Copy,
  ClipboardPaste,
  ShieldCheck,
  Minus,
  Maximize2,
  Minimize2,
  ChevronUp,
  ChevronDown,
  Command as CommandIcon,
  Settings as SettingsIcon,
  Search,
  Bug,
  Columns2,
  Rows2,
  MoveRight,
  AlertCircle,
  AlertTriangle
} from 'lucide-react';

import {
  AppliedWorkspaceFile,
  BottomPanelTabType,
  CommandHintContent,
  CppFile,
  ExtractedString,
  ProblemItem,
  DiffResult,
  SourceControlStatus,
  WorkspaceEditProposal
} from './types';
import { initialFiles } from './data/templates';
import { computeDiff } from './utils/diff';
import { setActiveLingCppTokenColorSettings } from './services/lingCpp/semanticTheme';
import { applyWorkbenchAppearanceToDocument, isDarkTheme } from './services/ui/workbenchTheme';
import { MotionConfig, motion } from 'motion/react';
import { GlassPopover } from './components/ui/GlassPopover';

// Components
import Sidebar from './components/Sidebar';
import SidebarResizeSash, { suppressNextSyntheticClick } from './components/SidebarResizeSash';
import DiffViewer, { DiffViewerHandle } from './components/DiffViewer';
import MonacoCodeEditor from './components/MonacoCodeEditor';
import type { MonacoCodeEditorHandle, MonacoEditorState } from './components/MonacoCodeEditor';
import BottomPanel from './components/BottomPanel';
import CommandPalette from './components/CommandPalette';
import ToastHost from './components/ToastHost';
import { showToast } from './services/ui/toastService';
import {
  loadCommandPaletteRecents,
  recordCommandPaletteRecent
} from './services/commands/commandPaletteRecents';
import SettingsDialog from './components/SettingsDialog';
import ProjectBuildPathsDialog, { type ProjectBuildPathsDialogValue } from './components/ProjectBuildPathsDialog';
import ProjectBuildPropertiesDialog, { type ProjectBuildPropertiesDialogValue } from './components/ProjectBuildPropertiesDialog';
import InstallerExportDialog, { type InstallerExportDialogValue, type InstallerExportPreflight } from './components/InstallerExportDialog';
import EmbeddedResourcesDialog from './components/EmbeddedResourcesDialog';
import WorkspaceSearchDialog from './components/WorkspaceSearchDialog';
import EnvironmentRepairCenter from './components/EnvironmentRepairCenter';
import SdkDependencyInstallerDialog from './components/SdkDependencyInstallerDialog';
import CliGuideDialog from './components/CliGuideDialog';
import AccountTitleBarEntry from './components/AccountTitleBarEntry';
import ProTitleBarBadge from './components/ProTitleBarBadge';
import AboutDialog from './components/AboutDialog';
import UpdateDialog, { formatUpdateDate, type UpdateDialogInfo } from './components/UpdateDialog';
import HelpCenterDialog from './components/HelpCenterDialog';
import SponsorDialog from './components/SponsorDialog';
import ProjectNameDialog from './components/ProjectNameDialog';
import ProjectTypeDialog from './components/ProjectTypeDialog';
import RecentWorkspacesDialog from './components/RecentWorkspacesDialog';
import WorkbenchConfirmDialog from './components/WorkbenchConfirmDialog';
import CloudAccountLoginDialog from './components/CloudAccountLoginDialog';
import { ModalShell } from './components/ui/ModalShell';
import {
  cancelCloudAccountLoginDialog,
  getActiveCloudAccountLoginDialog,
  requestCloudAccountLogin,
  settleCloudAccountLoginDialog,
  subscribeCloudAccountLoginDialog,
  type CloudAccountLoginRequest
} from './services/workbench/cloudAccountLoginService';
import {
  getCloudAccountSessionState,
  signOutCloudAccount,
  subscribeCloudAccountSession
} from './services/workbench/cloudAccountSessionStore';
import {
  cancelWorkbenchDialog,
  getActiveWorkbenchDialog,
  requestWorkbenchAlert,
  requestWorkbenchConfirm,
  requestWorkbenchPrompt,
  settleWorkbenchDialog,
  subscribeWorkbenchDialog,
  type WorkbenchDialogRequest
} from './services/workbench/workbenchConfirmService';
import WelcomePage from './components/WelcomePage';
import TextFileStatusControls from './components/TextFileStatusControls';
import EditorPositionStatus from './components/EditorPositionStatus';
import {
  DIFF_VIEW_MODE_CHANGE_EVENT,
  type DiffViewMode
} from './services/editor/diffViewMode';
import {
  TEXT_FILE_ENCODINGS,
  TEXT_FILE_EOLS,
  type ProjectFileReadProblem,
  type TextFileEncoding,
  type TextFileEol,
  type TextFileFormat
} from './services/files/types';
import {
  getCurrentFileContent,
  isEditorFileDirty,
  updateEditorFileContent
} from './services/files/editorFileState';
import {
  isWorkspaceSaveEcho,
  type WorkspaceSaveEchoSnapshot
} from './services/files/workspaceSaveEchoService';
import {
  createCommandService,
  createKeybindingService,
  createCommandPaletteContext,
  isSafeGlobalKeybinding,
  isSuccessfulCommandResult,
  normalizeKeybinding,
  WORKBENCH_DEFAULT_KEYBINDINGS,
  type CommandContext,
  type CommandPresentation,
  type RegisteredCommand
} from './services/commands';
import type {
  ConfigurationTarget,
  ConfigurationValue,
  WorkbenchConfigurationKey,
  WorkbenchConfigurationSnapshot
} from './services/configuration';
import { getWorkbenchConfigurationMutationTarget } from './services/configuration';
import {
  LEGACY_EDITOR_EXPERIENCE_MODE_KEY,
  LEGACY_EDITOR_FONT_SIZE_KEY,
  planLegacyWorkbenchConfigurationMigration
} from './services/configuration/legacyWorkbenchConfiguration';
import { createConfigurationMutationQueue, runGuardedConfigurationUpdate } from './services/configuration/configurationUpdateGuard';
import {
  requestWindowDesignerLingCppSource,
  WINDOW_DESIGNER_LINGCPP_SOURCE_REQUEST,
  WINDOW_DESIGNER_BUILD_RUN_STATE,
  WindowDesignerLingCppSourceRequestDetail,
  WindowDesignerBuildRunStateDetail
} from './services/windowDesigner/windowDesignerCommands';
import { describeWindowSourceClobber } from './services/windowDesigner/windowSourceClobber';
import {
  getLingWindowSourceFileName,
  getLingWindowSourceFilePath,
  normalizeWindowDesignerState,
  readWindowDesignerState,
  saveWindowDesignerState,
  PersistedWindowDesignerState,
  WINDOW_DESIGNER_DIRTY_STATE_CHANGED,
  WINDOW_DESIGNER_PROJECT_UPDATED
} from './services/windowDesigner/windowDesignerService';
import {
  hasLingCppEventHandler,
  selectControlEventTargetFile
} from './services/windowDesigner/controlEventTargetFile';
import type { WindowDesignerDirtyStateDetail } from './services/windowDesigner/windowDesignerService';
import type { LingEmbeddedResource } from './services/windowDesigner/types';
import {
  ensureLingCppControlEventHandler,
  type OpenControlEventCodeDetail
} from './services/windowDesigner/controlEventCodeService';
import {
  deleteDesignerImageResource,
  selectAndImportDesignerImage,
  selectAndImportCppSourceFiles,
  type DesignerImageDeleteResult,
  type DesignerImageImportResult
} from './services/windowDesigner/designerAssetClient';
import { sourceControlService, type SourceControlMutation } from './services/lingCpp/sourceControlService';
import { applyProjectFileDelete, applyProjectFileRename, filterProjectSaveableFiles, isProjectSaveableFilePath } from './services/workspace/projectFileState';
import {
  applyWorkspaceReplace,
  previewWorkspaceReplace,
  queryWorkspace,
  rollbackWorkspaceReplace
} from './services/workspace/workspaceSearchClient';
import {
  createWorkspaceSearchRevealDetail,
  findWorkspaceSearchProject,
  refreshWorkspaceSearchEditorFiles
} from './services/workspace/workspaceSearchEditorState';
import {
  createProjectFileLoadState,
  getProjectFileEditorAvailability,
  hasUsableProjectFilePayload,
  isProjectFileLoadPending
} from './services/workspace/projectFileLoadState';
import {
  createProjectMutationOwner,
  isProjectMutationOwnerCurrent,
  type ProjectMutationOwner
} from './services/workspace/projectMutationOwner';
import type {
  WorkspaceReplaceApplyRequest,
  WorkspaceReplaceApplyResponse,
  WorkspaceReplacePreviewRequest,
  WorkspaceReplacePreviewResponse,
  WorkspaceReplaceRollbackRequest,
  WorkspaceReplaceRollbackResponse,
  WorkspaceSearchMatch,
  WorkspaceSearchQueryRequest,
  WorkspaceSearchQueryResponse
} from './services/workspace/workspaceSearchTypes';
import type { BeginnerFindResultEntry } from './services/lingCpp/beginnerFind';
import { LINGCPP_FIND_RESULTS_EVENT, type FindResultsData } from './services/lingCpp/beginnerFindEvents';
import { formatEnvironmentCheckOutput } from './services/tasks/environmentCheckPresentation';
import { createEnvironmentCheckRequestGate } from './services/tasks/environmentCheckRequestGate';
import { fetchWithSdkDependencies } from './services/sdkDependencies/sdkDependencyClient';
import type { TaskSnapshot } from './services/tasks/taskService';
import type { ClangdStatus } from './services/lsp/clangdService';
import type { BuildArchitecture, BuildConfiguration, BuildMode } from './services/tasks/buildConfigurationService';
import { closeEditorGroupTab, collapseEditorGroups, moveEditorTab, restoreEditorGroupLayout, selectEditorGroupTab, splitEditorGroup, type EditorGroupLayout } from './services/editor/editorGroupLayout';
import { getLingCppProblems } from './services/lingCpp/languageService';
import { EditorExperienceMode, adaptProblemForBeginner } from './services/lingCpp/beginnerService';
import { parseLingCpp } from './services/lingCpp/parser';
import { areDesignerProjectsEquivalent } from './services/lingCpp/aiEditService';
import { collectProjectDeclarationContexts, EMPTY_PROJECT_GLOBALS_SOURCE, isProjectGlobalsFilePath, PROJECT_GLOBALS_FILE_NAME } from './services/lingCpp/projectGlobalService';
import { executeProjectGlobalVariableCommand } from './services/lingCpp/projectGlobalCommandService';
import { EMPTY_PROJECT_DATA_TYPES_SOURCE, isProjectDataTypesFilePath, PROJECT_DATA_TYPES_FILE_NAME } from './services/lingCpp/projectDataTypeService';
import { createProjectDllDeclarationModuleFromSources, EMPTY_PROJECT_DLL_COMMANDS_SOURCE, isProjectDllCommandsFilePath, PROJECT_DLL_COMMANDS_FILE_NAME, PROJECT_DLL_MODULE_ID } from './services/lingCpp/projectDllCommandService';
import { createProjectCppSourceDeclarationModuleFromSources, isProjectCppSourceLibraryFilePath, EMPTY_PROJECT_CPP_SOURCE_LIBRARY_SOURCE, PROJECT_CPP_SOURCE_LIBRARY_FILE_NAME, PROJECT_CPP_SOURCE_MODULE_ID } from './services/lingCpp/projectCppSourceLibraryService';
import { executeProjectDataTypeCommand } from './services/lingCpp/projectDataTypeCommandService';
import { createProjectConstantRenameProposal, findProjectConstantReferences } from './services/lingCpp/projectConstantReferenceService';
import { findFunctionLibraryReferences, isFunctionLibrarySource, renameFunctionLibraryAcrossSources } from './services/lingCpp/functionLibraryService';
import type { LingCppAstEdit } from './services/lingCpp/types';
import { InstalledModule, LingCppModuleContext, ModuleHintContent } from './services/modules/types';
import {
  DEFAULT_SOLUTION,
  SolutionModel,
  buildSolution,
  cleanSolution,
  configureSolutionProject,
  createSolutionFolder,
  importSolutionProject,
  createSolutionProject,
  deleteSolutionProject,
  fetchSolution,
  getSolutionProjectDirectory,
  moveSolutionProject,
  renameSolutionProject,
  rebuildSolution,
  setStartupProject,
  type SolutionCommandResult
} from './services/solution/solutionClient';
import {
  CREATE_SOLUTION_FOLDER_COMMAND,
  MOVE_PROJECT_TO_SOLUTION_FOLDER_COMMAND,
  RENAME_SOLUTION_PROJECT_COMMAND
} from './services/solution/solutionExplorerMenu';
import {
  createInactiveTextEditorStatus,
  disposeWorkbenchTextModelsForSource,
  getEditorHistoryPresentation,
  renameWorkbenchTextModelsForSource,
  TextModelIdentity,
  workbenchTextModelService
} from './services/textModel';
import { LINGBUILDER_DISPLAY_VERSION, LINGBUILDER_OFFICIAL_SITE_URL } from './services/product/productInfo';
import BuildStampLabel from './components/BuildStampLabel';

const LINGBUILDER_QQ_GROUP_URL = 'https://qm.qq.com/q/q2VNHZXLXy';
// 反馈 Issue 直达链接；Electron 下真实打开走主进程 community:open-issue 的同一份白名单。
const LINGBUILDER_GITEE_ISSUES_URL = 'https://gitee.com/MoSheng2020/lingbuilder/issues/IKJT45';
const LINGBUILDER_GITHUB_ISSUES_URL = 'https://github.com/mosheng20205/lingbuilder/issues';
// Web 模式下创建独立项目工作区并整页刷新后，跳过欢迎页直接进入工作台的一次性标记。
const AUTO_ENTER_WORKSPACE_FLAG = 'lingbuilder:auto-enter-workspace';

/** 主进程 app:check-update 的返回结构；直链/校验值等字段在旧云端上可能缺失。 */
interface UpdateCheckPayload {
  ok: boolean;
  hasUpdate: boolean;
  latestVersion?: string;
  releaseTitle?: string;
  websiteUrl?: string;
  downloadUrl?: string | null;
  sha256?: string | null;
  fileSize?: string | null;
  releaseNotes?: string | null;
  publishedAt?: string | null;
  channel?: string | null;
  error?: string;
}

/** 把检查结果整理成更新对话框所需信息：直链或校验值缺失时对话框会自动只保留「前往官网下载」。 */
const createUpdateDialogInfo = (result: UpdateCheckPayload, silent = false): UpdateDialogInfo => ({
  status: 'update',
  latestVersion: result.latestVersion,
  releaseTitle: result.releaseTitle,
  websiteUrl: result.websiteUrl || LINGBUILDER_OFFICIAL_SITE_URL,
  downloadUrl: result.downloadUrl ?? null,
  sha256: result.sha256 ?? null,
  fileSize: result.fileSize ?? null,
  releaseNotes: result.releaseNotes ?? null,
  publishedAt: result.publishedAt ?? null,
  channel: result.channel ?? null,
  ...(silent ? { silent: true } : {})
});

/** 把多行更新说明拆成非空行列表，供悬浮更新日志逐条渲染为条目。 */
const splitUpdateNoteLines = (notes?: string | null): string[] =>
  (notes || '').split(/\r?\n/u).map(line => line.trim()).filter(Boolean);

/** 上次更新尝试未生效时把主进程诊断说明（核心文件被 MCP 宿主占用等）合并进更新对话框信息。 */
const mergeUpdateAttemptNotice = async (info: UpdateDialogInfo): Promise<UpdateDialogInfo> => {
  const verifyAttempt = window.lingBuilder?.updates?.verifyAttempt;
  if (!verifyAttempt) return info;
  try {
    const attempt = await verifyAttempt();
    if (attempt?.pending && !attempt.tookEffect && attempt.message) {
      return { ...info, attemptFailureNotice: attempt.message };
    }
  } catch { /* 校验通道异常时按普通更新流程展示，不阻断 */ }
  return info;
};

const generateDefaultLingCppContentForWindow = (win: any) => {
  const className = win.className || '自定义窗体';
  const fileName = win.fileName;
  
  return `包 LingBuilder
使用 Win32窗口
使用 标准控件

类 ${className} : 公开 窗体
公开:
    文本型 关联设计文件 = "${fileName}"

    构造()
        调试输出("${win.title || className}初始化完毕，Win32 渲染正常。")

    事件 _${className}_创建完毕()
        调试输出("已载入 ${fileName} 关联布局。")
结束类
`;
};

type LingBuilderWindowControls = {
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  isMaximized: () => Promise<boolean>;
  close: () => Promise<void>;
  confirmClose: () => Promise<void>;
  onCloseRequested: (listener: () => void) => () => void;
};

const getNativeWindowControls = () => {
  return (window as Window & {
    lingBuilder?: {
      windowControls?: LingBuilderWindowControls;
    };
  }).lingBuilder?.windowControls;
};

type PendingDesignerEventEdit = {
  proposal: WorkspaceEditProposal;
  appliedFiles: AppliedWorkspaceFile[];
  targetFilePath: string;
  handlerName: string;
  controlName?: string;
  eventName?: string;
  windowTitle?: string;
  newText: string;
  owner: ProjectMutationOwner;
};

type OwnedWorkspaceReplacePreview = {
  preview: WorkspaceReplacePreviewResponse;
  owner: ProjectMutationOwner;
};

type EditorOperation = 'save' | 'build' | 'file-mutation';

const getEditorOperationLabel = (operation: EditorOperation | null) => {
  if (operation === 'build') return '构建';
  if (operation === 'file-mutation') return '文件操作';
  return '保存';
};

/** 工作台保存请求的显式超时：本地服务正常毫秒级返回，超时说明服务僵死或被挂起。 */
const WORKBENCH_SAVE_TIMEOUT_MS = 30_000;
/** 判断异常是否为请求超时/中止（AbortSignal.timeout 抛出 TimeoutError，外部 abort 抛出 AbortError）。 */
const isAbortLikeTimeoutError = (error: unknown) => {
  const name = error instanceof Error ? error.name : '';
  return name === 'TimeoutError' || name === 'AbortError';
};

const DEFAULT_EDITOR_FONT_SIZE = 13;
const MIN_EDITOR_FONT_SIZE = 10;
const MAX_EDITOR_FONT_SIZE = 24;
const DEFAULT_LEFT_SIDEBAR_WIDTH = 264;
const MIN_LEFT_SIDEBAR_WIDTH = 160;
const MAX_LEFT_SIDEBAR_WIDTH = 600;
const DEFAULT_SIDEBAR_FONT_SIZE = 13;
const DEFAULT_PANEL_FONT_SIZE = 12;
const MIN_CHROME_FONT_SIZE = 10;
const MAX_CHROME_FONT_SIZE = 20;

const clampEditorFontSize = (value: number) => {
  return Math.max(MIN_EDITOR_FONT_SIZE, Math.min(MAX_EDITOR_FONT_SIZE, Math.round(value)));
};

const clampChromeFontSize = (value: number) => {
  return Math.max(MIN_CHROME_FONT_SIZE, Math.min(MAX_CHROME_FONT_SIZE, Math.round(value)));
};

const clampLeftSidebarWidth = (value: number) => {
  return Math.max(MIN_LEFT_SIDEBAR_WIDTH, Math.min(MAX_LEFT_SIDEBAR_WIDTH, Math.round(value)));
};

const getInitialEditorFontSize = () => {
  try {
    const savedValue = window.localStorage.getItem(LEGACY_EDITOR_FONT_SIZE_KEY);
    if (!savedValue) return DEFAULT_EDITOR_FONT_SIZE;
    const parsedValue = Number.parseInt(savedValue, 10);
    return Number.isFinite(parsedValue) ? clampEditorFontSize(parsedValue) : DEFAULT_EDITOR_FONT_SIZE;
  } catch {
    return DEFAULT_EDITOR_FONT_SIZE;
  }
};

const getInitialEditorExperienceMode = (): EditorExperienceMode => {
  try {
    const savedValue = window.localStorage.getItem(LEGACY_EDITOR_EXPERIENCE_MODE_KEY);
    if (savedValue === 'professional' || savedValue === 'native') return savedValue;
    return 'beginner';
  } catch {
    return 'beginner';
  }
};

// 日志类状态封顶：只进不出的数组在长会话里会把渲染进程推向 V8 堆上限（2026-10-15 客户崩溃）。
const MAX_BUILD_LOG_LINES = 4000;
const MAX_DEBUG_LOG_LINES = 5000;

/** Windows 路径不区分大小写；统一正斜杠比较，判断绝对路径是否位于工作区内。 */
const isPathInsideWorkspace = (absolutePath: string, workspacePath: string): boolean => {
  const normalize = (value: string) => value.replace(/\\+/g, '/').replace(/\/+$/g, '').toLowerCase();
  const normalizedPath = normalize(absolutePath);
  const normalizedRoot = normalize(workspacePath);
  if (!normalizedPath || !normalizedRoot) return false;
  return normalizedPath === normalizedRoot || normalizedPath.startsWith(`${normalizedRoot}/`);
};

/** 把工作区内绝对路径换算为相对路径（正斜杠）。调用前应先用 isPathInsideWorkspace 校验。 */
const toWorkspaceRelativeFrom = (absolutePath: string, workspacePath: string): string => {
  const normalize = (value: string) => value.replace(/\\+/g, '/').replace(/\/+$/g, '');
  const normalizedPath = normalize(absolutePath);
  const normalizedRoot = normalize(workspacePath);
  return normalizedPath.startsWith(`${normalizedRoot}/`) ? normalizedPath.slice(normalizedRoot.length + 1) : normalizedPath;
};

/** 比较两组已安装模块列表是否内容一致（顺序敏感，按 id@version + 安装路径 + 清单哈希 + 开发源链接态）。 */
const areInstalledModuleListsEquivalent = (left: InstalledModule[] | undefined, right: InstalledModule[]) => {
  if (!Array.isArray(left) || left.length !== right.length) return false;
  const signatureOf = (module: InstalledModule) => `${module.manifest.id}@${module.manifest.version}:${module.installPath}:${module.sha256 || ''}:${module.isDevLink ? 'dev' : ''}`;
  return left.every((module, index) => signatureOf(module) === signatureOf(right[index]));
};

const getCurrentWindowDesignerProject = (projectId?: string) => readWindowDesignerState(projectId).project;
const getCurrentWindowDesignerProjectId = (projectId?: string) => getCurrentWindowDesignerProject(projectId).id || projectId || 'lingbuilder-ui-project';

const inferFileLanguage = (filePath: string): CppFile['language'] => {
  const normalizedPath = filePath.toLowerCase();
  if (normalizedPath.endsWith('.lcpp')) return 'lingcpp';
  if (normalizedPath.endsWith('.e')) return 'epl';
  if (normalizedPath.endsWith('.cpp')) return 'cpp';
  if (normalizedPath.endsWith('.h')) return 'header';
  if (normalizedPath.endsWith('.rc')) return 'resource';
  if (normalizedPath.endsWith('.ini')) return 'ini';
  return 'cpp';
};

const DEFAULT_TEXT_FILE_FORMAT: TextFileFormat = { encoding: 'utf8', eol: 'lf' };
const readTextFileFormat = (value: unknown): TextFileFormat => {
  if (!value || typeof value !== 'object') return DEFAULT_TEXT_FILE_FORMAT;
  const candidate = value as Partial<TextFileFormat>;
  return {
    encoding: TEXT_FILE_ENCODINGS.includes(candidate.encoding as TextFileEncoding)
      ? candidate.encoding as TextFileEncoding
      : DEFAULT_TEXT_FILE_FORMAT.encoding,
    eol: TEXT_FILE_EOLS.includes(candidate.eol as TextFileEol)
      ? candidate.eol as TextFileEol
      : DEFAULT_TEXT_FILE_FORMAT.eol
  };
};

const getTextFileFormat = (file: CppFile): TextFileFormat => ({
  encoding: file.encoding,
  eol: file.eol
});

const isSameTextFileFormat = (left: TextFileFormat, right: TextFileFormat): boolean => (
  left.encoding === right.encoding && left.eol === right.eol
);

interface EditorFlushState {
  ok: boolean;
  files: CppFile[];
  diagnostics: string[];
}

const isStringRecord = (value: unknown): value is Record<string, string> => Boolean(value)
  && typeof value === 'object'
  && !Array.isArray(value)
  && Object.values(value as Record<string, unknown>).every(item => typeof item === 'string');

const STALE_PROJECT_MUTATION_MESSAGE = '项目已切换或重新载入，已忽略旧项目的异步响应。';

/** 内部竞态守卫文案不得原样泄漏给用户：转成可操作的中文提示，其余诊断原样透出。 */
const describeProjectMutationBlockerMessage = (rawMessage: string | undefined, fallback: string): string => (
  rawMessage === STALE_PROJECT_MUTATION_MESSAGE
    ? '项目文件正在切换或重新载入，本次操作未执行；请稍后重试，若持续出现请重新载入解决方案。'
    : rawMessage || fallback
);

const getWorkbenchCommandKeybindings = (
  commandId: string,
  defaults: readonly string[],
  overrides: Record<string, string>
): string[] => {
  const override = overrides[commandId];
  if (!override?.trim()) return [...defaults];
  try {
    const normalized = normalizeKeybinding(override);
    return isSafeGlobalKeybinding(normalized) ? [normalized] : [...defaults];
  } catch {
    return [...defaults];
  }
};

export default function App() {
  const [solution, setSolution] = useState<SolutionModel>(DEFAULT_SOLUTION);
  const [windowDesignerState, setWindowDesignerState] = useState<PersistedWindowDesignerState>(() => readWindowDesignerState());
  const [designerDirty, setDesignerDirty] = useState(false);
  const designerDirtyRef = useRef(false);
  const designerSavedSnapshotRef = useRef(JSON.stringify(windowDesignerState.project));
  const activeSolutionProject = solution.projects.find(project => project.id === solution.startupProjectId) || solution.projects[0] || DEFAULT_SOLUTION.projects[0];
  const activeSolutionProjectRef = useRef(activeSolutionProject);
  activeSolutionProjectRef.current = activeSolutionProject;
  const activeProjectHasWindowDesigner = activeSolutionProject.type === 'visual-cpp';
  const activeProjectId = activeSolutionProject.id;
  // 动态库输出项目没有运行入口：F5「生成并运行」禁用，编译走「生成」/「生成解决方案」。
  // 兼容两种来源：windows-dll 模板项目（旧版本创建时未写 outputType）与显式 outputType: 'dll' 的项目。
  const activeProjectIsDllOutput = activeSolutionProject.type === 'windows-dll' || activeSolutionProject.buildProperties?.outputType === 'dll';
  const textModelWorkspaceId = solution.id || DEFAULT_SOLUTION.id;
  const textModelIdentity = (projectId: string, filePath: string): TextModelIdentity => ({
    workspaceId: textModelWorkspaceId,
    projectId,
    filePath
  });
  const activeProjectIdRef = useRef(activeProjectId);
  activeProjectIdRef.current = activeProjectId;
  const [loadedProjectId, setLoadedProjectId] = useState(activeProjectId);
  const loadedProjectIdRef = useRef(loadedProjectId);
  loadedProjectIdRef.current = loadedProjectId;
  const [projectFileLoadState, setProjectFileLoadState] = useState(() => createProjectFileLoadState(activeProjectId));
  // 单个文件读取/解码失败（GBK 等非 UTF-8 编码）的问题清单：项目其余文件照常可用，
  // 由编辑器上方提示条展示并提供「按 GBK 转存为 UTF-8」动作。
  const [projectFileLoadProblems, setProjectFileLoadProblems] = useState<ProjectFileReadProblem[]>([]);
  const [projectFileReloadToken, setProjectFileReloadToken] = useState(0);
  const projectFileLoadGenerationRef = useRef(0);
  const projectFileLoadKeyRef = useRef('');
  const projectFileLoadKey = JSON.stringify([activeProjectId, projectFileReloadToken]);
  if (projectFileLoadKeyRef.current !== projectFileLoadKey) {
    projectFileLoadKeyRef.current = projectFileLoadKey;
    projectFileLoadGenerationRef.current += 1;
  }
  const hydratedProjectIdsRef = useRef(new Set<string>());
  const projectSwitchInFlightRef = useRef(false);
  const projectFileEditorAvailability = getProjectFileEditorAvailability(
    activeProjectId,
    loadedProjectId,
    projectFileLoadState
  );
  const projectFilesLoading = projectFileEditorAvailability === 'loading';
  const projectFilesReady = projectFileEditorAvailability === 'ready';
  const projectFilesReadyRef = useRef(projectFilesReady);
  projectFilesReadyRef.current = projectFilesReady;
  const captureProjectMutationOwner = useCallback((): ProjectMutationOwner => (
    createProjectMutationOwner(activeProjectIdRef.current, projectFileLoadGenerationRef.current)
  ), []);
  const isCurrentProjectMutationOwner = useCallback((owner: ProjectMutationOwner): boolean => (
    isProjectMutationOwnerCurrent(owner, {
      activeProjectId: activeProjectIdRef.current,
      loadedProjectId: loadedProjectIdRef.current,
      loadGeneration: projectFileLoadGenerationRef.current,
      projectFilesReady: projectFilesReadyRef.current
    })
  ), []);
  const requireCurrentProjectMutationOwner = useCallback((owner: ProjectMutationOwner): void => {
    if (!isCurrentProjectMutationOwner(owner)) {
      throw new Error(STALE_PROJECT_MUTATION_MESSAGE);
    }
  }, [isCurrentProjectMutationOwner]);
  const [files, setFiles] = useState<CppFile[]>(() => {
    const proj = readWindowDesignerState().project;

    const currentFiles = [...initialFiles];
    proj.windows.forEach(win => {
      const sourceName = getLingWindowSourceFileName(win.fileName, win.className);
      const sourcePath = getLingWindowSourceFilePath(activeSolutionProject.sourceRoot, win.fileName, win.className);
      if (!currentFiles.some(f => f.path === sourcePath)) {
        currentFiles.push({
          path: sourcePath,
          name: sourceName,
          language: 'lingcpp',
          encoding: 'utf8',
          eol: 'lf',
          savedEncoding: 'utf8',
          savedEol: 'lf',
          formatModified: false,
          originalContent: generateDefaultLingCppContentForWindow(win),
          translatedContent: '',
          strings: [],
          isModified: false
        });
      }
    });
    return currentFiles;
  });
  const [activeFile, setActiveFile] = useState<CppFile>(() => {
    try {
      const rawActive = window.localStorage.getItem('lingbuilder.activeTabPath.v1');
      if (rawActive) {
        const found = files?.find(f => f.path === rawActive);
        if (found) return found;
      }
    } catch (e) {}
    return files ? (files.find(f => f.name === '游戏主窗体.lcpp') || files[0]) : initialFiles[0];
  });
  const filesRef = useRef<CppFile[]>([]);
  const projectFileVersionsRef = useRef<Record<string, string>>({});
  const inFlightSaveSnapshotsRef = useRef<Map<number, WorkspaceSaveEchoSnapshot>>(new Map());
  const inFlightSaveSequenceRef = useRef(0);
  const activeFileRef = useRef<CppFile | null>(null);
  const diffViewerRef = useRef<DiffViewerHandle>(null);
  const secondaryEditorRef = useRef<MonacoCodeEditorHandle>(null);
  const activeEditorGroupRef = useRef<'primary' | 'secondary'>('primary');
  const primaryEditorStateRef = useRef<MonacoEditorState>(createInactiveTextEditorStatus('loading'));
  const secondaryEditorStateRef = useRef<MonacoEditorState>(createInactiveTextEditorStatus('loading'));
  const saveWorkspaceCoreRef = useRef<(reason?: string, ownedByBuild?: boolean) => Promise<boolean>>(
    async () => false
  );
  const [editorState, setEditorState] = useState<MonacoEditorState>(() => createInactiveTextEditorStatus('loading'));
  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  useEffect(() => {
    activeFileRef.current = activeFile;
  }, [activeFile]);

  useEffect(() => {
    if (!projectFilesReady || loadedProjectId !== activeProjectId) return;
    const dirtyFiles = files.filter(isEditorFileDirty);
    if (dirtyFiles.length === 0 && !designerDirty) return;
    const timer = window.setTimeout(() => {
      const recoveryFiles = Object.fromEntries(filesRef.current.map(file => [file.path, getCurrentFileContent(file)]));
      const fileFormats = Object.fromEntries(filesRef.current.map(file => [file.path, getTextFileFormat(file)]));
      void fetch('/api/window-designer/recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProjectId,
          files: recoveryFiles,
          fileFormats,
          baseVersions: projectFileVersionsRef.current,
          openTabs: openTabsRef.current,
          activeFilePath: activeFileRef.current?.path,
           designerProject: designerDirtyRef.current
             ? activeProjectHasWindowDesigner ? readWindowDesignerState(activeProjectId).project : undefined
            : undefined
        })
      });
    }, 750);
    return () => window.clearTimeout(timer);
  }, [activeProjectHasWindowDesigner, activeProjectId, designerDirty, files, loadedProjectId, projectFilesReady]);

  const focusLingCppHandler = useCallback((handlerName: string, filePath?: string) => {
    // The editor may need one render to activate the selected .lcpp file. Re-send
    // both the view switch and focus request so a slow configuration/save roundtrip
    // cannot leave the designer visible after clicking an event handler.
    [0, 100, 260, 560, 1000].forEach(delay => {
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('force-code-view'));
        window.dispatchEvent(new CustomEvent('focus-epl-handler', { detail: { handlerName, filePath } }));
      }, delay);
    });
  }, []);

  const [openTabs, setOpenTabs] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem('lingbuilder.openTabs.v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return ['src/游戏主窗体.lcpp'];
  });
  const openTabsRef = useRef(openTabs);
  const [editorGroupLayout, setEditorGroupLayout] = useState<EditorGroupLayout>(() => {
    try { return restoreEditorGroupLayout(JSON.parse(window.localStorage.getItem('lingbuilder.editorGroups.v1') || 'null'), files.map(file => file.path), activeFile.path); }
    catch { return restoreEditorGroupLayout(null, files.map(file => file.path), activeFile.path); }
  });

  useEffect(() => {
    openTabsRef.current = openTabs;
    window.localStorage.setItem('lingbuilder.openTabs.v1', JSON.stringify(openTabs));
  }, [openTabs]);
  useEffect(() => {
    setEditorGroupLayout(previous => ({ ...previous, groups: previous.groups.map((group, index) => index === 0
      ? { ...group, tabs: openTabs, activePath: activeFile.path }
      : group) }));
  }, [activeFile.path, openTabs]);
  useEffect(() => { window.localStorage.setItem('lingbuilder.editorGroups.v1', JSON.stringify(editorGroupLayout)); }, [editorGroupLayout]);

  useEffect(() => {
    if (activeFile) {
      window.localStorage.setItem('lingbuilder.activeTabPath.v1', activeFile.path);
    }
  }, [activeFile]);

  const flushCurrentEditorDrafts = useCallback(async (): Promise<EditorFlushState> => {
    const owner = captureProjectMutationOwner();
    if (!isCurrentProjectMutationOwner(owner)) {
      return { ok: false, files: filesRef.current, diagnostics: [STALE_PROJECT_MUTATION_MESSAGE] };
    }
    const currentFile = activeFileRef.current;
    const editorHandle = diffViewerRef.current;
    if (!currentFile || !editorHandle) {
      return { ok: true, files: filesRef.current, diagnostics: [] };
    }

    const result = await editorHandle.flushPendingEdits();
    if (!isCurrentProjectMutationOwner(owner)) {
      return { ok: false, files: filesRef.current, diagnostics: [STALE_PROJECT_MUTATION_MESSAGE] };
    }
    if (!result.success) {
      return { ok: false, files: filesRef.current, diagnostics: result.diagnostics };
    }

    // 文件身份校验（串写根治）：编辑器返回的草稿属于哪个文件就只允许写回哪个文件。
    // 文件切换瞬间的陈旧闭包会让编辑器仍返回上一个文件（如 BrowserWindow.lcpp）的
    // 整份源码，此前直接写进新的活动文件，造成 MainWindow.lcpp 被 BrowserWindow 内容
    // 整文件覆盖的串写事故。身份不一致时丢弃本次草稿（缓冲保持原样）。
    if (result.filePath && currentFile.path !== result.filePath) {
      appendEditorTransactionLog(
        `【串写拦截·草稿提交·跨文件】编辑器挂起草稿属于 ${result.filePath}，当前文件是 ${currentFile.path}；已丢弃本次草稿合并。`
      );
      return { ok: true, files: filesRef.current, diagnostics: [] };
    }

    if (result.sourceCode === getCurrentFileContent(currentFile)) {
      return { ok: true, files: filesRef.current, diagnostics: [] };
    }

    const flushClobber = describeWindowSourceClobber(
      getCurrentWindowDesignerProject(activeProjectIdRef.current),
      activeSolutionProjectRef.current.sourceRoot,
      currentFile.path,
      result.sourceCode
    );
    if (flushClobber) {
      appendEditorTransactionLog(`【串写拦截·草稿提交】${flushClobber}；已忽略本次草稿合并。`);
      return { ok: true, files: filesRef.current, diagnostics: [] };
    }

    const updatedFile: CppFile = {
      ...currentFile,
      translatedContent: result.sourceCode,
      isModified: result.sourceCode !== currentFile.originalContent
    };
    const nextFiles = filesRef.current.map(file => file.path === updatedFile.path ? updatedFile : file);
    filesRef.current = nextFiles;
    activeFileRef.current = updatedFile;
    setFiles(nextFiles);
    setActiveFile(updatedFile);
    return { ok: true, files: nextFiles, diagnostics: [] };
  }, [captureProjectMutationOwner, isCurrentProjectMutationOwner]);

  const showEditorFlushFailure = useCallback((diagnostics: string[]) => {
    void requestWorkbenchAlert({
      title: '新手代码提交失败',
      description: diagnostics[0] || '当前操作已取消，源码未被覆盖。',
      confirmLabel: '知道了'
    });
  }, []);

  const handleSelectFile = useCallback(async (file: CppFile, forceCodeView: boolean = true): Promise<boolean> => {
    if (!projectFilesReadyRef.current) {
      appendEditorTransactionLog('【切换文件】项目文件仍在载入，请稍后再试。');
      return false;
    }
    let availableFiles = filesRef.current;
    if (activeFileRef.current && activeFileRef.current.path !== file.path) {
      const flushState = await flushCurrentEditorDrafts();
      if (!flushState.ok) {
        showEditorFlushFailure(flushState.diagnostics);
        return false;
      }
      availableFiles = flushState.files;
    }

    const latestFile = availableFiles.find(candidate => candidate.path === file.path) || file;
    setOpenTabs(prev => prev.includes(latestFile.path) ? prev : [...prev, latestFile.path]);
    activeEditorGroupRef.current = 'primary';
    setEditorState(createInactiveTextEditorStatus('switching-file'));
    activeFileRef.current = latestFile;
    setActiveFile(latestFile);
    if (forceCodeView) {
      window.dispatchEvent(new CustomEvent('force-code-view'));
    }
    return true;
  }, [flushCurrentEditorDrafts, showEditorFlushFailure]);

  const handleOpenProjectGlobalVariables = useCallback(async (projectId: string): Promise<void> => {
    const project = solution.projects.find(item => item.id === projectId);
    if (!project || project.type !== 'visual-cpp') return;
    if (projectId !== activeProjectIdRef.current) {
      await requestWorkbenchAlert({ title: '项目尚未就绪', description: '请先等待该项目切换并载入完成。', confirmLabel: '知道了' });
      return;
    }
    const sourceRoot = project.sourceRoot.replace(/\\/gu, '/').replace(/\/+$/u, '');
    const filePath = `${sourceRoot}/${PROJECT_GLOBALS_FILE_NAME}`;
    let targetFile = filesRef.current.find(file => file.path.replace(/\\/gu, '/') === filePath);
    if (!targetFile) {
      targetFile = {
        path: filePath,
        name: PROJECT_GLOBALS_FILE_NAME,
        language: 'lingcpp',
        encoding: 'utf8',
        eol: 'lf',
        savedEncoding: 'utf8',
        savedEol: 'lf',
        formatModified: false,
        originalContent: '',
        translatedContent: EMPTY_PROJECT_GLOBALS_SOURCE,
        strings: [],
        isModified: true
      };
      const nextFiles = [...filesRef.current, targetFile];
      filesRef.current = nextFiles;
      setFiles(nextFiles);
    }
    await handleSelectFile(targetFile);
  }, [handleSelectFile, solution.projects]);

  const handleOpenProjectDataTypes = useCallback(async (projectId: string): Promise<void> => {
    const project = solution.projects.find(item => item.id === projectId);
    if (!project || project.type !== 'visual-cpp') return;
    if (projectId !== activeProjectIdRef.current) {
      await requestWorkbenchAlert({ title: '项目尚未就绪', description: '请先等待该项目切换并载入完成。', confirmLabel: '知道了' });
      return;
    }
    const sourceRoot = project.sourceRoot.replace(/\\/gu, '/').replace(/\/+$/u, '');
    const filePath = `${sourceRoot}/${PROJECT_DATA_TYPES_FILE_NAME}`;
    let targetFile = filesRef.current.find(file => file.path.replace(/\\/gu, '/') === filePath);
    if (!targetFile) {
      targetFile = {
        path: filePath,
        name: PROJECT_DATA_TYPES_FILE_NAME,
        language: 'lingcpp',
        encoding: 'utf8',
        eol: 'lf',
        savedEncoding: 'utf8',
        savedEol: 'lf',
        formatModified: false,
        originalContent: '',
        translatedContent: EMPTY_PROJECT_DATA_TYPES_SOURCE,
        strings: [],
        isModified: true
      };
      const nextFiles = [...filesRef.current, targetFile];
      filesRef.current = nextFiles;
      setFiles(nextFiles);
    }
    await handleSelectFile(targetFile);
  }, [handleSelectFile, solution.projects]);

  const handleOpenProjectDllCommands = useCallback(async (projectId: string): Promise<void> => {
    const project = solution.projects.find(item => item.id === projectId);
    if (!project || project.type !== 'visual-cpp') return;
    if (projectId !== activeProjectIdRef.current) {
      await requestWorkbenchAlert({ title: '项目尚未就绪', description: '请先等待该项目切换并载入完成。', confirmLabel: '知道了' });
      return;
    }
    const sourceRoot = project.sourceRoot.replace(/\\/gu, '/').replace(/\/+$/u, '');
    const filePath = `${sourceRoot}/${PROJECT_DLL_COMMANDS_FILE_NAME}`;
    let targetFile = filesRef.current.find(file => file.path.replace(/\\/gu, '/') === filePath);
    if (!targetFile) {
      targetFile = {
        path: filePath,
        name: PROJECT_DLL_COMMANDS_FILE_NAME,
        language: 'lingcpp',
        encoding: 'utf8',
        eol: 'lf',
        savedEncoding: 'utf8',
        savedEol: 'lf',
        formatModified: false,
        originalContent: '',
        translatedContent: EMPTY_PROJECT_DLL_COMMANDS_SOURCE,
        strings: [],
        isModified: true
      };
      const nextFiles = [...filesRef.current, targetFile];
      filesRef.current = nextFiles;
      setFiles(nextFiles);
    }
    await handleSelectFile(targetFile);
  }, [handleSelectFile, solution.projects]);

  const handleOpenProjectCppSourceLibrary = useCallback(async (projectId: string): Promise<void> => {
    const project = solution.projects.find(item => item.id === projectId);
    if (!project || project.type !== 'visual-cpp') return;
    if (projectId !== activeProjectIdRef.current) {
      await requestWorkbenchAlert({ title: '项目尚未就绪', description: '请先等待该项目切换并载入完成。', confirmLabel: '知道了' });
      return;
    }
    const sourceRoot = project.sourceRoot.replace(/\\/gu, '/').replace(/\/+$/u, '');
    const filePath = `${sourceRoot}/${PROJECT_CPP_SOURCE_LIBRARY_FILE_NAME}`;
    let targetFile = filesRef.current.find(file => file.path.replace(/\\/gu, '/') === filePath);
    if (!targetFile) {
      targetFile = {
        path: filePath,
        name: PROJECT_CPP_SOURCE_LIBRARY_FILE_NAME,
        language: 'lingcpp',
        encoding: 'utf8',
        eol: 'lf',
        savedEncoding: 'utf8',
        savedEol: 'lf',
        formatModified: false,
        originalContent: '',
        translatedContent: EMPTY_PROJECT_CPP_SOURCE_LIBRARY_SOURCE,
        strings: [],
        isModified: true
      };
      const nextFiles = [...filesRef.current, targetFile];
      filesRef.current = nextFiles;
      setFiles(nextFiles);
    }
    await handleSelectFile(targetFile);
  }, [handleSelectFile, solution.projects]);

  const addPersistedFunctionLibraryToEditor = useCallback(async (filePath: string, sourceCode: string, select = true) => {
    const existing = filesRef.current.find(file => file.path.replace(/\\/gu, '/') === filePath.replace(/\\/gu, '/'));
    if (existing) {
      const refreshed = existing.translatedContent === sourceCode && existing.originalContent === sourceCode
        ? existing
        : { ...existing, originalContent: sourceCode, translatedContent: sourceCode, isModified: false };
      if (refreshed !== existing) {
        const nextFiles = filesRef.current.map(file => file === existing ? refreshed : file);
        filesRef.current = nextFiles;
        setFiles(nextFiles);
      }
      if (select) await handleSelectFile(refreshed);
      return;
    }
    const file: CppFile = {
      path: filePath,
      name: filePath.replace(/\\/gu, '/').split('/').at(-1) || filePath,
      language: 'lingcpp',
      encoding: 'utf8',
      eol: 'lf',
      savedEncoding: 'utf8',
      savedEol: 'lf',
      formatModified: false,
      originalContent: sourceCode,
      translatedContent: sourceCode,
      strings: [],
      isModified: false
    };
    const nextFiles = [...filesRef.current, file];
    filesRef.current = nextFiles;
    setFiles(nextFiles);
    if (select) await handleSelectFile(file);
  }, [handleSelectFile]);

  const [functionLibraryFolderVersion, setFunctionLibraryFolderVersion] = useState(0);

  const handleCreateFunctionLibrary = useCallback(async (projectId: string, prefill = '') => {
    const name = (await requestWorkbenchPrompt({
      title: '新建功能库',
      description: '将创建“功能/名称.lcpp”；名称可含子目录，如“网络/请求工具”。',
      inputLabel: '功能库名称',
      inputValue: prefill || '通用工具'
    }))?.trim();
    if (!name) return;
    const nameSegments = name.split(/[\\/]+/u).map(segment => segment.trim()).filter(Boolean);
    if (nameSegments.length === 0 || !nameSegments.every(segment => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(segment))) {
      await requestWorkbenchAlert({ title: '名称不合法', description: '功能库名称只能包含中文、字母、数字和下划线，且不能以数字开头；可带子目录（如 网络/请求工具），每一段规则相同。', confirmLabel: '知道了' });
      return;
    }
    const response = await fetch('/api/window-designer/function-libraries/create', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, name: nameSegments.join('/') })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) {
      await requestWorkbenchAlert({
        title: '新建功能库失败',
        description: result.error || '新建功能库失败。',
        confirmLabel: '知道了'
      });
      return;
    }
    appendEditorTransactionLog(`【功能库】已新建 ${result.filePath}`);
    if (projectId === activeProjectIdRef.current) await addPersistedFunctionLibraryToEditor(result.filePath, result.sourceCode);
  }, [addPersistedFunctionLibraryToEditor]);

  const handleCreateFunctionLibraryFolder = useCallback(async (projectId: string, prefill = '') => {
    const name = (await requestWorkbenchPrompt({
      title: '新建功能库文件夹',
      description: '将在“功能/”下创建文件夹；可含子级，如“网络/工具”。',
      inputLabel: '文件夹名称',
      inputValue: prefill
    }))?.trim();
    if (!name) return;
    const nameSegments = name.split(/[\\/]+/u).map(segment => segment.trim()).filter(Boolean);
    if (nameSegments.length === 0 || !nameSegments.every(segment => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(segment))) {
      await requestWorkbenchAlert({ title: '名称不合法', description: '文件夹名称只能包含中文、字母、数字和下划线，且不能以数字开头；可含子级（如 网络/工具），每一段规则相同。', confirmLabel: '知道了' });
      return;
    }
    const response = await fetch('/api/window-designer/function-libraries/create-folder', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, name: nameSegments.join('/') })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) {
      await requestWorkbenchAlert({ title: '新建文件夹失败', description: result.error || '新建文件夹失败。', confirmLabel: '知道了' });
      return;
    }
    setFunctionLibraryFolderVersion(version => version + 1);
    appendEditorTransactionLog(`【功能库】已新建文件夹 ${result.path || ''}`);
  }, []);

  const handleDeleteFunctionLibraryFolder = useCallback(async (projectId: string, folderPath: string) => {
    const normalizedFolderPath = folderPath.replace(/\\/g, '/');
    const confirmed = await requestWorkbenchConfirm({
      title: '删除文件夹',
      description: `确认删除功能库文件夹 ${normalizedFolderPath} 吗？仅允许删除空文件夹。`,
      confirmLabel: '删除',
      cancelLabel: '取消'
    });
    if (!confirmed) return;
    const sourceRoot = (activeSolutionProjectRef.current?.sourceRoot || '').replace(/\\/g, '/').replace(/\/+$/u, '');
    const directoryPrefix = sourceRoot ? `${sourceRoot}/功能/` : '功能/';
    const relativeName = normalizedFolderPath.startsWith(directoryPrefix) ? normalizedFolderPath.slice(directoryPrefix.length) : '';
    if (!relativeName) {
      await requestWorkbenchAlert({ title: '无法删除', description: `只能删除“功能/”目录下的文件夹：${normalizedFolderPath}`, confirmLabel: '知道了' });
      return;
    }
    const response = await fetch('/api/window-designer/function-libraries/delete-folder', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, name: relativeName })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) {
      await requestWorkbenchAlert({ title: '删除文件夹失败', description: result.error || '删除文件夹失败。', confirmLabel: '知道了' });
      return;
    }
    setFunctionLibraryFolderVersion(version => version + 1);
    appendEditorTransactionLog(`【功能库】已删除空文件夹 ${normalizedFolderPath}`);
  }, []);

  const handlePasteFunctionLibrary = useCallback(async (targetProjectId: string) => {
    if (targetProjectId === activeProjectIdRef.current) {
      const dirtyDependencyInput = filesRef.current.find(file => file.isModified && file.path.toLocaleLowerCase().endsWith('.lcpp'));
      if (dirtyDependencyInput) {
        await requestWorkbenchAlert({
          title: '请先保存当前修改',
          description: `请先保存 ${dirtyDependencyInput.name}，再粘贴功能库；依赖闭包需要以一致的项目源码生成事务。`,
          confirmLabel: '知道了'
        });
        return;
      }
    }
    let clipboardText = '';
    try { clipboardText = await navigator.clipboard.readText(); } catch { await requestWorkbenchAlert({ title: '无法读取剪贴板', description: '请先在项目树中复制功能库。', confirmLabel: '知道了' }); return; }
    const prefix = 'LINGBUILDER_FUNCTION_LIBRARY:';
    if (!clipboardText.startsWith(prefix)) {
      await requestWorkbenchAlert({ title: '剪贴板内容不匹配', description: '剪贴板中没有 LingBuilder 功能库。请右键功能库文件并选择“复制功能库”。', confirmLabel: '知道了' });
      return;
    }
    let payload: { sourceProjectId?: string; sourcePath?: string };
    try { payload = JSON.parse(clipboardText.slice(prefix.length)); } catch { await requestWorkbenchAlert({ title: '剪贴板内容损坏', description: '剪贴板中的功能库信息已损坏。', confirmLabel: '知道了' }); return; }
    let targetName: string | undefined;
    const previewCopy = async () => {
      const response = await fetch('/api/window-designer/function-libraries/copy', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, targetProjectId, targetName, approved: false })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok === false) throw new Error(result.error || '无法预览功能库复制。');
      return result.preview as any;
    };
    try {
      let preview = await previewCopy();
      while (preview.targetExists) {
        targetName = (await requestWorkbenchPrompt({
          title: '目标已有同名功能库',
          description: '目标项目已有同名功能库，请输入新的独立名称：',
          inputLabel: '新名称',
          inputValue: `${preview.targetName}副本`
        }))?.trim();
        if (!targetName) return;
        preview = await previewCopy();
      }
      const missingLines = [
        ...(preview.missing.libraries || []).map((item: string) => `缺少功能库：${item}`),
        ...(preview.missing.projectTypes || []).map((item: string) => `缺少项目数据类型：${item}`),
        ...(preview.missing.projectSymbols || []).map((item: string) => `缺少项目常量/全局变量：${item}`),
        ...(preview.missing.modules || []).map((item: string) => `缺少项目模块：${item}`)
      ];
      const conflictLines = (preview.conflicts || []).map((item: any) => `${item.name}：${item.reason}`);
      if (missingLines.length > 0 || conflictLines.length > 0) {
        await requestWorkbenchAlert({
          title: '依赖闭包不完整',
          description: [
            '功能库依赖闭包尚不能安全复制：',
            ...missingLines,
            ...conflictLines,
            '',
            '请先补齐源依赖，或处理目标项目中的同名定义后重试。'
          ].join('\n'),
          confirmLabel: '知道了'
        });
        return;
      }
      const copiedLibraries = (preview.libraries || []).filter((item: any) => item.action === 'copy');
      const reusedLibraries = (preview.libraries || []).filter((item: any) => item.action === 'reuse');
      const renamedLibraries = copiedLibraries.filter((item: any) => item.sourceName !== item.targetName);
      const copiedTypes = preview.resources?.projectTypes?.copied || [];
      const reusedTypes = preview.resources?.projectTypes?.reused || [];
      const copiedSymbols = preview.resources?.projectSymbols?.copied || [];
      const reusedSymbols = preview.resources?.projectSymbols?.reused || [];
      const enabledModules = preview.resources?.modules?.enabled || [];
      const reusedModules = preview.resources?.modules?.reused || [];
      const confirmed = await requestWorkbenchConfirm({
        title: '复制功能库',
        description: [
          `复制到：${preview.targetPath}`,
          `\n将复制功能库：${copiedLibraries.map((item: any) => item.targetName).join('、') || '无'}`,
          reusedLibraries.length ? `\n复用目标功能库：${reusedLibraries.map((item: any) => item.targetName).join('、')}` : '',
          renamedLibraries.length ? `\n自动避让重名：${renamedLibraries.map((item: any) => `${item.sourceName} → ${item.targetName}`).join('、')}` : '',
          copiedTypes.length ? `\n复制项目数据类型：${copiedTypes.join('、')}` : '',
          reusedTypes.length ? `\n复用相同数据类型：${reusedTypes.join('、')}` : '',
          copiedSymbols.length ? `\n复制项目常量/全局变量：${copiedSymbols.join('、')}` : '',
          reusedSymbols.length ? `\n复用相同项目符号：${reusedSymbols.join('、')}` : '',
          enabledModules.length ? `\n自动启用模块：${enabledModules.join('、')}` : '',
          reusedModules.length ? `\n复用已启用模块：${reusedModules.join('、')}` : '',
          '\n依赖闭包检查通过，以上内容会在同一次事务中写入。',
          '\n复制后是目标项目中的独立源码副本，不与原项目保持隐藏链接。',
          '\n是否继续？'
        ].filter(Boolean).join(''),
        confirmLabel: '复制',
        cancelLabel: '取消'
      });
      if (!confirmed) return;
      const response = await fetch('/api/window-designer/function-libraries/copy', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, targetProjectId, targetName, approved: true })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok === false) throw new Error(result.error || '复制功能库失败。');
      appendEditorTransactionLog(`【功能库】已复制依赖闭包，共写入 ${(result.updatedFiles || []).length} 个项目文件；入口 ${result.filePath}`);
      if (targetProjectId === activeProjectIdRef.current) {
        for (const file of (result.updatedFiles || [])) await addPersistedFunctionLibraryToEditor(file.filePath, file.sourceCode, false);
        await addPersistedFunctionLibraryToEditor(result.filePath, result.sourceCode, true);
      }
    } catch (error) {
      await requestWorkbenchAlert({ title: '复制功能库失败', description: error instanceof Error ? error.message : '复制功能库失败。', confirmLabel: '知道了' });
    }
  }, [addPersistedFunctionLibraryToEditor]);

  useEffect(() => {
    const revealProjectGlobalDefinition = async (event: Event) => {
      const detail = (event as CustomEvent<{ filePath?: string; line?: number; column?: number }>).detail;
      if (!detail?.filePath || !detail.line) return;
      const normalizePath = (value: string) => value.replace(/\\/gu, '/').replace(/^\.\//u, '').toLocaleLowerCase();
      const target = filesRef.current.find(file => normalizePath(file.path) === normalizePath(detail.filePath || ''));
      if (!target || !(await handleSelectFile(target))) return;
      [0, 80].forEach(delay => window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('lingcpp-reveal-line', { detail }));
      }, delay));
    };
    window.addEventListener('lingcpp-reveal-definition', revealProjectGlobalDefinition);
    return () => window.removeEventListener('lingcpp-reveal-definition', revealProjectGlobalDefinition);
  }, [handleSelectFile]);

  const handleCloseTab = useCallback(async (tabPath: string, event: React.MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();

    if (activeFileRef.current?.path === tabPath) {
      const flushState = await flushCurrentEditorDrafts();
      if (!flushState.ok) {
        showEditorFlushFailure(flushState.diagnostics);
        return;
      }
      setEditorState(createInactiveTextEditorStatus('switching-file'));
    }

    setOpenTabs(prev => {
      const index = prev.indexOf(tabPath);
      if (index === -1) return prev;

      const nextTabs = prev.filter(p => p !== tabPath);
      if (activeFileRef.current?.path === tabPath && nextTabs.length > 0) {
        const nextActivePath = nextTabs[Math.min(index, nextTabs.length - 1)];
        const nextActive = filesRef.current.find(f => f.path === nextActivePath);
        if (nextActive) {
          activeFileRef.current = nextActive;
          setActiveFile(nextActive);
        }
      }

      return nextTabs.length > 0 ? nextTabs : ['src/游戏主窗体.lcpp'];
    });
  }, [flushCurrentEditorDrafts, showEditorFlushFailure]);

  const updateEditorGroupFile = useCallback((filePath: string, content: string) => {
    const update = updateEditorFileContent(filesRef.current, activeFileRef.current, filePath, content);
    if (!update.updatedFile) return;
    filesRef.current = update.files;
    setFiles(update.files);
    if (update.activeFile && update.activeFile !== activeFileRef.current) {
      activeFileRef.current = update.activeFile;
      setActiveFile(update.activeFile);
    }
  }, []);

  const activateEditorGroup = useCallback((group: 'primary' | 'secondary') => {
    if (activeEditorGroupRef.current === group) return;
    activeEditorGroupRef.current = group;
    setEditorState(group === 'secondary'
      ? secondaryEditorStateRef.current
      : primaryEditorStateRef.current);
  }, []);

  const publishPrimaryEditorState = useCallback((state: MonacoEditorState) => {
    primaryEditorStateRef.current = state;
    if (activeEditorGroupRef.current === 'primary') setEditorState(state);
  }, []);

  const publishSecondaryEditorState = useCallback((state: MonacoEditorState) => {
    secondaryEditorStateRef.current = state;
    if (activeEditorGroupRef.current === 'secondary') setEditorState(state);
  }, []);

  const splitActiveEditor = useCallback((orientation: 'horizontal' | 'vertical') => {
    setEditorGroupLayout(previous => splitEditorGroup(previous, activeFileRef.current?.path || activeFile.path, orientation));
  }, [activeFile.path]);

  const restoreSingleEditorGroup = useCallback(() => {
    const collapsed = collapseEditorGroups(editorGroupLayout);
    const mergedTabs = collapsed.groups[0]?.tabs || [];
    openTabsRef.current = mergedTabs;
    setOpenTabs(mergedTabs);
    setEditorGroupLayout(collapsed);
  }, [editorGroupLayout]);

  useEffect(() => {
    if (editorGroupLayout.groups.length > 1 || activeEditorGroupRef.current !== 'secondary') return;
    activeEditorGroupRef.current = 'primary';
    setEditorState(primaryEditorStateRef.current);
  }, [editorGroupLayout.groups.length]);

  const movePrimaryTabToSecondary = useCallback(async () => {
    const filePath = activeFileRef.current?.path; if (!filePath) return;
    const flush = await flushCurrentEditorDrafts(); if (!flush.ok) return;
    setEditorGroupLayout(previous => {
      const split = splitEditorGroup(previous, filePath, previous.orientation);
      return moveEditorTab(split, split.groups[0].id, split.groups[1].id, filePath);
    });
    const remaining = openTabsRef.current.filter(path => path !== filePath);
    const fallbackPath = remaining[0] || filesRef.current.find(file => file.path !== filePath)?.path;
    if (fallbackPath) {
      const fallback = filesRef.current.find(file => file.path === fallbackPath);
      openTabsRef.current = remaining.includes(fallbackPath) ? remaining : [...remaining, fallbackPath];
      setOpenTabs(openTabsRef.current);
      if (fallback) { activeFileRef.current = fallback; setActiveFile(fallback); }
    }
  }, [flushCurrentEditorDrafts]);

  const moveSecondaryTabToPrimary = useCallback(async (filePath: string) => {
    const file = filesRef.current.find(item => item.path === filePath); if (!file) return;
    const selected = await handleSelectFile(file); if (!selected) return;
    setEditorGroupLayout(previous => previous.groups[1]
      ? moveEditorTab(previous, previous.groups[1].id, previous.groups[0].id, filePath)
      : previous);
  }, [handleSelectFile]);
  const [problems, setProblems] = useState<ProblemItem[]>([]);
  const [compilerProblems, setCompilerProblems] = useState<ProblemItem[]>([]);
  const [qualityProblems, setQualityProblems] = useState<ProblemItem[]>([]);
  const workbenchProblems = useMemo(
    () => [...compilerProblems, ...qualityProblems, ...problems],
    [compilerProblems, problems, qualityProblems]
  );
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [workbenchThemePreset, setWorkbenchThemePreset] = useState('dark');
  const [workbenchAccentColor, setWorkbenchAccentColor] = useState('cobalt');
  const [workbenchUiMotion, setWorkbenchUiMotion] = useState('full');

  // 主题与外观同步：在 body 与根节点同步商业化皮肤、强调色、动效级别与暗色类名。
  useEffect(() => {
    applyWorkbenchAppearanceToDocument({
      theme: workbenchThemePreset,
      accent: workbenchAccentColor,
      motion: workbenchUiMotion
    });
  }, [workbenchThemePreset, workbenchAccentColor, workbenchUiMotion]);
  const [activeDropdown, setActiveDropdown] = useState<'file' | 'edit' | 'view' | 'project' | 'tools' | 'help' | null>(null);
  const [showRecentWorkspacesDialog, setShowRecentWorkspacesDialog] = useState(false);
  const [isMinimizedApp, setIsMinimizedApp] = useState(false);
  const [showWelcomePage, setShowWelcomePage] = useState(true);
  const [hasEnteredWorkbench, setHasEnteredWorkbench] = useState(false);
  const hasEnteredWorkbenchRef = useRef(false);
  hasEnteredWorkbenchRef.current = hasEnteredWorkbench;
  const [isWorkspaceSwitching, setIsWorkspaceSwitching] = useState(false);
  const workspaceSwitchInFlightRef = useRef(false);
  const workspaceSwitchReloadTokenRef = useRef<number | null>(null);
  const enterWorkbench = useCallback(() => {
    hasEnteredWorkbenchRef.current = true;
    setHasEnteredWorkbench(true);
    setShowWelcomePage(false);
  }, []);
  const finishWorkspaceSwitch = useCallback(() => {
    if (!workspaceSwitchInFlightRef.current) return;
    workspaceSwitchInFlightRef.current = false;
    workspaceSwitchReloadTokenRef.current = null;
    setIsWorkspaceSwitching(false);
  }, []);
  const [isMaximizedApp, setIsMaximizedApp] = useState(false);
  const [showCloseConfirmModal, setShowCloseConfirmModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [updateCheckState, setUpdateCheckState] = useState<UpdateDialogInfo | null>(null);
  /** 标题栏升级徽标数据源：最近一次检查确认存在新版本时保存其载荷，供悬浮说明与点击更新使用。 */
  const [updateBadgePayload, setUpdateBadgePayload] = useState<UpdateCheckPayload | null>(null);
  const [showUpdateBadgePanel, setShowUpdateBadgePanel] = useState(false);
  const [updatesAutoCheck, setUpdatesAutoCheck] = useState(true);
  const [updatesSkippedVersion, setUpdatesSkippedVersion] = useState('');
  // 更新检查定时器只注册一次：偏好值经 ref 读取，避免定时器随设置变化反复重建。
  const updatesPreferenceRef = useRef({ autoCheck: true, skippedVersion: '' });
  updatesPreferenceRef.current = { autoCheck: updatesAutoCheck, skippedVersion: updatesSkippedVersion };
  useEffect(() => {
    let disposed = false;
    const runSilentUpdateCheck = (announceOnDiscover: boolean) => {
      const check = window.lingBuilder?.updates?.check;
      if (!check) return;
      const preference = updatesPreferenceRef.current;
      if (!preference.autoCheck) return;
      // 检查渠道跟随账号身份：Pro 会员检查预览版，普通用户（含未登录）检查稳定版；
      // 云端对 preview 渠道按 Pro 会员资格做可选鉴权，资格不符时静默回落 stable，不会弹错误。
      const channel = getCloudAccountSessionState().pro ? 'preview' : 'stable';
      void check({ channel }).then(result => {
        if (disposed || !result?.ok) return;
        setUpdateBadgePayload(result.hasUpdate ? result : null);
        // 用户跳过的稳定版只保留徽标提示，不再自动弹窗；预览版不适用跳过。
        const skipped = result.hasUpdate && result.channel !== 'preview' && Boolean(result.latestVersion) && result.latestVersion === preference.skippedVersion;
        if (result.hasUpdate && announceOnDiscover && !skipped) {
          // 首次发现仍自动弹窗提醒一次；后续周期复查只刷新徽标，不反复打断用户。
          // 上次更新未生效时附带诊断说明与保留的安装包状态，替代无声的重新下载循环。
          void mergeUpdateAttemptNotice(createUpdateDialogInfo(result, true)).then(info => {
            setUpdateCheckState(prev => prev ?? info);
          });
        }
      }).catch(() => undefined);
    };
    const startupTimer = setTimeout(() => runSilentUpdateCheck(true), 5000);
    const recheckTimer = setInterval(() => runSilentUpdateCheck(false), 30 * 60 * 1000);
    return () => {
      disposed = true;
      clearTimeout(startupTimer);
      clearInterval(recheckTimer);
    };
  }, []);
  const [showHelpCenter, setShowHelpCenter] = useState(false);
  const [showSponsorDialog, setShowSponsorDialog] = useState(false);
  // 状态栏「反馈支持」的渠道选择弹层：Gitee（国内）/ GitHub（国外）两条反馈命令的统一入口。
  const [showFeedbackChannelMenu, setShowFeedbackChannelMenu] = useState(false);
  const feedbackChannelMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!showFeedbackChannelMenu) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (feedbackChannelMenuRef.current && event.target instanceof Node && feedbackChannelMenuRef.current.contains(event.target)) return;
      setShowFeedbackChannelMenu(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [showFeedbackChannelMenu]);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  // 命令面板「最近使用」：挂载时读一次 localStorage，执行成功后经 recordCommandPaletteRecent 更新。
  const [commandPaletteRecents, setCommandPaletteRecents] = useState<string[]>(() => loadCommandPaletteRecents());
  const [commandQuery, setCommandQuery] = useState('');
  const [showSettingsDialog, setShowSettingsDialog] = useState(false);
  // 标题栏 Pro 徽标等入口指定设置页打开时直达的分类；关闭后复位。
  const [settingsFocusCategory, setSettingsFocusCategory] = useState<'账号' | null>(null);
  const [projectBuildPathsState, setProjectBuildPathsState] = useState<{ projectId: string; projectName: string; initialValue: ProjectBuildPathsDialogValue } | null>(null);
  // 「配置项目内嵌资源」对话框：在解决方案资源管理器里直接编辑清单，不切到窗口设计器。
  const [embeddedResourcesDialog, setEmbeddedResourcesDialog] = useState<{ projectId: string; projectName: string } | null>(null);
  const [projectBuildPathsBusy, setProjectBuildPathsBusy] = useState(false);
  const [projectBuildPathsError, setProjectBuildPathsError] = useState<string>('');
  // 「构建属性…」对话框：展示项目类型（EXE/DLL/控制台/模块/外部工程），非窗口项目可改构建配置。
  const [projectBuildPropertiesState, setProjectBuildPropertiesState] = useState<{
    projectId: string; projectName: string; projectType: string;
    outputType?: 'exe' | 'dll'; editable: boolean; workspaceEffectiveLabel?: string;
    linkedModule?: { id: string; name: string };
    initialValue: ProjectBuildPropertiesDialogValue;
  } | null>(null);
  const [projectBuildPropertiesBusy, setProjectBuildPropertiesBusy] = useState(false);
  const [projectBuildPropertiesError, setProjectBuildPropertiesError] = useState<string>('');
  const [installerExportState, setInstallerExportState] = useState<{ projectId: string; preflight: InstallerExportPreflight; initialValue: InstallerExportDialogValue } | null>(null);
  const [installerExportBusy, setInstallerExportBusy] = useState(false);
  const [installerExportError, setInstallerExportError] = useState<string>('');
  const [showEnvironmentRepairCenter, setShowEnvironmentRepairCenter] = useState(false);
  const [showCliGuide, setShowCliGuide] = useState(false);
  const [showCreateProjectDialog, setShowCreateProjectDialog] = useState(false);
  const [showProjectTypeDialog, setShowProjectTypeDialog] = useState(false);
  const [createProjectName, setCreateProjectName] = useState('');
  const [createProjectTemplateId, setCreateProjectTemplateId] = useState<'blank-window' | 'windows-dll' | 'windows-console'>('blank-window');
  const [createSolutionName, setCreateSolutionName] = useState('');
  const [createProjectLocation, setCreateProjectLocation] = useState('');
  const [createProjectError, setCreateProjectError] = useState('');
  // 欢迎页打开时：对话框叠在欢迎页上，创建成功才进工作台，解决方案名称跟随项目名；工作台内保持旧语义。
  const [createProjectDialogSource, setCreateProjectDialogSource] = useState<'welcome' | 'workbench'>('workbench');
  const createDialogSolutionNameTouchedRef = useRef(false);
  const [isCreatingSolutionProject, setIsCreatingSolutionProject] = useState(false);
  const createProjectAbortRef = useRef<AbortController | null>(null);
  const [solutionNameOperation, setSolutionNameOperation] = useState<
    { kind: 'create-folder' } | { kind: 'rename-project'; projectId: string } | null
  >(null);
  const [solutionNameValue, setSolutionNameValue] = useState('');
  const [solutionNameError, setSolutionNameError] = useState('');
  const [isSubmittingSolutionName, setIsSubmittingSolutionName] = useState(false);
  const [workspaceSearchMode, setWorkspaceSearchMode] = useState<'search' | 'replace' | null>(null);
  // 工作台内非阻塞确认/提示/输入对话框：替代 window.confirm/alert/prompt，避免原生对话框冻结整个工作台输入。
  const [workbenchDialog, setWorkbenchDialog] = useState<WorkbenchDialogRequest | null>(() => getActiveWorkbenchDialog());
  useEffect(() => subscribeWorkbenchDialog(setWorkbenchDialog), []);
  // LingBuilder 账号登录弹窗：标题栏、欢迎页、设置页、收费模块门禁与 AI 面板共用这一个入口。
  const [cloudAccountLoginDialog, setCloudAccountLoginDialog] = useState<CloudAccountLoginRequest | null>(() => getActiveCloudAccountLoginDialog());
  useEffect(() => subscribeCloudAccountLoginDialog(setCloudAccountLoginDialog), []);
  // 帮助菜单共用同一份账号会话，避免菜单文案与实际登录态不一致。
  const [cloudAccountSession, setCloudAccountSession] = useState(getCloudAccountSessionState);
  useEffect(() => subscribeCloudAccountSession(() => setCloudAccountSession(getCloudAccountSessionState())), []);
  const pendingWorkspaceSearchRevealRef = useRef<WorkspaceSearchMatch | null>(null);
  const pendingAiWorkbenchNavigationRef = useRef<{
    requestId: string;
    projectId: string;
    filePath: string;
    windowId?: string;
    dispatched?: boolean;
  } | null>(null);
  const workspaceReplacePreviewRef = useRef(new Map<string, OwnedWorkspaceReplacePreview>());
  const workspaceReplaceTransactionRef = useRef(new Map<string, OwnedWorkspaceReplacePreview>());
  const [configurationSnapshot, setConfigurationSnapshot] = useState<WorkbenchConfigurationSnapshot | null>(null);
  const [configurationLoading, setConfigurationLoading] = useState(true);
  const [configurationError, setConfigurationError] = useState('');
  const [recentWorkspaces, setRecentWorkspaces] = useState<string[]>([]);
  const [currentWorkspacePath, setCurrentWorkspacePath] = useState('');
  const [shortcutOverrides, setShortcutOverrides] = useState<Record<string, string>>({});
  const [commandRegistryVersion, setCommandRegistryVersion] = useState(0);
  const commandServiceRef = useRef(createCommandService());
  const commandContextRef = useRef<CommandContext>({});
  const designerCommandContextRef = useRef<CommandContext>({});
  useEffect(() => {
    const startupApi = window.lingBuilder?.startup;
    if (!startupApi) return;
    let disposed = false;
    void startupApi.shouldShowWelcome()
      .then(shouldShow => {
        if (disposed || hasEnteredWorkbenchRef.current) return;
        if (shouldShow) {
          setShowWelcomePage(true);
          setHasEnteredWorkbench(false);
        } else {
          hasEnteredWorkbenchRef.current = true;
          setHasEnteredWorkbench(true);
          setShowWelcomePage(false);
        }
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
    };
  }, []);
  useEffect(() => {
    // Web 模式下跨磁盘创建独立工作区后需整页刷新完成工作区切换；
    // 一次性标记让刷新后跳过欢迎页，直接进入新项目的工作台。
    try {
      if (sessionStorage.getItem(AUTO_ENTER_WORKSPACE_FLAG) === '1') {
        sessionStorage.removeItem(AUTO_ENTER_WORKSPACE_FLAG);
        enterWorkbench();
      }
    } catch {
      // 存储不可用（如隐私模式）时按正常流程显示欢迎页。
    }
  }, [enterWorkbench]);
  useEffect(() => commandServiceRef.current.onDidChange(() => {
    setCommandRegistryVersion(version => version + 1);
  }).dispose, []);
  useEffect(() => {
    const handleDesignerContext = (event: Event) => {
      designerCommandContextRef.current = (event as CustomEvent<CommandContext>).detail || {};
      setCommandRegistryVersion(version => version + 1);
    };
    window.addEventListener('lingbuilder-designer-command-context', handleDesignerContext);
    return () => window.removeEventListener('lingbuilder-designer-command-context', handleDesignerContext);
  }, []);
  const configurationMutationRef = useRef<(
    key: WorkbenchConfigurationKey,
    value: ConfigurationValue,
    target: ConfigurationTarget
  ) => Promise<boolean>>(async () => false);
  // 配置变更串行化：PATCH 响应全量回放服务器快照，并发在途的读改写交错会让旧快照复活旧状态。
  const configurationMutationQueueRef = useRef<ReturnType<typeof createConfigurationMutationQueue> | null>(null);
  if (!configurationMutationQueueRef.current) configurationMutationQueueRef.current = createConfigurationMutationQueue();
  const [isAppClosed, setIsAppClosed] = useState(false);
  const [editorFontSize, setEditorFontSizeState] = useState(getInitialEditorFontSize);
  const [sidebarFontSize, setSidebarFontSize] = useState(DEFAULT_SIDEBAR_FONT_SIZE);
  const [panelFontSize, setPanelFontSize] = useState(DEFAULT_PANEL_FONT_SIZE);
  const [editorExperienceMode, setEditorExperienceModeState] = useState<EditorExperienceMode>(getInitialEditorExperienceMode);
  const [autoSaveMode, setAutoSaveMode] = useState<'off' | 'afterDelay'>('off');
  const [autoSaveDelay, setAutoSaveDelay] = useState(1200);
  const [sourceControlStatus, setSourceControlStatus] = useState<SourceControlStatus | null>(null);
  const [pendingDesignerEventEdit, setPendingDesignerEventEdit] = useState<PendingDesignerEventEdit | null>(null);
  const [serverModuleContext, setServerModuleContext] = useState<LingCppModuleContext>({
    enabledModules: [],
    availableModules: [],
    showAdvancedApi: window.localStorage.getItem('lingbuilder.modules.showAdvancedApi') === 'true'
  });

  useEffect(() => {
    workspaceReplacePreviewRef.current.clear();
    workspaceReplaceTransactionRef.current.clear();
  }, [activeProjectId, projectFileReloadToken]);

  const refreshModuleContext = useCallback(async () => {
    const projectId = activeProjectId;
    const loadGeneration = projectFileLoadGenerationRef.current;
    const [installedResult, enabledResult] = await Promise.all([
      fetch(`/api/modules/installed?projectId=${encodeURIComponent(projectId)}`).then(res => res.json()).catch(() => ({ ok: false, modules: [] })),
      fetch(`/api/modules/project?projectId=${encodeURIComponent(projectId)}`).then(res => res.json()).catch(() => ({ ok: false, modules: [] }))
    ]);
    if (activeProjectIdRef.current !== projectId
      || projectFileLoadGenerationRef.current !== loadGeneration) return;
    const availableModules = Array.isArray(installedResult.modules) ? installedResult.modules as InstalledModule[] : [];
    const enabledModulesBase = Array.isArray(enabledResult.modules) ? enabledResult.modules as InstalledModule[] : [];
    // 项目级 DLL 命令声明：虚拟模块只并入补全/诊断上下文，模块管理 UI 读独立字段。
    const declaredModule = (enabledResult as { projectDeclarationModule?: InstalledModule | null }).projectDeclarationModule ?? null;
    const enabledModules = declaredModule ? [...enabledModulesBase, declaredModule] : enabledModulesBase;
    // 模块列表内容未变化时保持引用稳定：moduleContext 是语言诊断、补全等重计算
    // useMemo 的依赖项，设计器每次提交后都换新引用会让这些计算重复执行并卡住主线程。
    setServerModuleContext(previous => (
      areInstalledModuleListsEquivalent(previous.availableModules, availableModules)
        && areInstalledModuleListsEquivalent(previous.enabledModules, enabledModules)
        ? previous
        : { availableModules, enabledModules, showAdvancedApi: previous.showAdvancedApi }
    ));
  }, [activeProjectId]);

  useEffect(() => {
    const updateVisibility = (event: Event) => {
      const value = (event as CustomEvent<{ showAdvancedApi?: boolean }>).detail?.showAdvancedApi === true;
      setServerModuleContext(previous => ({ ...previous, showAdvancedApi: value }));
    };
    window.addEventListener('lingbuilder-module-api-visibility-changed', updateVisibility);
    return () => window.removeEventListener('lingbuilder-module-api-visibility-changed', updateVisibility);
  }, []);

  // 设计器提交触发的模块上下文刷新按 8 秒节流：/api/modules/installed 服务端是全量扫盘
  // （moduleService.scanInstalledModules 无缓存），设计器编辑期间逐键/逐 burst 刷新纯属浪费
  // （2026-10-07 打字卡顿审计）；模块启停等真实变化仍走 lingbuilder-modules-changed 即时刷新。
  const designerModuleContextRefreshRef = useRef<{ lastAt: number; timer: number | null }>({ lastAt: 0, timer: null });
  const scheduleDesignerModuleContextRefresh = useCallback(() => {
    const state = designerModuleContextRefreshRef.current;
    if (state.timer !== null) return;
    const run = () => {
      state.timer = null;
      state.lastAt = Date.now();
      void refreshModuleContext();
    };
    const elapsed = Date.now() - state.lastAt;
    if (elapsed >= 8000) run();
    else state.timer = window.setTimeout(run, 8000 - elapsed);
  }, [refreshModuleContext]);

  // 项目级 DLL 命令声明：声明文件在编辑器中打开期间，以当前缓冲区实时合成虚拟模块，
  // 新增命令/参数后补全、参数提示与诊断即时生效，无需重启 IDE 或触发模块刷新。
  const activeProjectSourceRoot = solution.projects.find(project => project.id === activeProjectId)?.sourceRoot
    ?.replace(/\\/gu, '/').replace(/\/+$/u, '') || '';
  const dllCommandsBufferFile = files.find(file => {
    const normalizedPath = String(file.path || '').replace(/\\/gu, '/');
    return normalizedPath === `${activeProjectSourceRoot}/${PROJECT_DLL_COMMANDS_FILE_NAME}`;
  });
  // 项目级 C++ 源码库声明：与 DLL 命令声明同款「缓冲区实时合成」，补全/诊断免重启即时生效。
  const cppSourceBufferFile = files.find(file => {
    const normalizedPath = String(file.path || '').replace(/\\/gu, '/');
    return normalizedPath === `${activeProjectSourceRoot}/${PROJECT_CPP_SOURCE_LIBRARY_FILE_NAME}`;
  });
  const liveProjectDllModule = useMemo(() => {
    if (!dllCommandsBufferFile) return undefined;
    const sourceCode = String(dllCommandsBufferFile.translatedContent || dllCommandsBufferFile.originalContent || '');
    if (!sourceCode.trim()) return undefined;
    return createProjectDllDeclarationModuleFromSources([{ filePath: dllCommandsBufferFile.path, sourceCode }], activeProjectId);
  }, [activeProjectId, dllCommandsBufferFile]);
  const liveProjectCppSourceModule = useMemo(() => {
    if (!cppSourceBufferFile) return undefined;
    const sourceCode = String(cppSourceBufferFile.translatedContent || cppSourceBufferFile.originalContent || '');
    if (!sourceCode.trim()) return undefined;
    return createProjectCppSourceDeclarationModuleFromSources([{ filePath: cppSourceBufferFile.path, sourceCode }], activeProjectId);
  }, [activeProjectId, cppSourceBufferFile]);
  const moduleContext = useMemo<LingCppModuleContext>(() => {
    // 声明文件未打开时沿用服务端磁盘快照（进入工作台/设计器保存/模块变更时刷新）；
    // 任一声明文件已打开则以缓冲区为准：清空声明即同步移除对应虚拟模块，不会复活磁盘上的旧声明。
    if (!dllCommandsBufferFile && !cppSourceBufferFile) return serverModuleContext;
    const enabledWithoutDeclared = serverModuleContext.enabledModules.filter(module =>
      module.manifest?.id !== PROJECT_DLL_MODULE_ID && module.manifest?.id !== PROJECT_CPP_SOURCE_MODULE_ID);
    return {
      ...serverModuleContext,
      enabledModules: [
        ...enabledWithoutDeclared,
        ...(liveProjectDllModule ? [liveProjectDllModule] : []),
        ...(liveProjectCppSourceModule ? [liveProjectCppSourceModule] : [])
      ]
    };
  }, [dllCommandsBufferFile, liveProjectDllModule, cppSourceBufferFile, liveProjectCppSourceModule, serverModuleContext]);

  const refreshSolution = useCallback(async () => {
    try {
      const nextSolution = await fetchSolution();
      setSolution(nextSolution);
      return nextSolution;
    } catch (error) {
      console.error('Failed to load solution:', error);
      return solution;
    }
  }, [solution]);

  const reloadWorkspaceState = useCallback(async (): Promise<SolutionModel> => {
    const nextSolution = await fetchSolution();
    hydratedProjectIdsRef.current.clear();
    projectFileVersionsRef.current = {};
    loadedProjectIdRef.current = '';
    setLoadedProjectId('');
    setProjectFileLoadState(createProjectFileLoadState(
      nextSolution.startupProjectId || nextSolution.projects[0]?.id || DEFAULT_SOLUTION.projects[0].id,
      'loading'
    ));
    setEditorState(createInactiveTextEditorStatus('loading-project'));
    setServerModuleContext(previous => ({ ...previous, availableModules: [], enabledModules: [] }));
    setProblems([]);
    setCompilerProblems([]);
    setQualityProblems([]);
    setSourceControlStatus(null);
    setSolution(nextSolution);
    setProjectFileReloadToken(token => {
      workspaceSwitchReloadTokenRef.current = token + 1;
      return token + 1;
    });
    enterWorkbench();
    return nextSolution;
  }, [enterWorkbench]);

  useEffect(() => {
    const workspaceApi = window.lingBuilder?.workspace;
    if (!workspaceApi?.onDidChange) return;
    let disposed = false;
    const unsubscribe = workspaceApi.onDidChange(snapshot => {
      if (disposed) return;
      workspaceSwitchInFlightRef.current = true;
      workspaceSwitchReloadTokenRef.current = null;
      setCurrentWorkspacePath(snapshot.workspacePath);
      setIsWorkspaceSwitching(true);
      void reloadWorkspaceState()
        .catch(error => {
          console.error('Failed to reload workspace state:', error);
          setProjectFileLoadState(createProjectFileLoadState(activeProjectIdRef.current, 'error', '工作区已切换，但项目状态载入失败。'));
          finishWorkspaceSwitch();
        });
    });
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [finishWorkspaceSwitch, reloadWorkspaceState]);

  useEffect(() => {
    if (!isWorkspaceSwitching) return;
    const reloadToken = workspaceSwitchReloadTokenRef.current;
    if (reloadToken === null || reloadToken !== projectFileReloadToken) return;
    if (projectFileEditorAvailability === 'ready' || projectFileEditorAvailability === 'error') {
      finishWorkspaceSwitch();
    }
  }, [finishWorkspaceSwitch, isWorkspaceSwitching, projectFileEditorAvailability, projectFileReloadToken]);

  useEffect(() => {
    if (!hasEnteredWorkbench || workspaceSwitchInFlightRef.current) return;
    void refreshSolution();
  }, [hasEnteredWorkbench]);

  useEffect(() => { const receive = (event: Event) => { const diagnostics = (event as CustomEvent<{ diagnostics?: any[] }>).detail?.diagnostics || []; const next: ProblemItem[] = diagnostics.map((item, index) => ({ id: `quality:${item.source}:${index}:${item.filePath || ''}:${item.line || 0}`, filePath: item.filePath || '质量分析', line: item.line || 1, column: item.column, code: item.code, source: item.source, level: item.severity, message: item.message, codeSnippet: item.message, suggestion: item.source === 'sarif' ? '请根据静态分析规则修正代码后重新生成报告。' : '请根据 Sanitizer 调用栈修复内存或未定义行为问题。' })); setQualityProblems(next); if (next.length) { commitPanelVisible(true); setActiveTabInBottom('problems'); } }; window.addEventListener('lingbuilder-quality-diagnostics', receive); return () => window.removeEventListener('lingbuilder-quality-diagnostics', receive); }, []);
  // 窗口设计器「添加控件」被模块门禁拦截时，把拦截原因送到用户眼前：自动弹开底部输出面板。
  // 设计器侧只写日志的话输出面板常被折叠，历史上表现为「点击控件没反应」（2026-09-25）。
  useEffect(() => {
    const receive = () => { commitPanelVisible(true); setActiveTabInBottom('output'); };
    window.addEventListener('lingbuilder-designer-add-blocked', receive);
    return () => window.removeEventListener('lingbuilder-designer-add-blocked', receive);
  }, []);

  // 新手查找「查找全部」（当前文件/当前项目/整个解决方案）：结果送到底部「查找结果」页签。
  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<FindResultsData>).detail;
      if (!detail) return;
      setFindResultsData(detail);
      commitPanelVisible(true);
      setActiveTabInBottom('find_results');
    };
    window.addEventListener(LINGCPP_FIND_RESULTS_EVENT, receive);
    return () => window.removeEventListener(LINGCPP_FIND_RESULTS_EVENT, receive);
  }, []);

  useEffect(() => {
    const receiveDiagnostics = (event: Event) => {
      const diagnostics = (event as CustomEvent<{ diagnostics?: any[] }>).detail?.diagnostics || [];
      const next: ProblemItem[] = diagnostics.map(item => ({
        id: item.id, filePath: item.filePath || item.generatedFile || '构建链接器', line: item.line || 1,
        column: item.column, code: item.code, source: item.tool, level: item.severity,
        message: item.message, codeSnippet: item.raw, suggestion: item.filePath
          ? '单击跳转到映射后的源码位置，修正后重新构建。'
          : '请检查链接库、输出目录和构建架构。'
      }));
      setCompilerProblems(next);
      if (next.length) { commitPanelVisible(true); setActiveTabInBottom('problems'); }
    };
    window.addEventListener('lingbuilder-compiler-diagnostics', receiveDiagnostics);
    return () => window.removeEventListener('lingbuilder-compiler-diagnostics', receiveDiagnostics);
  }, []);

  useEffect(() => {
    const handleDesignerProjectUpdated = (event: Event) => {
      if (!activeProjectHasWindowDesigner) return;
      const customEvent = event as CustomEvent<PersistedWindowDesignerState>;
      const nextState = customEvent.detail || readWindowDesignerState(activeProjectIdRef.current);
      if (nextState.project.id !== activeProjectIdRef.current) return;
      // 引用稳定兜底：DiffViewer 的结构/语言上下文 useMemo 以 project 引用为依赖，
      // 内容等价时换新引用会让全量 AST 重算卡住输入（2026-10-07 设计器打字卡顿审计）。
      setWindowDesignerState(previous => (
        previous.project === nextState.project
          && previous.activeWindowId === nextState.activeWindowId
          && previous.selectedControlId === nextState.selectedControlId
          ? previous
          : nextState
      ));
      const nextDirty = JSON.stringify(nextState.project) !== designerSavedSnapshotRef.current;
      designerDirtyRef.current = nextDirty;
      setDesignerDirty(nextDirty);
      scheduleDesignerModuleContextRefresh();
    };

    const handleModulesChanged = () => {
      refreshModuleContext();
      void fetch('/api/build-configuration')
        .then(response => response.json())
        .then(payload => payload.configuration && setBuildConfiguration(payload.configuration));
    };

    const handleDesignerDirtyStateChanged = (event: Event) => {
      const detail = (event as CustomEvent<WindowDesignerDirtyStateDetail>).detail;
      if (!detail || detail.projectId !== activeProjectIdRef.current) return;
      const nextDirty = detail.isDirty
        && JSON.stringify(detail.state.project) !== designerSavedSnapshotRef.current;
      designerDirtyRef.current = nextDirty;
      setDesignerDirty(nextDirty);
    };

    window.addEventListener(WINDOW_DESIGNER_PROJECT_UPDATED, handleDesignerProjectUpdated);
    window.addEventListener(WINDOW_DESIGNER_DIRTY_STATE_CHANGED, handleDesignerDirtyStateChanged);
    window.addEventListener('lingbuilder-modules-changed', handleModulesChanged);
    if (hasEnteredWorkbench) refreshModuleContext();
    return () => {
      window.removeEventListener(WINDOW_DESIGNER_PROJECT_UPDATED, handleDesignerProjectUpdated);
      window.removeEventListener(WINDOW_DESIGNER_DIRTY_STATE_CHANGED, handleDesignerDirtyStateChanged);
      window.removeEventListener('lingbuilder-modules-changed', handleModulesChanged);
      if (designerModuleContextRefreshRef.current.timer !== null) {
        window.clearTimeout(designerModuleContextRefreshRef.current.timer);
        designerModuleContextRefreshRef.current.timer = null;
      }
    };
  }, [activeProjectHasWindowDesigner, hasEnteredWorkbench, refreshModuleContext, scheduleDesignerModuleContextRefresh]);

  useEffect(() => {
    if (activeFile.language !== 'lingcpp') {
      setProblems([]);
      return;
    }

    // 全量语义诊断（大文件优化后仍 ~200ms+/次）按 300ms 去抖：
    // 专业模式每个键都改 translatedContent，同步重算会把输入拖到每键数百毫秒。
    const timer = window.setTimeout(() => {
      const sourceCode = activeFile.translatedContent || activeFile.originalContent || '';
      // 项目声明上下文与结构画布/真实构建同源（共享 helper）：缺了它，
      // 赋值给项目全局变量的语句会在错误列表全量假报「变量尚未声明」。
      const { projectGlobals, projectTypes } = collectProjectDeclarationContexts(files, activeFile.path, sourceCode);
      const nextProblems = getLingCppProblems(
        sourceCode,
        activeProjectHasWindowDesigner ? windowDesignerState.project : undefined,
        activeFile.path,
        moduleContext,
        projectGlobals,
        projectTypes
      ).map(problem => {
        const beginner = adaptProblemForBeginner(problem);
        return {
          id: problem.id,
          filePath: problem.filePath,
          line: problem.line,
          level: problem.level,
          message: editorExperienceMode === 'beginner' ? beginner.audienceText : problem.message,
          codeSnippet: problem.codeSnippet,
          suggestion: editorExperienceMode === 'beginner' ? beginner.beginnerActionLabel : problem.suggestion,
          actionLabel: editorExperienceMode === 'beginner' ? beginner.beginnerActionLabel : problem.actionLabel,
          actionKind: problem.actionKind,
          audienceText: beginner.audienceText,
          beginnerActionLabel: beginner.beginnerActionLabel,
          severityForBeginner: beginner.severityForBeginner,
          canIgnore: beginner.canIgnore,
          locationKind: problem.locationKind
        };
      });
      setProblems(nextProblems);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [activeFile.language, activeFile.originalContent, activeFile.path, activeFile.translatedContent, activeProjectHasWindowDesigner, editorExperienceMode, files, moduleContext, windowDesignerState.project]);

  const setEditorExperienceMode = useCallback(async (mode: EditorExperienceMode): Promise<boolean> => {
    const target = getWorkbenchConfigurationMutationTarget(
      configurationSnapshot,
      'editor.experienceMode'
    );
    return configurationMutationRef.current('editor.experienceMode', mode, target);
  }, [configurationSnapshot]);

  const handleEditorExperienceModeChange = useCallback(async (mode: EditorExperienceMode): Promise<boolean> => {
    if (mode === editorExperienceMode) return true;
    return await setEditorExperienceMode(mode);
  }, [editorExperienceMode, setEditorExperienceMode]);

  const setEditorFontSize = useCallback((nextValue: number | ((value: number) => number)) => {
    setEditorFontSizeState(previousValue => {
      const rawValue = typeof nextValue === 'function' ? nextValue(previousValue) : nextValue;
      const clampedValue = clampEditorFontSize(rawValue);
      window.queueMicrotask(() => {
        void configurationMutationRef.current('editor.fontSize', clampedValue, 'user');
      });
      return clampedValue;
    });
  }, []);

  const promptEditorFontSize = async () => {
    const inputValue = await requestWorkbenchPrompt({
      title: '设置编辑器字体大小',
      description: `范围 ${MIN_EDITOR_FONT_SIZE}-${MAX_EDITOR_FONT_SIZE}px。`,
      inputLabel: '字号（px）',
      inputValue: String(editorFontSize)
    });
    if (inputValue === null) return;

    const parsedValue = Number.parseInt(inputValue, 10);
    if (!Number.isFinite(parsedValue)) {
      await requestWorkbenchAlert({ title: '输入无效', description: '请输入有效的字号数字。', confirmLabel: '知道了' });
      return;
    }

    setEditorFontSize(parsedValue);
  };

  const refreshSourceControlStatus = useCallback(async () => {
    const status = await sourceControlService.getStatus();
    setSourceControlStatus(status);
  }, []);

  const handleWindowMinimize = async () => {
    const windowControls = getNativeWindowControls();
    if (!windowControls) {
      setIsMinimizedApp(true);
      return;
    }

    try {
      await windowControls.minimize();
    } catch (error) {
      console.error('Failed to minimize native LingBuilder window:', error);
      setIsMinimizedApp(true);
    }
  };

  const handleWindowToggleMaximize = async () => {
    const windowControls = getNativeWindowControls();
    if (!windowControls) {
      setIsMaximizedApp(prev => !prev);
      return;
    }

    try {
      const isMaximized = await windowControls.toggleMaximize();
      setIsMaximizedApp(isMaximized);
    } catch (error) {
      console.error('Failed to toggle native LingBuilder window maximized state:', error);
      setIsMaximizedApp(prev => !prev);
    }
  };

  const handleWindowCloseConfirmed = async () => {
    setShowCloseConfirmModal(false);
    const windowControls = getNativeWindowControls();
    if (!windowControls) {
      setIsAppClosed(true);
      return;
    }

    try {
      await windowControls.confirmClose();
    } catch (error) {
      console.error('Failed to close native LingBuilder window:', error);
      setIsAppClosed(true);
    }
  };


  // Workspace layout toggles
  const [showLeftSidebar, setShowLeftSidebar] = useState(true);
  const [showBottomPanel, setShowBottomPanel] = useState(true);
  const [isDesignerViewActive, setIsDesignerViewActive] = useState(false);
  const [designerToolboxHost, setDesignerToolboxHost] = useState<HTMLElement | null>(null);
  const [activeTabInBottom, setActiveTabInBottom] = useState<BottomPanelTabType>('output');
  // 新手查找「查找全部」的结果（文件/项目/解决方案范围），由 DiffViewer 派发事件送入。
  const [findResultsData, setFindResultsData] = useState<FindResultsData | null>(null);

  const applyConfigurationSnapshot = useCallback((snapshot: WorkbenchConfigurationSnapshot) => {
    setConfigurationSnapshot(snapshot);
    const readValue = (key: WorkbenchConfigurationKey) => snapshot.settings
      .find(item => item.metadata.key === key)?.inspection.value;
    const fontSize = readValue('editor.fontSize');
    const experienceMode = readValue('editor.experienceMode');
    const nextAutoSaveMode = readValue('files.autoSave');
    const nextAutoSaveDelay = readValue('files.autoSaveDelay');
    const colorTheme = readValue('workbench.colorTheme');
    const accentColor = readValue('workbench.accentColor');
    const uiMotion = readValue('workbench.ui.motion');
    const sidebarVisible = readValue('workbench.sidebar.visible');
    const sidebarWidth = readValue('workbench.sidebar.width');
    const sidebarFontSize = readValue('workbench.sidebar.fontSize');
    const panelVisible = readValue('workbench.panel.visible');
    const panelFontSize = readValue('workbench.panel.fontSize');
    const shortcuts = readValue('keyboard.shortcuts');
    const autoCheck = readValue('updates.autoCheck');
    const skippedVersion = readValue('updates.skippedVersion');
    // 令牌配色服务是模块级单一出口：新手/专业编辑器与 Diff 视图都从这里取色，
    // 保存设置后经此写入，Monaco 订阅者即时重定义主题。
    setActiveLingCppTokenColorSettings({
      themeId: readValue('editor.tokenTheme'),
      overrides: readValue('editor.tokenColorOverrides')
    });

    if (typeof fontSize === 'number') setEditorFontSizeState(clampEditorFontSize(fontSize));
    if (experienceMode === 'beginner' || experienceMode === 'professional' || experienceMode === 'native') {
      setEditorExperienceModeState(experienceMode);
    }
    if (nextAutoSaveMode === 'off' || nextAutoSaveMode === 'afterDelay') setAutoSaveMode(nextAutoSaveMode);
    if (typeof nextAutoSaveDelay === 'number') setAutoSaveDelay(nextAutoSaveDelay);
    if (typeof colorTheme === 'string') {
      setIsDarkMode(isDarkTheme(colorTheme));
      setWorkbenchThemePreset(colorTheme);
    }
    if (typeof accentColor === 'string') setWorkbenchAccentColor(accentColor);
    if (typeof uiMotion === 'string') setWorkbenchUiMotion(uiMotion);
    if (typeof sidebarVisible === 'boolean') setShowLeftSidebar(sidebarVisible);
    if (typeof sidebarWidth === 'number') setLeftWidth(clampLeftSidebarWidth(sidebarWidth));
    if (typeof sidebarFontSize === 'number') setSidebarFontSize(clampChromeFontSize(sidebarFontSize));
    if (typeof panelVisible === 'boolean') setShowBottomPanel(panelVisible);
    if (typeof panelFontSize === 'number') setPanelFontSize(clampChromeFontSize(panelFontSize));
    setShortcutOverrides(isStringRecord(shortcuts) ? shortcuts : {});
    if (typeof autoCheck === 'boolean') setUpdatesAutoCheck(autoCheck);
    if (typeof skippedVersion === 'string') setUpdatesSkippedVersion(skippedVersion);
  }, []);

  const loadWorkbenchConfiguration = useCallback(async (): Promise<void> => {
    setConfigurationLoading(true);
    try {
      const response = await fetch('/api/configuration');
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok === false) throw new Error(result.error || '读取工作台设置失败。');
      let snapshot = result as WorkbenchConfigurationSnapshot;
      let legacyFontSize: string | null = null;
      let legacyExperienceMode: string | null = null;
      try {
        legacyFontSize = window.localStorage.getItem(LEGACY_EDITOR_FONT_SIZE_KEY);
        legacyExperienceMode = window.localStorage.getItem(LEGACY_EDITOR_EXPERIENCE_MODE_KEY);
      } catch {
        // Configuration remains usable when renderer storage is unavailable.
      }
      const migration = planLegacyWorkbenchConfigurationMigration(snapshot, {
        editorFontSize: legacyFontSize,
        editorExperienceMode: legacyExperienceMode
      });
      for (const update of migration.updates) {
        const migrationResponse = await fetch('/api/configuration', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: update.key, value: update.value, target: 'user' })
        });
        const migrationResult = await migrationResponse.json().catch(() => ({}));
        if (!migrationResponse.ok || migrationResult.ok === false) {
          throw new Error(migrationResult.error || '迁移旧版工作台设置失败。');
        }
        snapshot = migrationResult as WorkbenchConfigurationSnapshot;
      }
      try {
        migration.storageKeysToClear.forEach(key => window.localStorage.removeItem(key));
      } catch {
        // The migration has already persisted; stale renderer storage is ignored next time.
      }
      applyConfigurationSnapshot(snapshot);
      setConfigurationError('');
    } catch (error) {
      setConfigurationError(error instanceof Error ? error.message : '读取工作台设置失败。');
    } finally {
      setConfigurationLoading(false);
    }
  }, [applyConfigurationSnapshot]);

  const updateWorkbenchConfiguration = useCallback(async (
    key: WorkbenchConfigurationKey,
    value: ConfigurationValue,
    target: ConfigurationTarget
  ): Promise<boolean> => {
    const enqueueConfigurationMutation = configurationMutationQueueRef.current;
    if (!enqueueConfigurationMutation) return false;
    return enqueueConfigurationMutation(() => runGuardedConfigurationUpdate({
      key,
      value,
      currentEditorExperienceMode: editorExperienceMode,
      flushEditorDrafts: async () => {
        const result = await flushCurrentEditorDrafts();
        return { ok: result.ok, diagnostics: result.diagnostics };
      },
      onFlushFailure: diagnostics => {
        const messages = [...diagnostics];
        showEditorFlushFailure(messages);
        setConfigurationError(messages[0] || '新手代码提交失败，未切换编辑器体验模式。');
      },
      commit: async () => {
        try {
          const response = await fetch('/api/configuration', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, value, target })
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok || result.ok === false) throw new Error(result.error || '保存工作台设置失败。');
          applyConfigurationSnapshot(result as WorkbenchConfigurationSnapshot);
          setConfigurationError('');
          return true;
        } catch (error) {
          setConfigurationError(error instanceof Error ? error.message : '保存工作台设置失败。');
          return false;
        }
      }
    }));
  }, [applyConfigurationSnapshot, editorExperienceMode, flushCurrentEditorDrafts, showEditorFlushFailure]);

  const resetWorkbenchConfiguration = useCallback(async (
    key: WorkbenchConfigurationKey,
    target: ConfigurationTarget
  ): Promise<boolean> => {
    const enqueueConfigurationMutation = configurationMutationQueueRef.current;
    if (!enqueueConfigurationMutation) return false;
    return enqueueConfigurationMutation(() => runGuardedConfigurationUpdate({
      key,
      value: editorExperienceMode,
      currentEditorExperienceMode: editorExperienceMode,
      forceEditorDraftFlush: key === 'editor.experienceMode',
      flushEditorDrafts: async () => {
        const result = await flushCurrentEditorDrafts();
        return { ok: result.ok, diagnostics: result.diagnostics };
      },
      onFlushFailure: diagnostics => {
        const messages = [...diagnostics];
        showEditorFlushFailure(messages);
        setConfigurationError(messages[0] || '新手代码提交失败，未恢复编辑器体验设置。');
      },
      commit: async () => {
        try {
          const response = await fetch(`/api/configuration/${encodeURIComponent(key)}?target=${target}`, { method: 'DELETE' });
          const result = await response.json().catch(() => ({}));
          if (!response.ok || result.ok === false) throw new Error(result.error || '恢复默认设置失败。');
          applyConfigurationSnapshot(result as WorkbenchConfigurationSnapshot);
          setConfigurationError('');
          return true;
        } catch (error) {
          setConfigurationError(error instanceof Error ? error.message : '恢复默认设置失败。');
          return false;
        }
      }
    }));
  }, [applyConfigurationSnapshot, editorExperienceMode, flushCurrentEditorDrafts, showEditorFlushFailure]);

  useEffect(() => {
    configurationMutationRef.current = updateWorkbenchConfiguration;
  }, [updateWorkbenchConfiguration]);

  useEffect(() => {
    void loadWorkbenchConfiguration();
  }, [loadWorkbenchConfiguration]);

  /** 稳定版更新「跳过此版本」：记录版本号并关闭弹窗；之后该版本只保留标题栏徽标提示，不再自动弹窗。 */
  const handleSkipUpdateVersion = useCallback((version: string) => {
    setUpdatesSkippedVersion(version);
    void configurationMutationRef.current('updates.skippedVersion', version, 'user');
    setUpdateCheckState(null);
  }, []);

  const openCommandPalette = useCallback(() => {
    setActiveDropdown(null);
    setShowSettingsDialog(false);
    setWorkspaceSearchMode(null);
    setCommandQuery('');
    setShowCommandPalette(true);
  }, []);

  const openSettingsDialog = useCallback(() => {
    setActiveDropdown(null);
    setShowCommandPalette(false);
    setWorkspaceSearchMode(null);
    setShowSettingsDialog(true);
    void loadWorkbenchConfiguration();
  }, [loadWorkbenchConfiguration]);

  const openWorkspaceSearch = useCallback(async (mode: 'search' | 'replace'): Promise<boolean> => {
    const flushState = await flushCurrentEditorDrafts();
    if (!flushState.ok) {
      showEditorFlushFailure(flushState.diagnostics);
      return false;
    }
    setActiveDropdown(null);
    setShowCommandPalette(false);
    setShowSettingsDialog(false);
    setWorkspaceSearchMode(mode);
    return true;
  }, [flushCurrentEditorDrafts, showEditorFlushFailure]);

  const toggleSidebarVisibility = useCallback(async (): Promise<boolean> => (
    configurationMutationRef.current('workbench.sidebar.visible', !showLeftSidebar, 'user')
  ), [showLeftSidebar]);

  const toggleBottomPanelVisibility = useCallback(async (): Promise<boolean> => (
    configurationMutationRef.current('workbench.panel.visible', !showBottomPanel, 'user')
  ), [showBottomPanel]);

  // 可见性写穿助手：面板显隐的每一条写路径（用户切换、活动栏图标、程序化自动展开）都必须
  // 同步持久化。只裸 setState 会让客户端与服务端脱同步——此后任何设置变更（含拖宽保存）的
  // 响应快照都会把服务端旧值回放进 UI，实测表现为「拖拽结束面板被再次隐藏」（2026-10-18）。
  const commitSidebarVisible = useCallback((visible: boolean) => {
    setShowLeftSidebar(visible);
    void configurationMutationRef.current('workbench.sidebar.visible', visible, 'user');
  }, []);
  const commitPanelVisible = useCallback((visible: boolean) => {
    setShowBottomPanel(visible);
    void configurationMutationRef.current('workbench.panel.visible', visible, 'user');
  }, []);

  const toggleWorkbenchTheme = useCallback(async (): Promise<boolean> => (
    configurationMutationRef.current('workbench.colorTheme', isDarkMode ? 'light' : 'dark', 'user')
  ), [isDarkMode]);
  const [moduleHint, setModuleHint] = useState<ModuleHintContent | null>(null);
  const [commandHint, setCommandHint] = useState<CommandHintContent | null>(null);

  const handleShowModuleHint = useCallback((hint: ModuleHintContent) => {
    setCommandHint(null);
    setModuleHint(hint);
    setActiveTabInBottom('module_hint');
    commitPanelVisible(true);
  }, []);

  const commandHintRef = useRef<CommandHintContent | null>(null);
  const handleShowCommandHint = useCallback((hint: CommandHintContent | null) => {
    // 新手编辑器在每次按键/指针同步时都会回调一次命令提示；同值写入仍会让 App 重渲，
    // 而一次重渲会连带重建整个结构化画布（实测 ~50ms 级），所以这里必须同值短路。
    if (Object.is(commandHintRef.current, hint)) return;
    commandHintRef.current = hint;
    setCommandHint(hint);
    if (!hint) return;
    setModuleHint(null);
    setActiveTabInBottom('module_hint');
    commitPanelVisible(true);
  }, []);

  // Resizable sidebars state
  const [leftWidth, setLeftWidth] = useState(DEFAULT_LEFT_SIDEBAR_WIDTH);
  const [bottomHeight, setBottomHeight] = useState(260);

  const startResizeLeft = (e: React.MouseEvent) => {
    e.preventDefault();
    let resizedWidth = leftWidth;
    let didResize = false;
    const handleMouseMove = (moveEvent: MouseEvent) => {
      // Activity bar is 48px (w-12). Drawer is clientX - 48.
      resizedWidth = clampLeftSidebarWidth(moveEvent.clientX - 48);
      didResize = true;
      setLeftWidth(resizedWidth);
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      if (didResize) {
        // 拖拽期间 sash 跟随光标，mouseup 落点极可能仍压在 mousedown 元素上，浏览器会合成一次
        // click；在捕获段吞掉，防止拖拽结束被任何点击入口误读成「点击」（历史折叠按钮教训）。
        suppressNextSyntheticClick();
        void configurationMutationRef.current('workbench.sidebar.width', resizedWidth, 'user');
      }
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const resetLeftSidebarWidth = () => {
    setLeftWidth(DEFAULT_LEFT_SIDEBAR_WIDTH);
    void configurationMutationRef.current('workbench.sidebar.width', DEFAULT_LEFT_SIDEBAR_WIDTH, 'user');
  };

  const startResizeBottom = (e: React.MouseEvent) => {
    e.preventDefault();
    const handleMouseMove = (moveEvent: MouseEvent) => {
      const maxHeight = Math.max(220, Math.min(560, window.innerHeight - 220));
      const newHeight = Math.max(140, Math.min(maxHeight, window.innerHeight - moveEvent.clientY - 24));
      setBottomHeight(newHeight);
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // Compilation Logs
  const [buildLogs, setBuildLogs] = useState<string[]>([
    '欢迎使用 LingBuilder C++ 中文集成开发环境 (IDE)。',
    '已就绪。点击上方工具栏的「运行」按钮（快捷键 F5）开始真实生成、编译并运行当前项目。',
  ]);
  // 日志数组只进不出（构建输出、保存、AI 编辑事务等十几处追加），统一裁尾封顶，
  // 防止长会话内存缓慢膨胀（2026-10-15 渲染进程膨胀崩溃的防御措施之一）。
  useEffect(() => {
    setBuildLogs(previous => previous.length > MAX_BUILD_LOG_LINES ? previous.slice(-MAX_BUILD_LOG_LINES) : previous);
  }, [buildLogs]);
  const [taskSnapshots, setTaskSnapshots] = useState<TaskSnapshot[]>([]);
  const [clangdStatus, setClangdStatus] = useState<ClangdStatus>({ state: 'stopped', message: 'clangd 尚未启动。', restartCount: 0 });
  const [buildConfiguration, setBuildConfiguration] = useState<BuildConfiguration>({ schemaVersion: 1, mode: 'Debug', architecture: 'Win32' });
  const clangdDocumentRef = useRef<{ path: string; text: string } | null>(null);
  const clangdSyncGenerationRef = useRef(0);
  const taskLogCountsRef = useRef(new Map<string, number>());

  useEffect(() => {
    if (!hasEnteredWorkbench) return;
    let disposed = false;
    let polling = false;
    let pollTimer: number | undefined;
    const applyTask = (task: TaskSnapshot) => {
      setTaskSnapshots(previous => [...previous.filter(item => item.id !== task.id), task]
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt)).slice(0, 30));
      const consumed = taskLogCountsRef.current.get(task.id) || 0;
      const additions = task.logs.slice(consumed).map(log => `> [${new Date(log.timestamp).toLocaleTimeString()}] [${task.title}] ${log.message}`);
      taskLogCountsRef.current.set(task.id, task.logs.length);
      if (additions.length) setBuildLogs(previous => [...previous, ...additions]);
    };
    const pollTasks = async () => {
      if (disposed || polling) return;
      polling = true;
      try {
        const response = await fetch('/api/tasks', { cache: 'no-store' });
        const payload = await response.json();
        if (!disposed && response.ok && Array.isArray(payload.tasks)) payload.tasks.forEach(applyTask);
      } catch {
        // The task list is advisory UI state; the next bounded poll retries it.
      } finally {
        polling = false;
        if (!disposed) pollTimer = window.setTimeout(() => void pollTasks(), 1_000);
      }
    };
    void pollTasks();
    return () => {
      disposed = true;
      if (pollTimer !== undefined) window.clearTimeout(pollTimer);
    };
  }, [hasEnteredWorkbench]);

  useEffect(() => {
    const isCpp = activeFile.language === 'cpp' || /\.(?:c|cc|cpp|cxx|h|hh|hpp|hxx)$/iu.test(activeFile.path);
    if (!projectFilesReady || !isCpp) return;
    const events = new EventSource('/api/lsp/events');
    events.addEventListener('status', ((event: MessageEvent<string>) => setClangdStatus(JSON.parse(event.data))) as EventListener);
    events.addEventListener('diagnostics', ((event: MessageEvent<string>) => {
      const payload = JSON.parse(event.data);
      const count = Array.isArray(payload?.diagnostics) ? payload.diagnostics.length : 0;
      if (count) setBuildLogs(previous => [...previous, `> [${new Date().toLocaleTimeString()}] [clangd] 收到 ${count} 条 C/C++ 诊断。`]);
    }) as EventListener);
    return () => events.close();
  }, [activeFile.language, activeFile.path, projectFilesReady]);

  useEffect(() => {
    if (!hasEnteredWorkbench) return;
    void fetch('/api/build-configuration')
      .then(response => response.json())
      .then(payload => payload.configuration && setBuildConfiguration(payload.configuration));
  }, [currentWorkspacePath, hasEnteredWorkbench]);

  // 收费模块授权启动检查：把已过期/未换发的缓存 Permit 在构建前就显性化到输出面板，
  // 用户不必等到 F5 被 402 拦下才知道模块授权过期；恢复入口见 F5/生成链路的共享恢复流。
  useEffect(() => {
    if (!hasEnteredWorkbench) return;
    let disposed = false;
    void fetch('/api/module-access/status', { cache: 'no-store' })
      .then(response => response.json())
      .then((payload: { ok?: boolean; modules?: Array<{ moduleId?: string; allowed?: boolean; reason?: string }> }) => {
        if (disposed || !payload?.ok || !Array.isArray(payload.modules)) return;
        const stale = payload.modules.filter(item => item.allowed === false);
        if (stale.length === 0) return;
        setBuildLogs(previous => [...previous, ...stale.map(item =>
          `> [${new Date().toLocaleTimeString()}] 【模块授权】${item.reason || '收费模块授权无效。'}（模块：${item.moduleId || '未知'}）`
        )]);
      })
      .catch(() => undefined);
    return () => { disposed = true; };
  }, [hasEnteredWorkbench]);

  // 模块授权运行期自动续期的用户可见反馈：主进程把某模块授权从「不可用」翻转为「可用」时推送提示。
  useEffect(() => {
    const bridge = window.lingBuilder?.cloudAccount;
    if (!bridge?.onModuleAccessNotice) return;
    return bridge.onModuleAccessNotice(message => {
      setBuildLogs(previous => [...previous, `> [${new Date().toLocaleTimeString()}] ${message}`]);
    });
  }, []);

  // 网络恢复在线时通知主进程立即巡检一次模块授权续期（未登录/无到期时主进程自行跳过）。
  useEffect(() => {
    const bridge = window.lingBuilder?.cloudAccount;
    if (!bridge?.notifyNetworkRestored) return;
    const handler = () => { void bridge.notifyNetworkRestored().catch(() => undefined); };
    window.addEventListener('online', handler);
    return () => window.removeEventListener('online', handler);
  }, []);

  const updateBuildConfiguration = useCallback(async (patch: { mode?: BuildMode; architecture?: BuildArchitecture }) => {
    const next = { ...buildConfiguration, ...patch };
    const response = await fetch('/api/build-configuration', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) });
    const payload = await response.json().catch(() => ({}));
    if (response.ok) setBuildConfiguration(payload.configuration);
    else appendEditorTransactionLog(`【构建配置错误】${payload.error || '保存失败。'}`);
  }, [buildConfiguration]);

  useEffect(() => {
    const isCpp = activeFile.language === 'cpp' || /\.(?:c|cc|cpp|cxx|h|hh|hpp|hxx)$/iu.test(activeFile.path);
    if (!isCpp || !projectFilesReady) return;
    const generation = ++clangdSyncGenerationRef.current;
    const text = getCurrentFileContent(activeFile);
    const timer = window.setTimeout(async () => {
      const previous = clangdDocumentRef.current;
      if (previous?.path && previous.path !== activeFile.path) {
        await fetch(`/api/lsp/documents?filePath=${encodeURIComponent(previous.path)}`, { method: 'DELETE' });
      }
      if (generation !== clangdSyncGenerationRef.current) return;
      const method = previous?.path === activeFile.path ? 'PATCH' : 'PUT';
      const body = method === 'PUT'
        ? { filePath: activeFile.path, text, languageId: 'cpp' }
        : { filePath: activeFile.path, changes: [{ text }] };
      const response = await fetch('/api/lsp/documents', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const payload = await response.json().catch(() => ({}));
      if (generation !== clangdSyncGenerationRef.current) return;
      if (response.ok) clangdDocumentRef.current = { path: activeFile.path, text };
      else if (payload.status) setClangdStatus(payload.status);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [activeFile.language, activeFile.path, activeFile.originalContent, activeFile.translatedContent, projectFilesReady]);

  useEffect(() => () => {
    const current = clangdDocumentRef.current;
    if (current) void fetch(`/api/lsp/documents?filePath=${encodeURIComponent(current.path)}`, { method: 'DELETE' });
  }, []);

  useEffect(() => {
    const handleApplied = (event: Event) => {
      const files = (event as CustomEvent<{ files?: string[] }>).detail?.files || [];
      appendEditorTransactionLog(`【C/C++ 重构】已原子应用 ${files.length} 个文件，正在重新载入。`);
      setProjectFileReloadToken(token => token + 1);
    };
    window.addEventListener('lingbuilder-lsp-files-applied', handleApplied);
    return () => window.removeEventListener('lingbuilder-lsp-files-applied', handleApplied);
  }, []);
  const [debugLogs, setDebugLogs] = useState<string[]>([]);
  const [debugBreakpoints, setDebugBreakpoints] = useState<Array<{ filePath: string; line: number; condition?: string }>>([]);
  const [nativeDebugSession, setNativeDebugSession] = useState<any>(null);
  const [isBuilding, setIsBuilding] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const editorOperationRef = useRef<EditorOperation | null>(null);
  const buildStartedRef = useRef(false);
  const buildRequestIdRef = useRef(0);
  const buildDispatchTimeoutRef = useRef<number | null>(null);
  const buildLaunchTimeoutRef = useRef<number | null>(null);
  const buildIntervalRef = useRef<any>(null);
  const environmentCheckRequestGateRef = useRef(createEnvironmentCheckRequestGate());
  useEffect(() => () => {
    environmentCheckRequestGateRef.current.cancel();
  }, []);

  // Custom File Modal
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customFilename, setCustomFilename] = useState('custom_utils.cpp');
  const [customCode, setCustomCode] = useState(`// Custom Helper Code for translation testing
#include <iostream>

void DisplayStatus() {
    std::cout << "Loading system plugins..." << std::endl;
    std::cout << "Critical Warning: Database connection is offline!" << std::endl;
    // TO-DO: translate this dialog notice
    MessageBoxW(NULL, L"Operation completed successfully. Press OK to close.", L"Success Notice", MB_OK);
  }`);
  const [isExtracting, setIsExtracting] = useState(false);
  const extractOwnerRef = useRef<ProjectMutationOwner | null>(null);

  // Calculate overall project progress
  const getOverallProgress = () => {
    let totalStrings = 0;
    let translatedStrings = 0;
    files.forEach(f => {
      totalStrings += f.strings.length;
      translatedStrings += f.strings.filter(s => s.status === 'translated').length;
    });
    return totalStrings === 0 ? 100 : Math.round((translatedStrings / totalStrings) * 100);
  };

  // Run the C++ reconstruct algorithm on a file when its string definitions are updated
  const triggerReconstruction = async (
    fileToRebuild: CppFile,
    updatedStrings: ExtractedString[],
    requestOwner: ProjectMutationOwner = captureProjectMutationOwner()
  ) => {
    if (!isCurrentProjectMutationOwner(requestOwner)) return;
    try {
      const response = await fetch('/api/reconstruct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: fileToRebuild.originalContent,
          strings: updatedStrings
        })
      });

      if (!response.ok) {
        throw new Error('代码重建失败');
      }

      const data = await response.json();
      if (!isCurrentProjectMutationOwner(requestOwner)) return;

      setFiles(prevFiles => {
        if (!isCurrentProjectMutationOwner(requestOwner)) return prevFiles;
        const nextFiles = prevFiles.map(f => {
          if (f.path === fileToRebuild.path) {
            return {
              ...f,
              strings: updatedStrings,
              translatedContent: data.code,
              isModified: true
            };
          }
          return f;
        });

        // Sync active file reference
        const matched = nextFiles.find(f => f.path === fileToRebuild.path);
        if (matched && activeFileRef.current?.path === fileToRebuild.path) {
          activeFileRef.current = matched;
          setActiveFile(matched);
        }

        return nextFiles;
      });

      // Dynamically clear resolved problems/warnings
      setProblems(prevProbs => {
        if (!isCurrentProjectMutationOwner(requestOwner)) return prevProbs;
        return prevProbs.filter(p => {
          if (p.filePath !== fileToRebuild.path) return true;
          // Check if warning matches any pending strings
          // If the strings are now translated, we can dismiss the problem report!
          const stringInWarning = updatedStrings.find(s => s.line === p.line);
          return stringInWarning ? stringInWarning.status === 'pending' : true;
        });
      });

    } catch (error) {
      // Fallback offline reconstruction if server is building/loading
      if (isCurrentProjectMutationOwner(requestOwner)) {
        console.error('Error rebuilding C++ file structure:', error);
        rebuildFileOffline(fileToRebuild, updatedStrings, requestOwner);
      }
    }
  };

  useEffect(() => {
    const windowControls = getNativeWindowControls();
    if (!windowControls?.onCloseRequested) return;
    return windowControls.onCloseRequested(() => setShowCloseConfirmModal(true));
  }, []);

  // Fallback offline reconstruction
  const rebuildFileOffline = (
    fileToRebuild: CppFile,
    updatedStrings: ExtractedString[],
    requestOwner: ProjectMutationOwner
  ) => {
    if (!isCurrentProjectMutationOwner(requestOwner)) return;
    let rebuiltCode = fileToRebuild.originalContent;
    updatedStrings.forEach(s => {
      if (s.translated && s.status === 'translated') {
        // String replace fallback
        rebuiltCode = rebuiltCode.replace(s.original, s.translated);
      }
    });

    setFiles(prevFiles => {
      if (!isCurrentProjectMutationOwner(requestOwner)) return prevFiles;
      const nextFiles = prevFiles.map(f => {
        if (f.path === fileToRebuild.path) {
          return {
            ...f,
            strings: updatedStrings,
            translatedContent: rebuiltCode,
            isModified: true
          };
        }
        return f;
      });
      const matched = nextFiles.find(f => f.path === fileToRebuild.path);
      if (matched && activeFileRef.current?.path === fileToRebuild.path) {
        activeFileRef.current = matched;
        setActiveFile(matched);
      }
      return nextFiles;
    });
  };

  // Perform reconstruction on startup to populate initial translated states
  useEffect(() => {
    const handleAddAppLog = (e: Event) => {
      const customEvent = e as CustomEvent<{ message: string }>;
      if (customEvent.detail && customEvent.detail.message) {
        setBuildLogs(prev => [...prev, customEvent.detail.message]);
      }
    };
    window.addEventListener('add-app-log', handleAddAppLog);
    return () => {
      window.removeEventListener('add-app-log', handleAddAppLog);
    };
  }, []);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    const handleWindowDesignerBuildRunState = (e: Event) => {
      const customEvent = e as CustomEvent<WindowDesignerBuildRunStateDetail>;
      const detail = customEvent.detail;
      if (!detail) return;

      if (detail.status === 'started') {
        buildStartedRef.current = true;
        if (buildLaunchTimeoutRef.current !== null) {
          window.clearTimeout(buildLaunchTimeoutRef.current);
          buildLaunchTimeoutRef.current = null;
        }
        setIsBuilding(true);
        commitPanelVisible(true);
        setActiveTabInBottom('output');
      } else {
        if (detail.status === 'completed' && detail.ok === true) {
          commitPanelVisible(true);
          setActiveTabInBottom('debug_logs');
        }
        buildStartedRef.current = false;
        if (editorOperationRef.current === 'build') editorOperationRef.current = null;
        setIsBuilding(false);
      }
    };

    window.addEventListener(WINDOW_DESIGNER_BUILD_RUN_STATE, handleWindowDesignerBuildRunState);
    return () => {
      window.removeEventListener(WINDOW_DESIGNER_BUILD_RUN_STATE, handleWindowDesignerBuildRunState);
      if (buildLaunchTimeoutRef.current !== null) {
        window.clearTimeout(buildLaunchTimeoutRef.current);
        buildLaunchTimeoutRef.current = null;
      }
      if (buildDispatchTimeoutRef.current !== null) {
        window.clearTimeout(buildDispatchTimeoutRef.current);
        buildDispatchTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = () => {
      setActiveDropdown(null);
    };
    window.addEventListener('click', handleOutsideClick);
    return () => {
      window.removeEventListener('click', handleOutsideClick);
    };
  }, []);

  useEffect(() => {
    if (!hasEnteredWorkbench) return;
    void refreshSourceControlStatus();
  }, [hasEnteredWorkbench, refreshSourceControlStatus]);

  // Update translation for a single extracted string
  const handleUpdateStringTranslation = (id: string, value: string) => {
    if (!projectFilesReadyRef.current) return;
    const updatedStrings = activeFile.strings.map(s => {
      if (s.id === id) {
        return {
          ...s,
          translated: value,
          status: 'translated' as const
        };
      }
      return s;
    });
    triggerReconstruction(activeFile, updatedStrings);
  };

  // Reset translation
  const handleResetTranslation = (id: string) => {
    const updatedStrings = activeFile.strings.map(s => {
      if (s.id === id) {
        return {
          ...s,
          translated: '',
          status: 'pending' as const
        };
      }
      return s;
    });
    triggerReconstruction(activeFile, updatedStrings);
  };

  const handleDeleteFile = async (file: CppFile): Promise<boolean> => {
    if (isProjectGlobalsFilePath(file.path) || isProjectDataTypesFilePath(file.path) || isProjectDllCommandsFilePath(file.path) || isProjectCppSourceLibraryFilePath(file.path)) {
      await requestWorkbenchAlert({ title: '无法删除', description: '该项目结构文件不能在 IDE 中删除；请在对应的新手编辑器中清空内容。', confirmLabel: '知道了' });
      return false;
    }
    if (!projectFilesReadyRef.current) {
      appendEditorTransactionLog('【删除文件】项目文件仍在载入，请稍后再试。');
      return false;
    }
    if (file.language === 'lingcpp') {
      const library = parseLingCpp(getCurrentFileContent(file)).program.functionLibraries[0];
      if (library) {
        const references = findFunctionLibraryReferences(filesRef.current.map(candidate => ({
          filePath: candidate.path,
          sourceCode: getCurrentFileContent(candidate),
          language: candidate.language
        })), library.name).filter(reference => reference.filePath !== file.path);
        if (references.length > 0) {
          await requestWorkbenchAlert({
            title: '已阻止删除',
            description: `功能库“${library.name}”仍被 ${references.length} 处代码调用，已阻止删除。\n\n首个引用：${references[0]!.filePath} 第 ${references[0]!.line} 行`,
            confirmLabel: '知道了'
          });
          return false;
        }
      }
    }
    const confirmed = await requestWorkbenchConfirm({ title: '删除文件', description: `确认删除文件 ${file.name} 吗？`, confirmLabel: '删除', cancelLabel: '取消' });
    if (!confirmed) return false;
    if (editorOperationRef.current) {
      appendEditorTransactionLog(`【删除文件】已有${getEditorOperationLabel(editorOperationRef.current)}任务正在进行，请稍后再试。`);
      return false;
    }

    const requestOwner = captureProjectMutationOwner();
    const requestProjectId = requestOwner.projectId;
    editorOperationRef.current = 'file-mutation';
    try {
      const flushState = await flushCurrentEditorDrafts();
      if (!flushState.ok) {
        throw new Error(flushState.diagnostics[0] || '新手代码提交失败，未删除磁盘文件。');
      }
      const latestFile = filesRef.current.find(candidate => candidate.path === file.path);
      if (!latestFile) throw new Error(`当前项目中找不到文件：${file.path}`);
      if (filesRef.current.length <= 1) {
        throw new Error('当前工作台至少需要保留一个可编辑文件。空编辑器状态将在 TextModel 阶段实现。');
      }

      const response = await fetch('/api/window-designer/files/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: requestProjectId, filePath: latestFile.path })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok === false) {
        throw new Error(result.error || '磁盘文件删除失败。');
      }
      if (!isCurrentProjectMutationOwner(requestOwner)) {
        appendEditorTransactionLog(`【文件】已删除项目 ${requestProjectId} 中的 ${latestFile.path}；当前项目已切换，将在下次载入时刷新。`);
        return true;
      }
      disposeWorkbenchTextModelsForSource(textModelIdentity(requestProjectId, latestFile.path));

      const nextState = applyProjectFileDelete({
        files: filesRef.current,
        openTabs: openTabsRef.current,
        activeFilePath: activeFileRef.current?.path || null
      }, latestFile.path);
      openTabsRef.current = nextState.openTabs;
      filesRef.current = nextState.files;
      setFiles(nextState.files);
      setOpenTabs(nextState.openTabs);
      if (nextState.activeFilePath) {
        const nextActiveFile = nextState.files.find(candidate => candidate.path === nextState.activeFilePath);
        if (nextActiveFile) {
        activeFileRef.current = nextActiveFile;
        setActiveFile(nextActiveFile);
        }
      }
      appendEditorTransactionLog(`【文件】已从项目和磁盘删除：${latestFile.path}`);
      void refreshSourceControlStatus();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : '磁盘文件删除失败。';
      appendEditorTransactionLog(`【文件删除错误】${message}`);
      await requestWorkbenchAlert({ title: '删除文件失败', description: message, confirmLabel: '知道了' });
      return false;
    } finally {
      if (editorOperationRef.current === 'file-mutation') editorOperationRef.current = null;
    }
  };

  const handleRenameFile = async (file: CppFile, newName: string): Promise<boolean> => {
    if (isProjectGlobalsFilePath(file.path) || isProjectDataTypesFilePath(file.path) || isProjectDllCommandsFilePath(file.path) || isProjectCppSourceLibraryFilePath(file.path)) {
      await requestWorkbenchAlert({ title: '无法重命名', description: '该项目结构文件使用固定名称，不能在 IDE 中重命名。', confirmLabel: '知道了' });
      return false;
    }
    if (!projectFilesReadyRef.current) {
      appendEditorTransactionLog('【重命名文件】项目文件仍在载入，请稍后再试。');
      return false;
    }
    const normalizedName = newName.trim();
    if (!normalizedName || normalizedName === file.name) return false;
    if (normalizedName === '.' || normalizedName === '..' || /[<>:"/\\|?*\u0000-\u001f]/u.test(normalizedName) || /[. ]$/u.test(normalizedName)) {
      await requestWorkbenchAlert({ title: '文件名不合法', description: '文件名包含 Windows 不允许的字符，或以空格/句点结尾。', confirmLabel: '知道了' });
      return false;
    }
    if (editorOperationRef.current) {
      appendEditorTransactionLog(`【重命名文件】已有${getEditorOperationLabel(editorOperationRef.current)}任务正在进行，请稍后再试。`);
      return false;
    }
    const separatorIndex = file.path.lastIndexOf('/');
    const directory = separatorIndex >= 0 ? file.path.slice(0, separatorIndex + 1) : '';
    const nextPath = `${directory}${normalizedName}`;

    const requestOwner = captureProjectMutationOwner();
    const requestProjectId = requestOwner.projectId;
    editorOperationRef.current = 'file-mutation';
    try {
      const flushState = await flushCurrentEditorDrafts();
      if (!flushState.ok) {
        throw new Error(flushState.diagnostics[0] || '新手代码提交失败，未重命名磁盘文件。');
      }
      const sourceFile = filesRef.current.find(candidate => candidate.path === file.path);
      if (!sourceFile) throw new Error(`当前项目中找不到文件：${file.path}`);
      let functionLibraryRename: { oldName: string; newName: string } | undefined;
      if (sourceFile.language === 'lingcpp') {
        const parsedSource = parseLingCpp(getCurrentFileContent(sourceFile));
        const sourceClassNames = new Set(parsedSource.program.classes.map(item => item.name));
        const boundDesignerWindow = activeProjectHasWindowDesigner
          ? windowDesignerState.project.windows.find(window =>
          getLingWindowSourceFileName(window.fileName, window.className).toLocaleLowerCase()
            === sourceFile.name.toLocaleLowerCase()
          || sourceClassNames.has(window.className)
          )
          : undefined;
        if (boundDesignerWindow) {
          throw new Error(
            `“${sourceFile.name}”绑定设计器窗口“${boundDesignerWindow.title}”，不能只重命名源码文件。`
            + '请先创建或迁移窗口；在统一重构命令落地前，工作台会阻止类名、设计文件名和 .lcpp 路径静默脱钩。'
          );
        }
        const sourceLibrary = parsedSource.program.functionLibraries[0];
        if (sourceLibrary) {
          if (!normalizedName.toLocaleLowerCase().endsWith('.lcpp')) throw new Error('功能库文件必须保留 .lcpp 扩展名。');
          const nextLibraryName = normalizedName.slice(0, -5);
          if (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(nextLibraryName)) throw new Error('功能库名称只能包含中文、字母、数字和下划线，且不能以数字开头。');
          functionLibraryRename = { oldName: sourceLibrary.name, newName: nextLibraryName };
        }
      }

      const response = await fetch('/api/window-designer/files/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: requestProjectId,
          sourcePath: sourceFile.path,
          targetPath: nextPath
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok === false) {
        throw new Error(result.error || '磁盘文件重命名失败。');
      }
      const targetPath = typeof result.targetPath === 'string' ? result.targetPath : nextPath;
      if (!isCurrentProjectMutationOwner(requestOwner)) {
        appendEditorTransactionLog(`【文件】已在项目 ${requestProjectId} 中重命名 ${sourceFile.path}；当前项目已切换，将在下次载入时刷新。`);
        return true;
      }
      const sourceIdentity = textModelIdentity(requestProjectId, sourceFile.path);
      const targetIdentity = textModelIdentity(requestProjectId, targetPath);
      workbenchTextModelService.ensure(sourceIdentity);
      renameWorkbenchTextModelsForSource(sourceIdentity, targetIdentity);

      const nextState = applyProjectFileRename({
        files: filesRef.current,
        openTabs: openTabsRef.current,
        activeFilePath: activeFileRef.current?.path || null
      }, sourceFile.path, targetPath, inferFileLanguage(targetPath));
      if (functionLibraryRename) {
        const rewritten = renameFunctionLibraryAcrossSources(nextState.files.map(candidate => ({
          filePath: candidate.path,
          sourceCode: getCurrentFileContent(candidate),
          language: candidate.language
        })), functionLibraryRename.oldName, functionLibraryRename.newName);
        nextState.files = nextState.files.map(candidate => {
          const changed = rewritten.find(item => item.filePath === candidate.path);
          if (!changed || changed.sourceCode === getCurrentFileContent(candidate)) return candidate;
          return { ...candidate, translatedContent: changed.sourceCode, isModified: changed.sourceCode !== candidate.originalContent };
        });
      }
      const renamedFile = nextState.files.find(candidate => candidate.path === targetPath);
      if (!renamedFile) throw new Error('磁盘文件已重命名，但工作台状态更新失败。');
      filesRef.current = nextState.files;
      openTabsRef.current = nextState.openTabs;
      setFiles(nextState.files);
      setOpenTabs(nextState.openTabs);
      if (nextState.activeFilePath === targetPath) {
        activeFileRef.current = renamedFile;
        setActiveFile(renamedFile);
      }
      appendEditorTransactionLog(`【文件】已重命名磁盘文件：${sourceFile.path} -> ${renamedFile.path}`);
      void refreshSourceControlStatus();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : '磁盘文件重命名失败。';
      appendEditorTransactionLog(`【文件重命名错误】${message}`);
      await requestWorkbenchAlert({ title: '重命名文件失败', description: message, confirmLabel: '知道了' });
      return false;
    } finally {
      if (editorOperationRef.current === 'file-mutation') editorOperationRef.current = null;
    }
  };

  /** 窗口源码一键迁移：把声明了窗口类的旧命名主源码（早于 src/<窗口类名>.lcpp 约定的项目）
   * 重命名到约定绑定路径，内容原样保留。触发源见 Sidebar 的 legacy-window-source-found 事件；
   * 走通用的 /api/window-designer/files/rename，不经过解决方案树「绑定窗口禁止改名」的
   * UI 拦截——本操作正是把脱钩的文件名与窗口类名重新挂钩。 */
  const migrateLegacyWindowSource = async (
    windowModel: { title?: string; className: string; fileName?: string },
    legacyPath: string,
    conventionalPath: string
  ): Promise<void> => {
    if (!projectFilesReadyRef.current) {
      appendEditorTransactionLog('【窗口源码迁移】项目文件仍在载入，请稍后再试。');
      return;
    }
    if (editorOperationRef.current) {
      appendEditorTransactionLog(`【窗口源码迁移】已有${getEditorOperationLabel(editorOperationRef.current)}任务正在进行，请稍后再试。`);
      return;
    }
    const requestOwner = captureProjectMutationOwner();
    const requestProjectId = requestOwner.projectId;
    editorOperationRef.current = 'file-mutation';
    try {
      const flushState = await flushCurrentEditorDrafts();
      if (!flushState.ok) {
        throw new Error(flushState.diagnostics[0] || '新手代码提交失败，本次迁移未执行。');
      }
      if (!isCurrentProjectMutationOwner(requestOwner)) return;
      const legacyFile = flushState.files.find(candidate => candidate.path === legacyPath)
        || filesRef.current.find(candidate => candidate.path === legacyPath);
      if (!legacyFile) throw new Error(`当前项目中找不到旧命名主源码：${legacyPath}`);

      const response = await fetch('/api/window-designer/files/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: requestProjectId,
          sourcePath: legacyFile.path,
          targetPath: conventionalPath
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok === false) {
        throw new Error(result.error || '磁盘文件重命名失败。');
      }
      const targetPath = typeof result.targetPath === 'string' ? result.targetPath : conventionalPath;
      if (!isCurrentProjectMutationOwner(requestOwner)) {
        appendEditorTransactionLog(`【窗口源码迁移】已在项目 ${requestProjectId} 中重命名 ${legacyFile.path}；当前项目已切换，将在下次载入时刷新。`);
        return;
      }

      // 目标路径若残留此前误合成的模板缓冲（内存幻影条目），先弃用其文本模型再让位：
      // applyProjectFileRename 不接受目标已存在，编辑器也不能继续展示模板内容。
      if (filesRef.current.some(candidate => candidate.path === targetPath)) {
        disposeWorkbenchTextModelsForSource(textModelIdentity(requestProjectId, targetPath));
      }
      const sourceIdentity = textModelIdentity(requestProjectId, legacyFile.path);
      const targetIdentity = textModelIdentity(requestProjectId, targetPath);
      workbenchTextModelService.ensure(sourceIdentity);
      renameWorkbenchTextModelsForSource(sourceIdentity, targetIdentity);

      const nextState = applyProjectFileRename({
        files: filesRef.current.filter(candidate => candidate.path !== targetPath),
        openTabs: openTabsRef.current,
        activeFilePath: activeFileRef.current?.path || null
      }, legacyFile.path, targetPath, inferFileLanguage(targetPath));
      const migratedFile = nextState.files.find(candidate => candidate.path === targetPath);
      if (!migratedFile) throw new Error('磁盘文件已迁移，但工作台状态更新失败。');
      const nextOpenTabs = nextState.openTabs.includes(targetPath) ? nextState.openTabs : [...nextState.openTabs, targetPath];
      filesRef.current = nextState.files;
      openTabsRef.current = nextOpenTabs;
      setFiles(nextState.files);
      setOpenTabs(nextOpenTabs);
      activeFileRef.current = migratedFile;
      setActiveFile(migratedFile);
      appendEditorTransactionLog(
        `【窗口源码迁移】已将窗口「${windowModel.title || windowModel.className}」的旧命名主源码 ${legacyFile.path} 重命名为 ${targetPath}（内容原样保留），窗口源码绑定恢复一致。`
      );
      void refreshSourceControlStatus();
    } catch (error) {
      const message = error instanceof Error ? error.message : '窗口源码迁移失败。';
      appendEditorTransactionLog(`【窗口源码迁移错误】${message}`);
      await requestWorkbenchAlert({ title: '窗口源码迁移失败', description: message, confirmLabel: '知道了' });
    } finally {
      if (editorOperationRef.current === 'file-mutation') editorOperationRef.current = null;
    }
  };

  const migrateLegacyWindowSourceRef = useRef(migrateLegacyWindowSource);
  migrateLegacyWindowSourceRef.current = migrateLegacyWindowSource;

  const handleUpdateSourceContent = (content: string) => {
    if (!projectFilesReadyRef.current) return;
    const clobber = describeWindowSourceClobber(
      getCurrentWindowDesignerProject(activeProjectIdRef.current),
      activeSolutionProjectRef.current.sourceRoot,
      activeFile.path,
      content
    );
    if (clobber) {
      appendEditorTransactionLog(`【串写拦截·编辑器回调】${clobber}；已忽略本次写入。`);
      return;
    }
    const updatedFile: CppFile = {
      ...activeFile,
      translatedContent: content,
      isModified: content !== activeFile.originalContent
    };

    activeFileRef.current = updatedFile;
    setActiveFile(updatedFile);
    setFiles(prevFiles => {
      const nextFiles = prevFiles.map(file => (
        file.path === updatedFile.path ? updatedFile : file
      ));
      filesRef.current = nextFiles;
      return nextFiles;
    });
  };

  const handleUpdateProjectSources = useCallback((sources: Array<{ filePath: string; sourceCode: string }>) => {
    if (!projectFilesReadyRef.current || sources.length === 0) return;
    const rejectedClobbers = sources
      .map(source => ({ source, clobber: describeWindowSourceClobber(
        getCurrentWindowDesignerProject(activeProjectIdRef.current),
        activeSolutionProjectRef.current.sourceRoot,
        source.filePath,
        source.sourceCode
      ) }))
      .filter(item => item.clobber);
    rejectedClobbers.forEach(item => {
      appendEditorTransactionLog(`【串写拦截·批量源码】${item.clobber}；已忽略本次写入。`);
    });
    const updates = new Map(sources
      .filter(source => !rejectedClobbers.some(item => item.source === source))
      .map(source => [source.filePath.replace(/\\/gu, '/'), source.sourceCode]));
    const nextFiles = filesRef.current.map(file => {
      const sourceCode = updates.get(file.path.replace(/\\/gu, '/'));
      return sourceCode === undefined ? file : {
        ...file,
        translatedContent: sourceCode,
        isModified: sourceCode !== file.originalContent
      };
    });
    filesRef.current = nextFiles;
    setFiles(nextFiles);
    const activePath = activeFileRef.current?.path;
    const nextActive = activePath ? nextFiles.find(file => file.path === activePath) : undefined;
    if (nextActive) {
      activeFileRef.current = nextActive;
      setActiveFile(nextActive);
    }
  }, []);

  const updateActiveTextFileFormat = useCallback((patch: Partial<TextFileFormat>) => {
    if (!projectFilesReadyRef.current) return;
    const currentFile = activeFileRef.current;
    if (!currentFile) return;
    const nextFormat: TextFileFormat = {
      encoding: patch.encoding || currentFile.encoding,
      eol: patch.eol || currentFile.eol
    };
    const savedFormat: TextFileFormat = {
      encoding: currentFile.savedEncoding,
      eol: currentFile.savedEol
    };
    if (isSameTextFileFormat(nextFormat, getTextFileFormat(currentFile))) return;
    const updatedFile: CppFile = {
      ...currentFile,
      ...nextFormat,
      formatModified: !isSameTextFileFormat(nextFormat, savedFormat)
    };
    const nextFiles = filesRef.current.map(file => file.path === updatedFile.path ? updatedFile : file);
    filesRef.current = nextFiles;
    activeFileRef.current = updatedFile;
    setFiles(nextFiles);
    setActiveFile(updatedFile);
  }, []);

  const appendEditorTransactionLog = (message: string, options?: { keepBottomPanelClosed?: boolean }) => {
    // 例行保存成功日志不得抢占底部面板：弹出会压缩设计器画布，自动保存每轮都会触发。
    if (!options?.keepBottomPanelClosed) {
      commitPanelVisible(true);
      setActiveTabInBottom('output');
    }
    setBuildLogs(previous => [
      ...previous,
      `> [${new Date().toLocaleTimeString()}] ${message}`
    ]);
  };

  const handleApplyWorkspaceEdit = useCallback(async (
    proposal: WorkspaceEditProposal,
    appliedFiles: AppliedWorkspaceFile[],
    requestOwner: ProjectMutationOwner = captureProjectMutationOwner()
  ): Promise<boolean> => {
    // 写盘后的守卫只比对项目身份，不再比对 loadGeneration：服务端 applyEdit 已原子写盘，
    // 文件监视器随之重载会推进代次号，严格相等会把“本次写入自己”误拒（UI 报失败但磁盘已改）。
    // 内容一致性与跨项目漂移由服务端 applyEdit 的磁盘双重比对兜底。
    // 纯布局提案（源码一字未改）返回 0 个文件是正常结果，不能当成写入失败报「内存未同步」。
    if (
      (!appliedFiles.length && !proposal.designerProject) ||
      !projectFilesReadyRef.current ||
      requestOwner.projectId !== activeProjectIdRef.current ||
      requestOwner.projectId !== loadedProjectIdRef.current
    ) {
      appendEditorTransactionLog(`【AI 编辑】编辑器同步被拒：提案项目=${requestOwner.projectId}，当前项目=${activeProjectIdRef.current}，已载入项目=${loadedProjectIdRef.current || '（无）'}，文件就绪=${projectFilesReadyRef.current ? '是' : '否'}；磁盘内容以服务端写入为准。`);
      return false;
    }

    if (proposal.designerProject) {
      if (!activeProjectHasWindowDesigner || proposal.designerProject.id !== activeProjectId) {
        appendEditorTransactionLog(`【AI 编辑】提案设计器模型属于项目 ${proposal.designerProject.id}，当前项目是 ${activeProjectId}；未应用跨项目布局。`);
        return false;
      }
      const currentDesignerProject = readWindowDesignerState(activeProjectId).project;
      if (currentDesignerProject.id !== activeProjectId) {
        appendEditorTransactionLog(`【AI 编辑】当前设计器模型属于项目 ${currentDesignerProject.id}，无法应用到项目 ${activeProjectId}；请重新载入项目。`);
        return false;
      }
    }

    const appliedMap = new Map(appliedFiles.map(file => [file.filePath, file.sourceCode]));
    const knownPaths = new Set(filesRef.current.map(file => file.path));
    const nextFiles = filesRef.current.map(file => {
      const nextContent = appliedMap.get(file.path);
      if (typeof nextContent !== 'string') return file;
      return {
        ...file,
        translatedContent: nextContent,
        // 服务端 applyEdit 已原子写盘：新内容即磁盘内容，文件应视为干净。
        // 若仍标脏，自动保存会拿推进前的 baseVersion 撞 409，循环弹「检测到外部修改」。
        originalContent: nextContent,
        isModified: false
      };
    });

    appliedFiles.forEach(appliedFile => {
      if (knownPaths.has(appliedFile.filePath)) return;
      nextFiles.push({
        path: appliedFile.filePath,
        name: appliedFile.filePath.split('/').pop() || appliedFile.filePath,
        language: inferFileLanguage(appliedFile.filePath),
        encoding: 'utf8',
        eol: 'lf',
        savedEncoding: 'utf8',
        savedEol: 'lf',
        formatModified: false,
        originalContent: appliedFile.sourceCode,
        translatedContent: appliedFile.sourceCode,
        strings: [],
        isModified: false
      });
    });

    filesRef.current = nextFiles;
    setFiles(nextFiles);
    setOpenTabs(prev => Array.from(new Set([...prev, ...appliedFiles.map(file => file.filePath)])));

    const currentActivePath = activeFileRef.current?.path;
    const nextActiveFile = (currentActivePath && nextFiles.find(file => file.path === currentActivePath))
      || nextFiles.find(file => appliedMap.has(file.path))
      || nextFiles[0];
    if (nextActiveFile) {
      activeFileRef.current = nextActiveFile;
      setActiveFile(nextActiveFile);
    }

    // 提案命中当前打开的文件时，必须把新源码同步进编辑器实例；否则保存前的
    // flushCurrentEditorDrafts 会用编辑器内的旧草稿覆盖提案内容，AI 修改被静默回滚。
    const activeNextSource = nextActiveFile ? appliedMap.get(nextActiveFile.path) : undefined;
    if (nextActiveFile && typeof activeNextSource === 'string') {
      diffViewerRef.current?.applyExternalSourceCode(activeNextSource);
    }

    // 自面板编辑链收口（PANEL-A）起，服务端 applyEdit 已原子写盘：源码、设计器 JSON 与
    // 文件版本全部推进。渲染层严禁再补一次 saveWorkspace——那会拿写入前的旧 baseVersion
    // 与旧设计器快照撞 409，循环弹「检测到外部修改」。改为重载磁盘权威状态。
    setProjectFileReloadToken(token => token + 1);
    appendEditorTransactionLog('【AI 编辑】提案已由服务端写回磁盘，正在重新载入最新项目文件与设计器模型。');
    return true;
  }, [activeProjectId, appendEditorTransactionLog, captureProjectMutationOwner]);

  const handleConfirmDesignerEventEdit = useCallback(async () => {
    if (!pendingDesignerEventEdit) return;

    if (!isCurrentProjectMutationOwner(pendingDesignerEventEdit.owner)) {
      setPendingDesignerEventEdit(null);
      appendEditorTransactionLog(`【事件代码】${STALE_PROJECT_MUTATION_MESSAGE}`);
      return;
    }
    if (!await handleApplyWorkspaceEdit(
      pendingDesignerEventEdit.proposal,
      pendingDesignerEventEdit.appliedFiles,
      pendingDesignerEventEdit.owner
    )) return;
    setPendingDesignerEventEdit(null);
    const switched = await setEditorExperienceMode('beginner');
    if (!switched) return;
    focusLingCppHandler(pendingDesignerEventEdit.handlerName, pendingDesignerEventEdit.targetFilePath);
  }, [focusLingCppHandler, handleApplyWorkspaceEdit, isCurrentProjectMutationOwner, pendingDesignerEventEdit, setEditorExperienceMode]);

  const handleCancelDesignerEventEdit = useCallback(async () => {
    if (!pendingDesignerEventEdit) return;

    if (!isCurrentProjectMutationOwner(pendingDesignerEventEdit.owner)) {
      setPendingDesignerEventEdit(null);
      return;
    }

    const targetFile = filesRef.current.find(file => file.path === pendingDesignerEventEdit.targetFilePath);
    if (targetFile) {
      setOpenTabs(prev => (prev.includes(targetFile.path) ? prev : [...prev, targetFile.path]));
      setActiveFile(targetFile);
    }
    setPendingDesignerEventEdit(null);
    const switched = await setEditorExperienceMode('beginner');
    if (!switched) return;
    focusLingCppHandler(pendingDesignerEventEdit.handlerName, pendingDesignerEventEdit.targetFilePath);
  }, [focusLingCppHandler, isCurrentProjectMutationOwner, pendingDesignerEventEdit, setEditorExperienceMode]);

  useEffect(() => {
    setPendingDesignerEventEdit(null);
  }, [activeProjectId, projectFileReloadToken]);

  useEffect(() => {
    const handleLingCppSourceRequest = (event: Event) => {
      const customEvent = event as CustomEvent<WindowDesignerLingCppSourceRequestDetail>;
      const windowFileName = customEvent.detail?.windowFileName;
      const windowClassName = customEvent.detail?.windowClassName;
      // 「构建源码快照」只收当前项目作用域内的文件：filesRef 是整棵工作区树，
      // 打开文件夹模式下模块示例（.lingbuilder/modules/**）等工作区文件会混进
      // lingCppSources，被生成端「项目源码路径不属于当前项目源码目录」整单拒绝
      //（真机 2026-10-03：lingbuilder.demo.mathdll/examples/最小示例.lcpp 触发）。
      const activeProjectForSources = activeSolutionProjectRef.current;
      const currentFiles = filesRef.current.filter(file => isProjectSaveableFilePath(file.path, {
        sourceRoot: activeProjectForSources.sourceRoot,
        configRoot: activeProjectForSources.configRoot,
        isDefault: activeProjectForSources.isDefault === true
      }));
      let lingCppFile: CppFile | undefined;

      if (windowFileName || windowClassName) {
        const expectedFileName = getLingWindowSourceFileName(windowFileName, windowClassName);
        lingCppFile = currentFiles.find(file => file.name === expectedFileName);
      }

      if (!lingCppFile) {
        lingCppFile = currentFiles.find(file => file.language === 'lingcpp')
          || currentFiles.find(file => file.path.endsWith('.lcpp'));
      }

      const sources = currentFiles
        .filter(file => file.language === 'lingcpp' || file.path.toLocaleLowerCase().endsWith('.lcpp'))
        .map(file => ({ filePath: file.path, sourceCode: file.translatedContent || file.originalContent || '' }));
      customEvent.detail?.respond({
        sourceCode: lingCppFile ? (lingCppFile.translatedContent || lingCppFile.originalContent) : '',
        filePath: lingCppFile?.path,
        sources
      });
    };

    window.addEventListener(WINDOW_DESIGNER_LINGCPP_SOURCE_REQUEST, handleLingCppSourceRequest);
    return () => {
      window.removeEventListener(WINDOW_DESIGNER_LINGCPP_SOURCE_REQUEST, handleLingCppSourceRequest);
    };
  }, []);

  useEffect(() => {
    const handleOpenControlEventCode = async (event: Event) => {
      const requestOwner = captureProjectMutationOwner();
      if (!isCurrentProjectMutationOwner(requestOwner)) return;
      const customEvent = event as CustomEvent<OpenControlEventCodeDetail>;
      const detail = customEvent.detail || {};
      const handlerName = detail.handlerName?.trim();

      if (!handlerName) return;

      // 项目文件仍在异步载入时，处理器搜索会拿到空内容而误建桩：等待载入完成（有界 20 秒）。
      for (let i = 0; i < 40 && !projectFilesReadyRef.current; i += 1) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      const currentFiles = filesRef.current;
      const targetSourceName = getLingWindowSourceFileName(detail.windowFileName, detail.windowClassName);
      // 选文件优先级见 controlEventTargetFile：先「声明了类 <窗口类名> 的文件」（本窗口自己的源码），
      // 再退到「声明了同名处理器的文件」，最后才是惯例文件名。处理器名（创建完毕 等）跨窗口必然重名，
      // 旧顺序（处理器优先）会把 `组件总览六标签页` 工程跳到无关的 `MainWindow.lcpp`。
      const lingCppFiles = currentFiles.filter(file => file.language === 'lingcpp' || file.path.endsWith('.lcpp'));
      const targetQuery = {
        windowClassName: detail.windowClassName,
        windowFileName: detail.windowFileName,
        handlerName
      };
      const findFileByPath = (candidatePath: string) => {
        const normalized = candidatePath.replace(/\\/gu, '/').toLowerCase();
        return lingCppFiles.find(file => file.path.replace(/\\/gu, '/').toLowerCase() === normalized)
          || lingCppFiles.find(file => file.path.replace(/\\/gu, '/').toLowerCase().endsWith(normalized));
      };

      const selectedInMemory = selectControlEventTargetFile(
        lingCppFiles.map(file => ({ path: file.path, name: file.name, content: getCurrentFileContent(file) })),
        targetQuery
      );
      let targetFile: CppFile | undefined = selectedInMemory
        ? lingCppFiles.find(file => file.path === selectedInMemory.path)
        : undefined;
      if (!targetFile) {
        // 懒加载工作区里未打开的文件在内存中可能还没有内容：从磁盘读全部项目源码后再找一次。
        const projectId = activeSolutionProject?.id || '';
        if (projectId) {
          try {
            const response = await fetch(`/api/window-designer/files?projectId=${encodeURIComponent(projectId)}`);
            const data = await response.json();
            const diskFiles: Record<string, string> = data?.ok && data.files ? data.files : {};
            const entries = Object.entries(diskFiles).filter(([filePath]) => filePath.toLowerCase().endsWith('.lcpp'));
            const diskTarget = selectControlEventTargetFile(
              entries.map(([filePath, content]) => ({
                path: filePath,
                name: filePath.split('/').pop() || filePath,
                content: String(content)
              })),
              targetQuery
            );
            if (diskTarget) {
              const ownerPath = String(diskTarget.path);
              const existing = findFileByPath(ownerPath);
              targetFile = existing ?? {
                path: ownerPath,
                name: ownerPath.split('/').pop() || ownerPath,
                language: 'lingcpp',
                encoding: 'utf8',
                eol: 'lf',
                savedEncoding: 'utf8',
                savedEol: 'lf',
                formatModified: false,
                originalContent: String(diskTarget.content),
                translatedContent: '',
                strings: [],
                isModified: false
              };
            }
          } catch {
            // 磁盘读取失败时维持既有回退行为。
          }
        }
      }
      if (!targetFile) {
        targetFile = lingCppFiles.find(file => file.name === targetSourceName) || lingCppFiles[0];
      }

      if (!targetFile) {
        setBuildLogs(prev => [
          ...prev,
          `> [${new Date().toLocaleTimeString()}] 【事件代码】未找到中文源码文件，无法定位 ${handlerName}。`
        ]);
        return;
      }

      const flushState = await flushCurrentEditorDrafts();
      if (!flushState.ok) {
        appendEditorTransactionLog(`【事件代码错误】${flushState.diagnostics[0] || '新手代码提交失败，未切换事件。'}`);
        return;
      }
      if (!isCurrentProjectMutationOwner(requestOwner)) return;
      targetFile = flushState.files.find(file => file.path === targetFile?.path) || targetFile;

      const currentContent = getCurrentFileContent(targetFile);
      const ensured = ensureLingCppControlEventHandler(currentContent, detail);
      const ensuredContent = ensured.content;
      if (hasLingCppEventHandler(currentContent, handlerName)) {
        const signatureUpgraded = ensured.signatureUpgraded;
        const existingFile: CppFile = signatureUpgraded ? {
          ...targetFile,
          translatedContent: ensuredContent,
          isModified: ensuredContent !== targetFile.originalContent
        } : targetFile;
        if (signatureUpgraded) {
          const nextFiles = flushState.files.map(file => file.path === existingFile.path ? existingFile : file);
          filesRef.current = nextFiles;
          setFiles(nextFiles);
        }
        setPendingDesignerEventEdit(null);
        const selected = await handleSelectFile(existingFile);
        if (!selected) return;
        // 尽力切到新手模式但不作为硬门禁：设置写入失败时仍要定位处理器，
        // focusLingCppHandler 的 focus-epl-handler 会再次请求切换新手模式。
        await setEditorExperienceMode('beginner');
        // 容错命中时定位与提示都用源码里真实的处理器名（如裸「创建完毕」），不虚构请求名。
        const matchedHandlerName = ensured.matchedHandlerName?.trim() || handlerName;
        setBuildLogs(prev => [
          ...prev,
          `> [${new Date().toLocaleTimeString()}] 【事件代码】${matchedHandlerName} ${signatureUpgraded ? '已升级为强类型参数并定位' : '已存在，已直接定位'}。`
        ]);
        focusLingCppHandler(matchedHandlerName, existingFile.path);
        return;
      }

      const nextContent = ensuredContent;
      const updatedFile: CppFile = {
        ...targetFile,
        translatedContent: nextContent,
        isModified: nextContent !== targetFile.originalContent
      };
      const nextFiles = flushState.files.map(file => (file.path === updatedFile.path ? updatedFile : file));

      filesRef.current = nextFiles;
      setFiles(nextFiles);
      const selected = await handleSelectFile(updatedFile);
      if (!selected) return;
      setBuildLogs(prev => [
        ...prev,
        `> [${new Date().toLocaleTimeString()}] 【事件代码】已自动生成 ${handlerName}，打开 ${targetFile.path} 并完成定位。`
      ]);
      focusLingCppHandler(handlerName, updatedFile.path);
    };

    const handleWindowAdded = (event: Event) => {
      const nextWindow = (event as CustomEvent).detail;
      const fileName = getLingWindowSourceFileName(nextWindow.fileName, nextWindow.className);
      const filePath = getLingWindowSourceFilePath(activeSolutionProject.sourceRoot, nextWindow.fileName, nextWindow.className);

      const currentFiles = filesRef.current;
      const existingFile = currentFiles.find(f => f.path === filePath);
      const targetFile = existingFile || {
        path: filePath,
        name: fileName,
        language: 'lingcpp' as const,
        encoding: 'utf8' as const,
        eol: 'lf' as const,
        savedEncoding: 'utf8' as const,
        savedEol: 'lf' as const,
        formatModified: false,
        originalContent: generateDefaultLingCppContentForWindow(nextWindow),
        translatedContent: '',
        strings: [],
        isModified: false
      };
      const nextFiles = existingFile ? currentFiles : [...currentFiles, targetFile];

      filesRef.current = nextFiles;
      setFiles(nextFiles);
      void handleSelectFile(targetFile);
    };

    const handleWindowDeleted = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      const deletedWindow = detail.deletedWindow || detail;
      const nextWindow = detail.nextWindow;
      const fileName = getLingWindowSourceFileName(deletedWindow.fileName, deletedWindow.className);
      const filePath = getLingWindowSourceFilePath(activeSolutionProject.sourceRoot, deletedWindow.fileName, deletedWindow.className);
      const nextFiles = filesRef.current.filter(f => f.path !== filePath);
      disposeWorkbenchTextModelsForSource(textModelIdentity(activeProjectIdRef.current, filePath));

      filesRef.current = nextFiles;
      setFiles(nextFiles);
      setOpenTabs(prev => {
        const filteredTabs = prev.filter(path => path !== filePath);
        if (filteredTabs.length > 0) return filteredTabs;
        const nextSourceName = nextWindow ? getLingWindowSourceFileName(nextWindow.fileName, nextWindow.className) : '';
        const nextSourceFile = nextFiles.find(file => file.name === nextSourceName) || nextFiles[0];
        return nextSourceFile ? [nextSourceFile.path] : prev;
      });

      if (activeFileRef.current?.path === filePath) {
        const nextSourceName = nextWindow ? getLingWindowSourceFileName(nextWindow.fileName, nextWindow.className) : '';
        const nextSourceFile = nextFiles.find(file => file.name === nextSourceName) || nextFiles[0];
        if (nextSourceFile) {
          setActiveFile(nextSourceFile);
        }
      }
    };

    const handleWindowDuplicated = (event: Event) => {
      const clonedWindow = (event as CustomEvent).detail;
      const fileName = getLingWindowSourceFileName(clonedWindow.fileName, clonedWindow.className);
      const filePath = getLingWindowSourceFilePath(activeSolutionProject.sourceRoot, clonedWindow.fileName, clonedWindow.className);

      const currentFiles = filesRef.current;
      const existingFile = currentFiles.find(f => f.path === filePath);
      const targetFile = existingFile || {
          path: filePath,
          name: fileName,
          language: 'lingcpp' as const,
          encoding: 'utf8' as const,
          eol: 'lf' as const,
          savedEncoding: 'utf8' as const,
          savedEol: 'lf' as const,
          formatModified: false,
          originalContent: generateDefaultLingCppContentForWindow(clonedWindow),
          translatedContent: '',
          strings: [],
          isModified: false
      };
      const nextFiles = existingFile ? currentFiles : [...currentFiles, targetFile];

      filesRef.current = nextFiles;
      setFiles(nextFiles);
      void handleSelectFile(targetFile);
    };

    const handleDesignerSwitchWindow = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      const xmlFileName = detail.fileName;
      if (!xmlFileName) return;

      const codeFileName = getLingWindowSourceFileName(xmlFileName, detail.className);
      if (activeFileRef.current && activeFileRef.current.name === codeFileName) {
        return;
      }
      const codeFile = filesRef.current.find(f => f.name === codeFileName);
      if (codeFile) {
        handleSelectFile(codeFile, false);
      }
    };

    const handleLegacyWindowSourceFound = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      if (!detail?.windowModel || !detail?.legacyPath || !detail?.conventionalPath) return;
      void migrateLegacyWindowSourceRef.current(detail.windowModel, detail.legacyPath, detail.conventionalPath);
    };

    window.addEventListener('designer-switch-window', handleDesignerSwitchWindow);
    window.addEventListener('open-control-event-code', handleOpenControlEventCode);
    window.addEventListener('window-added', handleWindowAdded);
    window.addEventListener('window-deleted', handleWindowDeleted);
    window.addEventListener('window-duplicated', handleWindowDuplicated);
    window.addEventListener('legacy-window-source-found', handleLegacyWindowSourceFound);
    return () => {
      window.removeEventListener('designer-switch-window', handleDesignerSwitchWindow);
      window.removeEventListener('open-control-event-code', handleOpenControlEventCode);
      window.removeEventListener('window-added', handleWindowAdded);
      window.removeEventListener('window-deleted', handleWindowDeleted);
      window.removeEventListener('window-duplicated', handleWindowDuplicated);
      window.removeEventListener('legacy-window-source-found', handleLegacyWindowSourceFound);
    };
  }, [activeSolutionProject.sourceRoot, captureProjectMutationOwner, flushCurrentEditorDrafts, focusLingCppHandler, handleSelectFile, isCurrentProjectMutationOwner]);


  useEffect(() => {
    if (!hasEnteredWorkbench) return;
    let cancelled = false;
    let timedOut = false;
    const loadGeneration = projectFileLoadGenerationRef.current;
    const isCurrentLoad = (projectId: string) => !cancelled
      && activeProjectIdRef.current === projectId
      && projectFileLoadGenerationRef.current === loadGeneration;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 15_000);
    setProjectFileLoadState(createProjectFileLoadState(activeProjectId, 'loading'));
    setProjectFileLoadProblems([]);
    setEditorState(createInactiveTextEditorStatus('loading-project'));
    const loadSavedFiles = async () => {
      try {
        const projectId = activeProjectId;
        const res = await fetch(`/api/window-designer/files?projectId=${encodeURIComponent(projectId)}`, {
          signal: controller.signal
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data?.ok === false) {
          if (isCurrentLoad(projectId)) {
            pendingWorkspaceSearchRevealRef.current = null;
            const message = data?.error || '读取项目文本文件失败。';
            setProjectFileLoadState(createProjectFileLoadState(projectId, 'error', message));
            commitPanelVisible(true);
            setActiveTabInBottom('output');
            setBuildLogs(previous => [
              ...previous,
              `> [${new Date().toLocaleTimeString()}] 【文件读取错误】${message}`
            ]);
          }
          return;
        }
        if (!isCurrentLoad(projectId)) return;
        const readProblems: ProjectFileReadProblem[] = Array.isArray(data?.problems) ? data.problems : [];
        if (data?.designerProject) {
          if (data.designerProject.id !== projectId) {
            throw new Error(`项目 ${projectId} 返回了不匹配的设计器模型 ${data.designerProject.id}。`);
          }
          // 重载会重建画布状态：仍存在的窗口/选中控件必须保留，否则 AI 应用一次改动
          // 就把用户从多窗口设计器里踢回第一个窗口，看起来像「界面被重置」而不是「被更新」。
          const previousDesignerState = readWindowDesignerState(activeProjectId);
          const keepsActiveWindow = Boolean(previousDesignerState.activeWindowId)
            && data.designerProject.windows?.some((win: { id: string }) => win.id === previousDesignerState.activeWindowId);
          const keepsSelectedControl = Boolean(previousDesignerState.selectedControlId)
            && data.designerProject.windows?.some((win: { controls?: Array<{ id: string }> }) => win.controls?.some(
              (control: { id: string }) => control.id === previousDesignerState.selectedControlId
            ));
          const nextDesignerState = saveWindowDesignerState({
            project: data.designerProject,
            activeWindowId: keepsActiveWindow
              ? previousDesignerState.activeWindowId
              : data.designerProject.windows?.[0]?.id || 'main-window',
            selectedControlId: keepsSelectedControl ? previousDesignerState.selectedControlId : null
          });
          designerSavedSnapshotRef.current = JSON.stringify(nextDesignerState.project);
          designerDirtyRef.current = false;
          setDesignerDirty(false);
          setWindowDesignerState(nextDesignerState);
        } else if (!activeProjectHasWindowDesigner) {
          designerDirtyRef.current = false;
          setDesignerDirty(false);
        }
        if (hasUsableProjectFilePayload(data?.files)) {
          projectFileVersionsRef.current = data.fileVersions || {};
          const previousFiles = filesRef.current;
          let nextFiles: CppFile[] = Object.entries(data.files).map(([filePath, content]) => {
            const previousFile = previousFiles.find(file => file.path === filePath)
              || initialFiles.find(file => file.path === filePath);
            const format = readTextFileFormat(data.fileFormats?.[filePath]);
            return {
              ...previousFile,
              path: filePath,
              name: filePath.split('/').pop() || filePath,
              language: inferFileLanguage(filePath),
              encoding: format.encoding,
              eol: format.eol,
              savedEncoding: format.encoding,
              savedEol: format.eol,
              formatModified: false,
              originalContent: String(content),
              translatedContent: String(content),
              strings: previousFile?.strings || [],
              isModified: false
            };
          });
          const recoveryResponse = await fetch(`/api/window-designer/recovery?projectId=${encodeURIComponent(projectId)}`);
          const recoveryPayload = await recoveryResponse.json().catch(() => ({}));
          const recovery = recoveryPayload?.recovery;
          if (recovery?.files || recovery?.designerProject) {
            // 原生 window.confirm 会同步阻塞渲染进程，等待用户期间整个工作台（含其他对话框）无法输入；
            // 改用应用内非阻塞确认对话框。
            const shouldRecover = await requestWorkbenchConfirm({
              title: '发现未保存的编辑',
              description: `检测到 ${new Date(recovery.savedAt).toLocaleString()} 保存的未保存编辑。\n恢复只会进入编辑器内存，不会立即覆盖磁盘。`,
              confirmLabel: '恢复',
              cancelLabel: '不恢复'
            });
            // 等待用户答复期间项目可能已切换或重新载入，需重新校验后才能继续写入状态。
            if (!isCurrentLoad(projectId)) return;
            if (shouldRecover) {
              nextFiles = nextFiles.map(file => typeof recovery.files?.[file.path] === 'string'
                ? { ...file, translatedContent: recovery.files[file.path], isModified: recovery.files[file.path] !== file.originalContent }
                : file);
              if (recovery.designerProject) {
                saveWindowDesignerState({
                  project: recovery.designerProject,
                  activeWindowId: recovery.designerProject.windows?.[0]?.id || 'main-window',
                  selectedControlId: recovery.designerProject.windows?.[0]?.controls?.[0]?.id || null
                });
              }
            } else {
              void fetch(`/api/window-designer/recovery?projectId=${encodeURIComponent(projectId)}`, { method: 'DELETE' });
            }
          } else if (recovery) {
            void fetch(`/api/window-designer/recovery?projectId=${encodeURIComponent(projectId)}`, { method: 'DELETE' });
          }
          const previousPaths = new Set(previousFiles.map(file => file.path));
          const nextPaths = new Set(nextFiles.map(file => file.path));
          const firstAuthoritativeHydration = !hydratedProjectIdsRef.current.has(projectId);
          workbenchTextModelService.list()
            .filter(record => {
              if (record.identity.workspaceId !== textModelWorkspaceId || record.identity.projectId !== projectId) return false;
              if (firstAuthoritativeHydration) {
                return previousPaths.has(record.identity.filePath) || nextPaths.has(record.identity.filePath);
              }
              return previousPaths.has(record.identity.filePath) && !nextPaths.has(record.identity.filePath);
            })
            .forEach(record => disposeWorkbenchTextModelsForSource(record.identity));
          hydratedProjectIdsRef.current.add(projectId);
          nextFiles.forEach(file => {
            workbenchTextModelService.ensure(textModelIdentity(projectId, file.path));
          });
          loadedProjectIdRef.current = projectId;
          setLoadedProjectId(projectId);
          setProjectFileLoadState(createProjectFileLoadState(projectId, 'ready'));
          setProjectFileLoadProblems(readProblems);
          if (readProblems.length > 0) {
            setBuildLogs(previous => [
              ...previous,
              ...readProblems.map(problem => `> [${new Date().toLocaleTimeString()}] 【文件读取错误】${problem.message}`),
              `> [${new Date().toLocaleTimeString()}] 【文件读取提示】已跳过 ${readProblems.length} 个无法读取的文件，其余项目文件照常载入；可在编辑器上方提示条中把 GBK 文件转存为 UTF-8 后重试。`
            ]);
          }
          filesRef.current = nextFiles;
          setFiles(nextFiles);
          try {
            setEditorGroupLayout(restoreEditorGroupLayout(
              JSON.parse(window.localStorage.getItem('lingbuilder.editorGroups.v1') || 'null'),
              nextFiles.map(file => file.path),
              nextFiles[0]?.path
            ));
          } catch {
            setEditorGroupLayout(restoreEditorGroupLayout(null, nextFiles.map(file => file.path), nextFiles[0]?.path));
          }

          const pendingReveal = pendingWorkspaceSearchRevealRef.current;
          const pendingRevealFile = pendingReveal
            ? nextFiles.find(file => file.path === pendingReveal.filePath)
            : undefined;
          const previousActivePath = activeFileRef.current?.path;
          const nextActive = pendingRevealFile
            || nextFiles.find(file => file.path === previousActivePath)
            || nextFiles.find(file => file.language === 'lingcpp')
            || nextFiles[0];
          if (nextActive) {
            activeFileRef.current = nextActive;
            setActiveFile(nextActive);
            const nextTabs = openTabsRef.current.filter(tabPath => nextFiles.some(file => file.path === tabPath));
            if (!nextTabs.includes(nextActive.path)) nextTabs.push(nextActive.path);
            openTabsRef.current = nextTabs;
            setOpenTabs(nextTabs);
          }
          if (pendingReveal && pendingRevealFile) {
            pendingWorkspaceSearchRevealRef.current = null;
            const detail = createWorkspaceSearchRevealDetail(pendingReveal);
            [60, 180].forEach(delay => {
              window.setTimeout(() => {
                window.dispatchEvent(new CustomEvent('lingcpp-reveal-line', { detail }));
              }, delay);
            });
          } else if (pendingReveal) {
            pendingWorkspaceSearchRevealRef.current = null;
            commitPanelVisible(true);
            setActiveTabInBottom('output');
            setBuildLogs(previous => [
              ...previous,
              `> [${new Date().toLocaleTimeString()}] 【搜索结果跳转错误】项目 ${projectId} 中未找到 ${pendingReveal.filePath}。`
            ]);
          }
          void refreshSourceControlStatus();
        } else {
          const message = readProblems.length > 0
            ? `项目文件全部无法读取（共 ${readProblems.length} 个，见下方明细）。`
            : '项目文件服务没有返回有效的文件列表。';
          setProjectFileLoadState(createProjectFileLoadState(projectId, 'error', message));
          const missingPath = pendingWorkspaceSearchRevealRef.current?.filePath;
          pendingWorkspaceSearchRevealRef.current = null;
          commitPanelVisible(true);
          setActiveTabInBottom('output');
          setBuildLogs(previous => [
            ...previous,
            `> [${new Date().toLocaleTimeString()}] 【文件读取错误】${message}`,
            ...readProblems.map(problem => `> [${new Date().toLocaleTimeString()}] 【文件读取错误】${problem.message}`),
            ...(readProblems.length > 0 ? [`> [${new Date().toLocaleTimeString()}] 【文件读取提示】这些文件可能被外部工具按 GBK/ANSI 编码保存，请转为 UTF-8 后重试载入。`] : []),
            ...(missingPath ? [`> [${new Date().toLocaleTimeString()}] 【搜索结果跳转错误】无法打开 ${missingPath}。`] : [])
          ]);
        }
      } catch (e) {
        const expectedCleanupAbort = cancelled
          && (controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError'));
        if (expectedCleanupAbort) return;
        console.error('Failed to load files from disk:', e);
        if (isCurrentLoad(activeProjectId)) {
          const message = timedOut
            ? '读取项目文件超时，请检查本地服务后重试。'
            : e instanceof Error ? e.message : '无法连接本地文件服务。';
          pendingWorkspaceSearchRevealRef.current = null;
          setProjectFileLoadState(createProjectFileLoadState(activeProjectId, 'error', message));
          commitPanelVisible(true);
          setActiveTabInBottom('output');
          setBuildLogs(previous => [
            ...previous,
            `> [${new Date().toLocaleTimeString()}] 【文件读取错误】${message}`
          ]);
        }
      } finally {
        window.clearTimeout(timeout);
      }
    };
    void loadSavedFiles();
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timeout);
      // 项目切换/重新载入时，若用户尚未答复恢复确认，按取消结算，避免悬挂对话框与悬挂 Promise。
      cancelWorkbenchDialog();
      cancelCloudAccountLoginDialog();
    };
  }, [activeProjectHasWindowDesigner, activeProjectId, hasEnteredWorkbench, projectFileReloadToken]);

  useEffect(() => {
    if (!projectFilesReady || loadedProjectId !== activeProjectId) return;
    const events = new EventSource(`/api/window-designer/files/watch?projectId=${encodeURIComponent(activeProjectId)}`);
    const pendingFileChangePaths = new Set<string>();
    let processingFileChanges = false;
    let disposed = false;
    let retryTimer: number | undefined;
    let retryDelay = 250;

    const updateTrackedFileVersion = (filePath: string, version?: string) => {
      const nextVersions = { ...projectFileVersionsRef.current };
      if (version) nextVersions[filePath] = version;
      else delete nextVersions[filePath];
      projectFileVersionsRef.current = nextVersions;
    };

    const isOwnSaveEcho = (
      filePath: string,
      content: string,
      kind: 'source' | 'designer'
    ): boolean => isWorkspaceSaveEcho(inFlightSaveSnapshotsRef.current.values(), {
        projectId: activeProjectId,
        filePath,
        content,
        kind
      });

    const applyExternalSourceFile = async (
      changedPath: string,
      payload: any,
      nextVersion?: string
    ) => {
      const diskContent = payload.files?.[changedPath];
      if (typeof diskContent === 'string' && isOwnSaveEcho(changedPath, diskContent, 'source')) {
        if (nextVersion) updateTrackedFileVersion(changedPath, nextVersion);
        return;
      }
      const localFile = filesRef.current.find(file => file.path === changedPath);
      const deletedExternally = typeof diskContent !== 'string';
      if (localFile && isEditorFileDirty(localFile)) {
        const reload = await requestWorkbenchConfirm({
          title: deletedExternally ? '文件已被外部删除' : '文件已被外部修改',
          description: deletedExternally
            ? `文件“${changedPath}”已被外部删除。\n\n“确定”从工作台移除；“取消”保留本地编辑并在保存时执行冲突保护。`
            : `文件“${changedPath}”已被外部修改。\n\n“确定”重新载入磁盘版本；“取消”保留本地编辑。`,
          confirmLabel: '确定',
          cancelLabel: '取消'
        });
        if (!reload) return;
      }

      if (deletedExternally) {
        if (!localFile) {
          updateTrackedFileVersion(changedPath);
          return;
        }
        disposeWorkbenchTextModelsForSource(textModelIdentity(activeProjectId, changedPath));
        const nextState = applyProjectFileDelete({
          files: filesRef.current,
          openTabs: openTabsRef.current,
          activeFilePath: activeFileRef.current?.path || null
        }, changedPath);
        filesRef.current = nextState.files;
        openTabsRef.current = nextState.openTabs;
        setFiles(nextState.files);
        setOpenTabs(nextState.openTabs);
        const nextActiveFile = nextState.activeFilePath
          ? nextState.files.find(file => file.path === nextState.activeFilePath)
          : undefined;
        if (nextActiveFile) {
          activeFileRef.current = nextActiveFile;
          setActiveFile(nextActiveFile);
        }
        updateTrackedFileVersion(changedPath);
        if (!nextState.files.some(isEditorFileDirty) && !designerDirtyRef.current) {
          void fetch(`/api/window-designer/recovery?projectId=${encodeURIComponent(activeProjectId)}`, {
            method: 'DELETE'
          });
        }
        return;
      }

      const format = readTextFileFormat(payload.fileFormats?.[changedPath]);
      const previousFile = localFile || initialFiles.find(file => file.path === changedPath);
      const reloadedFile: CppFile = {
        ...previousFile,
        path: changedPath,
        name: changedPath.split('/').pop() || changedPath,
        language: inferFileLanguage(changedPath),
        encoding: format.encoding,
        eol: format.eol,
        savedEncoding: format.encoding,
        savedEol: format.eol,
        formatModified: false,
        originalContent: diskContent,
        translatedContent: diskContent,
        strings: previousFile?.strings || [],
        isModified: false
      };
      const nextFiles = localFile
        ? filesRef.current.map(file => file.path === changedPath ? reloadedFile : file)
        : [...filesRef.current, reloadedFile];
      filesRef.current = nextFiles;
      setFiles(nextFiles);
      workbenchTextModelService.ensure(textModelIdentity(activeProjectId, changedPath));
      if (activeFileRef.current?.path === changedPath) {
        activeFileRef.current = reloadedFile;
        setActiveFile(reloadedFile);
      }
      updateTrackedFileVersion(changedPath, nextVersion);
      if (!nextFiles.some(isEditorFileDirty) && !designerDirtyRef.current) {
        void fetch(`/api/window-designer/recovery?projectId=${encodeURIComponent(activeProjectId)}`, {
          method: 'DELETE'
        });
      }
    };

    const scheduleRetry = () => {
      if (disposed || retryTimer !== undefined) return;
      retryTimer = window.setTimeout(() => {
        retryTimer = undefined;
        void drainFileChanges();
      }, retryDelay);
      retryDelay = Math.min(2_000, retryDelay * 2);
    };

    const drainFileChanges = async (): Promise<void> => {
      if (disposed || processingFileChanges) return;
      processingFileChanges = true;
      try {
        while (!disposed && pendingFileChangePaths.size > 0) {
          const changedPaths = Array.from(pendingFileChangePaths);
          pendingFileChangePaths.clear();
          let response: Response;
          let payload: any;
          try {
            response = await fetch(`/api/window-designer/files?projectId=${encodeURIComponent(activeProjectId)}`);
            payload = await response.json().catch(() => ({}));
            if (!response.ok || payload?.ok === false) {
              throw new Error(payload?.error || '外部文件变更后无法重新读取项目快照。');
            }
            retryDelay = 250;
          } catch {
            changedPaths.forEach(filePath => pendingFileChangePaths.add(filePath));
            scheduleRetry();
            return;
          }

          for (const changedPath of changedPaths) {
            if (disposed) return;
            const nextVersion = payload.fileVersions?.[changedPath] as string | undefined;
            const designerPath = activeProjectHasWindowDesigner
              ? activeSolutionProject.designerPath.replace(/\\/g, '/')
              : undefined;
            if (designerPath && changedPath === designerPath) {
              if (!nextVersion
                || nextVersion === projectFileVersionsRef.current[changedPath]
                || !payload.designerProject) continue;
              const diskDesignerSnapshot = JSON.stringify(payload.designerProject);
              if (isOwnSaveEcho(changedPath, diskDesignerSnapshot, 'designer')) {
                updateTrackedFileVersion(changedPath, nextVersion);
                continue;
              }
              // AI Bridge 写盘（印章命中）不再弹确认框：这次修改本就是用户授权 AI 应用的提案
              // （issue #IKLE7E「不能 MCP 自己确定么」）。本地若有未保存布局，先存恢复快照再让磁盘版本生效；
              // 印章未命中（真正的外部修改）时维持原确认流程，冲突保护不放松。
              const bridgeOriginAt = typeof payload.bridgeOrigins?.[changedPath] === 'number'
                ? payload.bridgeOrigins[changedPath] as number
                : undefined;
              if (designerDirtyRef.current && bridgeOriginAt === undefined) {
                const reload = await requestWorkbenchConfirm({
                  title: '设计器文件已被外部修改',
                  description: `窗口设计器文件“${changedPath}”已被外部修改。\n\n“确定”重新载入磁盘布局；“取消”保留本地布局并在保存时执行版本冲突保护。`,
                  confirmLabel: '重新载入',
                  cancelLabel: '保留本地'
                });
                if (!reload) continue;
              }
              if (designerDirtyRef.current && bridgeOriginAt !== undefined) {
                appendEditorTransactionLog(
                  `【AI 更新设计器】本地有未保存布局，已先存入恢复快照，再载入 AI Bridge 写入的磁盘版本（${new Date(bridgeOriginAt).toLocaleTimeString()}）。`
                );
                void fetch('/api/window-designer/recovery', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    projectId: activeProjectId,
                    files: Object.fromEntries(filesRef.current.map(file => [file.path, getCurrentFileContent(file)])),
                    fileFormats: Object.fromEntries(filesRef.current.map(file => [file.path, getTextFileFormat(file)])),
                    baseVersions: projectFileVersionsRef.current,
                    openTabs: openTabsRef.current,
                    activeFilePath: activeFileRef.current?.path,
                    designerProject: readWindowDesignerState(activeProjectId).project
                  })
                });
              }
              const currentState = readWindowDesignerState(activeProjectId);
              const preferredWindowId = payload.designerProject.windows?.some((win: { id: string }) => win.id === currentState.activeWindowId)
                ? currentState.activeWindowId
                : payload.designerProject.windows?.[0]?.id || 'main-window';
              // 干净基线必须取「规范化之后」的项目，与项目加载路径（saveWindowDesignerState 返回值）同口径：
              // 若直接存磁盘原始 JSON，规范化（迁移/补默认值/键序重建）后的画布会立刻假变脏，
              // AI 下一次写入就弹「已被外部修改」确认框——报告人「一直卡在这」的根因。
              const reloadedDesignerState = normalizeWindowDesignerState({
                project: payload.designerProject,
                activeWindowId: preferredWindowId,
                selectedControlId: null
              });
              designerSavedSnapshotRef.current = JSON.stringify(reloadedDesignerState.project);
              designerDirtyRef.current = false;
              setDesignerDirty(false);
              updateTrackedFileVersion(changedPath, nextVersion);
              saveWindowDesignerState(reloadedDesignerState);
              continue;
            }

            const diskContent = payload.files?.[changedPath];
            const localFile = filesRef.current.find(file => file.path === changedPath);
            const unchanged = typeof diskContent === 'string'
              ? !nextVersion || nextVersion === projectFileVersionsRef.current[changedPath]
              : !localFile && projectFileVersionsRef.current[changedPath] === undefined;
            if (unchanged) continue;
            await applyExternalSourceFile(changedPath, payload, nextVersion);
          }
        }
      } finally {
        processingFileChanges = false;
        if (!disposed && pendingFileChangePaths.size > 0 && retryTimer === undefined) {
          void drainFileChanges();
        }
      }
    };

    const handleFileChange = (event: MessageEvent<string>) => {
      try {
        const changedPath = JSON.parse(event.data)?.path as string | undefined;
        if (!changedPath) return;
        pendingFileChangePaths.add(changedPath);
        void drainFileChanges();
      } catch {
        // Ignore malformed watcher messages; a later valid event still refreshes the authoritative snapshot.
      }
    };

    events.addEventListener('file-change', handleFileChange as EventListener);
    return () => {
      disposed = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      events.close();
    };
  }, [activeProjectHasWindowDesigner, activeProjectId, activeSolutionProject.designerPath, loadedProjectId, projectFilesReady]);

  useEffect(() => {
    let intervalId: any;
    let polling = false;
    let disposed = false;
    const loadGeneration = projectFileLoadGenerationRef.current;
    // 轮询游标（size + mtime）：日志无变化时服务端 stat 短路，不再整体重发 run.log——
    // 大日志每秒重发的解析垃圾曾把渲染进程推到 V8 堆上限崩溃（2026-10-15 客户案例）。
    let logCursorProjectId: string | null = null;
    let lastLogSize = -1;
    let lastLogMtime = 0;
    const pollLogs = async () => {
      if (disposed || polling || !projectFilesReady || loadedProjectId !== activeProjectId) return;
      if (nativeDebugSession && !['terminated', 'error'].includes(nativeDebugSession.state)) return;
      polling = true;
      try {
        const projectId = activeProjectId;
        if (logCursorProjectId !== projectId) {
          logCursorProjectId = projectId;
          lastLogSize = -1;
          lastLogMtime = 0;
        }
        const cursorQuery = lastLogSize >= 0
          ? `&lastSize=${lastLogSize}&lastMtime=${lastLogMtime}`
          : '';
        const res = await fetch(`/api/window-designer/debug-logs?projectId=${projectId}${cursorQuery}`);
        if (!res.ok) return;
        const data = await res.json();
        if (activeProjectIdRef.current !== projectId
          || projectFileLoadGenerationRef.current !== loadGeneration) return;
        if (data?.unchanged) return;
        if (data && Array.isArray(data.logs)) {
          lastLogSize = Number(data.size) || 0;
          lastLogMtime = Number(data.mtimeMs) || 0;
          const formatted = (data.logs as string[])
            .map(line => line.trim())
            .filter(Boolean)
            .slice(-MAX_DEBUG_LOG_LINES);
          setDebugLogs(previous => (
            previous.length === formatted.length
            && previous.every((line, index) => line === formatted[index])
              ? previous
              : formatted
          ));
        }
      } catch (e) {
        // Polling errors can be ignored
      } finally {
        polling = false;
      }
    };
    void pollLogs();
    intervalId = setInterval(pollLogs, 1000);
    return () => {
      disposed = true;
      clearInterval(intervalId);
    };
  }, [activeProjectId, loadedProjectId, nativeDebugSession?.state, projectFileReloadToken, projectFilesReady]);

  // 渲染层诊断心跳：每分钟把「停在哪、什么模式、JS 堆多大、DOM 多少节点」报到主进程诊断日志。
  // 渲染进程一旦崩溃，主进程崩溃日志会附上这条最后状态——远程用户的崩溃日志从此能直接指认问题页面
  // （2026-10-15 客户渲染进程膨胀崩溃无法定位页面的教训）。
  const rendererStatusSnapshotRef = useRef({
    showWelcomePage,
    editorExperienceMode,
    showBottomPanel,
    activeTabInBottom,
    fileCount: files.length,
  });
  rendererStatusSnapshotRef.current = {
    showWelcomePage,
    editorExperienceMode,
    showBottomPanel,
    activeTabInBottom,
    fileCount: files.length,
  };
  useEffect(() => {
    if (!window.lingBuilder?.logs?.report) return;
    let disposed = false;
    const reportRendererStatus = () => {
      if (disposed) return;
      try {
        const snapshot = rendererStatusSnapshotRef.current;
        const memory = (performance as any).memory;
        const heapMb = memory?.usedJSHeapSize ? Math.round(memory.usedJSHeapSize / 1048576) : 0;
        const domNodes = document.getElementsByTagName('*').length;
        const activePath = activeFileRef.current?.path || '';
        const view = snapshot.showWelcomePage
          ? '欢迎页'
          : activePath
            ? `编辑器（${activePath}）`
            : '工作台（无活动文件）';
        const mode = snapshot.editorExperienceMode === 'beginner' ? '新手' : snapshot.editorExperienceMode === 'native' ? '原生' : '专业';
        const panel = snapshot.showBottomPanel ? `底部面板=${snapshot.activeTabInBottom}` : '底部面板=收起';
        window.lingBuilder.logs.report({
          level: 'info',
          category: 'renderer-status',
          message: `视图=${view}；模式=${mode}；${panel}；文件数=${snapshot.fileCount}；JS堆=${heapMb}MB；DOM节点=${domNodes}`
        });
      } catch {
        // 状态采集失败静默跳过，不影响正常使用。
      }
    };
    reportRendererStatus();
    const statusTimer = setInterval(reportRendererStatus, 60_000);
    return () => {
      disposed = true;
      clearInterval(statusTimer);
    };
  }, []);

  useEffect(() => {
    const toggle = (event: Event) => {
      const detail = (event as CustomEvent<{ filePath: string; line: number; conditionRequested?: boolean }>).detail;
      if (!detail?.filePath || !Number.isInteger(detail.line)) return;
      const existing = debugBreakpoints.find(item => item.filePath === detail.filePath && item.line === detail.line);
      if (detail.conditionRequested) {
        void (async () => {
          const condition = await requestWorkbenchPrompt({
            title: '条件断点',
            description: '输入条件断点表达式；留空则取消该断点：',
            inputLabel: '条件表达式',
            inputValue: existing?.condition || ''
          });
          if (condition === null) return;
          setDebugBreakpoints(current => {
            const currentExisting = current.find(item => item.filePath === detail.filePath && item.line === detail.line);
            const without = current.filter(item => item !== currentExisting);
            return condition.trim() ? [...without, { filePath: detail.filePath, line: detail.line, condition: condition.trim() }] : without;
          });
        })();
        return;
      }
      setDebugBreakpoints(current => {
        const currentExisting = current.find(item => item.filePath === detail.filePath && item.line === detail.line);
        return currentExisting ? current.filter(item => item !== currentExisting) : [...current, { filePath: detail.filePath, line: detail.line }];
      });
    };
    window.addEventListener('lingbuilder-debug-breakpoint-toggle', toggle);
    return () => window.removeEventListener('lingbuilder-debug-breakpoint-toggle', toggle);
  }, [debugBreakpoints]);

  useEffect(() => {
    const publish = () => window.dispatchEvent(new CustomEvent('lingbuilder-debug-breakpoints-changed', { detail: { breakpoints: debugBreakpoints } }));
    publish(); window.addEventListener('lingbuilder-debug-breakpoints-request', publish);
    return () => window.removeEventListener('lingbuilder-debug-breakpoints-request', publish);
  }, [debugBreakpoints]);

  useEffect(() => {
    if (!nativeDebugSession || ['terminated', 'error'].includes(nativeDebugSession.state)) return;
    const events = new EventSource('/api/debug/events');
    events.addEventListener('debug', raw => {
      const session = JSON.parse((raw as MessageEvent).data); setNativeDebugSession(session);
      if (Array.isArray(session.logs)) setDebugLogs(session.logs.filter(Boolean));
      if (session.state === 'stopped') { commitPanelVisible(true); setActiveTabInBottom('debug_locals'); }
    });
    return () => events.close();
  }, [nativeDebugSession?.state]);

  const handleClearLogs = useCallback((tab: string) => {
    if (tab === 'problems') {
      setProblems([]);
      setCompilerProblems([]);
      setQualityProblems([]);
    } else if (tab === 'output') {
      setBuildLogs([]);
    } else if (tab === 'debug_logs') {
      setDebugLogs([]);
      const projectId = activeProjectId;
      fetch(`/api/window-designer/debug-logs?projectId=${projectId}&clear=true`).catch(() => {});
    }
  }, [activeProjectId]);

  // Update status (translated, skipped, pending)
  const handleSetStatus = (
    id: string,
    status: 'translated' | 'skipped' | 'pending',
    owner: ProjectMutationOwner = captureProjectMutationOwner()
  ) => {
    if (!isCurrentProjectMutationOwner(owner)) return;
    const updatedStrings = activeFile.strings.map(s => {
      if (s.id === id) {
        return {
          ...s,
          status,
          translated: status === 'skipped' ? '' : s.translated
        };
      }
      return s;
    });
    triggerReconstruction(activeFile, updatedStrings, owner);
  };


  const saveWorkspaceCore = async (
    reason = '保存',
    ownedByBuild = false
  ): Promise<boolean> => {
    const requestOwner = captureProjectMutationOwner();
    let saveEchoSnapshotId: number | undefined;
    if (!isCurrentProjectMutationOwner(requestOwner)) {
      appendEditorTransactionLog(`【${reason}】项目文件仍在载入，已取消本次保存。`);
      return false;
    }
    if (!ownedByBuild) {
      if (editorOperationRef.current) {
        appendEditorTransactionLog(`【${reason}】已有${getEditorOperationLabel(editorOperationRef.current)}任务正在进行，本次请求未重复执行。`);
        return false;
      }
      editorOperationRef.current = 'save';
    }

    setIsSaving(true);
    try {
      const flushState = await flushCurrentEditorDrafts();
      if (!flushState.ok) {
        appendEditorTransactionLog(`【${reason}错误】${flushState.diagnostics[0] || '新手代码提交失败，磁盘文件未改动。'}`);
        return false;
      }
      requireCurrentProjectMutationOwner(requestOwner);

      // 「构建前保存」只发送服务端门禁一定会收下的文件：打开文件夹模式下编辑器文件
      // 列表是整棵工作区树，模块内部文档（.lingbuilder/modules/**，含升级自愈暂存目录）、
      // 工作区配置、README、二进制产物等都会混进来；任何一个不可保存文件都会被服务端
      // 整单拒绝并取消 F5（真机 2026-10-03 两次实测）。过滤口径与服务端同源：
      // projectFileState.isProjectSaveableFilePath（作用域 + 扩展名白名单 + 越界 + 模块内部）。
      const saveFileSplit = filterProjectSaveableFiles(flushState.files, {
        sourceRoot: activeSolutionProject.sourceRoot,
        configRoot: activeSolutionProject.configRoot,
        isDefault: activeSolutionProject.isDefault === true
      }, [activeSolutionProject.designerPath]);
      if (saveFileSplit.dropped > 0) {
        const droppedExamples = saveFileSplit.droppedPaths.slice(0, 3).map(path => path.replace(/\\/g, '/')).join('、');
        appendEditorTransactionLog(`【${reason}】已跳过 ${saveFileSplit.dropped} 个非项目文件（模块内部/作用域外/类型不符），例如：${droppedExamples}${saveFileSplit.dropped > 3 ? ' 等' : ''}。`);
      }

      const designerProject = activeProjectHasWindowDesigner ? getCurrentWindowDesignerProject(activeProjectId) : undefined;
      const savedDesignerSnapshot = designerProject ? JSON.stringify(designerProject) : '';
      const projectId = requestOwner.projectId || designerProject?.id || 'lingbuilder-ui-project';
      const savedStateByPath = new Map<string, { content: string; format: TextFileFormat }>();
      const projectFiles: Record<string, string> = {};
      const projectFileFormats: Record<string, TextFileFormat> = {};
      saveFileSplit.kept.forEach(file => {
        const content = getCurrentFileContent(file);
        const format = getTextFileFormat(file);
        projectFiles[file.path] = content;
        projectFileFormats[file.path] = format;
        savedStateByPath.set(file.path, { content, format });
      });
      // 设计器窗口源码串写保护：与 describeWindowSourceClobber 同口径——仅当文件本身是
      // 某窗口的绑定源码、内容却声明了「另一个设计器窗口」的类且未声明自己的类时才算串写
      // （lingbuilder-ui-project 实测：MainWindow.lcpp 被写入 BrowserWindow 整文件内容，
      // 构建前保存静默落盘，F5 报类名重复）。文件不是任何窗口的绑定源码时不拦：
      // 早于 src/<窗口类名>.lcpp 约定的旧命名主源码内容合法，曾在此被误判串写而无法保存
      // （DLL命令声明演示 实测），迁移入口见 legacyWindowSource / migrateLegacyWindowSource。
      if (designerProject) {
        for (const [filePath, content] of Object.entries(projectFiles)) {
          if (!filePath.toLocaleLowerCase().endsWith('.lcpp')) continue;
          const clobber = describeWindowSourceClobber(designerProject, activeSolutionProject.sourceRoot, filePath, content);
          if (clobber) {
            appendEditorTransactionLog(
              `【${reason}】检测到窗口源码串写：${clobber}；已阻止写入磁盘。`
              + '请关闭并重新打开该项目（或重启 IDE）让编辑器缓冲回到磁盘内容；该串写源头若再次出现，请把此提示发给开发者。'
            );
            return false;
          }
        }
      }
      saveEchoSnapshotId = ++inFlightSaveSequenceRef.current;
      inFlightSaveSnapshotsRef.current.set(saveEchoSnapshotId, {
        projectId,
        files: { ...projectFiles },
        designerPath: activeSolutionProject.designerPath.replace(/\\/g, '/'),
        designerSnapshot: savedDesignerSnapshot
      });

      const response = await fetch('/api/window-designer/files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          files: projectFiles,
          fileFormats: projectFileFormats,
          baseVersions: projectFileVersionsRef.current,
          ...(designerProject ? { project: designerProject } : {})
        }),
        // 本地服务正常毫秒级返回；显式超时避免服务僵死时保存请求无限悬挂。
        signal: AbortSignal.timeout(WORKBENCH_SAVE_TIMEOUT_MS)
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 409 && payload?.code === 'PROJECT_FILE_CONFLICT') {
        const conflictingPaths = Object.keys(payload.files || {}).filter(filePath => {
          const local = flushState.files.find(file => file.path === filePath);
          return local && getCurrentFileContent(local) !== payload.files[filePath];
        });
        if (payload.designerProject && designerProject && !areDesignerProjectsEquivalent(designerProject, payload.designerProject)) {
          conflictingPaths.push(payload.designerPath || activeSolutionProject.designerPath);
        }
        const reloadDisk = await requestWorkbenchConfirm({
          title: '检测到外部修改',
          description: `${conflictingPaths.join('、') || '项目文件'}\n\n选择“确定”重新载入磁盘版本；选择“取消”保留本地编辑并继续保留冲突保护。`,
          confirmLabel: '重新载入',
          cancelLabel: '保留本地'
        });
        if (reloadDisk) {
          projectFileVersionsRef.current = { ...projectFileVersionsRef.current, ...payload.fileVersions };
          void fetch(`/api/window-designer/recovery?projectId=${encodeURIComponent(projectId)}`, { method: 'DELETE' });
          setProjectFileReloadToken(token => token + 1);
        }
        appendEditorTransactionLog(reloadDisk
          ? `【${reason}】已取消覆盖并重新载入磁盘版本。`
          : `【${reason}】已保留本地编辑；未在本次请求中覆盖磁盘。`);
        return false;
      }
      if (!response.ok || payload?.ok === false) {
        throw new Error(payload?.error || `保存服务请求失败（HTTP ${response.status}）。请检查开发服务是否正在运行。`);
      }
      requireCurrentProjectMutationOwner(requestOwner);
      // 合并而非整体替换：保存响应只携带当前项目文件的版本，整体替换会把
      // 其它项目的基线清空，令这些项目在下一次保存时失去 409 外部修改冲突保护。
      projectFileVersionsRef.current = { ...projectFileVersionsRef.current, ...payload.fileVersions };
      if (designerProject) {
        designerSavedSnapshotRef.current = savedDesignerSnapshot;
         const currentDesignerSnapshot = JSON.stringify(readWindowDesignerState(activeProjectId).project);
        const nextDesignerDirty = currentDesignerSnapshot !== savedDesignerSnapshot;
        designerDirtyRef.current = nextDesignerDirty;
        setDesignerDirty(nextDesignerDirty);
      } else {
        designerDirtyRef.current = false;
        setDesignerDirty(false);
      }
      void fetch(`/api/window-designer/recovery?projectId=${encodeURIComponent(projectId)}`, { method: 'DELETE' });

      // Preserve edits made while the request was in flight. Only content that
      // still matches the saved snapshot becomes clean; newer content stays dirty.
      const nextFiles = filesRef.current.map(file => {
        const savedState = savedStateByPath.get(file.path);
        if (!savedState) return file;
        const persistedFormat = readTextFileFormat(payload.fileFormats?.[file.path] || savedState.format);
        const currentContent = getCurrentFileContent(file);
        const currentFormat = getTextFileFormat(file);
        const contentModified = currentContent !== savedState.content;
        const formatModified = !isSameTextFileFormat(currentFormat, persistedFormat);
        if (!contentModified && !formatModified) {
          return {
            ...file,
            encoding: persistedFormat.encoding,
            eol: persistedFormat.eol,
            savedEncoding: persistedFormat.encoding,
            savedEol: persistedFormat.eol,
            formatModified: false,
            originalContent: savedState.content,
            translatedContent: savedState.content,
            isModified: false
          };
        }
        return {
          ...file,
          savedEncoding: persistedFormat.encoding,
          savedEol: persistedFormat.eol,
          formatModified,
          originalContent: savedState.content,
          isModified: contentModified
        };
      });

      filesRef.current = nextFiles;
      setFiles(nextFiles);
      const currentActivePath = activeFileRef.current?.path;
      const nextActiveFile = currentActivePath
        ? nextFiles.find(file => file.path === currentActivePath)
        : undefined;
      if (nextActiveFile) {
        activeFileRef.current = nextActiveFile;
        setActiveFile(nextActiveFile);
      }

      void refreshSourceControlStatus();
      appendEditorTransactionLog(`【${reason}】当前中文代码及 UI 界面结构已写入项目磁盘。`, { keepBottomPanelClosed: true });
      return true;
    } catch (error) {
      const message = isAbortLikeTimeoutError(error)
        ? '本地服务长时间未响应，保存请求已中止。请检查 LingBuilder Local Service 进程。'
        : error instanceof Error ? error.message : '未知错误';
      appendEditorTransactionLog(`【${reason}错误】${message}`);
      return false;
    } finally {
      if (saveEchoSnapshotId !== undefined) {
        inFlightSaveSnapshotsRef.current.delete(saveEchoSnapshotId);
      }
      setIsSaving(false);
      if (!ownedByBuild && editorOperationRef.current === 'save') {
        editorOperationRef.current = null;
      }
    }
  };
  saveWorkspaceCoreRef.current = saveWorkspaceCore;

  const handleSaveWorkspace = (reason = '保存') => saveWorkspaceCore(reason, false);

  useEffect(() => {
    if (autoSaveMode !== 'afterDelay'
      || !projectFilesReady
      || isSaving
      || (!files.some(isEditorFileDirty) && !designerDirty)) return;
    const timer = window.setTimeout(() => {
      void saveWorkspaceCoreRef.current('自动保存', false);
    }, autoSaveDelay);
    return () => window.clearTimeout(timer);
  }, [autoSaveDelay, autoSaveMode, designerDirty, files, isSaving, projectFilesReady]);

  const commitWorkspaceSearchEditorFiles = (
    diskFiles: Record<string, string>,
    changedPaths: readonly string[],
    fileFormats?: Record<string, TextFileFormat>
  ) => {
    const nextFiles = refreshWorkspaceSearchEditorFiles(filesRef.current, {
      files: diskFiles,
      fileFormats
    }, changedPaths);
    filesRef.current = nextFiles;
    setFiles(nextFiles);
    const activePath = activeFileRef.current?.path;
    const nextActive = activePath ? nextFiles.find(file => file.path === activePath) : undefined;
    if (nextActive) {
      activeFileRef.current = nextActive;
      setActiveFile(nextActive);
    }
    void refreshSourceControlStatus();
  };

  const handleWorkspaceSearchQuery = async (
    request: WorkspaceSearchQueryRequest
  ): Promise<WorkspaceSearchQueryResponse> => {
    if (!projectFilesReadyRef.current) throw new Error('项目文件尚未载入完成，不能搜索工作区。');
    const requestOwner = captureProjectMutationOwner();
    requireCurrentProjectMutationOwner(requestOwner);
    const result = await queryWorkspace(request);
    requireCurrentProjectMutationOwner(requestOwner);
    return result;
  };

  const handleWorkspaceReplacePreview = async (
    request: WorkspaceReplacePreviewRequest
  ): Promise<WorkspaceReplacePreviewResponse> => {
    if (!projectFilesReadyRef.current) throw new Error('项目文件尚未载入完成，不能创建替换预览。');
    const requestOwner = captureProjectMutationOwner();
    requireCurrentProjectMutationOwner(requestOwner);
    const result = await previewWorkspaceReplace(request);
    requireCurrentProjectMutationOwner(requestOwner);
    workspaceReplacePreviewRef.current.clear();
    workspaceReplacePreviewRef.current.set(result.previewId, {
      preview: result,
      owner: requestOwner
    });
    return result;
  };

  const handleWorkspaceReplaceApply = async (
    request: WorkspaceReplaceApplyRequest
  ): Promise<WorkspaceReplaceApplyResponse> => {
    if (!projectFilesReadyRef.current) throw new Error('项目文件尚未载入完成，不能应用工作区替换。');
    const requestOwner = captureProjectMutationOwner();
    requireCurrentProjectMutationOwner(requestOwner);
    const previewEntry = workspaceReplacePreviewRef.current.get(request.previewId);
    if (!previewEntry || !isCurrentProjectMutationOwner(previewEntry.owner)) {
      throw new Error('替换预览所属项目已变化，请重新搜索并生成预览。');
    }
    const result = await applyWorkspaceReplace(request);
    requireCurrentProjectMutationOwner(requestOwner);
    const preview = previewEntry.preview;
    commitWorkspaceSearchEditorFiles(
      Object.fromEntries(preview.files.map(file => [file.filePath, file.after])),
      result.updatedFiles
    );
    workspaceReplacePreviewRef.current.delete(request.previewId);
    workspaceReplaceTransactionRef.current.set(result.transactionId, {
      preview,
      owner: requestOwner
    });
    requireCurrentProjectMutationOwner(requestOwner);
    appendEditorTransactionLog(`【工作区替换】已更新 ${result.updatedFiles.length} 个文件，共替换 ${result.replacementCount} 处；事务 ${result.transactionId} 可撤销。`);
    return result;
  };

  const handleWorkspaceReplaceRollback = async (
    request: WorkspaceReplaceRollbackRequest
  ): Promise<WorkspaceReplaceRollbackResponse> => {
    if (!projectFilesReadyRef.current) throw new Error('项目文件尚未载入完成，不能撤销工作区替换。');
    const requestOwner = captureProjectMutationOwner();
    requireCurrentProjectMutationOwner(requestOwner);
    const transactionEntry = workspaceReplaceTransactionRef.current.get(request.transactionId);
    if (!transactionEntry || !isCurrentProjectMutationOwner(transactionEntry.owner)) {
      throw new Error('替换事务所属项目已变化，不能写入当前编辑器状态。');
    }
    const result = await rollbackWorkspaceReplace(request);
    requireCurrentProjectMutationOwner(requestOwner);
    const preview = transactionEntry.preview;
    commitWorkspaceSearchEditorFiles(
      Object.fromEntries(preview.files.map(file => [file.filePath, file.before])),
      result.restoredFiles
    );
    workspaceReplaceTransactionRef.current.delete(request.transactionId);
    requireCurrentProjectMutationOwner(requestOwner);
    appendEditorTransactionLog(`【工作区替换撤销】已恢复 ${result.restoredFiles.length} 个文件。`);
    return result;
  };

  const dispatchWorkspaceSearchReveal = (match: WorkspaceSearchMatch) => {
    const detail = createWorkspaceSearchRevealDetail(match);
    [40, 160].forEach(delay => {
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('lingcpp-reveal-line', { detail }));
      }, delay);
    });
  };

  const handleWorkspaceSearchReveal = async (match: WorkspaceSearchMatch): Promise<void> => {
    const owner = findWorkspaceSearchProject(match.filePath, solution.projects);
    if (!owner) {
      setWorkspaceSearchMode(null);
      commitPanelVisible(true);
      setActiveTabInBottom('output');
      appendEditorTransactionLog(`【搜索结果】${match.filePath} 不属于当前解决方案的源码或配置根目录；已保留搜索预览，但不能在项目编辑器中打开。`);
      return;
    }

    const loadedFile = filesRef.current.find(file => file.path === match.filePath);
    if (owner.id === activeProjectIdRef.current && loadedFile) {
      setWorkspaceSearchMode(null);
      if (await handleSelectFile(loadedFile)) dispatchWorkspaceSearchReveal(match);
      return;
    }

    const flushState = await flushCurrentEditorDrafts();
    if (!flushState.ok) {
      showEditorFlushFailure(flushState.diagnostics);
      return;
    }
    if (flushState.files.some(isEditorFileDirty) || designerDirtyRef.current) {
      const saved = await handleSaveWorkspace('跳转搜索结果前保存');
      if (!saved) return;
    }

    pendingWorkspaceSearchRevealRef.current = match;
    setWorkspaceSearchMode(null);
    if (owner.id === activeProjectIdRef.current) {
      pendingWorkspaceSearchRevealRef.current = null;
      appendEditorTransactionLog(`【搜索结果】项目文件列表中未找到 ${match.filePath}，请刷新解决方案后重试。`);
      return;
    }

    const result = await setStartupProject(owner.id);
    if (!result.ok || !result.solution) {
      pendingWorkspaceSearchRevealRef.current = null;
      appendEditorTransactionLog(`【搜索结果跳转错误】${result.error || `无法切换到项目 ${owner.id}。`}`);
      return;
    }
    setSolution(result.solution);
  };

  /** 查找结果面板双击/回车：跳到对应文件与代码行（复用工作区搜索的跨文件跳转链路）。 */
  const handleFindResultJump = (entry: BeginnerFindResultEntry) => {
    const match: WorkspaceSearchMatch = {
      id: `find:${entry.filePath}:${entry.line}:${entry.column}`,
      filePath: entry.filePath,
      line: entry.line,
      column: entry.column,
      endLine: entry.line,
      endColumn: entry.column + entry.length,
      matchText: entry.lineText.slice(entry.column - 1, entry.column - 1 + entry.length),
      preview: entry.lineText
    };
    void handleWorkspaceSearchReveal(match);
  };

  useEffect(() => {
    if (!hasEnteredWorkbench) return;
    const navigation = pendingAiWorkbenchNavigationRef.current;
    if (!navigation || navigation.projectId !== activeProjectId || !projectFilesReady || loadedProjectId !== activeProjectId) return;
    if (!filesRef.current.some(file => file.path === navigation.filePath)) return;
    pendingAiWorkbenchNavigationRef.current = null;
    void fetch('/api/solution/navigation/ack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId: navigation.requestId })
    }).catch(() => undefined);
  }, [activeProjectId, hasEnteredWorkbench, loadedProjectId, projectFilesReady]);

  useEffect(() => {
    if (!hasEnteredWorkbench) return;
    const events = new EventSource('/api/solution/watch');
    let disposed = false;
    const refreshAuthoritativeSolution = async () => {
      try {
        const nextSolution = await fetchSolution();
        if (!disposed) setSolution(nextSolution);
      } catch (error) {
        if (!disposed) appendSolutionLogs('外部 AI 项目变更', { ok: false, error: error instanceof Error ? error.message : String(error) });
      }
    };
    const handleSolutionChange = () => { void refreshAuthoritativeSolution(); };
    const handleWorkbenchNavigation = (event: MessageEvent<string>) => {
      try {
        const value = JSON.parse(event.data) as {
          requestId?: string;
          action?: string;
          projectId?: string;
          filePath?: string;
          windowId?: string;
        };
        if (value.action !== 'open-project' || !value.requestId || !value.projectId || !value.filePath) return;
        pendingAiWorkbenchNavigationRef.current = {
          requestId: value.requestId,
          projectId: value.projectId,
          filePath: value.filePath,
          windowId: value.windowId
        };
        void refreshAuthoritativeSolution();
      } catch {
        // Ignore malformed external navigation messages; the marker remains for the next connection.
      }
    };
    events.addEventListener('solution-change', handleSolutionChange as EventListener);
    events.addEventListener('workbench-navigation', handleWorkbenchNavigation as EventListener);
    void refreshAuthoritativeSolution();
    return () => {
      disposed = true;
      events.close();
    };
  }, [hasEnteredWorkbench]);

  useEffect(() => {
    const navigation = pendingAiWorkbenchNavigationRef.current;
    if (!navigation || navigation.dispatched || !solution.projects.some(project => project.id === navigation.projectId)) return;
    navigation.dispatched = true;
    const match: WorkspaceSearchMatch = {
      id: `ai-project-create:${navigation.requestId}`,
      filePath: navigation.filePath,
      line: 1,
      column: 1,
      endLine: 1,
      endColumn: 1,
      matchText: '',
      preview: 'AI 创建项目后打开主文件'
    };
    void handleWorkspaceSearchReveal(match);
  }, [handleWorkspaceSearchReveal, solution]);

  const handleOpenWorkspace = async (): Promise<boolean> => {
    if (workspaceSwitchInFlightRef.current) {
      appendEditorTransactionLog('【打开工作区】已有工作区正在切换，请稍候。');
      return false;
    }
    if (editorOperationRef.current) {
      appendEditorTransactionLog(`【打开工作区】已有${getEditorOperationLabel(editorOperationRef.current)}任务正在进行，请稍后再试。`);
      return false;
    }
    if (hasEnteredWorkbench) {
      const flushState = await flushCurrentEditorDrafts();
      if (!flushState.ok) {
        appendEditorTransactionLog(`【打开工作区错误】${flushState.diagnostics[0] || '新手代码提交失败，未切换工作区。'}`);
        return false;
      }

      if (flushState.files.some(isEditorFileDirty) || designerDirtyRef.current) {
        const saved = await handleSaveWorkspace('切换工作区前保存');
        if (!saved) return false;
      }
    }

    const workspaceApi = window.lingBuilder?.workspace;
    if (!workspaceApi) {
      appendEditorTransactionLog('【打开工作区错误】当前运行环境不支持原生目录选择。');
      return false;
    }

    workspaceSwitchInFlightRef.current = true;
    setIsWorkspaceSwitching(true);
    try {
      const result = await workspaceApi.open();
      if (result.canceled) {
        workspaceSwitchInFlightRef.current = false;
        setIsWorkspaceSwitching(false);
        return false;
      }
      if (!result.ok) {
        workspaceSwitchInFlightRef.current = false;
        setIsWorkspaceSwitching(false);
        appendEditorTransactionLog(`【打开工作区错误】${result.error || '工作区切换失败。'}`);
        return false;
      }
      appendEditorTransactionLog(`【打开工作区】已切换到 ${result.workspacePath || '所选目录'}。`);
      return true;
    } catch (error) {
      workspaceSwitchInFlightRef.current = false;
      setIsWorkspaceSwitching(false);
      appendEditorTransactionLog(`【打开工作区错误】${error instanceof Error ? error.message : '原生目录选择失败。'}`);
      return false;
    }
  };

  const handleOpenWorkspacePath = async (targetPath: string, newWindow = false): Promise<boolean> => {
    const workspaceApi = window.lingBuilder?.workspace;
    if (!workspaceApi) return false;
    if (!newWindow && workspaceSwitchInFlightRef.current) {
      appendEditorTransactionLog('【打开工作区】已有工作区正在切换，请稍候。');
      return false;
    }
    if (!newWindow && hasEnteredWorkbench) {
      const flushState = await flushCurrentEditorDrafts();
      if (!flushState.ok) return false;
      if ((flushState.files.some(isEditorFileDirty) || designerDirtyRef.current)
        && !await handleSaveWorkspace('切换工作区前保存')) return false;
    }
    if (!newWindow) {
      workspaceSwitchInFlightRef.current = true;
      setIsWorkspaceSwitching(true);
    }
    try {
      const result = await workspaceApi.openPath(targetPath, newWindow);
      if (!result.ok) {
        if (!newWindow) {
          workspaceSwitchInFlightRef.current = false;
          setIsWorkspaceSwitching(false);
        }
        appendEditorTransactionLog(`【打开工作区错误】${result.error || '无法打开目标。'}`);
        return false;
      }
      appendEditorTransactionLog(newWindow
        ? `【新窗口】已打开 ${result.workspacePath}。`
        : `【打开工作区】已切换到 ${result.workspacePath}。`);
      if (!newWindow && result.workspacePath) setCurrentWorkspacePath(result.workspacePath);
      setRecentWorkspaces(await workspaceApi.listRecent());
      return true;
    } catch (error) {
      if (!newWindow) {
        workspaceSwitchInFlightRef.current = false;
        setIsWorkspaceSwitching(false);
      }
      appendEditorTransactionLog(`【打开工作区错误】${error instanceof Error ? error.message : '无法打开目标。'}`);
      return false;
    }
  };

  const handleOpenWorkspaceInNewWindow = async (): Promise<void> => {
    try {
      const result = await window.lingBuilder?.workspace?.openNewWindow();
      if (!result) {
        appendEditorTransactionLog('【新窗口错误】当前运行环境不支持在新窗口打开工作区。');
        return;
      }
      if (result.ok && result.workspacePath) appendEditorTransactionLog(`【新窗口】已打开 ${result.workspacePath}。`);
      else if (!result.ok && !result.canceled) appendEditorTransactionLog(`【新窗口错误】${result.error || '无法在新窗口打开目标。'}`);
    } catch (error) {
      appendEditorTransactionLog(`【新窗口错误】${error instanceof Error ? error.message : '无法在新窗口打开目标。'}`);
    }
  };

  const handleForgetRecentWorkspace = async (workspacePath: string): Promise<void> => {
    const workspaceApi = window.lingBuilder?.workspace;
    if (!workspaceApi?.forgetRecent) return;
    try {
      await workspaceApi.forgetRecent(workspacePath);
      setRecentWorkspaces(await workspaceApi.listRecent());
      appendEditorTransactionLog(`【最近工作区】已从列表移除 ${workspacePath}。`);
    } catch (error) {
      appendEditorTransactionLog(`【最近工作区错误】${error instanceof Error ? error.message : '无法从最近列表移除。'}`);
    }
  };

  const handleCloseCurrentSolution = async (): Promise<boolean> => {
    const workspaceApi = window.lingBuilder?.workspace;
    if (!workspaceApi?.closeCurrent) {
      appendEditorTransactionLog('【关闭解决方案错误】当前运行环境不支持关闭解决方案。');
      return false;
    }
    if (editorOperationRef.current) {
      appendEditorTransactionLog(`【关闭解决方案】已有${getEditorOperationLabel(editorOperationRef.current)}任务正在进行，请稍后再试。`);
      return false;
    }
    const flushState = await flushCurrentEditorDrafts();
    if (!flushState.ok) {
      appendEditorTransactionLog(`【关闭解决方案错误】${describeProjectMutationBlockerMessage(flushState.diagnostics[0], '当前编辑内容无法安全提交。')}`);
      return false;
    }
    if ((flushState.files.some(isEditorFileDirty) || designerDirtyRef.current)
      && !await handleSaveWorkspace('关闭解决方案前保存')) return false;
    if (!await requestWorkbenchConfirm({ title: '关闭解决方案', description: `确定关闭解决方案“${solution.name}”吗？\n\n工作区文件不会被删除，LingBuilder 将打开一个新的空白工作区。`, confirmLabel: '关闭', cancelLabel: '取消' })) {
      return false;
    }
    const result = await workspaceApi.closeCurrent();
    if (!result.ok) {
      appendEditorTransactionLog(`【关闭解决方案错误】${result.error || '无法切换到空白工作区。'}`);
      return false;
    }
    return true;
  };

  const handleExportLcppSourcePackage = async (requestedProjectId?: string): Promise<boolean> => {
    const sourcePackageApi = window.lingBuilder?.sourcePackages;
    if (!sourcePackageApi) {
      appendEditorTransactionLog('【源码分享错误】当前运行环境不支持导出 LCPP 源码包。');
      return false;
    }
    if (editorOperationRef.current || isBuilding) {
      appendEditorTransactionLog('【源码分享】当前有保存、生成或文件操作正在进行，请稍后再试。');
      return false;
    }
    const projectId = requestedProjectId || activeProjectId || solution.startupProjectId || solution.projects[0]?.id;
    const project = solution.projects.find(item => item.id === projectId);
    if (!project || project.type !== 'visual-cpp') {
      appendEditorTransactionLog('【源码分享错误】请选择一个 LingBuilder 可视 C++ 项目。');
      return false;
    }
    const flushed = await flushCurrentEditorDrafts();
    if (!flushed.ok) {
      appendEditorTransactionLog(`【源码分享错误】${flushed.diagnostics[0] || '当前代码草稿无法提交。'}`);
      return false;
    }
    if ((flushed.files.some(isEditorFileDirty) || designerDirtyRef.current)
      && !await handleSaveWorkspace('导出 LCPP 源码包前保存')) return false;
    const result = await sourcePackageApi.exportProject(project.id, project.name);
    if (result.canceled) return false;
    commitPanelVisible(true);
    setActiveTabInBottom('output');
    if (!result.ok) {
      setBuildLogs(previous => [...previous, `> [${new Date().toLocaleTimeString()}] 【源码分享错误】${result.error || 'LCPP 源码包导出失败。'}`]);
      return false;
    }
    setBuildLogs(previous => [
      ...previous,
      `> [${new Date().toLocaleTimeString()}] 【源码分享】已导出 ${result.lcppFileCount || 0} 个 LCPP 源文件、${result.fileCount || 0} 个完整项目文件。`,
      `源码包：${result.packagePath}`,
      ...(result.warnings || []).map(warning => `提醒：${warning}`)
    ]);
    return true;
  };

  const handleExportInstaller = async (requestedProjectId?: string): Promise<boolean> => {
    if (editorOperationRef.current || isBuilding) {
      appendEditorTransactionLog('【安装包导出】当前有保存、生成或文件操作正在进行，请稍后再试。');
      return false;
    }
    const projectId = requestedProjectId || activeProjectId || solution.startupProjectId || solution.projects[0]?.id;
    const project = solution.projects.find(item => item.id === projectId);
    if (!project || project.type !== 'visual-cpp') {
      appendEditorTransactionLog('【安装包导出错误】请选择一个 LingBuilder 可视 C++ 项目。');
      return false;
    }
    try {
      const response = await fetch(`/api/installer/preflight?projectId=${encodeURIComponent(project.id)}`);
      const preflightResult = await response.json() as { ok?: boolean; error?: string } & InstallerExportPreflight;
      if (!preflightResult.ok) {
        appendEditorTransactionLog(`【安装包导出】${preflightResult.error || '导出预检失败，请先构建项目。'}`);
        return false;
      }
      setInstallerExportError('');
      setInstallerExportState({
        projectId: project.id,
        preflight: {
          projectName: preflightResult.projectName,
          outputFileName: preflightResult.outputFileName,
          lastVersion: preflightResult.lastVersion,
          architecture: preflightResult.architecture,
          buildMode: preflightResult.buildMode,
          requireAdministrator: preflightResult.requireAdministrator,
          requiresDynamicCrt: preflightResult.requiresDynamicCrt,
          hasProjectIcon: preflightResult.hasProjectIcon,
          builtAt: preflightResult.builtAt
        },
        initialValue: {
          version: preflightResult.lastVersion || '1.0.0',
          useProjectIcon: true,
          bundleVcRedist: false,
          installMode: 'auto'
        }
      });
      return true;
    } catch (error) {
      appendEditorTransactionLog(`【安装包导出错误】${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  };

  const handleConfirmInstallerExport = async (value: InstallerExportDialogValue): Promise<void> => {
    const state = installerExportState;
    if (!state) return;
    setInstallerExportBusy(true);
    setInstallerExportError('');
    commitPanelVisible(true);
    setActiveTabInBottom('output');
    setBuildLogs(previous => [...previous, `> [${new Date().toLocaleTimeString()}] 【安装包导出】正在打包项目「${state.preflight.projectName}」（版本 ${value.version}）…`]);
    try {
      const response = await fetch('/api/installer/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: state.projectId,
          version: value.version,
          useProjectIcon: value.useProjectIcon,
          bundleVcRedist: value.bundleVcRedist,
          installMode: value.installMode
        })
      });
      const result = await response.json() as { ok?: boolean; error?: string; installerPath?: string; fileCount?: number; version?: string; requiresVcRedist?: boolean; builtAt?: string; logs?: string[] };
      if (!result.ok) {
        setInstallerExportError(result.error || '安装包导出失败。');
        setBuildLogs(previous => [...previous, `> [${new Date().toLocaleTimeString()}] 【安装包导出错误】${result.error || '安装包导出失败。'}`,
          ...(result.logs || []).map(line => `  ${line}`)]);
        return;
      }
      setInstallerExportState(null);
      setBuildLogs(previous => [...previous,
        `> [${new Date().toLocaleTimeString()}] 【安装包导出】已生成 ${result.installerPath}`,
        `  包含 ${result.fileCount || 0} 个文件，版本 ${result.version || ''}，基于构建 ${result.builtAt || ''}。`,
        ...(result.requiresVcRedist ? ['  提醒：目标机器需要 VC++ 运行库（/MD 构建且未捆绑运行库）。'] : [])]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setInstallerExportError(message);
      setBuildLogs(previous => [...previous, `> [${new Date().toLocaleTimeString()}] 【安装包导出错误】${message}`]);
    } finally {
      setInstallerExportBusy(false);
    }
  };

  const handleOpenLcppSourcePackage = async (): Promise<boolean> => {
    const sourcePackageApi = window.lingBuilder?.sourcePackages;
    if (!sourcePackageApi) {
      appendEditorTransactionLog('【打开源码包错误】当前运行环境不支持打开 LCPP 源码包。');
      return false;
    }
    if (editorOperationRef.current || isBuilding) return false;
    const flushed = await flushCurrentEditorDrafts();
    if (!flushed.ok) return false;
    if ((flushed.files.some(isEditorFileDirty) || designerDirtyRef.current)
      && !await handleSaveWorkspace('打开 LCPP 源码包前保存')) return false;
    const result = await sourcePackageApi.open();
    if (result.canceled) return false;
    if (!result.ok) {
      appendEditorTransactionLog(`【打开源码包错误】${result.error || 'LCPP 源码包打开失败。'}`);
      return false;
    }
    return true;
  };

  useEffect(() => {
    const workspaceApi = window.lingBuilder?.workspace;
    if (!workspaceApi) return;
    void Promise.all([workspaceApi.getCurrent(), workspaceApi.listRecent()])
      .then(([workspacePath, recent]) => {
        setCurrentWorkspacePath(workspacePath || '');
        setRecentWorkspaces(recent);
      })
      .catch(() => undefined);
    const preventDefault = (event: DragEvent) => event.preventDefault();
    const handleDrop = (event: DragEvent) => {
      event.preventDefault();
      const file = event.dataTransfer?.files[0];
      const droppedPath = file ? window.lingBuilder?.modules?.getDroppedFilePath(file) : '';
      if (droppedPath?.toLowerCase().endsWith('.lbmod')) return;
      if (!droppedPath) {
        appendEditorTransactionLog('【拖放打开错误】未能读取本地文件路径。');
        return;
      }
      void handleOpenWorkspacePath(droppedPath, event.shiftKey);
    };
    window.addEventListener('dragover', preventDefault);
    window.addEventListener('drop', handleDrop);
    return () => {
      window.removeEventListener('dragover', preventDefault);
      window.removeEventListener('drop', handleDrop);
    };
  }, [activeProjectId]);

  // Tool handlers for our LingBuilder IDE Custom Toolbar
  const handleToolbarAction = async (actionName: string): Promise<boolean> => {
    if (actionName === 'undo' || actionName === 'redo') {
      const editorHandle = activeEditorGroupRef.current === 'secondary'
        ? secondaryEditorRef.current
        : diffViewerRef.current;
      const changed = actionName === 'undo'
        ? await editorHandle?.undo()
        : await editorHandle?.redo();
      if (changed) return true;
      setBuildLogs(previous => [
        ...previous,
        `> [${new Date().toLocaleTimeString()}] 【编辑】${actionName === 'undo' ? '当前没有可撤销的编辑。' : '当前没有可重做的编辑。'}`
      ]);
      return false;
    }

    commitPanelVisible(true);
    setActiveTabInBottom('output');

    if (actionName === 'new') {
      setBuildLogs(prev => [
        ...prev,
        `> [${new Date().toLocaleTimeString()}] 【新建】已为您成功创建新的 LingBuilder 中文 UI 项目模板及设计窗体 (MainWindow.xml)。`
      ]);
    } else if (actionName === 'open') {
      await handleOpenWorkspace();
    } else if (actionName === 'save') {
      await handleSaveWorkspace();
    } else if (actionName === 'copy') {
      setBuildLogs(prev => [
        ...prev,
        `> [${new Date().toLocaleTimeString()}] 【剪贴板】已复制所选中文界面控件的 C++ 代码声明及 XML 结构定义定义。`
      ]);
    } else if (actionName === 'paste') {
      setBuildLogs(prev => [
        ...prev,
        `> [${new Date().toLocaleTimeString()}] 【剪贴板】正在从系统剪贴板读取数据... 已成功将中文控件实例实例化至画布。`
      ]);
    }
    return true;
  };

  const handleEnvCheck = async (): Promise<boolean> => {
    const requestLease = environmentCheckRequestGateRef.current.begin();
    if (!requestLease) {
      commitPanelVisible(true);
      setActiveTabInBottom('output');
      setBuildLogs(prev => [
        ...prev,
        `> [${new Date().toLocaleTimeString()}] 【环境检查】已有检测正在进行，本次请求未重复执行。`
      ]);
      return false;
    }
    const controller = requestLease.controller;
    const timeout = window.setTimeout(() => controller.abort(), 32_000);
    commitPanelVisible(true);
    setActiveTabInBottom('output');
    setBuildLogs([`> [${new Date().toLocaleTimeString()}] 正在检测真实开发环境，请稍候...`]);
    try {
      const response = await fetch('/api/environment/check', { signal: controller.signal });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok === false) {
        throw new Error(result.error || '开发环境检测失败。');
      }
      setBuildLogs(formatEnvironmentCheckOutput(result, new Date().toLocaleTimeString()));
      return Boolean(result.ready);
    } catch (error) {
      const message = error instanceof DOMException && error.name === 'AbortError'
        ? '环境检测超过 32 秒，已取消本次等待；请检查系统工具响应后重试。'
        : error instanceof Error
          ? error.message
          : '开发环境检测失败。';
      setBuildLogs([
        `>>> [${new Date().toLocaleTimeString()}] 【环境检测错误】${message}`
      ]);
      return false;
    } finally {
      window.clearTimeout(timeout);
      requestLease.finish();
    }
  };

  // 生成/清理/重新生成的日志行统一由任务轮询通道进输出面板（成功、失败都覆盖：失败时
  // 任务服务会把错误消息写进 task.logs）。此前响应通道把 result.logs 再追加一遍，同一批
  // 行在面板里出现两次。这里只兜底「任务未创建」的失败响应（无 taskId），并派发编译诊断事件。
  const appendSolutionLogs = useCallback((title: string, result: { ok: boolean; taskId?: string; logs?: string[]; error?: string; stage?: string; compilerDiagnostics?: any[]; results?: Array<{ compilerDiagnostics?: any[] }> }) => {
    commitPanelVisible(true);
    setActiveTabInBottom('output');
    if (!result.taskId && !result.ok) {
      setBuildLogs(prev => [
        ...prev,
        `> [${new Date().toLocaleTimeString()}] 【${title}】失败`,
        `> [${new Date().toLocaleTimeString()}] 错误：${result.error || result.stage || '未知错误'}`
      ]);
    }
    const diagnostics = [...(result.compilerDiagnostics || []), ...(result.results || []).flatMap(item => item.compilerDiagnostics || [])];
    window.dispatchEvent(new CustomEvent('lingbuilder-compiler-diagnostics', { detail: { diagnostics } }));
  }, []);

  const openCreateSolutionProjectDialog = useCallback((projectType: 'windows-ui' | 'windows-dll' | 'windows-console' = 'windows-ui', source: 'welcome' | 'workbench' = 'workbench') => {
    const defaultProjectName = `LingBuilder项目${solution.projects.length + 1}`;
    setCreateProjectName(defaultProjectName);
    setCreateProjectTemplateId(projectType === 'windows-dll' ? 'windows-dll' : projectType === 'windows-console' ? 'windows-console' : 'blank-window');
    setCreateProjectDialogSource(source);
    createDialogSolutionNameTouchedRef.current = false;
    if (source === 'welcome') {
      // 欢迎页没有「当前解决方案」上下文：解决方案名称直接跟随项目名（未手改前同步），不再拉取上一个工作区的名称。
      setCreateSolutionName(defaultProjectName);
    } else {
      setCreateSolutionName(solution.name?.trim() || '');
      // 工作台内客户端 solution 状态可能滞后，打开后拉取服务端最新名称用于预填。
      void fetchSolution().then(latest => {
        if (!createDialogSolutionNameTouchedRef.current) setCreateSolutionName(latest.name?.trim() || '');
      }).catch(() => undefined);
    }
    setCreateProjectLocation('');
    setCreateProjectError('');
    setShowCreateProjectDialog(true);
  }, [solution.name, solution.projects.length]);

  // 工作台内的「新建项目」与欢迎页同链路：先选项目类型，再进名称对话框。
  const openProjectTypeDialog = useCallback(() => {
    setShowProjectTypeDialog(true);
  }, []);

  const handleProjectTypeSelected = useCallback((projectType: 'windows-ui' | 'windows-dll' | 'windows-console') => {
    setShowProjectTypeDialog(false);
    openCreateSolutionProjectDialog(projectType);
  }, [openCreateSolutionProjectDialog]);

  // 把 GBK 等旧编码的项目文件转存为 UTF-8：转存成功后按「重试载入」同一路径重读项目文件。
  const handleConvertProjectFileEncoding = useCallback(async (problem: ProjectFileReadProblem) => {
    const projectId = activeProjectIdRef.current;
    try {
      const response = await fetch('/api/window-designer/files/convert-encoding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, filePath: problem.path, sourceEncoding: 'gbk' })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.ok === false) {
        const message = data?.error || '编码转存失败。';
        setBuildLogs(previous => [...previous, `> [${new Date().toLocaleTimeString()}] 【编码转存失败】${message}`]);
        return;
      }
      setBuildLogs(previous => [...previous, `> [${new Date().toLocaleTimeString()}] 【编码转存】${data?.message || '已转存为 UTF-8。'}`]);
      setProjectFileLoadState(createProjectFileLoadState(projectId, 'loading'));
      setEditorState(createInactiveTextEditorStatus('loading-project'));
      setProjectFileReloadToken(token => token + 1);
    } catch (error) {
      setBuildLogs(previous => [
        ...previous,
        `> [${new Date().toLocaleTimeString()}] 【编码转存失败】${error instanceof Error ? error.message : String(error)}`
      ]);
    }
  }, []);

  const handleCreateSolutionProject = useCallback(async (
    name: string,
    templateId: 'blank-window' | 'windows-dll' | 'windows-console' = createProjectTemplateId,
    options?: { solutionName?: string; projectDirectory?: string; skipProjectReadinessGuard?: boolean },
    signal?: AbortSignal
  ): Promise<{ ok: boolean; workspacePath?: string }> => {
    if (!name.trim()) return { ok: false };
    // 项目文件载入失败/未就绪时必须给可操作的中文原因，不能把内部竞态守卫文案泄漏进对话框。
    // 欢迎页路径整组豁免：项目文件载入 effect 由进入工作台门控，欢迎页上永远 loading 且
    // mutation-owner 守卫要求 projectFilesReady，而此时没有已载入项目、编辑器草稿与在途载入，
    // 创建成功后才进入工作台加载新项目文件。
    if (!options?.skipProjectReadinessGuard) {
      if (projectFileEditorAvailability !== 'ready') {
        const message = projectFileEditorAvailability === 'error'
          ? `当前项目文件载入失败，无法新建项目。${projectFileLoadState.error ? `原因：${projectFileLoadState.error} ` : ''}请先重试载入或处理文件问题后再试。`
          : '项目文件正在载入，请等待载入完成后再新建项目。';
        appendEditorTransactionLog(`【新建项目错误】${message}`);
        setCreateProjectError(message);
        return { ok: false };
      }
      const flushState = await flushCurrentEditorDrafts();
      if (!flushState.ok) {
        const message = describeProjectMutationBlockerMessage(flushState.diagnostics[0], '新手代码提交失败，未切换项目。');
        appendEditorTransactionLog(`【新建项目错误】${message}`);
        setCreateProjectError(message);
        return { ok: false };
      }
      if (flushState.files.some(isEditorFileDirty) || designerDirtyRef.current) {
        const saved = await handleSaveWorkspace('新建项目前保存');
        if (!saved) {
          setCreateProjectError('当前文件保存失败，已取消新建项目。');
          return { ok: false };
        }
      }
    }
    const result = await createSolutionProject(name.trim(), templateId, options, signal);
    appendSolutionLogs('新建项目', result);
    if (!result.ok) {
      setCreateProjectError(result.error || '新建项目失败。');
      return { ok: false };
    }
    if (result.workspacePath) {
      return { ok: true, workspacePath: result.workspacePath };
    }
    if (result.solution) setSolution(result.solution);
    if (result.project) {
      await setStartupProject(result.project.id);
      const nextSolution = await refreshSolution();
      setSolution(nextSolution);
    }
    return { ok: true };
  }, [appendSolutionLogs, createProjectTemplateId, flushCurrentEditorDrafts, projectFileEditorAvailability, projectFileLoadState.error, refreshSolution]);

  const switchToStandaloneProjectWorkspace = async (workspacePath: string): Promise<boolean> => {
    const workspaceApi = window.lingBuilder?.workspace;
    if (workspaceApi?.openPath) {
      return await handleOpenWorkspacePath(workspacePath);
    }
    try {
      const response = await fetch('/api/workspace/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspacePath }),
        signal: AbortSignal.timeout(WORKBENCH_SAVE_TIMEOUT_MS)
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setCreateProjectError(result.error || '切换到独立项目工作区失败，请通过“打开工作区”手动切换。');
        return false;
      }
      appendEditorTransactionLog(`【新建项目】已切换到独立项目工作区 ${result.workspacePath || workspacePath}，正在重新载入工作台…`);
      try {
        sessionStorage.setItem(AUTO_ENTER_WORKSPACE_FLAG, '1');
      } catch {
        // 存储不可用时刷新后按正常流程显示欢迎页。
      }
      window.setTimeout(() => window.location.reload(), 800);
      return true;
    } catch (error) {
      setCreateProjectError(isAbortLikeTimeoutError(error)
        ? '本地服务长时间未响应，切换工作区请求已中止。请检查 LingBuilder Local Service 进程。'
        : error instanceof Error ? error.message : '切换到独立项目工作区失败，请通过“打开工作区”手动切换。');
      return false;
    }
  };

  const submitCreateSolutionProject = useCallback(async () => {
    if (isCreatingSolutionProject || !createProjectName.trim()) return;
    const abortController = new AbortController();
    createProjectAbortRef.current = abortController;
    setIsCreatingSolutionProject(true);
    setCreateProjectError('');
    try {
      const created = await handleCreateSolutionProject(createProjectName, createProjectTemplateId, {
        solutionName: createSolutionName,
        projectDirectory: createProjectLocation,
        skipProjectReadinessGuard: createProjectDialogSource === 'welcome'
      }, abortController.signal);
      if (!created.ok) return;
      if (created.workspacePath) {
        const switched = await switchToStandaloneProjectWorkspace(created.workspacePath);
        if (!switched) return;
      }
      setShowCreateProjectDialog(false);
      // 欢迎页路径：项目创建成功（含独立工作区切换已受理）后才进入工作台；取消则留在欢迎页。
      if (createProjectDialogSource === 'welcome') enterWorkbench();
    } catch (error) {
      setCreateProjectError(error instanceof Error ? error.message : '新建项目失败。');
    } finally {
      if (createProjectAbortRef.current === abortController) createProjectAbortRef.current = null;
      setIsCreatingSolutionProject(false);
    }
  }, [createProjectName, createProjectTemplateId, createSolutionName, createProjectLocation, createProjectDialogSource, handleCreateSolutionProject, isCreatingSolutionProject, enterWorkbench]);

  /** busy 期间用户点击「取消等待」：中止在途创建请求并关闭对话框；项目是否已落盘由解决方案资源管理器确认。 */
  const cancelCreateSolutionProject = useCallback(() => {
    createProjectAbortRef.current?.abort();
    setShowCreateProjectDialog(false);
    appendEditorTransactionLog('【新建项目】已取消等待创建请求；若项目已部分创建，请在解决方案资源管理器中确认。');
    void requestWorkbenchAlert({
      title: '已取消新建项目',
      description: '创建请求已取消；若项目已部分创建，请在解决方案资源管理器中确认。',
      confirmLabel: '知道了'
    });
  }, [appendEditorTransactionLog]);

  /** 创建位置「浏览…」：调起系统目录选择对话框并把绝对路径回填输入框；网页原型无此通道，按钮由对话框隐藏。 */
  const handleBrowseProjectLocation = useCallback(async () => {
    const pickApi = window.lingBuilder?.projectCreate;
    if (!pickApi?.pickLocationDirectory) return;
    try {
      const picked = await pickApi.pickLocationDirectory();
      if (picked.canceled) return;
      if (!picked.ok || !picked.directoryPath) {
        setCreateProjectError(picked.error || '选择创建位置失败。');
        return;
      }
      setCreateProjectLocation(picked.directoryPath);
      if (createProjectError) setCreateProjectError('');
    } catch (error) {
      setCreateProjectError(error instanceof Error ? error.message : '选择创建位置失败。');
    }
  }, [createProjectError]);

  const handleCreateSolutionFolder = useCallback((): boolean => {
    const suggestedName = `解决方案文件夹${(solution.folders?.length || 0) + 1}`;
    setSolutionNameOperation({ kind: 'create-folder' });
    setSolutionNameValue(suggestedName);
    setSolutionNameError('');
    return true;
  }, [solution.folders]);

  const handleMoveProjectToSolutionFolder = useCallback(async (
    projectId: string,
    solutionFolderId: string | null
  ): Promise<boolean> => {
    const project = solution.projects.find(item => item.id === projectId);
    if (!project) return false;
    if ((project.solutionFolderId || null) === solutionFolderId) return true;
    const folder = solutionFolderId ? solution.folders?.find(item => item.id === solutionFolderId) : undefined;
    if (solutionFolderId && !folder) return false;
    const result = await moveSolutionProject(projectId, solutionFolderId);
    appendSolutionLogs('移动解决方案项目', {
      ...result,
      logs: result.ok
        ? [`已将项目“${project.name}”移动到${folder ? `解决方案文件夹“${folder.name}”` : '解决方案根节点'}。`]
        : result.logs
    });
    if (result.solution) setSolution(result.solution);
    return result.ok;
  }, [appendSolutionLogs, solution.folders, solution.projects]);

  const handleRenameSolutionProject = useCallback((projectId: string): boolean => {
    const project = solution.projects.find(item => item.id === projectId);
    if (!project) return false;
    setSolutionNameOperation({ kind: 'rename-project', projectId });
    setSolutionNameValue(project.name);
    setSolutionNameError('');
    return true;
  }, [solution.projects]);

  const submitSolutionNameOperation = useCallback(async (): Promise<void> => {
    if (!solutionNameOperation || isSubmittingSolutionName) return;
    const name = solutionNameValue.trim();
    if (!name) {
      setSolutionNameError(solutionNameOperation.kind === 'create-folder' ? '解决方案文件夹名称不能为空。' : '项目名称不能为空。');
      return;
    }
    setIsSubmittingSolutionName(true);
    setSolutionNameError('');
    try {
      if (solutionNameOperation.kind === 'create-folder') {
        const result = await createSolutionFolder(name);
        appendSolutionLogs('新建解决方案文件夹', result);
        if (!result.ok) {
          setSolutionNameError(result.error || '新建解决方案文件夹失败。');
          return;
        }
        if (result.solution) setSolution(result.solution);
      } else {
        const project = solution.projects.find(item => item.id === solutionNameOperation.projectId);
        if (!project) {
          setSolutionNameError('要重命名的项目已不在当前解决方案中。');
          return;
        }
        const result = await renameSolutionProject(project.id, name);
        appendSolutionLogs('重命名项目', {
          ...result,
          logs: result.ok ? [`项目“${project.name}”已重命名为“${name}”。项目 ID 和磁盘路径保持不变。`] : result.logs
        });
        if (!result.ok) {
          setSolutionNameError(result.error || '重命名项目失败。');
          return;
        }
        if (result.solution) setSolution(result.solution);
      }
      setSolutionNameOperation(null);
      setSolutionNameValue('');
    } finally {
      setIsSubmittingSolutionName(false);
    }
  }, [appendSolutionLogs, isSubmittingSolutionName, solution.projects, solutionNameOperation, solutionNameValue]);

  const handleSetStartupProject = useCallback(async (projectId: string) => {
    if (isProjectFileLoadPending(activeProjectId, loadedProjectId, projectFileLoadState)) {
      appendEditorTransactionLog('【切换项目】当前项目文件仍在载入，请稍后再切换。');
      return;
    }
    if (projectSwitchInFlightRef.current) {
      appendEditorTransactionLog('【切换项目】已有项目切换正在进行，请等待文件载入完成。');
      return;
    }
    projectSwitchInFlightRef.current = true;
    try {
      const flushState = await flushCurrentEditorDrafts();
      if (!flushState.ok) {
        appendEditorTransactionLog(`【切换项目错误】${describeProjectMutationBlockerMessage(flushState.diagnostics[0], '新手代码提交失败，未切换项目。')}`);
        return;
      }
      if (flushState.files.some(isEditorFileDirty) || designerDirtyRef.current) {
        const saved = await handleSaveWorkspace('切换项目前保存');
        if (!saved) return;
      }
      const result = await setStartupProject(projectId);
      appendSolutionLogs('设为启动项目', {
        ok: result.ok,
        logs: result.ok ? [`启动项目已切换为：${projectId}`] : result.logs,
        error: result.error
      });
      if (result.solution) setSolution(result.solution);
      await refreshSolution();
    } finally {
      projectSwitchInFlightRef.current = false;
    }
  }, [activeProjectId, appendSolutionLogs, flushCurrentEditorDrafts, loadedProjectId, projectFileLoadState, refreshSolution]);

  const handleConfigureProjectReferences = useCallback(async (projectId: string) => {
    const project = solution.projects.find(item => item.id === projectId); if (!project) return;
    const available = solution.projects.filter(item => item.id !== projectId).map(item => item.id);
    const value = await requestWorkbenchPrompt({
      title: '配置项目引用',
      description: `输入“${project.name}”引用的项目 ID，用逗号分隔。\n可选：${available.join('、') || '无'}`,
      inputLabel: '引用的项目 ID',
      inputValue: (project.references || []).join(', ')
    });
    if (value === null) return;
    const references = value.split(/[,，]/u).map(item => item.trim()).filter(Boolean);
    const result = await configureSolutionProject(projectId, { references });
    appendSolutionLogs('配置项目引用', result);
    if (result.solution) setSolution(result.solution);
  }, [appendSolutionLogs, solution]);

  const handleImportExternalProject = useCallback(async () => {
    const solutionImportApi = window.lingBuilder?.solutionImport;
    // 浏览器（Web 原型）环境没有原生对话框，保留相对路径文本输入通道。
    if (!solutionImportApi?.pickProject) {
      const projectFile = await requestWorkbenchPrompt({
        title: '导入现有工程',
        description: '输入工作区内的 CMakeLists.txt、.vcxproj 或 .sln 相对路径：',
        inputLabel: '工程文件相对路径',
        inputPlaceholder: '例如 external/hello/CMakeLists.txt'
      });
      if (!projectFile?.trim()) return;
      const result = await importSolutionProject(projectFile.trim());
      appendSolutionLogs('导入现有工程', result);
      if (result.solution) setSolution(result.solution);
      return;
    }

    const picked = await solutionImportApi.pickProject();
    if (picked.canceled) return;
    if (!picked.ok || !picked.filePath) {
      appendSolutionLogs('导入现有工程', { ok: false, error: picked.error || '未选择工程文件。', logs: [] });
      return;
    }

    // .sln：推荐展开为多项目导入（保留依赖构建顺序）；取消则回退整 sln 单目标导入。
    let importMode: 'expand' | 'single' = 'expand';
    if (picked.filePath.toLowerCase().endsWith('.sln')) {
      const expand = await requestWorkbenchConfirm({
        title: '导入 Visual Studio 解决方案',
        description: '推荐把 .sln 展开为多个项目分别导入：每个项目可单独构建，项目间依赖顺序自动保留。\n选择「取消」则把整个 .sln 作为单一构建目标导入。',
        confirmLabel: '展开为多个项目',
        cancelLabel: '整 sln 单目标导入'
      });
      importMode = expand ? 'expand' : 'single';
    }

    const workspacePath = currentWorkspacePath || await window.lingBuilder?.workspace?.getCurrent?.() || '';
    if (workspacePath && isPathInsideWorkspace(picked.filePath, workspacePath)) {
      const result = await importSolutionProject(toWorkspaceRelativeFrom(picked.filePath, workspacePath), importMode);
      appendSolutionLogs('导入现有工程', result);
      if (result.solution) setSolution(result.solution);
      return;
    }

    // 工作区外的工程：推荐切换到工程所在目录作为工作区打开并导入；拒绝时可复制进当前工作区。
    const projectDir = picked.filePath.slice(0, Math.max(picked.filePath.lastIndexOf('/'), picked.filePath.lastIndexOf('\\')));
    const switchConfirmed = await requestWorkbenchConfirm({
      title: '导入工作区外的工程',
      description: `该工程位于当前工作区之外：\n${picked.filePath}\n\n推荐切换到该工程所在目录并作为工作区打开，然后完成导入。`,
      confirmLabel: '切换工作区并导入',
      cancelLabel: '不切换'
    });
    if (switchConfirmed) {
      const opened = await handleOpenWorkspacePath(projectDir, false);
      if (!opened) return;
      // 等待工作区切换落定（工作区状态重载完成）后再执行导入，避免刷新覆盖导入结果。
      for (let attempt = 0; attempt < 50 && workspaceSwitchInFlightRef.current; attempt += 1) {
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      const result = await importSolutionProject(toWorkspaceRelativeFrom(picked.filePath, projectDir), importMode);
      appendSolutionLogs('导入现有工程', result);
      if (result.solution) setSolution(result.solution);
      return;
    }
    const copyConfirmed = await requestWorkbenchConfirm({
      title: '复制工程进当前工作区',
      description: '将把该工程所在目录复制到当前工作区的 external/ 目录（自动跳过 Debug/Release/obj/.vs 等构建产物与环境目录，上限 1GB），然后完成导入。',
      confirmLabel: '复制并导入',
      cancelLabel: '取消'
    });
    if (!copyConfirmed) return;
    const copied = await solutionImportApi.copyExternalProject(picked.filePath);
    if (!copied.ok || !copied.projectFileRelative) {
      appendSolutionLogs('复制外部工程', { ok: false, error: copied.error || '复制失败。', logs: [] });
      return;
    }
    const result = await importSolutionProject(copied.projectFileRelative, importMode);
    appendSolutionLogs('导入现有工程（已复制进工作区）', result);
    if (result.solution) setSolution(result.solution);
  }, [appendSolutionLogs, currentWorkspacePath, handleOpenWorkspacePath]);

  const handleImportSourceDirectory = useCallback(async () => {
    const solutionImportApi = window.lingBuilder?.solutionImport;
    let directory = '';
    if (solutionImportApi?.pickSourceDirectory) {
      const picked = await solutionImportApi.pickSourceDirectory();
      if (picked.canceled) return;
      if (!picked.ok || !picked.filePath) {
        appendSolutionLogs('导入 C++ 源码目录', { ok: false, error: picked.error || '未选择目录。', logs: [] });
        return;
      }
      const workspacePath = currentWorkspacePath || await window.lingBuilder?.workspace?.getCurrent?.() || '';
      if (!workspacePath || !isPathInsideWorkspace(picked.filePath, workspacePath)) {
        appendSolutionLogs('导入 C++ 源码目录', { ok: false, error: '所选目录不在当前工作区内。请把源码目录放入工作区后重试，或使用「文件 → 导入 MSBuild/CMake 工程」切换工作区。', logs: [] });
        return;
      }
      directory = toWorkspaceRelativeFrom(picked.filePath, workspacePath);
    } else {
      const input = await requestWorkbenchPrompt({
        title: '导入 C++ 源码目录',
        description: '输入工作区内含 C++ 源码的目录相对路径（将扫描源码生成 CMakeLists.txt 并导入）：',
        inputLabel: '目录相对路径',
        inputPlaceholder: '例如 external/hello-src'
      });
      if (!input?.trim()) return;
      directory = input.trim();
    }
    const requestImport = async (overwrite: boolean): Promise<SolutionCommandResult> => {
      const response = await fetch('/api/solution/import-source-directory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ directory, overwrite })
      });
      return response.json();
    };
    let result = await requestImport(false);
    if (!result.ok && typeof result.error === 'string' && result.error.includes('已存在 CMakeLists')) {
      const overwrite = await requestWorkbenchConfirm({
        title: '覆盖已有的 CMakeLists.txt',
        description: `${result.error}\n覆盖只重写该 CMakeLists.txt 文件，不会删除其他文件。`,
        confirmLabel: '覆盖并导入',
        cancelLabel: '取消'
      });
      if (!overwrite) return;
      result = await requestImport(true);
    }
    appendSolutionLogs('导入 C++ 源码目录', result);
    if (result.solution) setSolution(result.solution);
  }, [appendSolutionLogs, currentWorkspacePath]);

  // D2：原生 C++ 源码适配为新的中文工程（读取 .cpp 翻译，不改原文件）。
  const handleAdaptNativeCppFile = useCallback(async (projectFileRelative?: unknown) => {
    if (typeof projectFileRelative !== 'string' || !projectFileRelative.trim()) return;
    const confirmed = await requestWorkbenchConfirm({
      title: '适配为中文工程',
      description: `将读取以下 C++ 源码并翻译为新的中文工程：\n${projectFileRelative}\n\n识别的窗口、控件和方法会转为中文代码与设计器模型，未识别的语句保留为 @ 原生块。原 C++ 源码不会被修改。`,
      confirmLabel: '创建中文工程',
      cancelLabel: '取消'
    });
    if (!confirmed) return;
    const response = await fetch('/api/solution/adapt-native-cpp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectFile: projectFileRelative.trim() })
    });
    const result: SolutionCommandResult = await response.json();
    appendSolutionLogs('原生 C++ 适配', result);
    if (result.solution) setSolution(result.solution);
  }, [appendSolutionLogs]);

  // C1：打开文件夹后检测既有 C++ 工程或源码目录，给出一次性导入提示（每个工作区最多提示一次，可永久不再提示）。
  const externalDetectPromptedWorkspaceRef = useRef('');  const promptDetectedExternalProjects = useCallback(async () => {
    let detection: { ok?: boolean; candidates?: Array<{ relativePath: string; kind: string; name?: string }>; sourceDirectories?: Array<{ relativePath: string; sourceFileCount: number }> };
    try {
      detection = await (await fetch('/api/solution/external-detect')).json();
    } catch { return; }
    if (!detection?.ok) return;
    const candidates = detection.candidates || [];
    const sourceDirectories = detection.sourceDirectories || [];
    if (candidates.length === 0 && sourceDirectories.length === 0) return;
    const dismissedKey = `lingbuilder.external-import.dismissed:${currentWorkspacePath}`;
    if (window.localStorage.getItem(dismissedKey) === '1') return;

    if (candidates.length > 0) {
      const list = candidates.slice(0, 5).map(item => `• ${item.relativePath}`).join('\n');
      const extra = candidates.length > 5 ? `\n…等共 ${candidates.length} 个` : '';
      const confirmed = await requestWorkbenchConfirm({
        title: '检测到现有 C++ 工程',
        description: `当前工作区内检测到以下工程文件：\n${list}${extra}\n\n是否导入为解决方案项目？.sln 会展开为多个项目并保留依赖顺序。`,
        confirmLabel: '导入',
        cancelLabel: '不再提示'
      });
      if (!confirmed) {
        window.localStorage.setItem(dismissedKey, '1');
        return;
      }
      let lastResult: Awaited<ReturnType<typeof importSolutionProject>> | null = null;
      for (const candidate of candidates) {
        lastResult = await importSolutionProject(candidate.relativePath, 'expand');
        appendSolutionLogs(`导入 ${candidate.relativePath}`, lastResult);
      }
      if (lastResult?.solution) setSolution(lastResult.solution);
      return;
    }

    const sourceDir = sourceDirectories[0]!;
    const confirmed = await requestWorkbenchConfirm({
      title: '检测到 C++ 源码目录',
      description: `目录 ${sourceDir.relativePath} 中发现 ${sourceDir.sourceFileCount} 个 C/C++ 源码文件，但没有工程文件。\n\n是否扫描源码生成 CMakeLists.txt（生成物，可自由修改）并导入为 CMake 工程？`,
      confirmLabel: '生成并导入',
      cancelLabel: '不再提示'
    });
    if (!confirmed) {
      window.localStorage.setItem(dismissedKey, '1');
      return;
    }
    const result = await (await fetch('/api/solution/import-source-directory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ directory: sourceDir.relativePath })
    })).json();
    appendSolutionLogs('导入 C++ 源码目录', result);
    if (result.solution) setSolution(result.solution);
  }, [appendSolutionLogs, currentWorkspacePath]);

  useEffect(() => {
    if (!hasEnteredWorkbench || isWorkspaceSwitching || isBuilding) return;
    if (!solution || solution.projects.length > 1 || !solution.projects[0]?.isDefault) return;
    if (!currentWorkspacePath || externalDetectPromptedWorkspaceRef.current === currentWorkspacePath) return;
    externalDetectPromptedWorkspaceRef.current = currentWorkspacePath;
    const timer = setTimeout(() => { void promptDetectedExternalProjects(); }, 1500);
    return () => clearTimeout(timer);
  }, [hasEnteredWorkbench, isWorkspaceSwitching, isBuilding, solution, currentWorkspacePath, promptDetectedExternalProjects]);

  const openProjectBuildPathsDialog = useCallback((projectId?: string) => {
    const targetId = projectId || solution.startupProjectIds?.[0] || solution.startupProjectId || solution.projects[0]?.id;
    const project = solution.projects.find(item => item.id === targetId);
    if (!project) return;
    setProjectBuildPathsError('');
    setProjectBuildPathsState({
      projectId: project.id,
      projectName: project.name,
      initialValue: {
        projectBuildDirectory: project.buildProperties?.buildDirectory || '',
        projectGeneratedSourceDirectory: project.buildProperties?.generatedSourceDirectory || '',
        projectExecutableName: project.buildProperties?.executableName || '',
        workspaceBuildDirectory: buildConfiguration.buildDirectory || '',
        workspaceGeneratedSourceDirectory: buildConfiguration.generatedSourceDirectory || ''
      }
    });
  }, [buildConfiguration, solution]);

  /**
   * 「配置项目内嵌资源」对话框：清单属于项目设计器模型（window-designer.json 顶层 embeddedResources），
   * 因此保存必须走设计器状态通道（saveWindowDesignerState，带通知），与 AI 应用设计器提案同一条路径，
   * 这样已挂载的设计器会同步到新清单，脏标记与后续 Ctrl+S 落盘也保持一致。
   */
  const openEmbeddedResourcesDialog = useCallback((projectId?: string) => {
    const targetId = projectId || activeProjectIdRef.current;
    const project = solution.projects.find(item => item.id === targetId);
    if (!project) return;
    setEmbeddedResourcesDialog({ projectId: project.id, projectName: project.name });
  }, [solution.projects]);

  const handleSaveEmbeddedResources = useCallback(async (resources: LingEmbeddedResource[]) => {
    const projectId = embeddedResourcesDialog?.projectId;
    if (!projectId) return;
    const currentState = readWindowDesignerState(projectId);
    const nextState = saveWindowDesignerState({
      ...currentState,
      project: { ...currentState.project, embeddedResources: resources }
    });
    setWindowDesignerState(nextState);
    const nextDirty = JSON.stringify(nextState.project) !== designerSavedSnapshotRef.current;
    designerDirtyRef.current = nextDirty;
    setDesignerDirty(nextDirty);
    appendEditorTransactionLog(`【内嵌资源】已更新 ${resources.length} 条内嵌资源，保存项目后写入 window-designer.json。`);
  }, [appendEditorTransactionLog, embeddedResourcesDialog?.projectId]);

  const handleSaveProjectBuildPaths = useCallback(async (value: ProjectBuildPathsDialogValue) => {
    if (!projectBuildPathsState) return;
    setProjectBuildPathsBusy(true);
    setProjectBuildPathsError('');
    try {
      const workspaceChanged = (value.workspaceBuildDirectory || '') !== (buildConfiguration.buildDirectory || '')
        || (value.workspaceGeneratedSourceDirectory || '') !== (buildConfiguration.generatedSourceDirectory || '');
      if (workspaceChanged) {
        const response = await fetch('/api/build-configuration', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...buildConfiguration,
            buildDirectory: value.workspaceBuildDirectory || undefined,
            generatedSourceDirectory: value.workspaceGeneratedSourceDirectory || undefined
          })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload.ok === false) throw new Error(payload.error || '保存工作区构建目录失败。');
        setBuildConfiguration(payload.configuration);
      }
      const project = solution.projects.find(item => item.id === projectBuildPathsState.projectId);
      const existingProperties = project?.buildProperties;
      const nextProperties = {
        configuration: existingProperties?.configuration || buildConfiguration.mode,
        architecture: existingProperties?.architecture || buildConfiguration.architecture,
        additionalArguments: existingProperties?.additionalArguments || [],
        // buildProperties 是整体替换：重述全部既有字段，避免「构建目录」保存一次抹掉它们。
        ...(existingProperties?.outputType ? { outputType: existingProperties.outputType } : {}),
        ...(existingProperties?.requireAdministrator !== undefined ? { requireAdministrator: existingProperties.requireAdministrator } : {}),
        ...(existingProperties?.forbidInlineCpp !== undefined ? { forbidInlineCpp: existingProperties.forbidInlineCpp } : {}),
        ...(existingProperties?.inlineCppAllowFiles ? { inlineCppAllowFiles: existingProperties.inlineCppAllowFiles } : {}),
        ...(value.projectBuildDirectory.trim() ? { buildDirectory: value.projectBuildDirectory.trim() } : {}),
        ...(value.projectGeneratedSourceDirectory.trim() ? { generatedSourceDirectory: value.projectGeneratedSourceDirectory.trim() } : {}),
        ...(value.projectExecutableName.trim() ? { executableName: value.projectExecutableName.trim() } : {})
      };
      const result = await configureSolutionProject(projectBuildPathsState.projectId, { buildProperties: nextProperties });
      if (!result.ok) throw new Error(result.error || '保存项目构建目录失败。');
      if (result.solution) setSolution(result.solution);
      appendSolutionLogs('更新项目构建目录', result);
      setProjectBuildPathsState(null);
    } catch (error) {
      setProjectBuildPathsError(error instanceof Error ? error.message : '保存项目构建目录失败。');
    } finally {
      setProjectBuildPathsBusy(false);
    }
  }, [appendSolutionLogs, buildConfiguration, projectBuildPathsState, solution]);

  /** 「构建属性…」对话框：所有项目类型可查看类型说明（EXE/DLL/控制台/模块/外部工程）；非窗口项目可改构建配置。 */
  const openProjectBuildPropertiesDialog = useCallback((projectId?: string) => {
    const targetId = projectId || solution.startupProjectIds?.[0] || solution.startupProjectId || solution.projects[0]?.id;
    const project = solution.projects.find(item => item.id === targetId);
    if (!project) return;
    // 窗口项目（visual-cpp）的模式/架构由工作区构建配置统一决定，对话框只读展示；其余项目写入自身 buildProperties。
    const editable = project.type !== 'visual-cpp';
    let linkedModule: { id: string; name: string } | undefined;
    if (currentWorkspacePath) {
      const projectDirName = getSolutionProjectDirectory(project);
      const projectDirAbsolute = projectDirName && projectDirName !== '.'
        ? `${currentWorkspacePath.replace(/[\\/]+$/g, '')}/${projectDirName}`.replace(/\\/gu, '/')
        : currentWorkspacePath;
      const devLinkModule = serverModuleContext.availableModules.find(module =>
        module.isDevLink && module.installPath && isPathInsideWorkspace(module.installPath, projectDirAbsolute));
      if (devLinkModule) linkedModule = { id: devLinkModule.manifest.id, name: devLinkModule.manifest.name };
    }
    setProjectBuildPropertiesError('');
    setProjectBuildPropertiesState({
      projectId: project.id,
      projectName: project.name,
      projectType: project.type,
      outputType: project.buildProperties?.outputType,
      editable,
      workspaceEffectiveLabel: `${buildConfiguration.mode} · ${buildConfiguration.architecture}（跟随工作区构建配置）`,
      linkedModule,
      initialValue: {
        configuration: project.buildProperties?.configuration || buildConfiguration.mode,
        architecture: project.buildProperties?.architecture || buildConfiguration.architecture,
        additionalArgumentsText: (project.buildProperties?.additionalArguments || []).join(' ')
      }
    });
  }, [buildConfiguration, currentWorkspacePath, serverModuleContext, solution]);

  const handleSaveProjectBuildProperties = useCallback(async (value: ProjectBuildPropertiesDialogValue) => {
    if (!projectBuildPropertiesState?.editable) return;
    setProjectBuildPropertiesBusy(true);
    setProjectBuildPropertiesError('');
    try {
      const project = solution.projects.find(item => item.id === projectBuildPropertiesState.projectId);
      const existing = project?.buildProperties;
      const nextProperties = {
        configuration: value.configuration,
        architecture: value.architecture,
        additionalArguments: value.additionalArgumentsText.split(/\s+/u).filter(Boolean),
        // buildProperties 是整体替换：必须重述其它入口维护的字段，保存一次不能抹掉它们。
        ...(existing?.outputType ? { outputType: existing.outputType } : {}),
        ...(existing?.executableName ? { executableName: existing.executableName } : {}),
        ...(existing?.requireAdministrator !== undefined ? { requireAdministrator: existing.requireAdministrator } : {}),
        ...(existing?.forbidInlineCpp !== undefined ? { forbidInlineCpp: existing.forbidInlineCpp } : {}),
        ...(existing?.inlineCppAllowFiles ? { inlineCppAllowFiles: existing.inlineCppAllowFiles } : {}),
        ...(existing?.buildDirectory ? { buildDirectory: existing.buildDirectory } : {}),
        ...(existing?.generatedSourceDirectory ? { generatedSourceDirectory: existing.generatedSourceDirectory } : {})
      };
      const result = await configureSolutionProject(projectBuildPropertiesState.projectId, { buildProperties: nextProperties });
      if (!result.ok) throw new Error(result.error || '保存项目构建属性失败。');
      if (result.solution) setSolution(result.solution);
      appendSolutionLogs('更新项目构建属性', result);
      setProjectBuildPropertiesState(null);
    } catch (error) {
      setProjectBuildPropertiesError(error instanceof Error ? error.message : '保存项目构建属性失败。');
    } finally {
      setProjectBuildPropertiesBusy(false);
    }
  }, [appendSolutionLogs, projectBuildPropertiesState, solution]);

  const handleToggleMultiStartupProject = useCallback(async (projectId: string) => {
    const current = solution.startupProjectIds || [solution.startupProjectId];
    const next = current.includes(projectId) ? current.filter(id => id !== projectId) : [...current, projectId];
    if (!next.length) { await requestWorkbenchAlert({ title: '无法移除', description: '至少需要保留一个启动项目。', confirmLabel: '知道了' }); return; }
    const result = await configureSolutionProject(projectId, { startupProjectIds: next });
    appendSolutionLogs('配置多启动项目', result);
    if (result.solution) setSolution(result.solution);
  }, [appendSolutionLogs, solution]);

  const handleDeleteSolutionProject = useCallback(async (projectId: string, deleteFiles: boolean) => {
    const project = solution.projects.find(item => item.id === projectId);
    if (!project) return;
    const message = deleteFiles
      ? `确定删除项目 ${project.name} 及其项目文件吗？此操作不会删除 generated/cpp 导出结果。`
      : `确定从解决方案中移除项目 ${project.name} 吗？磁盘文件会保留。`;
    if (!await requestWorkbenchConfirm({ title: deleteFiles ? '删除项目' : '移除项目', description: message, confirmLabel: deleteFiles ? '删除' : '移除', cancelLabel: '取消' })) return;
    const result = await deleteSolutionProject(projectId, deleteFiles);
    appendSolutionLogs(deleteFiles ? '删除项目文件' : '移除项目', result);
    if (result.ok) {
      workbenchTextModelService.list()
        .filter(record => record.identity.workspaceId === textModelWorkspaceId && record.identity.projectId === projectId)
        .forEach(record => workbenchTextModelService.dispose(record.identity));
    }
    if (result.solution) setSolution(result.solution);
    await refreshSolution();
  }, [appendSolutionLogs, refreshSolution, solution.projects, textModelWorkspaceId]);

  const handleSolutionBuildCommand = useCallback(async (
    command: 'build' | 'clean' | 'rebuild',
    projectId?: string,
    run = false
  ): Promise<boolean> => {
    const titleMap = {
      build: projectId ? '生成项目' : '生成解决方案',
      clean: projectId ? '清理项目' : '清理解决方案',
      rebuild: projectId ? '重新生成项目' : '重新生成解决方案'
    };
    const result = command === 'build'
      ? await buildSolution(projectId, run)
      : command === 'clean'
        ? await cleanSolution(projectId)
        : await rebuildSolution(projectId);
    appendSolutionLogs(titleMap[command], result);
    if (result.solution) setSolution(result.solution);
    return result.ok;
  }, [appendSolutionLogs]);

  const handleOpenSolutionDirectory = useCallback(async () => {
    const shellApi = window.lingBuilder?.shell;
    if (!shellApi?.openWorkspacePath) {
      appendEditorTransactionLog('【打开目录错误】当前运行环境不支持打开解决方案目录。');
      return;
    }
    const error = await shellApi.openWorkspacePath('.');
    if (error) appendEditorTransactionLog(`【打开目录错误】${error}`);
  }, []);

  const handleOpenProjectDirectory = useCallback(async (projectId: string) => {
    const project = solution.projects.find(item => item.id === projectId);
    if (!project) {
      appendEditorTransactionLog(`【打开目录错误】未找到项目：${projectId}`);
      return;
    }
    const shellApi = window.lingBuilder?.shell;
    if (!shellApi?.openWorkspacePath) {
      appendEditorTransactionLog('【打开目录错误】当前运行环境不支持打开项目目录。');
      return;
    }
    const error = await shellApi.openWorkspacePath(getSolutionProjectDirectory(project));
    if (error) appendEditorTransactionLog(`【打开目录错误】${error}`);
  }, [solution.projects]);

  // 打开项目 assets 目录：目录可能还没建（从未导入过图片），先经服务端确保存在再交给资源管理器。
  const handleOpenProjectAssetsDirectory = useCallback(async (projectId: string) => {
    const shellApi = window.lingBuilder?.shell;
    if (!shellApi?.openWorkspacePath) {
      appendEditorTransactionLog('【打开目录错误】当前运行环境不支持打开项目目录。');
      return;
    }
    try {
      const response = await fetch('/api/window-designer/assets/ensure-directory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId })
      });
      const result = await response.json() as { ok?: boolean; assetRoot?: string; error?: string };
      if (!response.ok || !result.ok || !result.assetRoot) {
        appendEditorTransactionLog(`【打开目录错误】${result.error || '读取项目 assets 目录失败。'}`);
        return;
      }
      const error = await shellApi.openWorkspacePath(result.assetRoot);
      if (error) appendEditorTransactionLog(`【打开目录错误】${error}`);
    } catch (error) {
      appendEditorTransactionLog(`【打开目录错误】${error instanceof Error ? error.message : '打开 assets 目录失败。'}`);
    }
  }, []);

  const handleCopySolutionFullPath = useCallback(async (): Promise<boolean> => {
    const copyFullPath = window.lingBuilder?.shell?.copyFullPath;
    if (!copyFullPath) {
      appendEditorTransactionLog('【复制路径错误】当前运行环境不支持复制解决方案完整路径。');
      return false;
    }
    const result = await copyFullPath({ kind: 'solution', solutionName: solution.name });
    appendEditorTransactionLog(result.ok
      ? `【复制路径】已复制解决方案完整路径：${result.path}`
      : `【复制路径错误】${result.error || '复制解决方案完整路径失败。'}`);
    return result.ok;
  }, [solution.name]);

  const handleCopyProjectFullPath = useCallback(async (projectId?: string): Promise<boolean> => {
    const project = solution.projects.find(item => item.id === (projectId || activeProjectId || solution.startupProjectId));
    if (!project) {
      appendEditorTransactionLog('【复制路径错误】当前解决方案中没有可复制路径的项目。');
      return false;
    }
    const copyFullPath = window.lingBuilder?.shell?.copyFullPath;
    if (!copyFullPath) {
      appendEditorTransactionLog('【复制路径错误】当前运行环境不支持复制项目完整路径。');
      return false;
    }
    const result = await copyFullPath({ kind: 'project', relativePath: getSolutionProjectDirectory(project) });
    appendEditorTransactionLog(result.ok
      ? `【复制路径】已复制项目“${project.name}”完整路径：${result.path}`
      : `【复制路径错误】${result.error || '复制项目完整路径失败。'}`);
    return result.ok;
  }, [activeProjectId, solution.projects, solution.startupProjectId]);

  // Real window designer build task (F5)
  const handleRunBuild = useCallback(async (): Promise<boolean> => {
    if (activeSolutionProject.type === 'windows-dll' || activeSolutionProject.type === 'windows-console') {
      if (editorOperationRef.current) {
        appendEditorTransactionLog(`【F5】已有${getEditorOperationLabel(editorOperationRef.current)}任务正在进行，本次运行请求未重复执行。`);
        return false;
      }
      editorOperationRef.current = 'build';
      setIsBuilding(true);
      try {
        if (!await saveWorkspaceCore('构建前保存', true)) {
          appendEditorTransactionLog(activeSolutionProject.type === 'windows-console'
            ? '【F5】控制台源码保存未完成，已取消构建。'
            : '【F5】DLL 源码保存未完成，已取消构建。');
          return false;
        }
        // 控制台项目 F5 = 生成并运行：编译成功后由本地服务启动 exe，输出经 run.log 进输出面板。
        return await handleSolutionBuildCommand('build', activeProjectId, activeSolutionProject.type === 'windows-console');
      } finally {
        if (editorOperationRef.current === 'build') editorOperationRef.current = null;
        setIsBuilding(false);
      }
    }
    if (editorOperationRef.current) {
      appendEditorTransactionLog(`【F5】已有${getEditorOperationLabel(editorOperationRef.current)}任务正在进行，本次运行请求未重复执行。`);
      return false;
    }
    editorOperationRef.current = 'build';
    buildStartedRef.current = false;
    const buildRequestId = ++buildRequestIdRef.current;
    setIsBuilding(true);

    const saved = await saveWorkspaceCore('F5 构建前保存', true);
    if (!saved) {
      editorOperationRef.current = null;
      setIsBuilding(false);
      appendEditorTransactionLog('【F5】保存未完成，已取消构建，磁盘和运行程序均未使用旧草稿。');
      return false;
    }
    if (buildRequestId !== buildRequestIdRef.current || editorOperationRef.current !== 'build') {
      setIsBuilding(false);
      return false;
    }

    if (buildIntervalRef.current) {
      clearInterval(buildIntervalRef.current);
      buildIntervalRef.current = null;
    }

    commitPanelVisible(true);
    setActiveTabInBottom('output');
    setBuildLogs(prev => [
      ...prev,
      `> [${new Date().toLocaleTimeString()}] 【F5】正在根据当前中文源码和界面模型生成并运行...`
    ]);

    try {
      // Read the same persisted designer snapshot used by saveWorkspaceCore so
      // a just-finished designer edit cannot be replaced by a stale React
      // render when F5 is pressed immediately afterward.
       const currentDesignerState = readWindowDesignerState(activeProjectId);
      const activeWindow = currentDesignerState.project.windows.find(window => window.id === currentDesignerState.activeWindowId)
        || currentDesignerState.project.windows[0];
      const sourceSnapshot = requestWindowDesignerLingCppSource(
        currentDesignerState.activeWindowId,
        activeWindow?.fileName,
        activeWindow?.className
      );
      const response = await fetchWithSdkDependencies(() => fetch('/api/window-designer/build-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project: currentDesignerState.project,
          activeWindowId: currentDesignerState.activeWindowId,
          lingCppSourceCode: sourceSnapshot.sourceCode,
          lingCppSourceFilePath: sourceSnapshot.filePath,
          lingCppSources: sourceSnapshot.sources,
          run: true
        })
      }));
      const result = await response.json().catch(() => ({}));
      if (buildRequestId !== buildRequestIdRef.current || editorOperationRef.current !== 'build') return true;

      const logs: string[] = Array.isArray(result.logs) ? result.logs : [];
      if (logs.length > 0) {
        setBuildLogs(previous => [
          ...previous,
          ...logs.map(message => `> [${new Date().toLocaleTimeString()}] ${message}`)
        ]);
      }
      window.dispatchEvent(new CustomEvent('lingbuilder-compiler-diagnostics', {
        detail: { diagnostics: Array.isArray(result.compilerDiagnostics) ? result.compilerDiagnostics : [] }
      }));
      if (!response.ok || !result.ok) {
        throw new Error(result.error || result.stage || '原生 C++ 编译运行失败。');
      }
      setActiveTabInBottom('debug_logs');
      return true;
    } catch (error) {
      if (buildRequestId !== buildRequestIdRef.current) return true;
      appendEditorTransactionLog(`【F5错误】${error instanceof Error ? error.message : '原生 C++ 编译运行失败。'}`);
      return false;
    } finally {
      if (buildRequestId === buildRequestIdRef.current) {
        if (editorOperationRef.current === 'build') editorOperationRef.current = null;
        setIsBuilding(false);
      }
    }
  }, [activeProjectId, activeSolutionProject.type, appendEditorTransactionLog, handleSolutionBuildCommand, saveWorkspaceCore]);

  // 动态库输出项目专用「生成」：保存后走解决方案生成链路编译 DLL（.dll + 导入库 .lib），不启动运行。
  const handleGenerateDllOutput = useCallback(async (): Promise<boolean> => {
    if (editorOperationRef.current) {
      appendEditorTransactionLog(`【生成】已有${getEditorOperationLabel(editorOperationRef.current)}任务正在进行，本次生成请求未重复执行。`);
      return false;
    }
    editorOperationRef.current = 'build';
    setIsBuilding(true);
    try {
      if (!await saveWorkspaceCore('DLL 生成前保存', true)) {
        appendEditorTransactionLog('【生成】源码保存未完成，已取消生成，磁盘不会使用旧草稿。');
        return false;
      }
      appendEditorTransactionLog('【生成】正在编译动态库项目（输出 .dll + 导入库 .lib，不运行）...');
      return await handleSolutionBuildCommand('build', activeProjectId);
    } finally {
      if (editorOperationRef.current === 'build') editorOperationRef.current = null;
      setIsBuilding(false);
    }
  }, [activeProjectId, appendEditorTransactionLog, handleSolutionBuildCommand, saveWorkspaceCore]);

  // 编译当前项目（工具栏按钮与「项目」菜单共用）：build/rebuild 先保存再编，clean 只清产物不需保存。
  const handleCurrentProjectBuildCommand = useCallback(async (command: 'build' | 'clean' | 'rebuild'): Promise<boolean> => {
    if (editorOperationRef.current) {
      appendEditorTransactionLog(`【编译】已有${getEditorOperationLabel(editorOperationRef.current)}任务正在进行，本次请求未重复执行。`);
      return false;
    }
    if (command === 'clean') {
      return await handleSolutionBuildCommand('clean', activeProjectId);
    }
    editorOperationRef.current = 'build';
    setIsBuilding(true);
    try {
      if (!await saveWorkspaceCore('编译当前项目前保存', true)) {
        appendEditorTransactionLog('【编译】源码保存未完成，已取消编译，磁盘不会使用旧草稿。');
        return false;
      }
      return await handleSolutionBuildCommand(command, activeProjectId);
    } finally {
      if (editorOperationRef.current === 'build') editorOperationRef.current = null;
      setIsBuilding(false);
    }
  }, [activeProjectId, appendEditorTransactionLog, handleSolutionBuildCommand, saveWorkspaceCore]);

  const handleStartNativeDebug = useCallback(async (): Promise<boolean> => {
    if (editorOperationRef.current) return false;
    editorOperationRef.current = 'build'; setIsBuilding(true);
    try {
      if (!await saveWorkspaceCore('原生调试前保存', true)) return false;
      commitPanelVisible(true); setActiveTabInBottom('debug_logs'); setDebugLogs(['正在构建 Debug 目标并启动原生调试适配器…']);
      const response = await fetch('/api/debug/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: activeProjectId, breakpoints: debugBreakpoints, stopAtEntry: debugBreakpoints.length === 0 })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error || '启动原生调试失败。');
      setNativeDebugSession(result.session); setDebugLogs(result.session.logs || []); return true;
    } catch (error) {
      setDebugLogs(previous => [...previous, `启动失败：${error instanceof Error ? error.message : String(error)}`]); return false;
    } finally { editorOperationRef.current = null; setIsBuilding(false); }
  }, [activeProjectId, debugBreakpoints, saveWorkspaceCore]);

  const handleDebugControl = useCallback(async (action: 'continue' | 'next' | 'step-in' | 'step-out'): Promise<boolean> => {
    try {
      const response = await fetch(`/api/debug/${action}`, { method: 'POST' }); const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error || '调试控制失败。'); setNativeDebugSession(result.session); return true;
    } catch (error) { setDebugLogs(previous => [...previous, `调试控制失败：${error instanceof Error ? error.message : String(error)}`]); return false; }
  }, []);

  // Stop the active build request and the managed native process (Shift+F5).
  const handleStopBuild = useCallback(async (): Promise<boolean> => {
    if (buildIntervalRef.current) {
      clearInterval(buildIntervalRef.current);
      buildIntervalRef.current = null;
    }
    if (buildLaunchTimeoutRef.current !== null) {
      window.clearTimeout(buildLaunchTimeoutRef.current);
      buildLaunchTimeoutRef.current = null;
    }
    if (buildDispatchTimeoutRef.current !== null) {
      window.clearTimeout(buildDispatchTimeoutRef.current);
      buildDispatchTimeoutRef.current = null;
    }
    buildRequestIdRef.current += 1;
    buildStartedRef.current = false;
    if (editorOperationRef.current === 'build') editorOperationRef.current = null;
    setIsBuilding(false);
    try {
      await fetch('/api/debug/stop', { method: 'POST' }).catch(() => undefined);
      const response = await fetch('/api/window-designer/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok === false) {
        throw new Error(result.error || '停止运行进程失败。');
      }
      setBuildLogs(prev => [
        ...prev,
        result.stopped || (Array.isArray(result.cancelledBuilds) && result.cancelledBuilds.length > 0)
          ? `> [${new Date().toLocaleTimeString()}] 🔴 ${result.message || '已取消生成任务并终止所有受控运行进程。'}`
          : `> [${new Date().toLocaleTimeString()}] 【停止】${result.message || '当前没有正在生成或运行的受控任务。'}`
      ]);
      return true;
    } catch (error) {
      setBuildLogs(prev => [
        ...prev,
        `> [${new Date().toLocaleTimeString()}] 【停止错误】${error instanceof Error ? error.message : '停止运行进程失败。'}`
      ]);
      return false;
    }
  }, []);

  const showDiffViewMode = useCallback((mode: DiffViewMode): boolean => {
    window.dispatchEvent(new CustomEvent(DIFF_VIEW_MODE_CHANGE_EVENT, { detail: { mode } }));
    return true;
  }, []);

  const workbenchCommandHandlersRef = useRef<Record<string, (...args: unknown[]) => unknown | Promise<unknown>>>({});
  workbenchCommandHandlersRef.current = {
    showCommands: openCommandPalette,
    openSettings: openSettingsDialog,
    configureProjectBuildPaths: (projectId?: unknown) => openProjectBuildPathsDialog(typeof projectId === 'string' ? projectId : undefined),
    configureProjectEmbeddedResources: (projectId?: unknown) => openEmbeddedResourcesDialog(typeof projectId === 'string' ? projectId : undefined),
    findInFiles: () => openWorkspaceSearch('search'),
    replaceInFiles: () => openWorkspaceSearch('replace'),
    openWorkspace: handleOpenWorkspace,
    openLcppSourcePackage: handleOpenLcppSourcePackage,
    exportLcppSourcePackage: (projectId?: unknown) => handleExportLcppSourcePackage(typeof projectId === 'string' ? projectId : undefined),
    exportInstaller: (projectId?: unknown) => handleExportInstaller(typeof projectId === 'string' ? projectId : undefined),
    openProjectGlobalVariables: (projectId?: unknown) => handleOpenProjectGlobalVariables(typeof projectId === 'string' ? projectId : activeProjectIdRef.current),
    openProjectDataTypes: (projectId?: unknown) => handleOpenProjectDataTypes(typeof projectId === 'string' ? projectId : activeProjectIdRef.current),
    openProjectDllCommands: (projectId?: unknown) => handleOpenProjectDllCommands(typeof projectId === 'string' ? projectId : activeProjectIdRef.current),
    openProjectCppSourceLibrary: (projectId?: unknown) => handleOpenProjectCppSourceLibrary(typeof projectId === 'string' ? projectId : activeProjectIdRef.current),
    createFunctionLibrary: (projectId?: unknown) => handleCreateFunctionLibrary(typeof projectId === 'string' ? projectId : activeProjectIdRef.current),
    pasteFunctionLibrary: (projectId?: unknown) => handlePasteFunctionLibrary(typeof projectId === 'string' ? projectId : activeProjectIdRef.current),
    closeSolution: handleCloseCurrentSolution,
    save: () => handleSaveWorkspace(),
    adaptNativeCpp: (projectFile?: unknown) => handleAdaptNativeCppFile(projectFile),
    undo: () => handleToolbarAction('undo'),
    redo: () => handleToolbarAction('redo'),
    run: handleRunBuild,
    stop: handleStopBuild,
    solutionBuild: () => handleSolutionBuildCommand('build'),
    solutionRebuild: () => handleSolutionBuildCommand('rebuild'),
    solutionClean: () => handleSolutionBuildCommand('clean'),
    solutionBuildProject: () => handleCurrentProjectBuildCommand('build'),
    solutionRebuildProject: () => handleCurrentProjectBuildCommand('rebuild'),
    solutionCleanProject: () => handleCurrentProjectBuildCommand('clean'),
    copySolutionFullPath: handleCopySolutionFullPath,
    copyProjectFullPath: (projectId?: unknown) => handleCopyProjectFullPath(typeof projectId === 'string' ? projectId : undefined),
    environmentCheck: handleEnvCheck,
    environmentRepair: () => { setShowEnvironmentRepairCenter(true); return true; },
    openCliGuide: () => { setShowCliGuide(true); return true; },
    openAccountLogin: () => { void requestCloudAccountLogin({ initialMode: 'login' }); return true; },
    openAccountRegister: () => { void requestCloudAccountLogin({ initialMode: 'register' }); return true; },
    openAccountResetPassword: () => { void requestCloudAccountLogin({ initialMode: 'reset' }); return true; },
    openAccountLogout: () => { void signOutCloudAccount(); return true; },
    openHelpCenter: () => { setShowHelpCenter(true); return true; },
    openSponsor: () => { setShowSponsorDialog(true); return true; },
    openQQGroup: async () => {
      const openQQGroup = window.lingBuilder?.community?.openQQGroup;
      if (!openQQGroup) {
        // 兼容旧版 preload 和 Web 原型；Electron 主进程会通过
        // setWindowOpenHandler 把该固定链接交给系统默认浏览器。
        const opened = window.open(LINGBUILDER_QQ_GROUP_URL, '_blank', 'noopener,noreferrer');
        if (!opened) {
          appendEditorTransactionLog('【交流QQ群】无法打开系统默认浏览器，请检查浏览器弹窗权限。');
          return false;
        }
        return true;
      }
      const error = await openQQGroup();
      if (error) appendEditorTransactionLog(`【交流QQ群】${error}`);
      return !error;
    },
    openFeedbackIssue: async (target?: unknown) => {
      const channel = target === 'github' ? 'github' : 'gitee';
      const url = channel === 'github' ? LINGBUILDER_GITHUB_ISSUES_URL : LINGBUILDER_GITEE_ISSUES_URL;
      const channelLabel = channel === 'github' ? 'GitHub Issues' : 'Gitee Issues';
      const openIssue = window.lingBuilder?.community?.openIssue;
      if (!openIssue) {
        // 兼容旧版 preload 和 Web 原型；Electron 主进程会通过
        // setWindowOpenHandler 把该固定链接交给系统默认浏览器。
        const opened = window.open(url, '_blank', 'noopener,noreferrer');
        if (!opened) {
          appendEditorTransactionLog(`【${channelLabel}】无法打开系统默认浏览器，请检查浏览器弹窗权限。`);
          return false;
        }
        return true;
      }
      const error = await openIssue(channel);
      if (error) appendEditorTransactionLog(`【${channelLabel}】${error}`);
      return !error;
    },
    openAbout: () => { setShowAboutModal(true); return true; },
    checkForUpdates: async () => {
      setUpdateCheckState({ status: 'checking' });
      const check = window.lingBuilder?.updates?.check;
      if (!check) { setUpdateCheckState({ status: 'error', error: '当前环境不支持在线检查更新。' }); return true; }
      try {
        // 手动检查不受「跳过此版本」与自动检查开关限制：用户主动发起就给出明确结果。
        // 检查渠道跟随账号身份：Pro 会员检查预览版，普通用户（含未登录）检查稳定版；
        // 云端对 preview 渠道按 Pro 会员资格做可选鉴权，资格不符时静默回落 stable，不会弹错误。
        const channel = cloudAccountSession.pro ? 'preview' : 'stable';
        const result = await check({ channel });
        if (!result.ok) { setUpdateCheckState({ status: 'error', error: result.error || '检查更新失败。' }); return true; }
        setUpdateBadgePayload(result.hasUpdate ? result : null);
        setShowUpdateBadgePanel(false);
        if (result.hasUpdate) {
          void mergeUpdateAttemptNotice(createUpdateDialogInfo(result)).then(info => setUpdateCheckState(info));
        } else {
          setUpdateCheckState({ status: 'latest', latestVersion: result.latestVersion });
        }
      } catch (error) {
        setUpdateCheckState({ status: 'error', error: error instanceof Error ? error.message : String(error) });
      }
      return true;
    },
    openGitChanges: () => {
      window.dispatchEvent(new CustomEvent('lingbuilder-open-git-changes'));
      return true;
    },
    gitExecute: async (requestedOperation?: unknown, requestedPayload?: unknown) => {
      if (typeof requestedOperation !== 'string') {
        window.dispatchEvent(new CustomEvent('lingbuilder-open-git-changes'));
        return true;
      }
      const payload = requestedPayload && typeof requestedPayload === 'object'
        ? requestedPayload as Record<string, unknown>
        : {};
      const result = await sourceControlService.execute(requestedOperation as SourceControlMutation, payload);
      await refreshSourceControlStatus();
      return result;
    },
    toggleSidebar: toggleSidebarVisibility,
    togglePanel: toggleBottomPanelVisibility,
    toggleTheme: toggleWorkbenchTheme,
    createProject: openProjectTypeDialog,
    createSolutionFolder: handleCreateSolutionFolder,
    moveProjectToSolutionFolder: (requestedProjectId?: unknown, requestedFolderId?: unknown) => {
      const projectId = typeof requestedProjectId === 'string' ? requestedProjectId.trim() : '';
      const folderId = typeof requestedFolderId === 'string' && requestedFolderId.trim() ? requestedFolderId.trim() : null;
      return projectId ? handleMoveProjectToSolutionFolder(projectId, folderId) : false;
    },
    renameSolutionProject: (requestedProjectId?: unknown) => {
      const projectId = typeof requestedProjectId === 'string' && requestedProjectId.trim()
        ? requestedProjectId.trim()
        : activeProjectId;
      return projectId ? handleRenameSolutionProject(projectId) : false;
    },
    addProjectResource: (requestedProjectId?: unknown) => {
      const projectId = typeof requestedProjectId === 'string' && requestedProjectId.trim()
        ? requestedProjectId.trim()
        : activeProjectId || solution.startupProjectId || solution.projects[0]?.id;
      return projectId
        ? selectAndImportDesignerImage(projectId)
        : Promise.resolve<DesignerImageImportResult>({ ok: false, error: '当前解决方案中没有可添加资源的项目。' });
    },
    addProjectCppSource: async (requestedProjectId?: unknown) => {
      const projectId = typeof requestedProjectId === 'string' && requestedProjectId.trim()
        ? requestedProjectId.trim()
        : activeProjectId || solution.startupProjectId || solution.projects[0]?.id;
      if (!projectId) return;
      const result = await selectAndImportCppSourceFiles(projectId);
      if (result.canceled) return;
      if (!result.ok) {
        await requestWorkbenchAlert({ title: '添加 C++ 源码失败', description: result.error || '复制到项目失败。', confirmLabel: '知道了' });
        return;
      }
      const importedNames = (result.relativePaths || []).map(item => item.split('/').pop() || item).join('、');
      appendEditorTransactionLog(`【C++ 源码库】已导入：${importedNames}；请在「C++ 源码库」声明里用「源码 = ${result.relativePaths?.[0] || ''}」引用并声明命令。`);
      (result.notes || []).forEach(note => appendEditorTransactionLog(`【C++ 源码库】${note}`));
      await handleOpenProjectCppSourceLibrary(projectId);
    },
    copyEmbeddedResourceName: async (payload?: unknown) => {
      const name = typeof (payload as { name?: unknown })?.name === 'string' ? String((payload as { name: string }).name).trim() : '';
      if (!name) return false;
      await navigator.clipboard.writeText(name);
      appendEditorTransactionLog(`【内嵌资源】已复制逻辑名：${name}（可直接贴进 资源_取文本 / 资源_取字节集 等命令）`);
      return true;
    },
    copyEmbeddedResourceSource: async (payload?: unknown) => {
      const file = typeof (payload as { file?: unknown })?.file === 'string' ? String((payload as { file: string }).file).trim() : '';
      if (!file) return false;
      await navigator.clipboard.writeText(file);
      appendEditorTransactionLog(`【内嵌资源】已复制源文件路径：${file}`);
      return true;
    },
    openEmbeddedResourceSource: async (payload?: unknown) => {
      const file = typeof (payload as { file?: unknown })?.file === 'string' ? String((payload as { file: string }).file).trim() : '';
      if (!file) return false;
      const target = filesRef.current.find(candidate => candidate.path === file);
      if (!target) {
        appendEditorTransactionLog(`【内嵌资源】源文件 ${file} 不是文本文件，无法在编辑器中打开；可在「内嵌资源」组里查看或改用「配置项目内嵌资源」。`);
        return false;
      }
      return handleSelectFile(target);
    },
    copyProjectResourcePath: async (requestedPath?: unknown) => {
      const relativePath = typeof requestedPath === 'string' ? requestedPath.trim() : '';
      if (!relativePath) return false;
      await navigator.clipboard.writeText(relativePath);
      return true;
    },
    deleteProjectResource: async (requestedProjectId?: unknown, requestedPath?: unknown, requestedConfirmed?: unknown): Promise<DesignerImageDeleteResult> => {
      const projectId = typeof requestedProjectId === 'string' ? requestedProjectId.trim() : '';
      const relativePath = typeof requestedPath === 'string' ? requestedPath.trim() : '';
      if (!projectId || !relativePath) return { status: 'error', error: '缺少项目或图片资源路径。' };
      return deleteDesignerImageResource(projectId, relativePath, requestedConfirmed === true);
    },
    diffEdit: () => showDiffViewMode('chinese'),
    diffSplit: () => showDiffViewMode('split'),
    diffUnified: () => showDiffViewMode('unified'),
    splitEditorRight: () => splitActiveEditor('horizontal'),
    splitEditorDown: () => splitActiveEditor('vertical'),
    moveEditorToSecondGroup: () => movePrimaryTabToSecondary(),
    restoreSingleEditorGroup
  };

  const blockingDialogOpen = showCloseConfirmModal
    || showAboutModal
    || Boolean(updateCheckState)
    || showHelpCenter
    || showSponsorDialog
    || showCustomModal
    || showCreateProjectDialog
    || showProjectTypeDialog
    || Boolean(solutionNameOperation)
    || showEnvironmentRepairCenter
    || showCliGuide
    || Boolean(pendingDesignerEventEdit)
    || Boolean(workspaceSearchMode)
    || Boolean(workbenchDialog);
  commandContextRef.current = {
    'workspace.open': true,
    'workbench.commandPaletteOpen': showCommandPalette,
    'workbench.settingsOpen': showSettingsDialog,
    'workbench.environmentRepairOpen': showEnvironmentRepairCenter,
    'workbench.cliGuideOpen': showCliGuide,
    'workbench.helpCenterOpen': showHelpCenter,
    'workbench.workspaceSearchOpen': Boolean(workspaceSearchMode),
    'editor.multipleGroups': editorGroupLayout.groups.length > 1,
    'workbench.blockingDialogOpen': blockingDialogOpen,
    'workbench.modalOpen': showCommandPalette || showSettingsDialog || Boolean(projectBuildPathsState) || Boolean(projectBuildPropertiesState) || Boolean(embeddedResourcesDialog) || blockingDialogOpen,
    'operation.saving': isSaving,
    'operation.building': isBuilding,
    'operation.busy': Boolean(editorOperationRef.current) || projectFilesLoading,
    'project.dllOutput': activeProjectIsDllOutput,
    'editor.canUndo': editorState.canUndo,
    'editor.canRedo': editorState.canRedo,
    'editor.readOnly': editorState.readOnly,
    'editor.surface': editorState.surface,
    'view.sidebarVisible': showLeftSidebar,
    'view.panelVisible': showBottomPanel,
    'workbench.darkTheme': isDarkMode,
    ...(editorState.surface === 'designer' ? designerCommandContextRef.current : {})
  };

  useEffect(() => {
    const commands = commandServiceRef.current;
    commands.clearDiagnostics();
    const bindings = (id: string, defaults: readonly string[]) => getWorkbenchCommandKeybindings(id, defaults, shortcutOverrides);
    const registration = commands.registerCommands([
      {
        id: 'workbench.action.showCommands',
        title: '显示命令面板',
        aliases: ['Show Command Palette', 'commands', 'command palette'],
        category: '视图',
        description: '搜索并执行所有已注册的 LingBuilder 命令。',
        keybindings: bindings('workbench.action.showCommands', WORKBENCH_DEFAULT_KEYBINDINGS['workbench.action.showCommands']),
        when: '!workbench.commandPaletteOpen && !workbench.settingsOpen && !workbench.blockingDialogOpen',
        order: 1,
        handler: () => workbenchCommandHandlersRef.current.showCommands()
      },
      {
        id: 'workbench.action.openSettings',
        title: '打开设置',
        aliases: ['Open Settings', 'preferences', 'options'],
        category: '首选项',
        description: '编辑用户设置、工作区设置和键盘快捷键。',
        keybindings: bindings('workbench.action.openSettings', WORKBENCH_DEFAULT_KEYBINDINGS['workbench.action.openSettings']),
        when: '!workbench.commandPaletteOpen && !workbench.settingsOpen && !workbench.blockingDialogOpen',
        order: 2,
        handler: () => workbenchCommandHandlersRef.current.openSettings()
      },
      {
        id: 'workbench.action.project.configureEmbeddedResources',
        title: '配置项目内嵌资源',
        aliases: ['Configure Embedded Resources', 'embedded resources', '内嵌资源', '资源内嵌'],
        category: '项目',
        description: '编辑项目内嵌资源清单：构建期以 RCDATA 打进 EXE，运行期用 资源_* 命令按逻辑名读取。',
        when: '!workbench.modalOpen',
        order: 4,
        handler: () => workbenchCommandHandlersRef.current.configureProjectEmbeddedResources()
      },
      {
        id: 'workbench.action.project.copyEmbeddedResourceName',
        title: '内嵌资源：复制逻辑名',
        aliases: ['Copy Embedded Resource Name', 'copy resource name', '复制资源名'],
        category: '项目',
        description: '复制内嵌资源的逻辑名（运行期 资源_* 命令按它读取）。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 5,
        handler: (_context, payload) => workbenchCommandHandlersRef.current.copyEmbeddedResourceName(payload)
      },
      {
        id: 'workbench.action.project.copyEmbeddedResourceSource',
        title: '内嵌资源：复制源文件路径',
        aliases: ['Copy Embedded Resource Source Path', 'copy resource source', '复制资源源文件路径'],
        category: '项目',
        description: '复制内嵌资源源文件的工作区相对路径。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 6,
        handler: (_context, payload) => workbenchCommandHandlersRef.current.copyEmbeddedResourceSource(payload)
      },
      {
        id: 'workbench.action.project.openEmbeddedResourceSource',
        title: '内嵌资源：打开源文件',
        aliases: ['Open Embedded Resource Source', 'open resource source', '打开资源源文件'],
        category: '项目',
        description: '在主编辑器里打开内嵌资源的源文件（仅文本类素材）。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 7,
        handler: (_context, payload) => workbenchCommandHandlersRef.current.openEmbeddedResourceSource(payload)
      },
      {
        id: 'workbench.action.configureProjectBuildPaths',
        title: '项目构建目录',
        aliases: ['Build Output Directories', 'output directory', '构建输出目录', '生成源码目录'],
        category: '项目',
        description: '自定义构建目录与生成源码目录，支持 $(ProjectId)、$(Platform) 等宏。',
        when: '!workbench.modalOpen',
        order: 3,
        handler: () => workbenchCommandHandlersRef.current.configureProjectBuildPaths()
      },
      {
        id: 'workbench.action.files.openWorkspace',
        title: '打开工作区',
        aliases: ['Open Workspace'],
        category: '文件',
        keybindings: bindings('workbench.action.files.openWorkspace', WORKBENCH_DEFAULT_KEYBINDINGS['workbench.action.files.openWorkspace']),
        when: '!workbench.modalOpen',
        order: 10,
        handler: () => workbenchCommandHandlersRef.current.openWorkspace()
      },
      {
        id: 'workbench.action.files.openLcppSourcePackage',
        title: '打开 LCPP 源码包',
        aliases: ['Open LCPP Source Package', 'Import LCPP Package'],
        category: '文件',
        description: '校验源码包完整性，导入为独立工作区并直接打开。',
        when: '!workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 10,
        handler: () => workbenchCommandHandlersRef.current.openLcppSourcePackage()
      },
      {
        id: 'workbench.action.project.openGlobalVariables',
        title: '项目：打开项目变量与常量',
        aliases: ['Open Project Global Variables', 'Global Variables'],
        category: '文件',
        description: '打开当前 Visual C++ 项目的固定变量与常量文件。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 11,
        handler: (_context, projectId) => workbenchCommandHandlersRef.current.openProjectGlobalVariables(projectId)
      },
      {
        id: 'workbench.action.project.openDataTypes',
        title: '项目：打开自定义数据类型',
        aliases: ['Open Project Data Types', 'Custom Data Types'],
        category: '文件',
        description: '打开当前项目的记录型自定义数据类型编辑器。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 12,
        handler: (_context, projectId) => workbenchCommandHandlersRef.current.openProjectDataTypes(projectId)
      },
      {
        id: 'workbench.action.project.openDllCommands',
        title: '项目：打开 DLL 命令声明',
        aliases: ['Open Project DLL Commands', 'DLL Commands'],
        category: '文件',
        description: '声明项目自带 DLL 的导出函数为中文命令，构建时自动链接并部署 DLL。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 12,
        handler: (_context, projectId) => workbenchCommandHandlersRef.current.openProjectDllCommands(projectId)
      },
      {
        id: 'workbench.action.project.openCppSourceLibrary',
        title: '项目：打开 C++ 源码库',
        aliases: ['Open Project C++ Source Library', 'C++ Source Library'],
        category: '文件',
        description: '把别人写好的 C++ 源码（.h/.cpp）声明为中文命令，源码直接并入生成的工程一起编译。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 12,
        handler: (_context, projectId) => workbenchCommandHandlersRef.current.openProjectCppSourceLibrary(projectId)
      },
      {
        id: 'workbench.action.project.createFunctionLibrary',
        title: '项目：新建功能库',
        aliases: ['Create Function Library', 'New Reusable LCPP'],
        category: '文件',
        description: '在当前项目的“功能”目录新建无状态、可复用的 .lcpp 功能库。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 13,
        handler: (_context, projectId) => workbenchCommandHandlersRef.current.createFunctionLibrary(projectId)
      },
      {
        id: 'workbench.action.project.pasteFunctionLibrary',
        title: '项目：粘贴功能库',
        aliases: ['Paste Function Library', 'Copy LCPP Between Projects'],
        category: '文件',
        description: '预览依赖后，把剪贴板中的功能库复制为当前项目的独立源码副本。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 14,
        handler: (_context, projectId) => workbenchCommandHandlersRef.current.pasteFunctionLibrary(projectId)
      },
      ...(['lingcpp.dataType.add', 'lingcpp.dataType.update', 'lingcpp.dataType.delete', 'lingcpp.dataType.move', 'lingcpp.dataField.add', 'lingcpp.dataField.update', 'lingcpp.dataField.delete', 'lingcpp.dataField.move'] as const).map(id => ({
        id,
        title: `内部：${id}`,
        category: '内部',
        when: 'false',
        handler: (_context: unknown, sourceCode: unknown, edit: unknown) => executeProjectDataTypeCommand(id, String(sourceCode || ''), edit as LingCppAstEdit)
      })),
      {
        id: 'lingcpp.global.add', title: '内部：添加项目全局变量', category: '内部', when: 'false',
        handler: (_context, sourceCode, edit) => executeProjectGlobalVariableCommand('lingcpp.global.add', String(sourceCode || ''), edit as LingCppAstEdit)
      },
      {
        id: 'lingcpp.global.update', title: '内部：更新项目全局变量', category: '内部', when: 'false',
        handler: (_context, sourceCode, edit) => executeProjectGlobalVariableCommand('lingcpp.global.update', String(sourceCode || ''), edit as LingCppAstEdit)
      },
      {
        id: 'lingcpp.global.delete', title: '内部：删除项目全局变量', category: '内部', when: 'false',
        handler: (_context, sourceCode, edit) => executeProjectGlobalVariableCommand('lingcpp.global.delete', String(sourceCode || ''), edit as LingCppAstEdit)
      },
      {
        id: 'lingcpp.constant.add', title: '项目常量：新增', category: '项目', description: '打开“项目常量”页签并定位到新增行。', when: 'workspace.open && !workbench.modalOpen',
        handler: (_context, sourceCode, edit) => {
          if (typeof sourceCode === 'string' && edit) return executeProjectGlobalVariableCommand('lingcpp.constant.add', sourceCode, edit as LingCppAstEdit);
          const opened = workbenchCommandHandlersRef.current.openProjectGlobalVariables();
          void Promise.resolve(opened).then(() => window.requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('lingcpp-project-constant-command', { detail: { action: 'add' } }))));
          return opened;
        }
      },
      {
        id: 'lingcpp.constant.update', title: '项目常量：编辑', category: '项目', description: '打开项目常量页签，在表格中编辑名称、类型、值或备注。', when: 'workspace.open && !workbench.modalOpen',
        handler: (_context, sourceCode, edit) => {
          if (typeof sourceCode === 'string' && edit) return executeProjectGlobalVariableCommand('lingcpp.constant.update', sourceCode, edit as LingCppAstEdit);
          const opened = workbenchCommandHandlersRef.current.openProjectGlobalVariables();
          void Promise.resolve(opened).then(() => window.requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('lingcpp-project-constant-command', { detail: { action: 'update' } }))));
          return opened;
        }
      },
      {
        id: 'lingcpp.constant.delete', title: '项目常量：删除', category: '项目', description: '打开项目常量页签；存在引用的常量不能直接删除。', when: 'workspace.open && !workbench.modalOpen',
        handler: (_context, sourceCode, edit) => {
          if (typeof sourceCode === 'string' && edit) return executeProjectGlobalVariableCommand('lingcpp.constant.delete', sourceCode, edit as LingCppAstEdit);
          const opened = workbenchCommandHandlersRef.current.openProjectGlobalVariables();
          void Promise.resolve(opened).then(() => window.requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('lingcpp-project-constant-command', { detail: { action: 'delete' } }))));
          return opened;
        }
      },
      {
        id: 'lingcpp.constant.findReferences', title: '项目常量：查找引用', category: '项目', description: '打开项目常量页签，从目标常量所在行查看全部引用。', when: 'workspace.open && !workbench.modalOpen',
        handler: (_context, workspaceFiles, constantName) => {
          if (Array.isArray(workspaceFiles) && constantName) return findProjectConstantReferences(workspaceFiles, String(constantName));
          const opened = workbenchCommandHandlersRef.current.openProjectGlobalVariables();
          void Promise.resolve(opened).then(() => window.requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('lingcpp-project-constant-command', { detail: { action: 'findReferences' } }))));
          return opened;
        }
      },
      {
        id: 'lingcpp.constant.rename', title: '项目常量：重命名', category: '项目', description: '打开项目常量页签；修改名称后预览并原子更新全部引用。', when: 'workspace.open && !workbench.modalOpen',
        handler: (_context, workspaceFiles, declarationFilePath, oldName, newName) => {
          if (Array.isArray(workspaceFiles) && declarationFilePath && oldName && newName) return createProjectConstantRenameProposal(workspaceFiles, String(declarationFilePath), String(oldName), String(newName));
          const opened = workbenchCommandHandlersRef.current.openProjectGlobalVariables();
          void Promise.resolve(opened).then(() => window.requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('lingcpp-project-constant-command', { detail: { action: 'rename' } }))));
          return opened;
        }
      },
      {
        id: 'workbench.action.project.exportLcppSourcePackage',
        title: '项目：一键导出 LCPP 源码包',
        aliases: ['Export LCPP Source Package', 'Share LCPP Source'],
        category: '文件',
        description: '导出源码、设计器、资源、项目依赖和第三方模块，供其他用户直接打开。',
        when: 'workspace.open && !workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 11,
        handler: (_context, projectId) => workbenchCommandHandlersRef.current.exportLcppSourcePackage(projectId)
      },
      {
        id: 'workbench.action.project.exportInstaller',
        title: '项目：导出安装包',
        aliases: ['Export Installer', 'NSIS Setup'],
        category: '文件',
        description: '把最近一次构建产物打包为 NSIS 安装程序（setup.exe），供他人一键安装。',
        when: 'workspace.open && !workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 12,
        handler: (_context, projectId) => workbenchCommandHandlersRef.current.exportInstaller(projectId)
      },
      {
        id: 'workbench.action.files.closeSolution',
        title: '关闭当前解决方案',
        aliases: ['Close Solution', 'Close Workspace'],
        category: '文件',
        description: '关闭当前解决方案并打开新的空白工作区，不删除原工作区文件。',
        when: 'workspace.open && !workbench.modalOpen',
        enabled: context => !context['operation.saving'] && !context['operation.building'] && !context['operation.busy'],
        order: 11,
        handler: () => workbenchCommandHandlersRef.current.closeSolution()
      },
      {
        id: 'workbench.action.files.save',
        title: '保存工作区',
        aliases: ['Save', 'Save Workspace'],
        category: '文件',
        keybindings: bindings('workbench.action.files.save', WORKBENCH_DEFAULT_KEYBINDINGS['workbench.action.files.save']),
        when: 'workspace.open && !workbench.modalOpen',
        enabled: context => !context['operation.saving'] && !context['operation.building'] && !context['operation.busy'],
        order: 12,
        handler: () => workbenchCommandHandlersRef.current.save()
      },
      {
        id: 'workbench.action.editor.undo',
        title: '编辑器：撤销',
        aliases: ['Undo', 'Editor Undo'],
        category: '编辑',
        description: '仅撤销当前文件模型中的上一步编辑，不影响其他标签。',
        keybindings: bindings('workbench.action.editor.undo', WORKBENCH_DEFAULT_KEYBINDINGS['workbench.action.editor.undo']),
        when: '!workbench.modalOpen',
        enabled: context => Boolean(context['editor.canUndo']) && !context['editor.readOnly'],
        order: 12,
        handler: () => workbenchCommandHandlersRef.current.undo()
      },
      {
        id: 'workbench.action.editor.redo',
        title: '编辑器：重做',
        aliases: ['Redo', 'Editor Redo'],
        category: '编辑',
        description: '仅重做当前文件模型中刚撤销的编辑。',
        keybindings: bindings('workbench.action.editor.redo', WORKBENCH_DEFAULT_KEYBINDINGS['workbench.action.editor.redo']),
        when: '!workbench.modalOpen',
        enabled: context => Boolean(context['editor.canRedo']) && !context['editor.readOnly'],
        order: 13,
        handler: () => workbenchCommandHandlersRef.current.redo()
      },
      {
        id: 'workbench.action.findInFiles',
        title: '在文件中查找',
        aliases: ['Find in Files', 'Workspace Search'],
        category: '编辑',
        description: '在当前文件、项目或整个工作区的已保存内容中搜索。',
        keybindings: bindings('workbench.action.findInFiles', WORKBENCH_DEFAULT_KEYBINDINGS['workbench.action.findInFiles']),
        when: '!workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 14,
        handler: () => workbenchCommandHandlersRef.current.findInFiles()
      },
      {
        id: 'workbench.action.replaceInFiles',
        title: '在文件中替换',
        aliases: ['Replace in Files', 'Workspace Replace'],
        category: '编辑',
        description: '选择搜索结果，预览后以可撤销事务替换工作区文件。',
        keybindings: bindings('workbench.action.replaceInFiles', WORKBENCH_DEFAULT_KEYBINDINGS['workbench.action.replaceInFiles']),
        when: '!workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 15,
        handler: () => workbenchCommandHandlersRef.current.replaceInFiles()
      },
      {
        id: 'workbench.action.project.create',
        title: '新建解决方案项目',
        aliases: ['Create Project', 'New Project'],
        category: '文件',
        when: '!workbench.modalOpen',
        order: 12,
        handler: () => workbenchCommandHandlersRef.current.createProject()
      },
      {
        id: CREATE_SOLUTION_FOLDER_COMMAND,
        title: '新建解决方案文件夹',
        aliases: ['Create Solution Folder', 'New Solution Folder'],
        category: '解决方案',
        description: '创建只用于整理项目的逻辑文件夹，不移动磁盘文件。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 13,
        handler: () => workbenchCommandHandlersRef.current.createSolutionFolder()
      },
      {
        id: MOVE_PROJECT_TO_SOLUTION_FOLDER_COMMAND,
        title: '移动项目到解决方案文件夹',
        aliases: ['Move Project to Solution Folder'],
        category: '解决方案',
        description: '更新项目的解决方案逻辑分组，不改变项目磁盘路径。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 14,
        handler: (_context, projectId, folderId) => workbenchCommandHandlersRef.current.moveProjectToSolutionFolder(projectId, folderId)
      },
      {
        id: RENAME_SOLUTION_PROJECT_COMMAND,
        title: '重命名项目',
        aliases: ['Rename Project'],
        category: '解决方案',
        description: '修改项目显示名称，保留项目 ID、磁盘目录、源码路径、引用和构建配置。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 15,
        handler: (_context, projectId) => workbenchCommandHandlersRef.current.renameSolutionProject(projectId)
      },
      {
        id: 'workbench.action.project.addImageResource',
        title: '项目：添加图片资源',
        aliases: ['Add Image Resource', 'Add Project Resource', 'Import Image'],
        category: '文件',
        description: '选择本地图片并复制到当前项目的 assets 资源目录。',
        when: 'workspace.open && !workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 13,
        handler: (_context, projectId) => workbenchCommandHandlersRef.current.addProjectResource(projectId)
      },
      {
        id: 'workbench.action.project.addCppSourceFiles',
        title: '项目：添加 C++ 源码…',
        aliases: ['Add C++ Source Files', 'Import C++ Source'],
        category: '文件',
        description: '选择本机 .h/.cpp 源码复制进项目 cpp/ 目录，配合「C++ 源码库」声明为中文命令。',
        when: 'workspace.open && !workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 13,
        handler: (_context, projectId) => workbenchCommandHandlersRef.current.addProjectCppSource(projectId)
      },
      {
        id: 'workbench.action.project.copyImageResourcePath',
        title: '项目：复制图片资源相对路径',
        aliases: ['Copy Image Resource Path', 'Copy Asset Path'],
        category: '文件',
        description: '复制图片资源在项目中的 assets 相对路径。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 14,
        handler: (_context, relativePath) => workbenchCommandHandlersRef.current.copyProjectResourcePath(relativePath)
      },
      {
        id: 'workbench.action.project.deleteImageResource',
        title: '项目：删除图片资源',
        aliases: ['Delete Image Resource', 'Delete Asset'],
        category: '文件',
        description: '删除项目 assets 目录中的图片资源；仍被设计器或源码引用时会先列出引用并要求确认。',
        when: 'workspace.open && !workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 14,
        handler: (_context, projectId, relativePath, confirmed) =>
          workbenchCommandHandlersRef.current.deleteProjectResource(projectId, relativePath, confirmed)
      },
      {
        id: 'workbench.action.project.adaptNativeCpp',
        title: '项目：原生 C++ 适配为中文工程',
        aliases: ['Adapt Native C++', 'Import C++ As Chinese Project'],
        category: '文件',
        description: '读取 C++ 源码文件并翻译生成新的中文工程，未识别语句保留为 @ 原生块；原文件不修改。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 15,
        handler: (_context, projectFile) => workbenchCommandHandlersRef.current.adaptNativeCpp(projectFile)
      },
      {
        id: 'workbench.action.build.run',
        title: '生成并运行当前项目',
        aliases: ['Run', 'Build and Run'],
        category: '生成',
        description: '按 F5 编译并运行当前项目；动态库（outputType: dll）项目不支持运行，请使用「生成解决方案」。',
        keybindings: bindings('workbench.action.build.run', WORKBENCH_DEFAULT_KEYBINDINGS['workbench.action.build.run']),
        when: '!workbench.modalOpen',
        enabled: context => !context['operation.busy'] && !context['project.dllOutput'],
        order: 20,
        handler: () => workbenchCommandHandlersRef.current.run()
      },
      {
        id: 'workbench.action.build.stop',
        title: '停止所有生成与运行任务',
        aliases: ['Stop', 'Stop Build'],
        category: '生成',
        keybindings: bindings('workbench.action.build.stop', WORKBENCH_DEFAULT_KEYBINDINGS['workbench.action.build.stop']),
        order: 21,
        handler: () => workbenchCommandHandlersRef.current.stop()
      },
      {
        id: 'workbench.action.solution.build',
        title: '生成解决方案',
        aliases: ['Build Solution'],
        category: '生成',
        when: '!workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 22,
        handler: () => workbenchCommandHandlersRef.current.solutionBuild()
      },
      {
        id: 'workbench.action.solution.rebuild',
        title: '重新生成解决方案',
        aliases: ['Rebuild Solution'],
        category: '生成',
        when: '!workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 23,
        handler: () => workbenchCommandHandlersRef.current.solutionRebuild()
      },
      {
        id: 'workbench.action.solution.clean',
        title: '清理解决方案',
        aliases: ['Clean Solution'],
        category: '生成',
        when: '!workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 24,
        handler: () => workbenchCommandHandlersRef.current.solutionClean()
      },
      {
        id: 'workbench.action.solution.buildProject',
        title: '编译当前项目',
        aliases: ['Build Project'],
        category: '生成',
        description: '只编译当前激活项目及其项目引用依赖，不影响解决方案中的其他项目；编译前自动保存，不运行。',
        when: '!workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 25,
        handler: () => workbenchCommandHandlersRef.current.solutionBuildProject()
      },
      {
        id: 'workbench.action.solution.rebuildProject',
        title: '重新生成当前项目',
        aliases: ['Rebuild Project'],
        category: '生成',
        description: '先清理再编译当前激活项目及其项目引用依赖，不影响解决方案中的其他项目；编译前自动保存。',
        when: '!workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 26,
        handler: () => workbenchCommandHandlersRef.current.solutionRebuildProject()
      },
      {
        id: 'workbench.action.solution.cleanProject',
        title: '清理当前项目',
        aliases: ['Clean Project'],
        category: '生成',
        description: '清理当前激活项目的编译产物，不影响解决方案中的其他项目。',
        when: '!workbench.modalOpen',
        enabled: context => !context['operation.busy'],
        order: 27,
        handler: () => workbenchCommandHandlersRef.current.solutionCleanProject()
      },
      {
        id: 'workbench.action.solution.copyFullPath',
        title: '解决方案：复制完整路径',
        aliases: ['Copy Solution Full Path'],
        category: '文件',
        description: '复制当前 .lbsln 解决方案文件的绝对路径。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 25,
        handler: () => workbenchCommandHandlersRef.current.copySolutionFullPath()
      },
      {
        id: 'workbench.action.project.copyFullPath',
        title: '项目：复制完整路径',
        aliases: ['Copy Project Full Path'],
        category: '文件',
        description: '复制当前项目所在目录的绝对路径。',
        when: 'workspace.open && !workbench.modalOpen',
        order: 26,
        handler: (_context, projectId) => workbenchCommandHandlersRef.current.copyProjectFullPath(projectId)
      },
      {
        id: 'workbench.action.environment.check',
        title: '检查开发环境',
        aliases: ['Environment Check', 'doctor'],
        category: '工具',
        when: '!workbench.modalOpen',
        order: 30,
        handler: () => workbenchCommandHandlersRef.current.environmentCheck()
      },
      {
        id: 'workbench.action.environment.repair',
        title: '打开环境修复中心',
        aliases: ['Environment Repair', 'Install Build Tools', 'repair dependencies'],
        category: '工具',
        description: '检测并通过微软官方安装程序修复 C++ Build Tools、Windows SDK、CMake 或 WebView2。',
        when: '!workbench.modalOpen',
        order: 31,
        handler: () => workbenchCommandHandlersRef.current.environmentRepair()
      },
      {
        id: 'workbench.action.help.openCliGuide',
        title: '帮助：打开 AI Bridge 连接中心',
        aliases: ['Open AI Bridge Center', 'Connect AI CLI', 'MCP Center', 'CLI Guide', 'command line help'],
        category: '帮助',
        description: '启动或停止 AI Bridge，一键连接外部 AI CLI，并管理 MCP、HTTP、权限、Token 与活动日志。',
        when: '!workbench.modalOpen',
        order: 32,
        handler: () => workbenchCommandHandlersRef.current.openCliGuide()
      },
      {
        id: 'workbench.action.account.login',
        title: '账号：登录 LingBuilder 账号',
        aliases: ['Login LingBuilder Account', 'Sign In', 'Cloud Account'],
        category: '账号',
        description: '登录 LingBuilder 云端账号；收费模块权益与体验计划都绑定该账号。',
        when: '!workbench.modalOpen',
        order: 31,
        handler: () => workbenchCommandHandlersRef.current.openAccountLogin()
      },
      {
        id: 'workbench.action.account.register',
        title: '账号：注册 LingBuilder 账号',
        aliases: ['Register LingBuilder Account', 'Sign Up', 'Create Account'],
        category: '账号',
        description: '注册 LingBuilder 云端账号，注册后需在邮箱中完成验证。',
        when: '!workbench.modalOpen',
        order: 32,
        handler: () => workbenchCommandHandlersRef.current.openAccountRegister()
      },
      {
        id: 'workbench.action.account.resetPassword',
        title: '账号：通过邮箱重置密码',
        aliases: ['Reset LingBuilder Password', 'Forgot Password'],
        category: '账号',
        description: '向注册邮箱发送重置令牌并设置新密码；重置后所有设备的登录状态都会注销。',
        when: '!workbench.modalOpen',
        order: 33,
        handler: () => workbenchCommandHandlersRef.current.openAccountResetPassword()
      },
      {
        id: 'workbench.action.account.logout',
        title: '账号：退出 LingBuilder 账号',
        aliases: ['Sign Out', 'Logout LingBuilder Account'],
        category: '账号',
        description: '退出当前云端账号；本地编辑、构建与导出功能不受影响。',
        when: '!workbench.modalOpen',
        order: 35,
        handler: () => workbenchCommandHandlersRef.current.openAccountLogout()
      },
      {
        id: 'workbench.action.help.openHelpCenter',
        title: '帮助：打开帮助中心与更新日志',
        aliases: ['Open Help Center', 'Release Notes', 'Changelog'],
        category: '帮助',
        description: '打开 LingBuilder 帮助中心，查看当前安装版本和内置更新日志。',
        when: '!workbench.modalOpen',
        order: 33,
        handler: () => workbenchCommandHandlersRef.current.openHelpCenter()
      },
      {
        id: 'workbench.action.help.openSponsor',
        title: '帮助：打开赞助二维码',
        aliases: ['Sponsor LingBuilder', 'Donation QR Code'],
        category: '帮助',
        description: '打开支付宝和微信赞助二维码。',
        when: '!workbench.modalOpen',
        order: 34,
        handler: () => workbenchCommandHandlersRef.current.openSponsor()
      },
      {
        id: 'workbench.action.help.openQQGroup',
        title: '帮助：打开交流QQ群',
        aliases: ['Open QQ Group', 'LingBuilder QQ Group'],
        category: '帮助',
        description: '在系统默认浏览器中打开 LingBuilder 交流QQ群链接。',
        when: '!workbench.modalOpen',
        order: 35,
        handler: () => workbenchCommandHandlersRef.current.openQQGroup()
      },
      {
        id: 'workbench.action.help.openFeedbackGitee',
        title: '帮助：反馈意见与提交 Bug（Gitee，国内）',
        aliases: ['Feedback Gitee', 'Submit Issue Gitee', 'Report Bug Gitee'],
        category: '帮助',
        description: '在系统默认浏览器中打开 LingBuilder 的 Gitee Issues 反馈页（国内直达），提交意见反馈与 Bug。',
        when: '!workbench.modalOpen',
        order: 35,
        handler: () => workbenchCommandHandlersRef.current.openFeedbackIssue('gitee')
      },
      {
        id: 'workbench.action.help.openFeedbackGitHub',
        title: '帮助：反馈意见与提交 Bug（GitHub，国外）',
        aliases: ['Feedback GitHub', 'Submit Issue GitHub', 'Report Bug GitHub'],
        category: '帮助',
        description: '在系统默认浏览器中打开 LingBuilder 的 GitHub Issues 反馈页（国外直达），提交意见反馈与 Bug。',
        when: '!workbench.modalOpen',
        order: 35,
        handler: () => workbenchCommandHandlersRef.current.openFeedbackIssue('github')
      },
      {
        id: 'workbench.action.help.openAbout',
        title: `帮助：关于 LingBuilder IDE ${LINGBUILDER_DISPLAY_VERSION}`,
        aliases: ['About LingBuilder', 'Application Version'],
        category: '帮助',
        description: '查看 LingBuilder 软件版本和产品信息。',
        when: '!workbench.modalOpen',
        order: 36,
        handler: () => workbenchCommandHandlersRef.current.openAbout()
      },
      {
        id: 'workbench.action.help.checkForUpdates',
        title: '帮助：检查更新',
        aliases: ['Check for Updates', 'Update Check'],
        category: '帮助',
        description: '联网检查 LingBuilder 是否有新版本：Pro 会员检查预览版，普通用户检查稳定版；发现新版本后可直接在 IDE 内下载并安装更新，也可前往官网手动下载。',
        when: '!workbench.modalOpen',
        order: 37,
        handler: () => workbenchCommandHandlersRef.current.checkForUpdates()
      },
      {
        id: 'workbench.action.help.revealLogs',
        title: '帮助：打开本地日志目录',
        aliases: ['Open Local Logs', 'Diagnostic Logs', 'Open Log Folder'],
        category: '帮助',
        description: '在系统文件管理器中打开 LingBuilder 本地诊断日志目录，用于排查黑屏、崩溃等问题。',
        when: '!workbench.modalOpen',
        order: 38,
        handler: async () => {
          const logsApi = window.lingBuilder?.logs;
          const message = !logsApi
            ? '> 【本地日志】诊断日志仅在 LingBuilder 桌面版中可用。'
            : await logsApi.reveal().then(error => error
              ? `> 【本地日志】打开日志目录失败：${error}`
              : '> 【本地日志】已在文件管理器中打开诊断日志目录。');
          window.dispatchEvent(new CustomEvent('add-app-log', { detail: { message } }));
        }
      },
      {
        id: 'workbench.action.help.exportLogs',
        title: '帮助：导出本地日志',
        aliases: ['Export Local Logs', 'Save Diagnostic Logs'],
        category: '帮助',
        description: '把近 7 天诊断日志合并导出为单个文件，便于发送给开发者分析黑屏、崩溃等问题；日志不包含项目代码内容。',
        when: '!workbench.modalOpen',
        order: 39,
        handler: async () => {
          const logsApi = window.lingBuilder?.logs;
          if (!logsApi) {
            window.dispatchEvent(new CustomEvent('add-app-log', { detail: { message: '> 【本地日志】诊断日志仅在 LingBuilder 桌面版中可用。' } }));
            return;
          }
          const result = await logsApi.export();
          const message = result.ok
            ? `> 【本地日志】诊断日志已导出到：${result.filePath}`
            : result.canceled
              ? '> 【本地日志】已取消导出。'
              : `> 【本地日志】${result.error || '导出失败。'}`;
          window.dispatchEvent(new CustomEvent('add-app-log', { detail: { message } }));
        }
      },
      {
        id: 'workbench.action.help.deleteLogs',
        title: '帮助：删除本地日志',
        aliases: ['Delete Local Logs', 'Clear Diagnostic Logs'],
        category: '帮助',
        description: '删除全部本地诊断日志文件（弹出确认后执行），不影响设置、工作区和项目文件。',
        when: '!workbench.modalOpen',
        order: 40,
        handler: async () => {
          const logsApi = window.lingBuilder?.logs;
          if (!logsApi) {
            window.dispatchEvent(new CustomEvent('add-app-log', { detail: { message: '> 【本地日志】诊断日志仅在 LingBuilder 桌面版中可用。' } }));
            return;
          }
          const result = await logsApi.delete();
          const message = result.ok
            ? `> 【本地日志】已删除 ${result.deleted ?? 0} 个本地日志文件。`
            : result.canceled
              ? '> 【本地日志】已取消删除。'
              : `> 【本地日志】${result.error || '删除失败。'}`;
          window.dispatchEvent(new CustomEvent('add-app-log', { detail: { message } }));
        }
      },
      {
        id: 'workbench.action.git.openChanges',
        title: '打开 Git 更改',
        aliases: ['Open Git Changes', 'Source Control'],
        category: 'Git',
        description: '打开 Git 更改视图，查看、暂存并提交当前工作区更改。',
        when: '!workbench.modalOpen',
        order: 32,
        handler: () => workbenchCommandHandlersRef.current.openGitChanges()
      },
      {
        id: 'workbench.action.git.execute',
        title: 'Git：执行源代码管理操作',
        aliases: ['Git Execute', 'Source Control Action'],
        category: 'Git',
        description: '由 Git 更改视图统一执行暂存、提交、分支、远程、冲突和恢复操作；直接运行时打开 Git 更改视图。',
        when: '!workbench.modalOpen',
        order: 33,
        handler: (_context, operation, payload) => workbenchCommandHandlersRef.current.gitExecute(operation, payload)
      },
      {
        id: 'workbench.action.toggleSidebar',
        title: '切换侧边栏可见性',
        aliases: ['Toggle Sidebar'],
        category: '视图',
        when: '!workbench.modalOpen',
        order: 40,
        handler: () => workbenchCommandHandlersRef.current.toggleSidebar()
      },
      {
        id: 'workbench.action.togglePanel',
        title: '切换底部面板可见性',
        aliases: ['Toggle Panel'],
        category: '视图',
        when: '!workbench.modalOpen',
        order: 41,
        handler: () => workbenchCommandHandlersRef.current.togglePanel()
      },
      {
        id: 'workbench.action.toggleColorTheme',
        title: '切换暗色/亮色主题',
        aliases: ['Toggle Color Theme'],
        category: '首选项',
        when: '!workbench.modalOpen',
        order: 43,
        handler: () => workbenchCommandHandlersRef.current.toggleTheme()
      },
      {
        id: 'workbench.action.diff.edit',
        title: '对比视图：编辑',
        aliases: ['Diff Edit View'],
        category: '视图',
        when: '!workbench.modalOpen',
        order: 44,
        handler: () => workbenchCommandHandlersRef.current.diffEdit()
      },
      {
        id: 'workbench.action.diff.split',
        title: '对比视图：并排对比',
        aliases: ['Diff Side by Side', 'Split Diff'],
        category: '视图',
        when: '!workbench.modalOpen',
        order: 45,
        handler: () => workbenchCommandHandlersRef.current.diffSplit()
      },
      {
        id: 'workbench.action.diff.unified',
        title: '对比视图：内联对比',
        aliases: ['Unified Diff', 'Inline Diff'],
        category: '视图',
        when: '!workbench.modalOpen',
        order: 46,
        handler: () => workbenchCommandHandlersRef.current.diffUnified()
      },
      {
        id: 'workbench.action.editor.splitRight',
        title: '编辑器布局：左右拆分',
        aliases: ['Split Editor Right', 'Split Editor Horizontal'],
        category: '视图',
        when: '!workbench.modalOpen',
        order: 47,
        handler: () => workbenchCommandHandlersRef.current.splitEditorRight()
      },
      {
        id: 'workbench.action.editor.splitDown',
        title: '编辑器布局：上下拆分',
        aliases: ['Split Editor Down', 'Split Editor Vertical'],
        category: '视图',
        when: '!workbench.modalOpen',
        order: 48,
        handler: () => workbenchCommandHandlersRef.current.splitEditorDown()
      },
      {
        id: 'workbench.action.editor.moveToSecondGroup',
        title: '编辑器布局：移到第二组',
        aliases: ['Move Editor Into Next Group'],
        category: '视图',
        when: '!workbench.modalOpen',
        enabled: context => Boolean(context['editor.multipleGroups']),
        order: 49,
        handler: () => workbenchCommandHandlersRef.current.moveEditorToSecondGroup()
      },
      {
        id: 'workbench.action.editor.singleGroup',
        title: '编辑器布局：恢复单编辑区',
        aliases: ['Single Editor Group', 'Reset Editor Layout'],
        category: '视图',
        when: '!workbench.modalOpen',
        enabled: context => Boolean(context['editor.multipleGroups']),
        order: 50,
        handler: () => workbenchCommandHandlersRef.current.restoreSingleEditorGroup()
      }
    ]);
    setCommandRegistryVersion(version => version + 1);
    return () => registration.dispose();
  }, [shortcutOverrides]);

  useEffect(() => {
    const keybindings = createKeybindingService(commandServiceRef.current, () => commandContextRef.current);
    const handleKeyDown = (event: KeyboardEvent) => {
      void keybindings.dispatch(event).then(result => {
        if (!result.error) return;
        setBuildLogs(previous => [
          ...previous,
          `> [${new Date().toLocaleTimeString()}] 【命令错误】${result.error?.message}`
        ]);
      });
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, []);

  const executeWorkbenchCommand = useCallback(async (commandId: string, ...args: unknown[]): Promise<boolean> => {
    try {
      const result = await commandServiceRef.current.executeCommand(commandId, commandContextRef.current, ...args);
      return isSuccessfulCommandResult(result);
    } catch (error) {
      setBuildLogs(previous => [
        ...previous,
        `> [${new Date().toLocaleTimeString()}] 【命令错误】${error instanceof Error ? error.message : '命令执行失败。'}`
      ]);
      return false;
    }
  }, []);

  const executeSourceControlCommand = useCallback(async (operation: SourceControlMutation, payload: Record<string, unknown> = {}): Promise<unknown> => (
    await commandServiceRef.current.executeCommand(
      'workbench.action.git.execute',
      commandContextRef.current,
      operation,
      payload
    )
  ), []);

  const handleAddProjectResource = useCallback(async (projectId: string): Promise<DesignerImageImportResult> => {
    try {
      return await commandServiceRef.current.executeCommand<DesignerImageImportResult>(
        'workbench.action.project.addImageResource',
        commandContextRef.current,
        projectId
      );
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : '添加图片资源失败。' };
    }
  }, []);

  const handleCopyProjectResourcePath = useCallback(async (relativePath: string): Promise<boolean> => {
    try {
      return await commandServiceRef.current.executeCommand<boolean>(
        'workbench.action.project.copyImageResourcePath',
        commandContextRef.current,
        relativePath
      );
    } catch {
      return false;
    }
  }, []);

  const handleDeleteProjectResource = useCallback(async (
    projectId: string,
    relativePath: string,
    confirmed: boolean
  ): Promise<DesignerImageDeleteResult> => {
    try {
      return await commandServiceRef.current.executeCommand<DesignerImageDeleteResult>(
        'workbench.action.project.deleteImageResource',
        commandContextRef.current,
        projectId,
        relativePath,
        confirmed
      );
    } catch (error) {
      return { status: 'error', error: error instanceof Error ? error.message : '图片资源删除失败。' };
    }
  }, []);

  const commandPaletteContext = createCommandPaletteContext(commandContextRef.current);
  const executeCommandFromPalette = useCallback(async (commandId: string): Promise<boolean> => {
    try {
      const result = await commandServiceRef.current.executeCommand(
        commandId,
        createCommandPaletteContext(commandContextRef.current)
      );
      if (isSuccessfulCommandResult(result)) {
        // 成功执行的命令进「最近使用」（localStorage，跨工作区），面板空查询时置顶展示。
        setCommandPaletteRecents(recordCommandPaletteRecent(commandId));
      }
      return isSuccessfulCommandResult(result);
    } catch (error) {
      setBuildLogs(previous => [
        ...previous,
        `> [${new Date().toLocaleTimeString()}] 【命令错误】${error instanceof Error ? error.message : '命令执行失败。'}`
      ]);
      return false;
    }
  }, []);

  const commandPaletteCommands: CommandPresentation[] = commandServiceRef.current.searchCommands(
    commandQuery,
    commandPaletteContext,
    { includeDisabled: true, limit: 100 }
  ).filter(command => command.id !== 'workbench.action.showCommands');
  const registeredWorkbenchCommands: RegisteredCommand[] = commandServiceRef.current.listCommands(
    commandContextRef.current,
    { includeUnavailable: true, includeDisabled: true }
  );
  const settingsWorkbenchCommands: RegisteredCommand[] = registeredWorkbenchCommands.map(command => ({
    ...command,
    keybindings: [...(WORKBENCH_DEFAULT_KEYBINDINGS[command.id] || [])]
  }));
  void commandRegistryVersion;
  const undoKeybindingLabel = registeredWorkbenchCommands
    .find(command => command.id === 'workbench.action.editor.undo')?.keybindings.join(' / ') || '';
  const redoKeybindingLabel = registeredWorkbenchCommands
    .find(command => command.id === 'workbench.action.editor.redo')?.keybindings.join(' / ') || '';
  const { undoDisabled, redoDisabled, undoTitle, redoTitle } = getEditorHistoryPresentation(editorState, {
    undo: undoKeybindingLabel,
    redo: redoKeybindingLabel
  });

  // Handle selection of a row inside extracted strings list
  const handleSelectLine = (lineNum: number) => {
    window.dispatchEvent(new CustomEvent('lingcpp-reveal-line', {
      detail: { filePath: activeFileRef.current?.path, line: lineNum }
    }));

    const elId = `diff-line-${lineNum - 1}`;
    const el = document.getElementById(elId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Visual pulse highlight
      el.classList.add('animate-pulse', 'bg-blue-500/20');
      setTimeout(() => el.classList.remove('animate-pulse', 'bg-blue-500/20'), 1500);
    }
  };
  const handleSelectProblem = async (problem: ProblemItem) => {
    const normalizePath = (value: string) => value.replace(/\\/gu, '/').replace(/^\.\//u, '').toLocaleLowerCase();
    const target = filesRef.current.find(file => normalizePath(file.path) === normalizePath(problem.filePath));
    if (target && !(await handleSelectFile(target))) return;
    const detail = { filePath: target?.path || problem.filePath, line: problem.line, column: problem.column || 1 };
    [0, 80, 220].forEach(delay => window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('lingcpp-reveal-line', { detail }));
    }, delay));
  };

  // Custom User Code Extraction API Call
  const handleExtractCustomCode = async () => {
    const requestOwner = captureProjectMutationOwner();
    if (!isCurrentProjectMutationOwner(requestOwner)) return;
    if (!customCode.trim() || !customFilename.trim()) return;
    extractOwnerRef.current = requestOwner;
    setIsExtracting(true);

    try {
      const response = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: customCode,
          filename: customFilename
        })
      });

      if (!response.ok) {
        throw new Error('代码分析提取失败');
      }

      const data = await response.json();
      if (!isCurrentProjectMutationOwner(requestOwner)) return;

      const newFile: CppFile = {
        path: `src/${customFilename}`,
        name: customFilename,
        language: customFilename.endsWith('.h') ? 'header' : 'cpp',
        encoding: 'utf8',
        eol: 'lf',
        savedEncoding: 'utf8',
        savedEol: 'lf',
        formatModified: false,
        originalContent: customCode,
        translatedContent: '',
        strings: data.strings || [],
        isModified: false
      };

      const nextFiles = [...filesRef.current, newFile];
      filesRef.current = nextFiles;
      activeFileRef.current = newFile;
      setFiles(nextFiles);
      setActiveFile(newFile);
      setShowCustomModal(false);
      
      // 用户可感知的成功反馈走全局 Toast；输出页签仍保留一条日志作为历史记录。
      showToast({
        kind: 'success',
        message: `已提取 ${newFile.strings.length} 条待映射文本`,
        detail: `C++ 文件 ${customFilename} 分析完成，已打开翻译映射。`
      });
      commitPanelVisible(true);
      setActiveTabInBottom('extracted');
      setBuildLogs(prev => [
        ...prev,
        `> [${new Date().toLocaleTimeString()}] 成功提取分析 C++ 文件 ${customFilename}。提取出 ${newFile.strings.length} 条需要进行中文映射的文本及注释。`
      ]);

      // Trigger translated rebuild right away
      triggerReconstruction(newFile, newFile.strings, requestOwner);

    } catch (err: any) {
      if (!isCurrentProjectMutationOwner(requestOwner)) return;
      console.error(err);
      showToast({
        kind: 'error',
        message: '提取解析出错',
        detail: err.message || '未知错误'
      });
      setBuildLogs(prev => [
        ...prev,
        `> [${new Date().toLocaleTimeString()}] 【错误】提取解析出错：${err.message || '未知错误'}`
      ]);
    } finally {
      const activeRequestOwner = extractOwnerRef.current;
      if (activeRequestOwner?.projectId === requestOwner.projectId
        && activeRequestOwner.loadGeneration === requestOwner.loadGeneration) {
        extractOwnerRef.current = null;
        setIsExtracting(false);
      }
    }
  };

  const diffResult: DiffResult = useMemo(
    () => computeDiff(activeFile.originalContent, getCurrentFileContent(activeFile)),
    [activeFile.isModified, activeFile.originalContent, activeFile.translatedContent]
  );

  if (isAppClosed) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-[#18181c] text-[#D4D4D4] font-sans p-6">
        <div className="max-w-md w-full bg-[#1e1e24] border border-[#2d2d34] rounded-lg p-6 shadow-2xl space-y-6 text-center">
          <div className="flex justify-center">
            <div className="w-16 h-16 rounded-full bg-rose-500/10 flex items-center justify-center">
              <Cpu className="w-8 h-8 text-rose-500 animate-pulse" />
            </div>
          </div>
          
          <div className="space-y-2">
            <h1 className="text-lg font-bold text-slate-100">LingBuilder 已安全退出</h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              后台 C++ 编译进程、动态翻译沙盒、本地化映射缓存及 LING C++ Runtime 容器引擎已经安全注销。所有正在运行的任务和沙盒实例已被终止并清理。
            </p>
          </div>

          <div className="p-3 bg-[#141418] rounded border border-[#2d2d34]/60 text-[10.5px] font-mono text-slate-400 text-left leading-relaxed space-y-1">
            <div className="text-slate-500">// 进程状态报告：</div>
            <div>[System] C++ compiler pipeline release ... OK</div>
            <div>[System] AI context sandbox release ... OK</div>
            <div>[System] UTF-8 codepage table flushed ... OK</div>
            <div>[System] Port 3000 mapping standby ... SUCCESS</div>
          </div>

          <button
            onClick={() => {
              setIsAppClosed(false);
              setBuildLogs(prev => [...prev, `> [${new Date().toLocaleTimeString()}] 🚀 LingBuilder 集成开发环境已重新启动加载，所有模块运行就绪。`]);
            }}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-md transition-colors cursor-pointer shadow-lg active:scale-98"
          >
            重新启动开发环境 (IDE)
          </button>
        </div>
      </div>
    );
  }

  if (isMinimizedApp) {
    return (
      <div className="h-screen w-screen bg-gradient-to-br from-[#1b2a47] to-[#111625] text-slate-300 font-sans flex flex-col relative overflow-hidden">
        {/* Subtle grid pattern background */}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#8080800a_1px,transparent_1px),linear-gradient(to_bottom,#8080800a_1px,transparent_1px)] bg-[size:14px_24px]"></div>
        
        {/* Desktop Icons */}
        <div className="absolute left-6 top-6 flex flex-col items-center gap-6 z-10 select-none">
          <div 
            onDoubleClick={() => setIsMinimizedApp(false)}
            onClick={() => {
              setBuildLogs(prev => [...prev, `> [${new Date().toLocaleTimeString()}] [系统托盘] 已双击桌面图标恢复 LingBuilder 窗口。`]);
              setIsMinimizedApp(false);
            }}
            className="flex flex-col items-center gap-1.5 p-2 rounded hover:bg-white/10 active:bg-white/15 cursor-pointer group transition-all text-center w-20"
            title="双击恢复"
          >
            <div className="w-11 h-11 bg-blue-600/20 group-hover:bg-blue-600/30 rounded-lg flex items-center justify-center border border-blue-500/20 transition-all">
              <FolderCode className="w-6 h-6 text-blue-400 group-hover:scale-110 transition-transform" />
            </div>
            <span className="text-[10px] text-white/90 drop-shadow-md font-medium tracking-wide">LocMaster IDE</span>
          </div>

          <div
            onClick={() => showToast({
              kind: 'info',
              message: '这是模拟桌面演示画面',
              detail: '双击左侧 LocMaster 快捷方式或底部托盘任务图标即可恢复 IDE。'
            })}
            className="flex flex-col items-center gap-1.5 p-2 rounded hover:bg-white/10 cursor-pointer group transition-all text-center w-20"
          >
            <div className="w-11 h-11 bg-slate-500/10 group-hover:bg-slate-500/20 rounded-lg flex items-center justify-center border border-white/10 transition-all">
              <HelpCircle className="w-6 h-6 text-slate-400 group-hover:scale-110 transition-transform" />
            </div>
            <span className="text-[10px] text-white/80 drop-shadow-md font-medium tracking-wide">系统说明</span>
          </div>
        </div>

        {/* Windows Taskbar at the bottom */}
        <div className="absolute bottom-0 left-0 right-0 h-10 bg-[#1e1e24]/90 border-t border-white/5 backdrop-blur-md flex items-center justify-between px-3 z-20 select-none">
          <div className="flex items-center gap-1.5">
            {/* Start button */}
            <div className="w-7 h-7 bg-blue-600 hover:bg-blue-500 rounded flex items-center justify-center cursor-pointer text-white shadow-sm transition-colors mr-2">
              <Cpu className="w-4 h-4" />
            </div>

            {/* Active app task bar tab */}
            <div 
              onClick={() => setIsMinimizedApp(false)}
              className="h-8 bg-white/10 hover:bg-white/15 border-b-2 border-blue-500 rounded px-3 flex items-center gap-2 text-[11px] text-white cursor-pointer transition-colors font-medium shadow-inner"
              title="点击恢复窗口"
            >
              <FolderCode className="w-3.5 h-3.5 text-blue-400 animate-pulse" />
              <span>LingBuilder (已最小化)</span>
            </div>
          </div>

          {/* Tray clock & icons */}
          <div className="flex items-center gap-3 text-white/80 text-[10px] font-medium pr-2">
            <div className="hover:bg-white/5 px-1.5 py-1 rounded cursor-pointer text-emerald-400">● 运行状态: 良好</div>
            <div className="opacity-50">|</div>
            <div>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
          </div>
        </div>
      </div>
    );
  }

  // 账号登录对话框在欢迎页与工作台区都要挂载：欢迎页是冷启动用户的第一屏，
  // 只挂在工作台里会让「登录/注册」入口在首屏点了没反应。
  const cloudAccountDialogs = (
    <CloudAccountLoginDialog
      key={cloudAccountLoginDialog?.id ?? 'closed'}
      open={Boolean(cloudAccountLoginDialog)}
      title={cloudAccountLoginDialog?.title}
      description={cloudAccountLoginDialog?.description}
      initialMode={cloudAccountLoginDialog?.initialMode}
      isDarkMode={isDarkMode}
      onResult={settleCloudAccountLoginDialog}
    />
  );

  // 新建解决方案项目对话框：欢迎页与工作台两个分支共用（欢迎页创建成功后才进工作台）。
  // 创建位置实时预览：留空=工作区根；相对路径=工作区内拼接；盘符绝对路径=独立工作区。
  const createProjectLocationPreview = (() => {
    const name = createProjectName.trim();
    if (!name) return '';
    const root = (currentWorkspacePath || '').replace(/[\\/]+$/, '');
    const rawLocation = createProjectLocation.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const isAbsoluteWindowsPath = /^[a-zA-Z]:\//.test(rawLocation);
    const base = isAbsoluteWindowsPath ? rawLocation : rawLocation ? `${root}/${rawLocation}` : root;
    return base ? `${base}/${name}` : name;
  })();
  const createSolutionProjectDialog = (
    <ProjectNameDialog
      open={showCreateProjectDialog}
      value={createProjectName}
      isDarkMode={isDarkMode}
      title={createProjectTemplateId === 'windows-dll'
        ? '新建 Windows DLL 项目'
        : createProjectTemplateId === 'windows-console' ? '新建 Windows 控制台程序' : undefined}
      description={createProjectTemplateId === 'windows-dll'
        ? '将创建 MSVC DLL 源码、C ABI 导出示例和可复制的 Visual Studio 工程。'
        : createProjectTemplateId === 'windows-console'
          ? '将创建在命令行终端运行的控制台项目（从「启动」子程序开始执行），F5 生成并运行，输出显示在输出面板。'
          : undefined}
      confirmLabel={createProjectTemplateId === 'windows-dll'
        ? '创建 DLL 项目'
        : createProjectTemplateId === 'windows-console' ? '创建控制台项目' : undefined}
      busy={isCreatingSolutionProject}
      error={createProjectError || undefined}
      solutionName={createSolutionName}
      onSolutionNameChange={value => {
        createDialogSolutionNameTouchedRef.current = true;
        setCreateSolutionName(value);
        if (createProjectError) setCreateProjectError('');
      }}
      solutionNameHint="解决方案是多个项目的容器（例如同一个游戏的客户端与工具）。留空沿用现有解决方案；修改将重命名解决方案。"
      location={createProjectLocation}
      onLocationChange={value => {
        setCreateProjectLocation(value);
        if (createProjectError) setCreateProjectError('');
      }}
      locationPlaceholder={"例如：games/我的游戏 或 D:\\Projects\\我的游戏"}
      locationHint="相对路径在当前工作区内创建；其他盘符的绝对路径将创建独立项目工作区并自动切换过去。"
      locationPreview={createProjectLocationPreview}
      onBrowseLocation={handleBrowseProjectLocation}
      onChange={value => {
        setCreateProjectName(value);
        // 欢迎页路径：解决方案名称跟随项目名自动填充，直到用户手动改过解决方案名称为止。
        if (createProjectDialogSource === 'welcome' && !createDialogSolutionNameTouchedRef.current) {
          setCreateSolutionName(value);
        }
        if (createProjectError) setCreateProjectError('');
      }}
      onConfirm={submitCreateSolutionProject}
      onCancelBusy={cancelCreateSolutionProject}
      onClose={() => {
        if (!isCreatingSolutionProject) setShowCreateProjectDialog(false);
      }}
    />
  );

  const statusErrorCount = workbenchProblems.filter(problem => problem.level === 'error').length;
  const statusWarningCount = workbenchProblems.filter(problem => problem.level === 'warning').length;
  const isNativeDebugging = Boolean(nativeDebugSession && !['terminated', 'error'].includes(nativeDebugSession.state));
  const statusDotClassName = isBuilding
    ? 'bg-app-accent'
    : isNativeDebugging
      ? 'bg-amber-400'
      : projectFilesReady
        ? 'bg-emerald-400'
        : projectFilesLoading
          ? 'bg-sky-400'
          : 'bg-rose-400';

  return (
    <MotionConfig reducedMotion={workbenchUiMotion === 'reduced' ? 'always' : 'user'}>
      {showWelcomePage ? (
        <div className="relative h-screen w-screen">
          <WelcomePage
            isDarkMode={isDarkMode}
            isMaximized={isMaximizedApp}
            recentWorkspaces={recentWorkspaces}
            currentWorkspacePath={currentWorkspacePath}
            onMinimize={handleWindowMinimize}
            onToggleMaximize={handleWindowToggleMaximize}
            onClose={handleWindowCloseConfirmed}
            onToggleTheme={() => { void toggleWorkbenchTheme(); }}
            onCreateProject={projectType => {
              // 欢迎页路径：名称/解决方案/位置确认并创建成功后才进入工作台（见 submitCreateSolutionProject）。
              openCreateSolutionProjectDialog(projectType, 'welcome');
            }}
            onOpenWorkspace={async () => {
              if (await executeWorkbenchCommand('workbench.action.files.openWorkspace')) enterWorkbench();
            }}
            onOpenRecentWorkspace={async workspacePath => {
              if (await handleOpenWorkspacePath(workspacePath)) enterWorkbench();
            }}
            onForgetWorkspace={handleForgetRecentWorkspace}
            onContinue={enterWorkbench}
            onOpenHelp={() => {
              enterWorkbench();
              void executeWorkbenchCommand('workbench.action.help.openHelpCenter');
            }}
            onOpenCliGuide={() => {
              enterWorkbench();
              void executeWorkbenchCommand('workbench.action.help.openCliGuide');
            }}
          />
          {cloudAccountDialogs}
          <UpdateDialog
            open={Boolean(updateCheckState)}
            info={updateCheckState}
            currentVersionLabel={LINGBUILDER_DISPLAY_VERSION}
            isDarkMode={isDarkMode}
            onSkipVersion={handleSkipUpdateVersion}
            feedbackUrl={LINGBUILDER_QQ_GROUP_URL}
            onClose={() => setUpdateCheckState(null)}
          />
          {createSolutionProjectDialog}
          <ToastHost />
          {isWorkspaceSwitching && (
            <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#111116]/75 backdrop-blur-[2px]" role="status" aria-live="polite">
              <div className="flex min-w-[280px] items-center gap-3 rounded-lg border border-blue-400/30 bg-[#1f2028] px-5 py-4 text-sm text-slate-100 shadow-2xl">
                <RefreshCw className="h-5 w-5 animate-spin text-blue-400" />
                <span>正在切换工作区并载入项目文件…</span>
              </div>
            </div>
          )}
        </div>
      ) : (
      <div className={`workbench-shell ${isDarkMode ? 'theme-dark' : 'theme-light'} h-screen flex flex-col overflow-hidden font-sans select-none bg-app-bg text-app-text`}>
      {/* Title Bar */}
      <div
        onDoubleClick={handleWindowToggleMaximize}
        className="window-drag-region relative z-[60] h-9 flex items-center justify-between gap-3 pl-3 pr-0 border-b border-app-border/60 bg-app-titlebar text-app-text text-[12px] shrink-0 select-none cursor-default"
      >
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex min-w-0 items-center gap-2">
            <img
              src={lingBuilderIcon}
              alt="LingBuilder"
              draggable={false}
              className="h-5 w-5 shrink-0 rounded-[4px] object-contain"
            />
            <div className="truncate text-app-accent font-bold tracking-wide">
              LingBuilder <span className={isDarkMode ? 'text-cyan-400/80' : 'text-slate-500'}>{LINGBUILDER_DISPLAY_VERSION}</span>
              <BuildStampLabel className={isDarkMode ? 'font-normal text-cyan-400/80' : 'font-normal text-slate-500'} />
            </div>
            {updateBadgePayload && (
              <div
                className="window-no-drag relative flex shrink-0 items-center"
                onMouseEnter={() => setShowUpdateBadgePanel(true)}
                onMouseLeave={() => setShowUpdateBadgePanel(false)}
                onDoubleClick={event => event.stopPropagation()}
              >
                <button
                  type="button"
                  aria-label={`发现新版本 v${updateBadgePayload.latestVersion ?? ''}，悬浮查看更新日志，点击立即下载更新`}
                  onClick={event => {
                    event.stopPropagation();
                    setShowUpdateBadgePanel(false);
                    setUpdateCheckState(createUpdateDialogInfo(updateBadgePayload));
                    // 点击「更新」即直接发起应用内下载（同版本重复调用幂等），对话框打开后展示实时进度，校验通过自动安装。
                    const startDownload = window.lingBuilder?.updates?.download;
                    if (startDownload) void startDownload().catch(() => undefined);
                  }}
                  className="rounded-full bg-amber-400/15 px-1.5 py-px text-[10px] font-semibold leading-4 text-amber-500 ring-1 ring-amber-400/40 transition-colors hover:bg-amber-400/30"
                >
                  更新
                </button>
                {showUpdateBadgePanel && (
                  <div
                    role="note"
                    aria-label={`${updateBadgePayload.channel === 'preview' ? '预览版' : '新版本'} v${updateBadgePayload.latestVersion ?? ''} 更新日志`}
                    // 必须显式 no-drag：app-region 会被后代继承，缺了它面板落在标题栏拖拽区内，
                    // 鼠标移入时渲染层收不到鼠标事件、外层 onMouseLeave 立即触发把面板关掉。
                    className="window-no-drag absolute left-0 top-full z-[90] pt-1.5"
                  >
                    <div className="w-80 max-w-[min(20rem,90vw)] rounded-lg border border-app-glass-border bg-app-overlay/95 p-3 text-left text-app-text shadow-2xl backdrop-blur-md">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold">v{updateBadgePayload.latestVersion ?? ''} 更新日志{updateBadgePayload.channel === 'preview' ? '（预览版）' : ''}</span>
                        <span className={isDarkMode ? 'text-[10px] text-slate-400' : 'text-[10px] text-slate-500'}>当前 {LINGBUILDER_DISPLAY_VERSION}</span>
                      </div>
                      {formatUpdateDate(updateBadgePayload.publishedAt) && (
                        <div className={`mt-1 text-[10px] ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>{formatUpdateDate(updateBadgePayload.publishedAt)}</div>
                      )}
                      <div className={`mt-2 max-h-56 space-y-1.5 overflow-y-auto text-[11px] leading-5 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                        {splitUpdateNoteLines(updateBadgePayload.releaseNotes).length > 0
                          ? splitUpdateNoteLines(updateBadgePayload.releaseNotes).map((line, index) => (
                            <div key={index} className="flex gap-1.5">
                              <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-current opacity-60" />
                              <span className="min-w-0">{line.replace(/^[-•·*]\s*/u, '')}</span>
                            </div>
                          ))
                          : <div>{updateBadgePayload.releaseTitle ? `${updateBadgePayload.releaseTitle}。` : '暂无更新说明，点击「更新」立即下载。'}</div>}
                      </div>
                      <div className={`mt-2 text-[10px] ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>点击「更新」按钮立即下载，下载完成后自动安装。</div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <div
            onDoubleClick={e => e.stopPropagation()}
            className="window-no-drag hidden md:flex items-center gap-0.5 text-app-text-secondary z-50"
          >
            {/* 文件(F) */}
            <div className="relative">
              <span 
                onClick={(e) => { e.stopPropagation(); setActiveDropdown(activeDropdown === 'file' ? null : 'file'); }}
                className={`cursor-pointer transition-all px-2 py-0.5 rounded-md ${activeDropdown === 'file' ? 'bg-app-raised text-app-text-strong' : 'hover:text-app-text-strong hover:bg-app-raised/70'}`}
              >
                文件(F)
              </span>
              <GlassPopover open={activeDropdown === 'file'} onClose={() => setActiveDropdown(null)} closeOnOutsideClick={false} ariaLabel="文件菜单" zIndex={90} className="top-full w-48 py-1 flex flex-col">
                  <button onClick={() => { setShowProjectTypeDialog(true); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>新建项目</span>
                  </button>
                  <button onClick={() => { void handleToolbarAction('open'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>打开项目</span>
                    <span className="opacity-50 text-[10px]">Ctrl+O</span>
                  </button>
                  <button onClick={() => { void executeWorkbenchCommand('workbench.action.files.openLcppSourcePackage'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors text-[11px] hover:bg-app-accent hover:text-white`}>
                    打开 LCPP 源码包…
                  </button>
                  <button disabled={isSaving || isBuilding || projectFilesLoading} onClick={() => { void executeWorkbenchCommand('workbench.action.project.exportLcppSourcePackage', activeProjectId); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors text-[11px] disabled:cursor-not-allowed disabled:opacity-50 hover:bg-app-accent hover:text-white`}>
                    一键导出当前项目源码包…
                  </button>
                  <button onClick={() => { void handleImportExternalProject(); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors text-[11px] hover:bg-app-accent hover:text-white`}>
                    导入 MSBuild/CMake 工程…
                  </button>
                  <button onClick={() => { void handleImportSourceDirectory(); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors text-[11px] hover:bg-app-accent hover:text-white`}>
                    导入 C++ 源码目录（生成 CMake 工程）…
                  </button>
                  <button onClick={() => { void handleOpenWorkspaceInNewWindow(); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors text-[11px] hover:bg-app-accent hover:text-white`}>
                    在新窗口打开工作区…
                  </button>
                  <button onClick={() => { void executeWorkbenchCommand('workbench.action.files.closeSolution'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors text-[11px] hover:bg-app-accent hover:text-white`}>
                    关闭当前解决方案
                  </button>
                  {recentWorkspaces.length > 0 && <>
                    <div className="h-px my-1 mx-2 bg-app-divider"></div>
                    <div className="px-3 py-1 text-[10px] opacity-55">最近工作区</div>
                    {recentWorkspaces.slice(0, 5).map(workspacePath => <button
                      key={workspacePath}
                      title={workspacePath}
                      onClick={() => { void handleOpenWorkspacePath(workspacePath); setActiveDropdown(null); }}
                      className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors text-[11px] truncate hover:bg-app-accent hover:text-white`}
                    >{workspacePath.split(/[\\/]/u).pop() || workspacePath}</button>)}
                    {recentWorkspaces.length > 5 && <button
                      onClick={() => { setShowRecentWorkspacesDialog(true); setActiveDropdown(null); }}
                      className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors text-[11px] hover:bg-app-accent hover:text-white`}
                    >更多最近工作区…</button>}
                  </>}
                  <button disabled={isSaving || isBuilding} onClick={() => { void handleToolbarAction('save'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] disabled:cursor-not-allowed disabled:opacity-50 hover:bg-app-accent hover:text-white`}>
                    <span>保存项目</span>
                    <span className="opacity-50 text-[10px]">Ctrl+S</span>
                  </button>
                  <div className="h-px my-1 mx-2 bg-app-divider"></div>
                  <button onClick={() => { void promptEditorFontSize(); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>设置编辑器字体...</span>
                    <span className="opacity-50 text-[10px]">{editorFontSize}px</span>
                  </button>
                  <button onClick={() => { setEditorFontSize(value => value + 1); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>放大编辑器字体</span>
                    <span className="opacity-50 text-[10px]">Ctrl+滚轮↑</span>
                  </button>
                  <button onClick={() => { setEditorFontSize(value => value - 1); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>缩小编辑器字体</span>
                    <span className="opacity-50 text-[10px]">Ctrl+滚轮↓</span>
                  </button>
                  <button onClick={() => { setShowCustomModal(true); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>添加自定义文件</span>
                  </button>
                  <button onClick={() => { setShowCloseConfirmModal(true); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-rose-600 hover:text-white text-rose-500 font-semibold`}>
                    <span>安全退出 IDE</span>
                    <span className="opacity-50 text-[10px]">Alt+F4</span>
                  </button>
                </GlassPopover>
            </div>

            {/* 编辑(E) */}
            <div className="relative">
              <span 
                onClick={(e) => { e.stopPropagation(); setActiveDropdown(activeDropdown === 'edit' ? null : 'edit'); }}
                className={`cursor-pointer transition-all px-2 py-0.5 rounded-md ${activeDropdown === 'edit' ? 'bg-app-raised text-app-text-strong' : 'hover:text-app-text-strong hover:bg-app-raised/70'}`}
              >
                编辑(E)
              </span>
              <GlassPopover open={activeDropdown === 'edit'} onClose={() => setActiveDropdown(null)} closeOnOutsideClick={false} ariaLabel="编辑菜单" zIndex={90} className="top-full w-48 py-1 flex flex-col">
                  <button disabled={isSaving || isBuilding} onClick={() => { void executeWorkbenchCommand('workbench.action.findInFiles'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] disabled:cursor-not-allowed disabled:opacity-45 hover:bg-app-accent hover:text-white`}>
                    <span>在文件中查找</span>
                    <span className="opacity-50 text-[10px]">Ctrl+Shift+F</span>
                  </button>
                  <button disabled={isSaving || isBuilding} onClick={() => { void executeWorkbenchCommand('workbench.action.replaceInFiles'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] disabled:cursor-not-allowed disabled:opacity-45 hover:bg-app-accent hover:text-white`}>
                    <span>在文件中替换</span>
                    <span className="opacity-50 text-[10px]">Ctrl+Shift+H</span>
                  </button>
                  <div className="h-px my-1 mx-2 bg-app-divider"></div>
                  <button
                    type="button"
                    disabled={undoDisabled}
                    aria-label={undoTitle}
                    title={undoTitle}
                    onClick={() => { void executeWorkbenchCommand('workbench.action.editor.undo'); setActiveDropdown(null); }}
                    className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] disabled:cursor-not-allowed disabled:opacity-45 hover:bg-app-accent hover:text-white`}
                  >
                    <span>撤销上次操作</span>
                    <span className="max-w-[92px] truncate opacity-50 text-[10px]">{undoKeybindingLabel}</span>
                  </button>
                  <button
                    type="button"
                    disabled={redoDisabled}
                    aria-label={redoTitle}
                    title={redoTitle}
                    onClick={() => { void executeWorkbenchCommand('workbench.action.editor.redo'); setActiveDropdown(null); }}
                    className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] disabled:cursor-not-allowed disabled:opacity-45 hover:bg-app-accent hover:text-white`}
                  >
                    <span>重做上次操作</span>
                    <span className="max-w-[92px] truncate opacity-50 text-[10px]">{redoKeybindingLabel}</span>
                  </button>
                  <div className="h-px my-1 mx-2 bg-app-divider"></div>
                  <button onClick={() => { handleToolbarAction('copy'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>复制控件/代码</span>
                    <span className="opacity-50 text-[10px]">Ctrl+C</span>
                  </button>
                  <button onClick={() => { handleToolbarAction('paste'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>粘贴至画布</span>
                    <span className="opacity-50 text-[10px]">Ctrl+V</span>
                  </button>
                </GlassPopover>
            </div>

            {/* 视图(V) */}
            <div className="relative">
              <span 
                onClick={(e) => { e.stopPropagation(); setActiveDropdown(activeDropdown === 'view' ? null : 'view'); }}
                className={`cursor-pointer transition-all px-2 py-0.5 rounded-md ${activeDropdown === 'view' ? 'bg-app-raised text-app-text-strong' : 'hover:text-app-text-strong hover:bg-app-raised/70'}`}
              >
                视图(V)
              </span>
              <GlassPopover open={activeDropdown === 'view'} onClose={() => setActiveDropdown(null)} closeOnOutsideClick={false} ariaLabel="视图菜单" zIndex={90} className="top-full w-52 py-1 flex flex-col">
                  <button onClick={() => { void executeWorkbenchCommand('workbench.action.toggleSidebar'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>解决方案资源管理器</span>
                    <span className="opacity-50 text-[9px]">{showLeftSidebar ? '隐藏' : '显示'}</span>
                  </button>
                  <button onClick={() => { void executeWorkbenchCommand('workbench.action.togglePanel'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>提取字段与终端面板</span>
                    <span className="opacity-50 text-[9px]">{showBottomPanel ? '隐藏' : '显示'}</span>
                  </button>
                  <div className="h-px my-1 mx-2 bg-app-divider"></div>
                  <button onClick={() => { void executeWorkbenchCommand('workbench.action.toggleColorTheme'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>切换暗色/亮色皮肤</span>
                    <span className="opacity-50 text-[9px]">{isDarkMode ? '亮色' : '暗色'}</span>
                  </button>
                </GlassPopover>
            </div>

            {/* 项目(P) */}
            <div className="relative">
              <span 
                onClick={(e) => { e.stopPropagation(); setActiveDropdown(activeDropdown === 'project' ? null : 'project'); }}
                className={`cursor-pointer transition-all px-2 py-0.5 rounded-md ${activeDropdown === 'project' ? 'bg-app-raised text-app-text-strong' : 'hover:text-app-text-strong hover:bg-app-raised/70'}`}
              >
                项目(P)
              </span>
              <GlassPopover open={activeDropdown === 'project'} onClose={() => setActiveDropdown(null)} closeOnOutsideClick={false} ariaLabel="项目菜单" zIndex={90} className="top-full w-52 py-1 flex flex-col">
                  <button onClick={() => { void handleRunBuild(); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>编译并热运行游戏</span>
                    <span className="opacity-50 text-[10px]">F5</span>
                  </button>
                  <button onClick={() => { handleStopBuild(); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>强制停止游戏调试</span>
                    <span className="opacity-50 text-[10px]">Shift+F5</span>
                  </button>
                  <button onClick={() => { void handleSolutionBuildCommand('build'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>生成解决方案</span>
                    <span className="opacity-50 text-[10px]">Build</span>
                  </button>
                  <button onClick={() => { void handleSolutionBuildCommand('rebuild'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>重新生成解决方案</span>
                    <span className="opacity-50 text-[10px]">Rebuild</span>
                  </button>
                  <button onClick={() => { void handleSolutionBuildCommand('clean'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>清理解决方案</span>
                    <span className="opacity-50 text-[10px]">Clean</span>
                  </button>
                  <div className="h-px my-1 mx-2 bg-app-divider"></div>
                  <button onClick={() => { void handleCurrentProjectBuildCommand('build'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>编译当前项目</span>
                  </button>
                  <button onClick={() => { void handleCurrentProjectBuildCommand('rebuild'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>重新生成当前项目</span>
                  </button>
                  <button onClick={() => { void handleCurrentProjectBuildCommand('clean'); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>清理当前项目</span>
                  </button>
                  <button onClick={() => { void handleSetStartupProject(activeProjectId); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>设为启动项目</span>
                    <span className="opacity-50 text-[10px]">{activeSolutionProject.name}</span>
                  </button>
                  <div className="h-px my-1 mx-2 bg-app-divider"></div>
                  <button onClick={() => { handleEnvCheck(); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>项目环境开发自检</span>
                  </button>
                </GlassPopover>
            </div>

            {/* 工具(T) */}
            <div className="relative">
              <span 
                onClick={(e) => { e.stopPropagation(); setActiveDropdown(activeDropdown === 'tools' ? null : 'tools'); }}
                className={`cursor-pointer transition-all px-2 py-0.5 rounded-md ${activeDropdown === 'tools' ? 'bg-app-raised text-app-text-strong' : 'hover:text-app-text-strong hover:bg-app-raised/70'}`}
              >
                工具(T)
              </span>
              <GlassPopover open={activeDropdown === 'tools'} onClose={() => setActiveDropdown(null)} closeOnOutsideClick={false} ariaLabel="工具菜单" zIndex={90} className="top-full w-52 py-1 flex flex-col">
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.showCommands'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>命令面板...</span>
                    <span className="opacity-50 text-[10px]">Ctrl+Shift+P</span>
                  </button>
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.openSettings'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>设置...</span>
                    <span className="opacity-50 text-[10px]">Ctrl+,</span>
                  </button>
                  <div className="h-px my-1 mx-2 bg-app-divider"></div>
                  <button onClick={() => { handleEnvCheck(); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>自检开发环境依赖</span>
                    <span className="opacity-50 text-[10px]">检测</span>
                  </button>
                  <button onClick={() => { setShowEnvironmentRepairCenter(true); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>环境修复中心...</span>
                    <span className="opacity-50 text-[10px]">安装</span>
                  </button>
                  <button onClick={() => { setBuildLogs([`> [${new Date().toLocaleTimeString()}] 【系统】编译输出终端已清空。`]); setActiveDropdown(null); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>清空输出终端日志</span>
                    <span className="opacity-50 text-[10px]">清空</span>
                  </button>
                </GlassPopover>
            </div>

            {/* 帮助(H) */}
            <div className="relative">
              <span 
                onClick={(e) => { e.stopPropagation(); setActiveDropdown(activeDropdown === 'help' ? null : 'help'); }}
                className={`cursor-pointer transition-all px-2 py-0.5 rounded-md ${activeDropdown === 'help' ? 'bg-app-raised text-app-text-strong' : 'hover:text-app-text-strong hover:bg-app-raised/70'}`}
              >
                帮助(H)
              </span>
              <GlassPopover open={activeDropdown === 'help'} onClose={() => setActiveDropdown(null)} closeOnOutsideClick={false} ariaLabel="帮助菜单" zIndex={90} className="top-full w-64 py-1 flex flex-col">
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.help.openHelpCenter'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>帮助中心与更新日志...</span>
                    <span className="opacity-50 text-[10px]">{LINGBUILDER_DISPLAY_VERSION}</span>
                  </button>
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.help.openCliGuide'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>AI Bridge 连接中心...</span>
                    <span className="opacity-50 text-[10px]">CLI</span>
                  </button>
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.help.openSponsor'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>赞助</span>
                    <span className="opacity-50 text-[10px]">二维码</span>
                  </button>
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.help.openQQGroup'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>交流QQ群</span>
                    <span className="opacity-50 text-[10px]">QQ</span>
                  </button>
                  <div className="h-px my-1 mx-2 bg-app-divider"></div>
                  {cloudAccountSession.authenticated ? (
                    <>
                      <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.account.logout'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between gap-3 text-[11px] hover:bg-app-accent hover:text-white`}>
                        <span>退出 LingBuilder 账号</span>
                        <span className="min-w-0 truncate opacity-50 text-[10px]">{cloudAccountSession.email}</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.account.login'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                        <span>登录 LingBuilder 账号</span>
                        <span className="opacity-50 text-[10px]">收费模块权益</span>
                      </button>
                      <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.account.register'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                        <span>注册 LingBuilder 账号</span>
                        <span className="opacity-50 text-[10px]">需邮箱验证</span>
                      </button>
                    </>
                  )}
                  <div className="h-px my-1 mx-2 bg-app-divider"></div>
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.help.revealLogs'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>打开本地日志目录</span>
                    <span className="opacity-50 text-[10px]">诊断</span>
                  </button>
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.help.exportLogs'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>导出本地日志…</span>
                    <span className="opacity-50 text-[10px]">反馈</span>
                  </button>
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.help.deleteLogs'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>删除本地日志</span>
                    <span className="opacity-50 text-[10px]">清理</span>
                  </button>
                  <div className="h-px my-1 mx-2 bg-app-divider"></div>
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.help.openFeedbackGitee'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between gap-2 text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span className="truncate">反馈意见与提交 Bug（Gitee）</span>
                    <span className="shrink-0 opacity-50 text-[10px]">国内</span>
                  </button>
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.help.openFeedbackGitHub'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between gap-2 text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span className="truncate">反馈意见与提交 Bug（GitHub）</span>
                    <span className="shrink-0 opacity-50 text-[10px]">国外</span>
                  </button>
                  <div className="h-px my-1 mx-2 bg-app-divider"></div>
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.help.checkForUpdates'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>检查更新</span>
                    <span className="opacity-50 text-[10px]">{cloudAccountSession.pro ? '预览版' : '稳定版'}</span>
                  </button>
                  <button onClick={() => { setActiveDropdown(null); void executeWorkbenchCommand('workbench.action.help.openAbout'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between text-[11px] hover:bg-app-accent hover:text-white`}>
                    <span>关于 LingBuilder IDE...</span>
                    <span className="opacity-50 text-[10px]">{LINGBUILDER_DISPLAY_VERSION}</span>
                  </button>
                </GlassPopover>
            </div>
          </div>
        </div>

        {/* Command & search capsule */}
        <div className="flex min-w-0 flex-1 justify-center px-2">
          <button
            type="button"
            onClick={() => void executeWorkbenchCommand('workbench.action.showCommands')}
            onDoubleClick={event => event.stopPropagation()}
            aria-label="搜索命令或文件"
            title="命令面板 (Ctrl+Shift+P / F1)"
            className="window-no-drag group hidden lg:flex h-6 w-full max-w-xs items-center justify-between gap-2 rounded-md border border-app-border/40 bg-app-surface/60 px-2.5 text-[11px] text-app-text-muted shadow-xs transition-all hover:border-app-border hover:bg-app-surface hover:text-app-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-app-accent"
          >
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 opacity-70 transition-opacity group-hover:opacity-100" aria-hidden="true" />
              <span className="truncate">搜索命令或文件…</span>
            </span>
            <kbd className="shrink-0 rounded border border-app-border/60 bg-app-raised/80 px-1.5 py-px font-mono text-[10px] leading-4 text-app-text-secondary">Ctrl+Shift+P</kbd>
          </button>
        </div>

        {/* Right window controls */}
        <div className="window-no-drag flex shrink-0 items-center gap-0" onDoubleClick={e => e.stopPropagation()}>
          {/* 账号入口与 Pro 徽标（2026-12-05 自左侧品牌名旁移入）；原「LingBuilder x.y.z · 中文集成开发环境」斜体文案已移除，版本号仍由左侧品牌名展示 */}
          <div className="flex shrink-0 items-center gap-2 pr-2">
            <AccountTitleBarEntry
              onOpenAccountSettings={() => {
                setSettingsFocusCategory('账号');
                setShowSettingsDialog(true);
                void loadWorkbenchConfiguration();
              }}
              isDarkMode={isDarkMode}
            />
            <ProTitleBarBadge
              onOpen={() => {
                setSettingsFocusCategory('账号');
                setShowSettingsDialog(true);
                void loadWorkbenchConfiguration();
              }}
              isDarkMode={isDarkMode}
            />
          </div>

          <button 
            onClick={handleWindowMinimize}
            className="w-11 h-9 flex items-center justify-center text-app-text-secondary transition-colors duration-150 hover:bg-app-raised hover:text-app-text-strong"
            title="最小化"
            aria-label="最小化"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={handleWindowToggleMaximize}
            className="w-11 h-9 flex items-center justify-center text-app-text-secondary transition-colors duration-150 hover:bg-app-raised hover:text-app-text-strong"
            title={isMaximizedApp ? "还原" : "最大化"}
            aria-label={isMaximizedApp ? "还原" : "最大化"}
          >
            {isMaximizedApp ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          
          <button 
            onClick={() => setShowCloseConfirmModal(true)}
            className="w-12 h-9 flex items-center justify-center text-app-text-secondary transition-colors duration-150 hover:bg-rose-600 hover:text-white"
            title="关闭"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Toolbar */}
      <div 
        id="ide-top-toolbar" 
        className="h-10 flex items-center justify-between px-3 border-b border-app-border/60 bg-app-panel shrink-0 select-none"
      >
        <div className="min-w-0 flex-1 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {/* GROUP 1: 文件和编辑操作 */}
          <div className="flex items-center gap-0.5 px-0.5 py-0.5">
            <button
              onClick={() => handleToolbarAction('new')}
              className={`p-1 rounded cursor-pointer transition-all active:scale-95 ${
                'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
              }`}
              title="新建 (创建一个新的 LingBuilder 项目、窗口或设计文件)"
            >
              <FolderPlus className="w-4 h-4 text-sky-400" />
            </button>
            <button
              onClick={() => void handleToolbarAction('open')}
              className={`p-1 rounded cursor-pointer transition-all active:scale-95 ${
                'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
              }`}
              title="打开 (打开已有项目或设计文件)"
            >
              <FolderOpen className="w-4 h-4 text-amber-500" />
            </button>
            <button
              onClick={() => void handleToolbarAction('save')}
              disabled={isSaving || isBuilding}
              className={`p-1 rounded cursor-pointer transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
                'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
              }`}
              title={isSaving ? '正在保存当前项目' : '保存 (保存当前项目、窗口设计、代码或配置修改)'}
            >
              <Save className="w-4 h-4 text-emerald-500" />
            </button>
            
            <div className="w-px h-4 mx-1 bg-app-divider"></div>

            <button
              type="button"
              onClick={() => void executeWorkbenchCommand('workbench.action.editor.undo')}
              disabled={undoDisabled}
              aria-label={undoTitle}
              className={`p-1 rounded cursor-pointer transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 ${
                'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
              }`}
              title={undoTitle}
            >
              <Undo2 className="w-4 h-4 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() => void executeWorkbenchCommand('workbench.action.editor.redo')}
              disabled={redoDisabled}
              aria-label={redoTitle}
              className={`p-1 rounded cursor-pointer transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 ${
                'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
              }`}
              title={redoTitle}
            >
              <Redo2 className="w-4 h-4 text-slate-400" />
            </button>
            
            <div className="w-px h-4 mx-1 bg-app-divider"></div>

            <button
              onClick={() => handleToolbarAction('copy')}
              className={`p-1 rounded cursor-pointer transition-all active:scale-95 ${
                'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
              }`}
              title="复制 (复制当前选中的组件、文本或设计器对象)"
            >
              <Copy className="w-4 h-4 text-slate-300" />
            </button>
            <button
              onClick={() => handleToolbarAction('paste')}
              className={`p-1 rounded cursor-pointer transition-all active:scale-95 ${
                'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
              }`}
              title="粘贴 (将剪贴板中的组件、文本或对象粘贴到当前设计器/编辑器)"
            >
              <ClipboardPaste className="w-4 h-4 text-slate-300" />
            </button>
          </div>

          <div className="w-px h-5 mx-1.5 bg-app-divider"></div>

          {/* GROUP 2: 代码生成、运行和环境检测。设计器控件从设计器内的工具箱添加。 */}
          <div className="flex items-center gap-0.5 px-0.5 py-0.5">
            {!activeProjectIsDllOutput && (
              <button
                id="btn-build-current-project"
                onClick={() => { void handleCurrentProjectBuildCommand('build'); }}
                disabled={isBuilding}
                className={`flex items-center gap-1 px-2 py-1 rounded-md transition-all active:scale-95 whitespace-nowrap ${
                  'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
                } ${isBuilding ? 'opacity-50 cursor-wait' : 'cursor-pointer'}`}
                title="编译当前项目 (只编译当前激活项目及其引用依赖，不运行；编译并运行请点「运行」/F5)"
              >
                <span className="text-[11px]">编译当前项目</span>
                <Cpu className="w-4 h-4 shrink-0 text-amber-500" />
              </button>
            )}
            {activeProjectIsDllOutput && (
              <button
                id="btn-generate-dll"
                onClick={() => { void handleGenerateDllOutput(); }}
                disabled={isBuilding}
                className={`flex items-center gap-1 px-2 py-1 rounded-md transition-all active:scale-95 whitespace-nowrap ${
                  'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
                } ${isBuilding ? 'opacity-50 cursor-wait' : 'cursor-pointer'}`}
                title="生成动态库 (编译当前 DLL 项目产出 .dll 与导入库 .lib，不运行；快捷方式：生成菜单 → 生成解决方案)"
              >
                <span className="text-[11px]">生成动态库</span>
                <Hammer className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-sky-400' : 'text-sky-600'}`} />
              </button>
            )}
            <button
              id="btn-run-f5"
              onClick={handleRunBuild}
              disabled={isBuilding || activeProjectIsDllOutput}
              aria-busy={isBuilding}
              className={`relative mx-1 flex items-center gap-1.5 overflow-hidden rounded-md px-3 py-1 font-semibold whitespace-nowrap text-white transition-all duration-200 active:scale-95 bg-emerald-600 shadow-[0_0_0_1px_rgba(16,185,129,0.45),0_2px_10px_-2px_rgba(16,185,129,0.55)] hover:bg-emerald-500 hover:shadow-[0_0_0_1px_rgba(52,211,153,0.6),0_4px_14px_-2px_rgba(16,185,129,0.7)] ${
                isBuilding
                  ? 'lb-shimmer-bar animate-pulse cursor-wait'
                  : activeProjectIsDllOutput
                    ? 'opacity-40 grayscale shadow-none cursor-not-allowed'
                    : 'cursor-pointer'
              }`}
              title={activeProjectIsDllOutput
                ? "运行 F5 已禁用：动态库（DLL）项目没有运行入口。请点击旁边的「生成动态库」按钮（锤子图标）一键编译 DLL 产物"
                : "运行 F5 (编译并运行当前项目，快捷键是 F5)"}
            >
              <span className="relative text-[11px]">运行</span>
              <Play className="relative w-3.5 h-3.5 shrink-0 fill-white text-white" />
            </button>
            <button
              id="btn-stop-debugging"
              onClick={handleStopBuild}
              className={`flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer transition-all active:scale-95 whitespace-nowrap ${
                'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
              }`}
              title="停止 (Shift+F5)&#10;取消在途生成请求并终止所有受控运行进程"
            >
              <span className="text-[11px]">停止</span>
              <Square className="w-4 h-4 shrink-0 fill-red-500/10 text-red-500" />
            </button>
            <button
              onClick={() => {
                setBuildLogs(prev => [...prev, `> [${new Date().toLocaleTimeString()}] 正在重启当前调试实例...`]);
                void handleRunBuild();
              }}
              disabled={isBuilding || activeProjectIsDllOutput}
              className={`flex items-center gap-1 px-2 py-1 rounded-md transition-all active:scale-95 whitespace-nowrap ${
                'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
              } ${isBuilding || activeProjectIsDllOutput ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
              title={activeProjectIsDllOutput
                ? "重新运行已禁用：动态库（DLL）项目没有运行入口。请使用「生成动态库」按钮编译 DLL 产物"
                : "重新运行 (停止/刷新后重新运行当前项目)"}
            >
              <span className="text-[11px]">重新运行</span>
              <RefreshCw className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-indigo-400' : 'text-indigo-600'}`} />
            </button>
            <button
              id="btn-export-installer"
              onClick={() => { void executeWorkbenchCommand('workbench.action.project.exportInstaller', activeProjectId); }}
              disabled={isSaving || isBuilding || activeProjectIsDllOutput}
              className={`flex items-center gap-1 px-2 py-1 rounded-md transition-all active:scale-95 whitespace-nowrap ${
                'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
              } ${isSaving || isBuilding || activeProjectIsDllOutput ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
              title={activeProjectIsDllOutput
                ? "一键导出安装包已禁用：动态库（DLL）项目没有可安装的 exe 产物"
                : "一键导出安装包 (把当前项目最近一次成功构建的产物打包为 NSIS 安装程序 setup.exe，需先构建；与右键项目「导出安装包…」是同一个功能)"}
            >
              <span className="text-[11px]">一键导出安装包</span>
              <Package className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-violet-400' : 'text-violet-600'}`} />
            </button>
            <button
              onClick={handleEnvCheck}
              className={`flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer transition-all active:scale-95 whitespace-nowrap ${
                'text-app-text-secondary hover:text-app-text-strong hover:bg-app-raised'
              }`}
              title="环境检查 (检测 Node.js、MSVC、Windows SDK、CMake、g++、clang++、WebView2 与 Windows 平台)"
            >
              <span className="text-[11px]">环境检查</span>
              <ShieldCheck className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`} />
            </button>
          </div>
        </div>

        {/* Right side items */}
        <div className="shrink-0 flex items-center gap-2 sm:gap-4">

          {/* Editor group layout controls live in the global toolbar to avoid consuming an editor row. */}
          <div
            data-testid="editor-layout-toolbar"
            className={`flex items-center rounded-md p-0.5 border ${
              'bg-app-surface/60 border-app-border/50'
            }`}
          >
            <button
              type="button"
              onClick={() => void executeWorkbenchCommand('workbench.action.editor.splitRight')}
              aria-label="左右拆分编辑区"
              aria-pressed={editorGroupLayout.groups.length > 1 && editorGroupLayout.orientation === 'horizontal'}
              className={`p-1 rounded cursor-pointer transition-colors ${
                editorGroupLayout.groups.length > 1 && editorGroupLayout.orientation === 'horizontal'
                  ? 'bg-app-accent-soft text-app-accent'
                  : isDarkMode ? 'text-slate-300 hover:bg-app-raised hover:text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
              title="左右拆分编辑区"
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void executeWorkbenchCommand('workbench.action.editor.splitDown')}
              aria-label="上下拆分编辑区"
              aria-pressed={editorGroupLayout.groups.length > 1 && editorGroupLayout.orientation === 'vertical'}
              className={`p-1 rounded cursor-pointer transition-colors ${
                editorGroupLayout.groups.length > 1 && editorGroupLayout.orientation === 'vertical'
                  ? 'bg-app-accent-soft text-app-accent'
                  : isDarkMode ? 'text-slate-300 hover:bg-app-raised hover:text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
              title="上下拆分编辑区"
            >
              <Rows2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {editorGroupLayout.groups.length > 1 && (
              <button
                type="button"
                onClick={() => void executeWorkbenchCommand('workbench.action.editor.moveToSecondGroup')}
                aria-label="将当前标签移到第二编辑组"
                className={`p-1 rounded cursor-pointer transition-colors ${
                  isDarkMode ? 'text-violet-300 hover:bg-app-raised hover:text-white' : 'text-violet-700 hover:bg-slate-100'
                }`}
                title="将当前标签移到第二编辑组"
              >
                <MoveRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void executeWorkbenchCommand('workbench.action.editor.singleGroup')}
              disabled={editorGroupLayout.groups.length === 1}
              aria-label="恢复为单编辑区"
              aria-pressed={editorGroupLayout.groups.length === 1}
              className={`p-1 rounded transition-colors disabled:cursor-default ${
                editorGroupLayout.groups.length === 1
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : isDarkMode ? 'text-emerald-300 hover:bg-app-raised hover:text-white' : 'text-emerald-700 hover:bg-slate-100'
              }`}
              title={editorGroupLayout.groups.length === 1 ? '当前已是单编辑区' : '恢复为单编辑区'}
            >
              <Square className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Command and settings entry points remain visible when the desktop menu is collapsed. */}
          <div className={`flex items-center rounded-md p-0.5 border ${
            'bg-app-surface/60 border-app-border/50'
          }`}>
            <button
              onClick={() => void handleStartNativeDebug()}
              disabled={isBuilding || (nativeDebugSession && !['terminated', 'error'].includes(nativeDebugSession.state))}
              className="p-1 rounded text-violet-400 hover:text-violet-200 disabled:opacity-40"
              title="开始原生调试（点击编辑器左侧圆点区域设置断点；Shift+点击设置条件断点）"
              aria-label="开始原生调试"
            >
              <Bug className="w-4 h-4" />
            </button>
            {nativeDebugSession?.state === 'stopped' && <>
              <button onClick={() => void handleDebugControl('continue')} className="px-1 text-[10px] text-emerald-400" title="继续">继续</button>
              <button onClick={() => void handleDebugControl('next')} className="px-1 text-[10px] text-sky-400" title="逐过程">单步</button>
              <button onClick={() => void handleDebugControl('step-in')} className="px-1 text-[10px] text-cyan-400" title="逐语句">进入</button>
              <button onClick={() => void handleDebugControl('step-out')} className="px-1 text-[10px] text-amber-400" title="跳出">跳出</button>
            </>}
            <button
              type="button"
              onClick={() => void executeWorkbenchCommand('workbench.action.findInFiles')}
              disabled={isSaving || isBuilding}
              aria-label="在文件中查找"
              className={`p-1 rounded cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-45 ${isDarkMode ? 'text-amber-400 hover:bg-app-raised hover:text-white' : 'text-amber-700 hover:bg-slate-100'}`}
              title="在文件中查找 (Ctrl+Shift+F)"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void executeWorkbenchCommand('workbench.action.showCommands')}
              aria-label="打开命令面板"
              className={`p-1 rounded cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${isDarkMode ? 'text-sky-400 hover:bg-app-raised hover:text-white' : 'text-sky-700 hover:bg-slate-100'}`}
              title="命令面板 (Ctrl+Shift+P / F1)"
            >
              <CommandIcon className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void executeWorkbenchCommand('workbench.action.openSettings')}
              aria-label="打开设置"
              className={`p-1 rounded cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${isDarkMode ? 'text-slate-300 hover:bg-app-raised hover:text-white' : 'text-slate-700 hover:bg-slate-100'}`}
              title="设置 (Ctrl+,)"
            >
              <SettingsIcon className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Panels Toggles */}
          <div className={`flex items-center rounded-md p-0.5 border ${
            'bg-app-surface/60 border-app-border/50'
          }`}>
            <button
              onClick={() => void executeWorkbenchCommand('workbench.action.toggleSidebar')}
              className={`p-1 rounded cursor-pointer transition-colors ${
                showLeftSidebar 
                  ? isDarkMode ? 'bg-app-surface text-app-text-strong' : 'bg-slate-100 text-slate-900 font-medium' 
                  : isDarkMode ? 'text-app-text-secondary hover:text-app-text-strong' : 'text-slate-500 hover:text-slate-800'
              }`}
              title="切换解决方案管理器"
            >
              <FolderCode className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => void executeWorkbenchCommand('workbench.action.togglePanel')}
              className={`p-1 rounded cursor-pointer transition-colors ${
                showBottomPanel 
                  ? isDarkMode ? 'bg-app-surface text-app-text-strong' : 'bg-slate-100 text-slate-900 font-medium' 
                  : isDarkMode ? 'text-app-text-secondary hover:text-app-text-strong' : 'text-slate-500 hover:text-slate-800'
              }`}
              title="切换提取列表与终端"
            >
              <Terminal className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void executeWorkbenchCommand('workbench.action.help.openCliGuide')}
              aria-label="AI Bridge 连接中心"
              className={`p-1 rounded cursor-pointer transition-colors ${
                isDarkMode ? 'text-slate-400 hover:text-cyan-300' : 'text-slate-500 hover:text-cyan-700'
              }`}
              title="AI Bridge 连接中心"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="w-px h-4 bg-app-divider"></div>

          {/* Theme Switcher */}
          <button
            onClick={() => void executeWorkbenchCommand('workbench.action.toggleColorTheme')}
            className="p-1 rounded transition-colors cursor-pointer text-app-text-secondary hover:bg-app-raised hover:text-app-text-strong"
            title="切换暗色/亮色"
          >
            {isDarkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-600" />}
          </button>
        </div>
      </div>

      {/* Main Workspace Frame */}
      <div className="flex-1 flex overflow-hidden select-none">
        {/* Left Visual Studio style dockable sidebar */}
        <Sidebar
          workspaceKey={currentWorkspacePath}
          files={files}
          activeFile={activeFile}
          onSelectFile={handleSelectFile}
          onRunBuild={handleRunBuild}
          isBuilding={isBuilding}
          isDarkMode={isDarkMode}
          showLeftSidebar={showLeftSidebar}
          setShowLeftSidebar={commitSidebarVisible}
          showDesignerToolbox={isDesignerViewActive}
          onDesignerToolboxHostChange={setDesignerToolboxHost}
          onSetStatus={handleSetStatus}
          drawerWidth={leftWidth}
          onDeleteFile={handleDeleteFile}
          onRenameFile={handleRenameFile}
          sourceControlStatus={sourceControlStatus}
          onSourceControlChanged={refreshSourceControlStatus}
          onExecuteSourceControlCommand={executeSourceControlCommand}
          solution={solution}
          commandService={commandServiceRef.current}
          onExecuteCommand={executeWorkbenchCommand}
          activeProjectId={activeProjectId}
          onRefreshSolution={refreshSolution}
          onCreateProject={openProjectTypeDialog}
          onSetStartupProject={handleSetStartupProject}
          onConfigureProjectReferences={handleConfigureProjectReferences}
          onToggleMultiStartupProject={handleToggleMultiStartupProject}
          onConfigureBuildProperties={openProjectBuildPropertiesDialog}
          onConfigureBuildPaths={projectId => openProjectBuildPathsDialog(projectId)}
          onConfigureEmbeddedResources={projectId => { void executeWorkbenchCommand('workbench.action.project.configureEmbeddedResources', projectId); }}
          onDeleteProject={handleDeleteSolutionProject}
          onSolutionCommand={async (command, projectId) => { await handleSolutionBuildCommand(command, projectId); }}
          onCloseSolution={() => { void executeWorkbenchCommand('workbench.action.files.closeSolution'); }}
          onOpenSolutionDirectory={handleOpenSolutionDirectory}
          onOpenProjectDirectory={handleOpenProjectDirectory}
          onOpenProjectGlobalVariables={projectId => { void executeWorkbenchCommand('workbench.action.project.openGlobalVariables', projectId); }}
          onOpenProjectDataTypes={projectId => { void executeWorkbenchCommand('workbench.action.project.openDataTypes', projectId); }}
          onOpenProjectDllCommands={projectId => { void executeWorkbenchCommand('workbench.action.project.openDllCommands', projectId); }}
          onOpenProjectCppSourceLibrary={projectId => { void executeWorkbenchCommand('workbench.action.project.openCppSourceLibrary', projectId); }}
          onCreateFunctionLibrary={handleCreateFunctionLibrary}
          onCreateFunctionLibraryFolder={handleCreateFunctionLibraryFolder}
          onDeleteFunctionLibraryFolder={handleDeleteFunctionLibraryFolder}
          functionLibraryFolderVersion={functionLibraryFolderVersion}
          onPasteFunctionLibrary={handlePasteFunctionLibrary}
          onCopySolutionFullPath={() => executeWorkbenchCommand('workbench.action.solution.copyFullPath')}
          onCopyProjectFullPath={projectId => executeWorkbenchCommand('workbench.action.project.copyFullPath', projectId)}
          onAddProjectResource={handleAddProjectResource}
          onAddProjectCppSource={projectId => { void executeWorkbenchCommand('workbench.action.project.addCppSourceFiles', projectId); }}
          onOpenProjectAssetsDirectory={handleOpenProjectAssetsDirectory}
          onExportLcppSourcePackage={projectId => { void executeWorkbenchCommand('workbench.action.project.exportLcppSourcePackage', projectId); }}
          onExportInstaller={projectId => { void executeWorkbenchCommand('workbench.action.project.exportInstaller', projectId); }}
          onCopyProjectResourcePath={handleCopyProjectResourcePath}
          onDeleteProjectResource={handleDeleteProjectResource}
          fontSize={sidebarFontSize}
          activeModuleHintId={moduleHint?.itemId}
          onShowModuleHint={handleShowModuleHint}
        />

        {/* LEFT DRAG RESIZER：展开态纯拖拽调宽（折叠入口在活动栏/标题栏/命令面板），折叠态点击展开 */}
        <SidebarResizeSash
          visible={showLeftSidebar}
          isDarkMode={isDarkMode}
          onResizeStart={startResizeLeft}
          onResetWidth={resetLeftSidebarWidth}
          onToggleVisibility={toggleSidebarVisibility}
        />

        {/* Central Comparative Editor Area */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          <div className={`flex-1 flex min-h-0 ${isDarkMode ? 'bg-[#141418]' : 'bg-white'} ${editorGroupLayout.orientation === 'horizontal' ? 'flex-row' : 'flex-col'}`}>
            {projectFilesReady ? <div
              className="flex min-h-0 min-w-0 flex-1 flex-col"
              onFocusCapture={() => activateEditorGroup('primary')}
              onMouseDownCapture={() => activateEditorGroup('primary')}
            >
              {projectFileLoadProblems.length > 0 && (
                <div
                  className={`shrink-0 border-b px-3 py-2 text-xs ${isDarkMode ? 'border-[#3a3a2c] bg-[#2a2416] text-amber-200' : 'border-amber-200 bg-amber-50 text-amber-900'}`}
                  role="alert"
                  data-testid="project-file-encoding-problems"
                >
                  <div className="font-medium">
                    {projectFileLoadProblems.length} 个项目文件无法按 UTF-8 读取，已跳过（其余文件照常可用）：
                  </div>
                  <div className="mt-1 space-y-1">
                    {projectFileLoadProblems.map(problem => (
                      <div key={problem.path} className="flex flex-wrap items-center gap-2">
                        <span className="break-all">{problem.message}</span>
                        {problem.code === 'INVALID_UTF8' && (
                          <button
                            type="button"
                            onClick={() => void handleConvertProjectFileEncoding(problem)}
                            className={`shrink-0 rounded border px-2 py-0.5 font-medium ${
                              isDarkMode
                                ? 'border-amber-500/50 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                                : 'border-amber-300 bg-white text-amber-800 hover:bg-amber-100'
                            }`}
                          >
                            按 GBK 转存为 UTF-8
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <DiffViewer
              ref={diffViewerRef}
              diffResult={diffResult}
              strings={activeFile.strings}
              onUpdateStringTranslation={handleUpdateStringTranslation}
              onResetTranslation={handleResetTranslation}
              onUpdateSourceContent={handleUpdateSourceContent}
              onUpdateProjectSources={handleUpdateProjectSources}
              onOpenProjectDataTypes={activeProjectHasWindowDesigner
                ? () => { void executeWorkbenchCommand('workbench.action.project.openDataTypes', activeProjectIdRef.current); }
                : undefined}
              onOpenProjectDllCommands={activeProjectHasWindowDesigner
                ? () => { void executeWorkbenchCommand('workbench.action.project.openDllCommands', activeProjectIdRef.current); }
                : undefined}
              onOpenProjectCppSourceLibrary={activeProjectHasWindowDesigner
                ? () => { void executeWorkbenchCommand('workbench.action.project.openCppSourceLibrary', activeProjectIdRef.current); }
                : undefined}
              isDarkMode={isDarkMode}
              activeFile={activeFile}
              editorFontSize={editorFontSize}
              onFontSizeChange={setEditorFontSize}
              openTabs={openTabs}
              activeTabPath={activeFile.path}
              onSelectTab={handleSelectFile}
              onCloseTab={handleCloseTab}
              allFiles={files}
              activeProjectSourceRoot={activeSolutionProject.sourceRoot}
              designerProject={activeProjectHasWindowDesigner ? windowDesignerState.project : undefined}
              designerToolboxHost={designerToolboxHost}
              onDesignerViewActiveChange={setIsDesignerViewActive}
              moduleContext={moduleContext}
              activeWindowId={windowDesignerState.activeWindowId}
              textModelWorkspaceId={textModelWorkspaceId}
              textModelProjectId={loadedProjectId}
              onEditorStateChange={publishPrimaryEditorState}
              editorExperienceMode={editorExperienceMode}
              onExperienceModeChange={handleEditorExperienceModeChange}
              problems={workbenchProblems}
              onShowCommandHint={handleShowCommandHint}
              commandService={commandServiceRef.current}
              getCommandContext={() => commandContextRef.current}
            /></div> : (
              <div
                className={`flex min-h-0 flex-1 items-center justify-center p-6 ${isDarkMode ? 'bg-[#141418] text-slate-200' : 'bg-slate-50 text-slate-800'}`}
                role={projectFileEditorAvailability === 'error' ? 'alert' : 'status'}
                aria-live={projectFileEditorAvailability === 'error' ? 'assertive' : 'polite'}
                data-project-file-load-state={projectFileEditorAvailability}
              >
                <div className={`w-full max-w-md rounded-lg border p-6 text-center shadow-sm ${
                  isDarkMode ? 'border-[#34343c] bg-[#1c1c22]' : 'border-slate-200 bg-white'
                }`}>
                  <RefreshCw className={`mx-auto mb-3 h-7 w-7 ${projectFilesLoading ? 'animate-spin text-blue-400' : 'text-amber-500'}`} />
                  <div className="text-sm font-semibold">
                    {projectFilesLoading ? '正在载入项目文件' : '项目文件载入失败'}
                  </div>
                  <p className={`mt-2 text-xs leading-5 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    {projectFilesLoading
                      ? `正在读取“${activeSolutionProject.name}”的权威磁盘内容，完成前编辑器保持只读。`
                      : projectFileLoadState.error || '无法读取项目文件，请重试或切换到其他项目。'}
                  </p>
                  {projectFileEditorAvailability === 'error' && (
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProjectFileLoadState(createProjectFileLoadState(activeProjectId, 'loading'));
                        setEditorState(createInactiveTextEditorStatus('loading-project'));
                        setProjectFileReloadToken(token => token + 1);
                      }}
                      className={`inline-flex items-center gap-2 rounded border px-3 py-1.5 text-xs font-medium ${
                        isDarkMode
                          ? 'border-blue-500/50 bg-blue-500/10 text-blue-200 hover:bg-blue-500/20'
                          : 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100'
                      }`}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      重试载入
                    </button>
                    <button
                      type="button"
                      onClick={() => void executeWorkbenchCommand('workbench.action.files.closeSolution')}
                      className={`inline-flex items-center gap-2 rounded border px-3 py-1.5 text-xs font-medium ${
                        isDarkMode
                          ? 'border-slate-500/50 bg-slate-500/10 text-slate-200 hover:bg-slate-500/20'
                          : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      关闭此解决方案
                    </button>
                    </div>
                  )}
                </div>
              </div>
            )}
            {projectFilesReady && editorGroupLayout.groups[1] && (() => {
              const group = editorGroupLayout.groups[1];
              const selected = files.find(file => file.path === group.activePath) || files.find(file => file.path === group.tabs[0]);
              if (!selected) return null;
              return <div
                className={`flex min-h-0 min-w-0 flex-1 flex-col border-[#303038] ${editorGroupLayout.orientation === 'horizontal' ? 'border-l' : 'border-t'}`}
                onFocusCapture={() => activateEditorGroup('secondary')}
                onMouseDownCapture={() => activateEditorGroup('secondary')}
              >
                <div className={`flex h-8 shrink-0 items-center overflow-x-auto border-b px-2 gap-1 ${
                  isDarkMode ? 'bg-app-panel border-app-border/70' : 'bg-slate-100 border-slate-200'
                }`}>
                  {group.tabs.map(tabPath => {
                    const file = files.find(item => item.path === tabPath); if (!file) return null;
                    const isActive = tabPath === selected.path;
                    const isDirty = Boolean(file.isModified);
                    return (
                      <div
                        key={tabPath}
                        onClick={() => setEditorGroupLayout(previous => selectEditorGroupTab(previous, group.id, tabPath))}
                        className={`group relative flex h-7 shrink-0 items-center gap-1.5 px-3 text-[11px] font-semibold rounded-t-md cursor-pointer transition-colors border-t border-x ${
                          isActive
                            ? isDarkMode
                              ? 'bg-app-surface border-app-border/80 text-app-text-strong shadow-sm'
                              : 'bg-white border-slate-300 text-slate-900 shadow-sm'
                            : isDarkMode
                              ? 'bg-transparent border-transparent text-app-text-muted hover:text-app-text hover:bg-app-raised/40'
                              : 'bg-transparent border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                        }`}
                      >
                        {isActive && (
                          <motion.div
                            layoutId="secondary-group-active-tab-indicator"
                            className="absolute bottom-0 left-0 right-0 h-[2px] bg-app-accent shadow-[0_0_8px_rgba(37,137,255,0.6)]"
                            transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                          />
                        )}
                        <span className="truncate max-w-28">{file.name}</span>
                        <div className="relative w-3.5 h-3.5 shrink-0 flex items-center justify-center">
                          {isDirty && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.6)] transition-all duration-150 group-hover:opacity-0 group-hover:scale-75 pointer-events-none"
                              title="未保存"
                            />
                          )}
                          <button
                            type="button"
                            onClick={event => { event.stopPropagation(); setEditorGroupLayout(previous => closeEditorGroupTab(previous, group.id, tabPath)); }}
                            className={`w-3.5 h-3.5 rounded hover:bg-slate-400/20 flex items-center justify-center text-app-text-muted hover:text-rose-400 transition-all duration-150 ${
                              isDirty
                                ? 'opacity-0 scale-75 group-hover:opacity-100 group-hover:scale-100 absolute inset-0'
                                : 'opacity-40 group-hover:opacity-100'
                            }`}
                          >
                            <span className="leading-none text-xs">×</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <button onClick={() => void moveSecondaryTabToPrimary(selected.path)} className="ml-auto shrink-0 px-2 py-0.5 rounded text-[10px] text-app-text-muted hover:text-app-text hover:bg-app-raised/60 transition-colors">移到第一组</button>
                </div>
                <div className="min-h-0 flex-1">
                  <MonacoCodeEditor
                    ref={secondaryEditorRef}
                    sourceCode={getCurrentFileContent(selected)} language={selected.language} isDarkMode={isDarkMode}
                    readOnly={isSaving || isBuilding} onChange={value => updateEditorGroupFile(selected.path, value)}
                    editorFontSize={editorFontSize} onFontSizeChange={setEditorFontSize} filePath={selected.path}
                    modelIdentity={textModelIdentity(loadedProjectId, selected.path)} modelSurface="secondary"
                    moduleContext={moduleContext} designerProject={activeProjectHasWindowDesigner ? windowDesignerState.project : undefined}
                    onEditorStateChange={publishSecondaryEditorState}
                  />
                </div>
              </div>;
            })()}
          </div>

          {/* BOTTOM DRAG RESIZER & COLLAPSE TOGGLE */}
          <div
            className={`h-[6px] relative flex items-center justify-center select-none z-20 shrink-0 group ${
              showBottomPanel
                ? isDarkMode
                  ? 'cursor-row-resize hover:bg-app-accent/20 active:bg-app-accent/30'
                  : 'cursor-row-resize hover:bg-app-accent/20 active:bg-app-accent/30'
                : isDarkMode
                  ? 'bg-[#16161c] border-t border-[#2d2d34] cursor-pointer hover:bg-amber-500/10'
                  : 'bg-slate-50 border-t border-slate-200 cursor-pointer hover:bg-amber-500/10'
            }`}
            onMouseDown={showBottomPanel ? startResizeBottom : undefined}
            title={showBottomPanel ? "拖拽调整底部面板高度 / 双击重置 / 点击按钮折叠" : "点击展开底部面板"}
            onDoubleClick={showBottomPanel ? () => setBottomHeight(260) : undefined}
            onClick={showBottomPanel ? undefined : toggleBottomPanelVisibility}
          >
            {/* 极简分隔线：常态 1px 细线，hover/active 时点亮为 2px 品牌高光线 */}
            <div
              className={`pointer-events-none transition-colors duration-150 ${
                showBottomPanel
                  ? 'h-[1px] w-full bg-app-divider group-hover:h-[2px] group-hover:bg-app-accent group-active:h-[2px] group-active:bg-app-accent shadow-[0_0_8px_rgba(37,137,255,0)] group-hover:shadow-[0_0_8px_rgba(37,137,255,0.4)]'
                  : isDarkMode
                    ? 'h-[1px] w-20 rounded-full bg-amber-500/20 group-hover:bg-amber-500/50'
                    : 'h-[1px] w-20 rounded-full bg-amber-500/40 group-hover:bg-amber-500/70'
              }`}
            />

            <button
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                toggleBottomPanelVisibility();
              }}
              className={`absolute top-1/2 -translate-y-1/2 w-12 h-[16px] border rounded shadow-lg flex items-center justify-center cursor-pointer transition-all hover:scale-105 z-30 group-hover:opacity-100 opacity-60 ${
                isDarkMode
                  ? 'bg-[#2d2d36] hover:bg-[#3a3a45] active:bg-[#4a4a58] border-[#444] hover:border-blue-500/60'
                  : 'bg-white hover:bg-slate-50 active:bg-slate-100 border-slate-300 hover:border-blue-500/60'
              }`}
              title={showBottomPanel ? "折叠底部面板" : "展开底部面板"}
              aria-label={showBottomPanel ? "折叠底部面板" : "展开底部面板"}
            >
              {showBottomPanel ? (
                <ChevronDown className="w-3 h-3 text-slate-400 group-hover:text-blue-400 transition-transform" />
              ) : (
                <ChevronUp className="w-3 h-3 text-amber-500 group-hover:text-amber-400 transition-transform group-hover:scale-110" />
              )}
            </button>
          </div>

          {/* Bottom Table and Terminal Panel */}
          {showBottomPanel && (
            <BottomPanel
              strings={activeFile.strings}
              problems={workbenchProblems}
              buildLogs={buildLogs}
              debugLogs={debugLogs}
              onClearLogs={handleClearLogs}
              onSelectLine={handleSelectLine}
              onSelectProblem={handleSelectProblem}
              onUpdateStringTranslation={handleUpdateStringTranslation}
              onSetStatus={handleSetStatus}
              isDarkMode={isDarkMode}
              activeTab={activeTabInBottom}
              onActiveTabChange={setActiveTabInBottom}
              showCodeMapping={activeFile.language !== 'lingcpp'}
              moduleHint={moduleHint}
              commandHint={commandHint}
              height={bottomHeight}
              fontSize={panelFontSize}
              commandService={commandServiceRef.current}
              findResults={findResultsData}
              onFindResultJump={handleFindResultJump}
            />
          )}
        </div>

      </div>

      <CommandPalette
        open={showCommandPalette}
        query={commandQuery}
        commands={commandPaletteCommands}
        isDarkMode={isDarkMode}
        recentCommandIds={commandPaletteRecents}
        onQueryChange={setCommandQuery}
        onExecute={executeCommandFromPalette}
        onClose={() => setShowCommandPalette(false)}
      />

      <WorkspaceSearchDialog
        open={workspaceSearchMode !== null}
        initialMode={workspaceSearchMode || 'search'}
        isDarkMode={isDarkMode}
        activeFilePath={activeFile?.path}
        activeProjectId={activeProjectId}
        hasUnsavedFiles={files.some(isEditorFileDirty) || designerDirty}
        onClose={() => setWorkspaceSearchMode(null)}
        contextVersion={projectFileLoadGenerationRef.current}
        onQuery={handleWorkspaceSearchQuery}
        onPreview={handleWorkspaceReplacePreview}
        onApply={handleWorkspaceReplaceApply}
        onRollback={handleWorkspaceReplaceRollback}
        onReveal={match => { void handleWorkspaceSearchReveal(match); }}
        onSaveBeforeReplace={() => handleSaveWorkspace('工作区替换前保存')}
      />

      <ProjectTypeDialog
        open={showProjectTypeDialog}
        isDarkMode={isDarkMode}
        onSelectWindowsUi={() => handleProjectTypeSelected('windows-ui')}
        onSelectWindowsDll={() => handleProjectTypeSelected('windows-dll')}
        onSelectWindowsConsole={() => handleProjectTypeSelected('windows-console')}
        onClose={() => setShowProjectTypeDialog(false)}
      />

      {createSolutionProjectDialog}

<WorkbenchConfirmDialog
        open={Boolean(workbenchDialog)}
        kind={workbenchDialog?.kind}
        title={workbenchDialog?.title || ''}
        description={workbenchDialog?.description}
        confirmLabel={workbenchDialog?.confirmLabel}
        cancelLabel={workbenchDialog?.cancelLabel}
        inputLabel={workbenchDialog?.inputLabel}
        inputValue={workbenchDialog?.inputValue}
        inputPlaceholder={workbenchDialog?.inputPlaceholder}
        isDarkMode={isDarkMode}
        onResult={settleWorkbenchDialog}
      />

      {cloudAccountDialogs}

      <ProjectNameDialog
        open={Boolean(solutionNameOperation)}
        value={solutionNameValue}
        isDarkMode={isDarkMode}
        busy={isSubmittingSolutionName}
        error={solutionNameError || undefined}
        title={solutionNameOperation?.kind === 'rename-project' ? '重命名项目' : '新建解决方案文件夹'}
        description={solutionNameOperation?.kind === 'rename-project'
          ? '只修改项目显示名称；项目 ID、磁盘目录、源码路径、引用和构建配置保持不变。'
          : '创建用于整理项目的逻辑文件夹，不会在磁盘上新建目录或移动项目文件。'}
        label={solutionNameOperation?.kind === 'rename-project' ? '新的项目名称' : '文件夹名称'}
        confirmLabel={solutionNameOperation?.kind === 'rename-project' ? '确认重命名' : '创建文件夹'}
        busyLabel={solutionNameOperation?.kind === 'rename-project' ? '正在重命名…' : '正在创建…'}
        dialogId="solution-name-dialog-title"
        inputId="solution-name-input"
        onChange={value => {
          setSolutionNameValue(value);
          if (solutionNameError) setSolutionNameError('');
        }}
        onConfirm={submitSolutionNameOperation}
        onClose={() => {
          if (isSubmittingSolutionName) return;
          setSolutionNameOperation(null);
          setSolutionNameValue('');
          setSolutionNameError('');
        }}
      />

      <SettingsDialog
        open={showSettingsDialog}
        snapshot={configurationSnapshot}
        commands={settingsWorkbenchCommands}
        isDarkMode={isDarkMode}
        loading={configurationLoading}
        error={configurationError || undefined}
        initialCategory={settingsFocusCategory}
        onUpdate={updateWorkbenchConfiguration}
        onReset={resetWorkbenchConfiguration}
        onReload={loadWorkbenchConfiguration}
        onClose={() => { setShowSettingsDialog(false); setSettingsFocusCategory(null); }}
      />

      <ProjectBuildPathsDialog
        open={Boolean(projectBuildPathsState)}
        isDarkMode={isDarkMode}
        busy={projectBuildPathsBusy}
        error={projectBuildPathsError || undefined}
        projectName={projectBuildPathsState?.projectName || ''}
        initialValue={projectBuildPathsState?.initialValue || { projectBuildDirectory: '', projectGeneratedSourceDirectory: '', projectExecutableName: '', workspaceBuildDirectory: '', workspaceGeneratedSourceDirectory: '' }}
        platform={buildConfiguration.architecture}
        configuration={buildConfiguration.mode}
        onConfirm={handleSaveProjectBuildPaths}
        onClose={() => setProjectBuildPathsState(null)}
      />

      <ProjectBuildPropertiesDialog
        open={Boolean(projectBuildPropertiesState)}
        isDarkMode={isDarkMode}
        busy={projectBuildPropertiesBusy}
        error={projectBuildPropertiesError || undefined}
        projectName={projectBuildPropertiesState?.projectName || ''}
        projectType={projectBuildPropertiesState?.projectType || ''}
        outputType={projectBuildPropertiesState?.outputType}
        editable={projectBuildPropertiesState?.editable ?? false}
        workspaceEffectiveLabel={projectBuildPropertiesState?.workspaceEffectiveLabel}
        linkedModule={projectBuildPropertiesState?.linkedModule}
        initialValue={projectBuildPropertiesState?.initialValue || { configuration: buildConfiguration.mode, architecture: buildConfiguration.architecture, additionalArgumentsText: '' }}
        onConfirm={handleSaveProjectBuildProperties}
        onClose={() => setProjectBuildPropertiesState(null)}
      />

      <InstallerExportDialog
        open={Boolean(installerExportState)}
        isDarkMode={isDarkMode}
        busy={installerExportBusy}
        error={installerExportError || undefined}
        preflight={installerExportState?.preflight || {
          projectName: '', outputFileName: '', lastVersion: '1.0.0', architecture: 'x64', buildMode: 'Debug',
          requireAdministrator: false, requiresDynamicCrt: false, hasProjectIcon: false, builtAt: ''
        }}
        initialValue={installerExportState?.initialValue || { version: '1.0.0', useProjectIcon: true, bundleVcRedist: false, installMode: 'auto' }}
        onConfirm={value => { void handleConfirmInstallerExport(value); }}
        onClose={() => setInstallerExportState(null)}
      />

      <EmbeddedResourcesDialog
        open={Boolean(embeddedResourcesDialog)}
        isDarkMode={isDarkMode}
        moduleEnabled={moduleContext.enabledModules.some(module => module.manifest?.id === 'lingbuilder.resource.embed')}
        projectId={embeddedResourcesDialog?.projectId || ''}
        projectName={embeddedResourcesDialog?.projectName || ''}
        resources={embeddedResourcesDialog
          ? (readWindowDesignerState(embeddedResourcesDialog.projectId).project.embeddedResources || [])
          : []}
        onConfirm={handleSaveEmbeddedResources}
        onClose={() => setEmbeddedResourcesDialog(null)}
      />

      <EnvironmentRepairCenter
        open={showEnvironmentRepairCenter}
        isDarkMode={isDarkMode}
        onClose={() => setShowEnvironmentRepairCenter(false)}
        onEvent={message => {
          commitPanelVisible(true);
          setActiveTabInBottom('output');
          setBuildLogs(previous => [...previous, `> [${new Date().toLocaleTimeString()}] 【环境修复】${message}`]);
        }}
      />

      <SdkDependencyInstallerDialog isDarkMode={isDarkMode} />

      <CliGuideDialog
        open={showCliGuide}
        isDarkMode={isDarkMode}
        onClose={() => setShowCliGuide(false)}
      />

      <HelpCenterDialog
        open={showHelpCenter}
        isDarkMode={isDarkMode}
        onClose={() => setShowHelpCenter(false)}
      />

      <AboutDialog
        open={showAboutModal}
        isDarkMode={isDarkMode}
        onClose={() => setShowAboutModal(false)}
      />
      <UpdateDialog
        open={Boolean(updateCheckState)}
        info={updateCheckState}
        currentVersionLabel={LINGBUILDER_DISPLAY_VERSION}
        isDarkMode={isDarkMode}
        onSkipVersion={handleSkipUpdateVersion}
        feedbackUrl={LINGBUILDER_QQ_GROUP_URL}
        onClose={() => setUpdateCheckState(null)}
      />

      <SponsorDialog
        open={showSponsorDialog}
        isDarkMode={isDarkMode}
        onClose={() => setShowSponsorDialog(false)}
      />

      <RecentWorkspacesDialog
        open={showRecentWorkspacesDialog}
        isDarkMode={isDarkMode}
        recentWorkspaces={recentWorkspaces}
        onOpenWorkspace={workspacePath => {
          setShowRecentWorkspacesDialog(false);
          void handleOpenWorkspacePath(workspacePath);
        }}
        onForgetWorkspace={handleForgetRecentWorkspace}
        onClose={() => setShowRecentWorkspacesDialog(false)}
      />

      {/* Load Custom Code Modal */}
      <ModalShell
        open={showCustomModal}
        onClose={() => setShowCustomModal(false)}
        zIndex={100}
        className="max-w-2xl w-full flex flex-col h-[520px] overflow-hidden bg-app-overlay border border-app-border-soft shadow-2xl select-text text-slate-300"
      >
        <div className="flex flex-col h-full overflow-hidden">
          {/* Modal Header */}
          <div className="p-4 border-b border-app-border-soft bg-app-overlay-header flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileUp className="w-5 h-5 text-indigo-400" />
              <span className="text-sm font-bold text-app-text">导入自定义 C++ 源代码</span>
            </div>
            <button
              onClick={() => setShowCustomModal(false)}
              className="p-1 rounded-md hover:bg-app-raised text-app-text-secondary hover:text-app-text-strong transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Modal Body */}
          <div className="p-4 flex-1 flex flex-col overflow-y-auto space-y-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-app-text-secondary uppercase tracking-wider">保存的文件名称 (C++/头文件)</label>
              <input
                type="text"
                placeholder="例如 math_helper.cpp, game_state.h"
                value={customFilename}
                onChange={e => setCustomFilename(e.target.value)}
                className="bg-app-raised border border-app-border-soft rounded px-3 py-1.5 text-xs text-app-text focus:outline-none focus:border-blue-500 font-mono w-full"
              />
            </div>

            <div className="flex-1 flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-app-text-secondary uppercase tracking-wider">C++ 源码内容 (复制粘贴到下方)</label>
              <textarea
                placeholder="在此处贴入您的 C++ 源代码..."
                value={customCode}
                onChange={e => setCustomCode(e.target.value)}
                className="flex-1 bg-app-surface border border-app-border-soft rounded p-3 text-xs text-app-text focus:outline-none focus:border-blue-500 font-mono resize-none h-full"
              />
            </div>
          </div>

          {/* Modal Footer */}
          <div className="p-4 border-t border-app-border-soft bg-app-overlay-header flex justify-end gap-3 shrink-0 select-none">
            <button
              onClick={() => setShowCustomModal(false)}
              className="px-4 py-1.5 rounded-md bg-app-raised hover:bg-app-border text-xs font-semibold text-app-text transition-colors cursor-pointer border border-app-border-soft"
            >
              取消
            </button>
            <button
              onClick={handleExtractCustomCode}
              disabled={isExtracting || !customCode.trim() || !customFilename.trim()}
              className="flex items-center gap-1.5 px-5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              {isExtracting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>智能分析提取中...</span>
                </>
              ) : (
                <>
                  <Cpu className="w-3.5 h-3.5" />
                  <span>智能分析并一键导入</span>
                </>
              )}
            </button>
          </div>
        </div>
      </ModalShell>

      <ModalShell
        open={Boolean(pendingDesignerEventEdit)}
        onClose={handleCancelDesignerEventEdit}
        zIndex={100}
        className="w-full max-w-xl bg-app-overlay border border-app-border-soft rounded-lg shadow-2xl flex flex-col text-app-text overflow-hidden select-none"
      >
        {pendingDesignerEventEdit && (
          <div className="flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-app-overlay-header border-b border-app-border-soft flex items-center justify-between">
              <div className="flex min-w-0 items-center gap-2">
                <div className="h-7 w-7 rounded bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-cyan-300" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-app-text-strong">应用设计器事件函数</div>
                  <div className="truncate text-[10px] text-app-text-muted">{pendingDesignerEventEdit.targetFilePath}</div>
                </div>
              </div>
              <button
                onClick={handleCancelDesignerEventEdit}
                className="p-1 rounded-md hover:bg-app-raised text-app-text-secondary hover:text-app-text-strong transition-colors cursor-pointer"
                title="取消并只定位到事件"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-amber-500/10 flex items-center justify-center shrink-0 border border-amber-500/20">
                  <Code className="w-4 h-4 text-amber-400" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h4 className="text-xs font-bold text-app-text-strong">{pendingDesignerEventEdit.proposal.summary}</h4>
                  <p className="text-[10.5px] text-app-text-secondary leading-relaxed">
                    设计器检测到当前菜单项还没有对应事件函数。确认后会写入中文源码；取消则只打开并定位到当前事件。
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                <div className="rounded border border-app-border-soft bg-app-surface px-2 py-1.5">
                  <div className="text-app-text-muted">触发对象</div>
                  <div className="mt-0.5 truncate font-semibold text-cyan-600 dark:text-cyan-200">{pendingDesignerEventEdit.controlName || '设计器控件'}</div>
                </div>
                <div className="rounded border border-app-border-soft bg-app-surface px-2 py-1.5">
                  <div className="text-app-text-muted">事件处理器</div>
                  <div className="mt-0.5 truncate font-mono font-semibold text-emerald-600 dark:text-emerald-300">{pendingDesignerEventEdit.handlerName}</div>
                </div>
                <div className="rounded border border-app-border-soft bg-app-surface px-2 py-1.5">
                  <div className="text-app-text-muted">事件类型</div>
                  <div className="mt-0.5 truncate text-app-text">{pendingDesignerEventEdit.eventName || 'Select'}</div>
                </div>
                <div className="rounded border border-app-border-soft bg-app-surface px-2 py-1.5">
                  <div className="text-app-text-muted">所在窗口</div>
                  <div className="mt-0.5 truncate text-app-text">{pendingDesignerEventEdit.windowTitle || '当前设计器窗口'}</div>
                </div>
              </div>

              <div className="rounded border border-app-border-soft bg-app-bg overflow-hidden">
                <div className="flex items-center justify-between border-b border-app-border-soft bg-app-overlay-header px-3 py-1.5">
                  <span className="text-[10px] font-semibold text-app-text-secondary">将写入的中文代码</span>
                  <span className="text-[9px] text-app-text-muted">WorkspaceEdit 预览</span>
                </div>
                <pre className="max-h-44 overflow-auto p-3 text-[11px] leading-5 text-app-text font-mono whitespace-pre-wrap">
                  {pendingDesignerEventEdit.newText || '(没有可显示的新增代码)'}
                </pre>
              </div>
            </div>

            <div className="px-4 py-2.5 bg-app-overlay-header border-t border-app-border-soft flex justify-end gap-2.5">
              <button
                onClick={handleCancelDesignerEventEdit}
                className="px-3 py-1.5 bg-app-raised hover:bg-app-border text-app-text-secondary rounded text-[11px] font-semibold transition-colors cursor-pointer border border-app-border-soft"
              >
                只定位事件
              </button>
              <button
                onClick={handleConfirmDesignerEventEdit}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-[11px] font-semibold transition-colors cursor-pointer shadow"
              >
                <CheckCircle className="w-3.5 h-3.5" />
                <span>应用生成</span>
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      <ModalShell
        open={showCloseConfirmModal}
        onClose={() => setShowCloseConfirmModal(false)}
        zIndex={100}
        className="w-full max-w-sm bg-app-overlay border border-app-border-soft rounded-lg shadow-2xl flex flex-col text-app-text overflow-hidden select-none"
      >
        <div className="flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 bg-app-overlay-header border-b border-app-border-soft flex items-center justify-between">
            <span className="text-xs font-bold text-app-text">退出确认</span>
            <button
              onClick={() => setShowCloseConfirmModal(false)}
              className="p-1 rounded-md hover:bg-app-raised text-app-text-secondary hover:text-app-text-strong transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Content */}
          <div className="p-5 flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full bg-amber-500/10 flex items-center justify-center shrink-0 border border-amber-500/20">
                <HelpCircle className="w-5 h-5 text-amber-500" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-app-text-strong">确定要关闭 LingBuilder 吗？</h4>
                <p className="text-[10.5px] text-app-text-secondary leading-relaxed">
                  退出后，内存中临时加载的 C++ 编译进程缓冲区和一键智能分析沙盒将被释放销毁。
                </p>
              </div>
            </div>

            <div className="bg-app-surface p-2 rounded text-[9.5px] font-mono text-amber-600 border border-amber-500/10">
              // 提示：退出前建议进行“保存项目 (Ctrl+S)”操作，以便于在下次启动时自动恢复所有的翻译对照快照。
            </div>
          </div>

          {/* Footer */}
          <div className="px-4 py-2.5 bg-app-overlay-header border-t border-app-border-soft flex justify-end gap-2.5">
            <button
              onClick={() => setShowCloseConfirmModal(false)}
              className="px-3 py-1 bg-app-raised hover:bg-app-border text-app-text-secondary rounded text-[11px] font-semibold transition-colors cursor-pointer border border-app-border-soft"
            >
              取消
            </button>
            <button
              onClick={handleWindowCloseConfirmed}
              className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded text-[11px] font-semibold transition-colors cursor-pointer"
            >
              直接退出
            </button>
            <button
              onClick={async () => {
                const saved = await handleSaveWorkspace('退出前保存');
                if (saved) await handleWindowCloseConfirmed();
              }}
              disabled={isSaving || isBuilding}
              className="px-3 py-1 bg-blue-600 hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50 text-white rounded text-[11px] font-semibold transition-colors cursor-pointer"
            >
              {isSaving ? '正在保存…' : '保存并退出'}
            </button>
          </div>
        </div>
      </ModalShell>

      {/* Status Bar */}
      <div
        data-workbench-statusbar
        data-statusbar-tone={isNativeDebugging ? 'debugging' : isBuilding ? 'building' : 'idle'}
        className={`relative h-7 flex items-center px-3 justify-between gap-3 text-[12px] shrink-0 select-none font-sans overflow-x-auto border-t transition-colors duration-300 ${
          isNativeDebugging
            ? `bg-amber-500/15 border-amber-500/40 ${isDarkMode ? 'text-amber-200' : 'text-amber-800'}`
            : 'bg-app-panel border-app-border/60 text-app-text-secondary'
        }`}
      >
        {isBuilding && <div aria-hidden="true" className="lb-shimmer-bar pointer-events-none absolute inset-x-0 top-0 h-0.5" />}
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex items-center gap-1.5 font-medium">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              {(isBuilding || projectFilesLoading || isNativeDebugging) && (
                <span className={`absolute inline-flex h-full w-full rounded-full opacity-60 animate-ping [animation-duration:2.4s] ${statusDotClassName}`}></span>
              )}
              <span className={`relative inline-flex h-2 w-2 rounded-full ${statusDotClassName}`}></span>
            </span>
            <span>{projectFilesReady ? '已就绪' : projectFilesLoading ? '载入项目文件' : '项目文件不可用'}</span>
            {isNativeDebugging && <span className="rounded-full bg-amber-500/20 px-1.5 text-[10px] font-semibold leading-4 ring-1 ring-amber-500/40">调试中</span>}
            {isBuilding && <span className="rounded-full bg-app-accent-soft px-1.5 text-[10px] font-semibold leading-4 text-app-accent ring-1 ring-app-accent/40">构建中</span>}
          </div>
          {(statusErrorCount > 0 || statusWarningCount > 0) && (
            <button
              type="button"
              onClick={() => { commitPanelVisible(true); setActiveTabInBottom('problems'); }}
              aria-label={`问题：${statusErrorCount} 个错误，${statusWarningCount} 个警告，点击打开问题列表`}
              title="打开问题列表"
              className="flex shrink-0 items-center gap-2 rounded-full border border-app-border/60 bg-app-surface/70 px-2 py-px text-[11px] transition-colors hover:border-app-border hover:bg-app-raised"
            >
              <span className={`flex items-center gap-1 ${statusErrorCount > 0 ? 'text-rose-400' : 'opacity-50'}`}>
                <AlertCircle className="h-3 w-3" aria-hidden="true" />{statusErrorCount}
              </span>
              <span className={`flex items-center gap-1 ${statusWarningCount > 0 ? 'text-amber-400' : 'opacity-50'}`}>
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />{statusWarningCount}
              </span>
            </button>
          )}
          <TextFileStatusControls
            format={getTextFileFormat(activeFile)}
            fileName={activeFile.name}
            isDarkMode={isDarkMode}
            disabled={isSaving || isBuilding || !projectFilesReady}
            isModified={activeFile.formatModified}
            onEncodingChange={encoding => updateActiveTextFileFormat({ encoding })}
            onEolChange={eol => updateActiveTextFileFormat({ eol })}
          />
          <div className="hidden sm:flex items-center gap-1">
            <span>构建:</span>
            <select aria-label="构建模式" value={buildConfiguration.mode} onChange={event => void updateBuildConfiguration({ mode: event.target.value as BuildMode })} className="cursor-pointer rounded-md border border-app-border/60 bg-app-surface px-1.5 py-px text-[11px] text-app-text outline-none transition-colors hover:border-app-border focus-visible:ring-1 focus-visible:ring-app-accent">
              <option>Debug</option><option>Release</option>
            </select>
            <select aria-label="构建架构" value={buildConfiguration.architecture} onChange={event => void updateBuildConfiguration({ architecture: event.target.value as BuildArchitecture })} className="cursor-pointer rounded-md border border-app-border/60 bg-app-surface px-1.5 py-px text-[11px] text-app-text outline-none transition-colors hover:border-app-border focus-visible:ring-1 focus-visible:ring-app-accent">
              <option>Win32</option><option>x64</option>
            </select>
          </div>
          <button
            type="button"
            title={clangdStatus.message}
            onClick={() => { void fetch(clangdStatus.state === 'ready' ? '/api/lsp/stop' : '/api/lsp/start', { method: 'POST' }); }}
            className="hidden md:block rounded px-2 py-0.5 hover:bg-app-raised"
          >clangd: {clangdStatus.state === 'ready' ? '已就绪' : clangdStatus.state === 'unavailable' ? '本地降级' : clangdStatus.state === 'restarting' ? '重启中' : '未启动'}</button>
          {taskSnapshots.find(task => task.state === 'running' || task.state === 'queued') && (() => {
            const task = taskSnapshots.find(candidate => candidate.state === 'running' || candidate.state === 'queued')!;
            return <button
              type="button"
              title="点击取消当前任务"
              onClick={() => { void fetch(`/api/tasks/${encodeURIComponent(task.id)}/cancel`, { method: 'POST' }); commitPanelVisible(true); setActiveTabInBottom('output'); }}
              className="rounded px-2 py-0.5 hover:bg-app-raised"
            >{task.state === 'queued' ? '排队' : `${task.progress}%`} · {task.title} ×</button>;
          })()}
        </div>
        <div className="flex shrink-0 items-center gap-4 whitespace-nowrap">
          <EditorPositionStatus state={editorState} />
          <div className="shrink-0">
            {editorExperienceMode === 'beginner'
              ? '结构化中文编辑'
              : editorExperienceMode === 'professional'
                ? 'Monaco 专业编辑'
                : '原生 C++ 预览'}
          </div>
          <div className="shrink-0">空格: 4</div>
          <div className="shrink-0" ref={feedbackChannelMenuRef}>
            <button
              type="button"
              title="反馈意见与提交 Bug"
              onClick={() => setShowFeedbackChannelMenu(value => !value)}
              className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${showFeedbackChannelMenu ? 'bg-app-raised' : 'hover:bg-app-raised'}`}
            >反馈支持</button>
            {showFeedbackChannelMenu && (
              <div className="fixed bottom-9 right-2 w-64 shadow-2xl border border-app-glass-border bg-app-overlay/95 text-app-text backdrop-blur-md rounded-lg py-1 flex flex-col z-[120]">
                <div className="px-3 py-1 text-[10px] opacity-50">选择反馈渠道</div>
                <button onClick={() => { setShowFeedbackChannelMenu(false); void executeWorkbenchCommand('workbench.action.help.openFeedbackGitee'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between gap-2 text-[11px] hover:bg-app-accent hover:text-white`}>
                  <span>反馈意见与提交 Bug（Gitee）</span>
                  <span className="shrink-0 opacity-50 text-[10px]">国内</span>
                </button>
                <button onClick={() => { setShowFeedbackChannelMenu(false); void executeWorkbenchCommand('workbench.action.help.openFeedbackGitHub'); }} className={`mx-1 rounded-md px-2.5 py-1.5 text-left transition-colors flex items-center justify-between gap-2 text-[11px] hover:bg-app-accent hover:text-white`}>
                  <span>反馈意见与提交 Bug（GitHub）</span>
                  <span className="shrink-0 opacity-50 text-[10px]">国外</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {isWorkspaceSwitching && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#111116]/75 backdrop-blur-[2px]" role="status" aria-live="polite">
          <div className="flex min-w-[280px] items-center gap-3 rounded-lg border border-blue-400/30 bg-[#1f2028] px-5 py-4 text-sm text-slate-100 shadow-2xl">
            <RefreshCw className="h-5 w-5 animate-spin text-blue-400" />
            <span>正在切换工作区并载入项目文件…</span>
          </div>
        </div>
      )}

      <ToastHost />
    </div>
      )}
  </MotionConfig>
  );
}

