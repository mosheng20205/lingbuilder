import { AiConnectionConfig, LingCppWorkspaceFile, WorkspaceEditProposal, WorkspaceEditRange } from '../lingCpp/types';
import { LingWindowProject } from '../windowDesigner/types';
import { LingCppProjectSourceFile } from '../lingCpp/types';
import type {
  ProjectCreationRequest,
  ProjectCreationResult,
  ProjectCreationUndoResult,
  ProjectCreationPreview
} from '../solution/projectCreationService';

export type AiBridgePermissionMode = 'readonly' | 'preview' | 'yolo';

export interface AiBridgeServerOptions {
  workspaceRoot: string;
  host: string;
  port: number;
  token: string;
  permission: AiBridgePermissionMode;
  allowRemote: boolean;
  enableMcp: boolean;
  /** 显式指定 MSVC 目标架构；省略时按本机探测结果（通常是 x64）。
   *  32 位 OCX / DLL 只能被 32 位程序加载，构建这类示例时必须显式传 win32。 */
  arch?: 'win32' | 'x64';
}

export interface AiBridgeHealth {
  ok: true;
  service: 'LingBuilder AI Bridge';
  version: 1;
  /** 当前 LingBuilder IDE 版本（health.version 是响应结构版本，别混用）。 */
  ideVersion: string;
  workspaceRoot: string;
  permission: AiBridgePermissionMode;
  mcp: boolean;
}

/** 已注册项目的只读摘要：workspace.list 首项 projects[] 视图的条目，外部 AI 据此确定目标项目，不再按目录名猜。 */
export interface AiBridgeWorkspaceProjectSummary {
  id: string;
  name: string;
  type: 'visual-cpp' | 'windows-dll' | 'windows-console' | 'external-msbuild' | 'external-cmake';
  sourceRoot: string;
  /** visual-cpp = 可视化窗口设计器项目。 */
  isWindowProject: boolean;
  isDefault?: boolean;
}

/** 单项目工作区的消歧回显：diagnostics / edit.propose 响应携带，外部 AI 可直接引用其中的 projectId。 */
export interface AiBridgeProjectHint {
  projectId: string;
  name: string;
  type: AiBridgeWorkspaceProjectSummary['type'];
  sourceRoot: string;
  note: string;
}

/**
 * 收费模块授权提示（2026-11-25）：只读/提案类工具（lingcpp.diagnostics、edit.propose、modules.list）
 * 不再被收费模块门禁硬拦，授权缺失时随响应带回本提示；写盘与构建类工具（edit.apply、build.run 等）仍会被拒绝。
 */
export interface AiBridgeModuleAuthorizationNotice {
  /** 恒为 true：出现本字段即表示项目启用的收费模块当前没有本机授权。 */
  blocked: true;
  /** 仍无授权的模块及各自的权威原因与处置。 */
  modules: Array<{ moduleId: string; code: string; category: string; reason: string; remediation: string }>;
  /** 给外部 AI 的整段说明（含处置与禁止绕过），应原样转告用户。 */
  message: string;
}

export interface AiBridgeTreeEntry {
  path: string;
  name: string;
  /** 'workspace' 是 listWorkspaceTree 返回数组首项的合成根条目，用于外部 AI 自查当前工作区。 */
  type: 'file' | 'directory' | 'workspace';
  size?: number;
  children?: AiBridgeTreeEntry[];
  /** 仅合成根条目携带：当前 Bridge 工作区根绝对路径。 */
  workspaceRoot?: string;
  /** 仅合成根条目携带：当前 LingBuilder IDE 版本，供外部 AI 做兼容性判断与问题报告。 */
  ideVersion?: string;
  /** 仅合成根条目携带：解决方案中全部已注册项目的只读视图（solution.json 不可读时为空数组）。 */
  projects?: AiBridgeWorkspaceProjectSummary[];
  /** 仅合成根条目携带：当前启动项目（F5 构建运行的目标），多项目工作区用它消歧。 */
  startupProjectId?: string;
}

export interface AiBridgeReadFileRequest {
  filePath: string;
}

export interface AiBridgeSearchRequest {
  query: string;
  include?: string[];
  maxResults?: number;
}

export interface AiBridgeSearchMatch {
  filePath: string;
  line: number;
  column: number;
  preview: string;
}

export interface AiBridgeLingCppDiagnosticsRequest {
  filePath: string;
  sourceCode?: string;
  projectId?: string;
  designerProject?: LingWindowProject;
}

/** 本轮诊断所用设计器上下文的来源与覆盖范围：外部 AI 必须能区分“已校验”与“未校验”。 */
export interface AiBridgeDesignerContextInfo {
  /** caller=调用方显式传入；workspace=按 projectId 从解决方案磁盘加载；none=两者都不可用。 */
  source: 'caller' | 'workspace' | 'none';
  projectId?: string;
  /** workspace 来源时标注磁盘设计器文件是否真实存在（false=文件缺失或无效，按空窗口模型校验）。 */
  persisted?: boolean;
  /** false 表示本轮跳过了依赖设计器符号的控件引用校验。 */
  controlReferencesChecked: boolean;
  summary: string;
}

/** 设计器控件清单项：外部 AI 据此知道项目里真实存在哪些组件、是否可见、绑定了哪些事件。 */
export interface AiBridgeDesignerControlItem {
  name: string;
  type: string;
  /** 控件显示文本（超长截断）。 */
  content?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  enabled: boolean;
  /** 设计器模型上的事件绑定：事件名 → 处理器名。 */
  eventBindings: Record<string, string>;
  /** 父控件名（容器内控件）。 */
  parentName?: string;
}

export interface AiBridgeDesignerWindowInfo {
  id: string;
  fileName: string;
  className: string;
  title: string;
  designerBackend?: string;
  width: number;
  height: number;
  controlCount: number;
  /** visibility=Collapsed 的控件数——「组件没显示出来」先看这里。 */
  hiddenControlCount: number;
  /** 源码中同名窗口类里声明的事件处理器名（判断绑定是否真的接上）。 */
  sourceEventHandlers: string[];
  controls: AiBridgeDesignerControlItem[];
  /** controls 超过上限被截断时为 true。 */
  truncated: boolean;
}

export interface AiBridgeDesignerInventory {
  /** 清单来源的设计器模型（caller=调用方传入模型，workspace=磁盘模型）。 */
  source: 'caller' | 'workspace';
  designerPath?: string;
  windowCount: number;
  controlCount: number;
  windows: AiBridgeDesignerWindowInfo[];
  /** 非可视资源（文件对话框、图像列表、菜单等）。 */
  nonVisualResources: Array<{ name: string; type: string }>;
  summary: string;
}

export interface AiBridgeCodeOrganizationFileInfo {
  filePath: string;
  lineCount: number;
  /** window-main=窗口类主体；function-library=功能库；fixed=固定项目文件；other=其它。 */
  kind: 'window-main' | 'function-library' | 'fixed' | 'other';
  functionLibraryCount: number;
  classNames: string[];
  /** 本文件 @ 内嵌 C++ 行数（不含多行文本块内的 @）。 */
  inlineCppLines: number;
}

export interface AiBridgeInlineCppUsageInfo {
  /** 全项目 @ 内嵌 C++ 行总数（含已豁免行）。 */
  totalLines: number;
  /** 其中带“// 允许:”豁免标记的行数。 */
  exemptLines: number;
  /** 其中已有中文命令可替代的行数（命中替代知识表）。 */
  replaceableLines: number;
  readonly fileCount: number;
  /** 按命中行数降序的替代建议（最多 8 条）。 */
  suggestions: Array<{
    api: string;
    commands: string[];
    moduleId?: string;
    note?: string;
    lineCount: number;
    fileCount: number;
  }>;
}

export interface AiBridgeCodeOrganizationInfo {
  /** false 表示非窗口项目（DLL/控制台/未注册），不施加功能库拆分建议。 */
  windowProject: boolean;
  files: AiBridgeCodeOrganizationFileInfo[];
  functionLibraries: Array<{ name: string; filePath: string; publicMethods: string[] }>;
  largestFile?: AiBridgeCodeOrganizationFileInfo;
  /** 全项目内嵌 C++（@ 行）用量报告（2026-09-27 批②）。 */
  inlineCppUsage: AiBridgeInlineCppUsageInfo;
  /** 中文处方：是否需要把逻辑下沉到功能库。 */
  summary: string;
}

export interface AiBridgeEditProposeRequest {
  filePath: string;
  sourceCode?: string;
  instruction: string;
  projectId?: string;
  selection?: WorkspaceEditRange;
  workspaceFiles?: LingCppWorkspaceFile[];
  aiConfig?: AiConnectionConfig;
  files?: Array<{
    filePath: string;
    updatedSource?: string;
    /** 按行数组（不含行尾换行符），服务端以 \n 拼接为完整内容；换行无需 JSON 转义。 */
    updatedLines?: string[];
    /** 行级增量替换（1 起、含端点），服务端基于磁盘当前内容应用。 */
    edits?: Array<{ startLine: number; endLine?: number; newText: string }>;
  }>;
  designerProject?: LingWindowProject;
  updatedDesignerProject?: LingWindowProject;
}

export interface AiBridgeEditApplyRequest {
  proposalId: string;
  workspaceFiles?: LingCppWorkspaceFile[];
  sourceCode?: string;
  approved?: boolean;
  designerProject?: LingWindowProject;
}

export interface AiBridgeBuildRunRequest {
  project?: LingWindowProject;
  /** project 缺省时按该 ID 读取磁盘设计器模型（项目必须已在解决方案注册）。 */
  projectId?: string;
  activeWindowId?: string;
  lingCppSourceCode?: string;
  lingCppSourceFilePath?: string;
  lingCppSources?: LingCppProjectSourceFile[];
  run?: boolean;
  approved?: boolean;
}

export interface AiBridgeNativeRequest {
  project?: LingWindowProject;
  /** project 缺省时按该 ID 读取磁盘设计器模型（项目必须已在解决方案注册）。 */
  projectId?: string;
  activeWindowId?: string;
  lingCppSourceCode?: string;
  lingCppSourceFilePath?: string;
  lingCppSources?: LingCppProjectSourceFile[];
  approved?: boolean;
}

export interface AiBridgeInstallerExportRequest {
  /** 解决方案中已注册的项目 ID（必填；workspace.list 首项 projects[] 可查）。 */
  projectId?: string;
  approved?: boolean;
  /** 可选自定义版本号（1.0 / 1.0.0 / 1.0.0.1 均可，生成时规范为四段数字）。 */
  version?: string;
  /** 安装器是否使用项目构建图标（.ico，与主程序 exe 同源）；缺省 true。 */
  useProjectIcon?: boolean;
  /** 捆绑 VC++ 运行库离线安装器并在安装时按需链装（/MD 项目才有意义）；缺省 false。 */
  bundleVcRedist?: boolean;
  /** 安装目录策略：auto 跟随构建属性（缺省）/ perMachine 全部用户（需管理员）/ perUser 仅当前用户。 */
  installMode?: 'auto' | 'perMachine' | 'perUser';
}

export type AiBridgeProjectCreateRequest = ProjectCreationRequest;

export interface AiBridgeProjectCreateResponse {
  ok: true;
  applied: boolean;
  preview: ProjectCreationPreview;
  result?: ProjectCreationResult;
}

export interface AiBridgeProjectUndoRequest {
  receiptId: string;
  approved?: boolean;
}

export type AiBridgeProjectUndoResponse = ProjectCreationUndoResult;

export interface AiBridgeProjectTemplatesResponse {
  ok: true;
  templates: Array<{ id: string; name: string; description: string }>;
}

export interface AiBridgeEditApplyResult {
  /** 已应用文件的元数据；文件完整内容以工作区磁盘为准，不随响应回传。 */
  appliedFiles: Array<{ filePath: string; bytes: number }>;
  designerProjectId?: string;
  message?: string;
}

export interface AiBridgeModuleScaffoldRequest {
  id?: string;
  name?: string;
  category?: string;
  description?: string;
  template?: string;
  outDir?: string;
  approved?: boolean;
}

export interface AiBridgeModuleWriteFilesRequest {
  files?: Array<{ path: string; content: string }>;
  outDir?: string;
  approved?: boolean;
}

export interface AiBridgeModuleValidateRequest {
  modulePath?: string;
}

export interface AiBridgeModulePackRequest {
  moduleDir?: string;
  targetPath?: string;
  approved?: boolean;
}

export interface AiBridgeModuleInstallPreviewRequest {
  packagePath?: string;
}

export interface AiBridgeModuleInstallRequest {
  previewId?: string;
  projectId?: string;
  enableForProject?: boolean;
  approved?: boolean;
}

export interface AiBridgeModuleInfoRequest {
  moduleId?: string;
  projectId?: string;
  query?: string;
  includeAdvanced?: boolean;
  /** 按设计器控件类型/中文名过滤，返回该控件的完整属性、事件与代码创建契约。 */
  control?: string;
  /** 按示例标题、路径或序号命中 uiExamples 中的示例并返回其正文。 */
  example?: string;
}

export interface AiBridgeBuildStopRequest {
  projectId?: string;
}

export interface AiBridgeRunWaitRequest {
  projectId?: string;
  timeoutSeconds?: number;
}

export interface AiBridgeRunLogRequest {
  projectId?: string;
  tailLines?: number;
}

