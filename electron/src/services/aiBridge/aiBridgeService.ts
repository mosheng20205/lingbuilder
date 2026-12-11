import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { execFile, spawn, type ChildProcess, type SpawnOptions } from 'child_process';
import { promisify } from 'util';
import { resolveSolutionEntryWorkspace } from '../solution/solutionEntryFile';
import { buildWorkspaceWindowLaunchPlan, resolveIdeExecutableCandidate, workspaceWindowUserDataDir } from './workspaceWindowLauncher';
import { applyWorkspaceEditToFiles, areCanvasDesignerProjectsEquivalent, areDesignerProjectsEquivalent, getWorkspaceEditProposal, proposeLingCppEdit, rejectWorkspaceEdit, validateDesignerProjectEdit } from '../lingCpp/aiEditService';
import { resolveIdeVersion } from './ideVersion';
import { getLingCppSemanticDiagnostics } from '../lingCpp/languageService';
import { collectControlReferenceAdmissionProblems, formatControlReferenceAdmissionBlock } from '../lingCpp/controlReferenceAdmission';
import { collectArgumentTypeAdmissionProblems, formatArgumentTypeAdmissionBlock } from '../lingCpp/argumentTypeAdmission';
import { collectProCommandAdmissionProblems, formatProCommandAdmissionBlock } from '../lingCpp/proCommandAdmission';
import { formatProCommandHint, formatProModuleRequiredError, isProAccessActive, isProOnlyModuleId, isProOnlyModuleManifest, PRO_MODULE_ERROR_CODE } from '../lingCpp/proCommandAccess';
import { readProAccessStateFile } from '../modules/proAccessStateFile';
import { recordBridgeWriteStamps } from '../files/bridgeWriteStampService';
import { createProjectFileVersion } from '../files/projectFilePersistenceService';
import { buildInlineCppUsageSummaryLine, collectInlineCppLines, summarizeInlineCppUsage } from '../lingCpp/inlineCppKnowledge';
import { collectInlineCppAdmissionProblems, formatInlineCppAdmissionBlock } from '../lingCpp/inlineCppAdmission';
import { createProjectGlobalContext, isProjectGlobalsFilePath } from '../lingCpp/projectGlobalService';
import { createProjectTypeContext, isProjectDataTypesFilePath } from '../lingCpp/projectDataTypeService';
import { createFunctionLibraryTemplate, createProjectFunctionContext } from '../lingCpp/functionLibraryService';
import { LingCppDiagnostic, LingCppEditContext, LingCppProjectSourceFile, LingCppWorkspaceFile, WorkspaceEditProposal } from '../lingCpp/types';
import { createModuleService } from '../modules/moduleService';
import {
  DESIGNER_CONTROL_DETAIL_MAX,
  DESIGNER_CONTROL_SUMMARY_MAX,
  DEMO_EXAMPLE_MAX_COMMANDS,
  buildDesignerControlDetails,
  buildDesignerControlSummaries,
  collectUiExamples,
  loadComponentGuides,
  readComponentGuide,
  loadDemoCorpus,
  matchUiExample,
  readUiExampleContent
} from './moduleUiViews';
import { describeLingCppModuleContextForAi } from '../modules/moduleContextAdapters';
import { getEnabledModuleStructuredTypeDiagnostics } from '../modules/modulePublicTypeService';
import { getEnabledModuleConstantDiagnostics } from '../modules/moduleConstantService';
import { AI_MODULE_MANIFEST_FILE } from '../modules/aiModuleImportParser';
import { createModuleTemplate, importAiModuleFiles, validateModuleDirectory } from '../modules/moduleSdkService';
import { BuildConfigurationService } from '../tasks/buildConfigurationService';
import { exportModuleNativeDependencies, materializeModuleNativeDependencies, ModuleNativeDependencyPlan } from '../modules/nativeDependencyService';
import { resolveProtobufSdkLocation } from '../modules/protobufSdkLocation';
import { createManagedProcessService } from '../tasks/managedProcessService';
import { decodeCompilerOutput } from '../tasks/compilerOutputEncoding';
import {
  detectCompilerDetailed,
  findMsvcSetupBatch,
  formatCompilerDetectionDiagnostics,
  invalidateCachedCompiler,
  type CompilerDetectionOutcome
} from '../tasks/compilerDetection';
import { foldMsvcNoteLines, mapCompilerDiagnostics, parseCompilerDiagnostics } from '../tasks/compilerDiagnosticService';
import type { LingCppNativeSourceMapEntry } from '../lingCpp/types';
import type { ManagedProcessService, ManagedProcessStopAllResult } from '../tasks/managedProcessService';
import {
  createProjectBuildCoordinator,
  ProjectBuildBusyError,
  ProjectBuildCancelledBeforeStartError,
  type ProjectBuildCoordinator,
  type ProjectBuildLease
} from '../tasks/projectBuildCoordinator';
import {
  createProjectBuildSessionService,
  ProjectBuildPreparationError,
  type ProjectBuildSessionService
} from '../tasks/projectBuildSessionService';
import { IncrementalBuildService } from '../tasks/incrementalBuildService';
import { createBuildStepProviderRegistry } from '../build/providerRegistry';
import { BuildPipelineService } from '../build/buildPipeline';
import { createProtobufCodeGeneratorProvider } from '../build/protobufProvider';
import { createWindowsMsvcBuildTarget, runProjectCodeGenerators, type ProjectCodeGeneratorResult } from '../build/projectCodeGeneratorService';
import { WorkspacePathPolicy } from '../workspace/workspacePathPolicy';
import { decodeTextFile, detectTextFileEol, encodeTextFile, resolveTextFileEol } from '../files/textFileService';
import { LEGACY_TEXT_SOURCE_ENCODINGS } from '../files/encodingConversion';
import type { LegacyTextSourceEncoding } from '../files/encodingConversion';
import type { TextFileFormat } from '../files/types';
import { generateLingCppNativeWin32Project } from '../windowDesigner/lingCppWin32Project';
import { createProjectDllDeclarationModuleFromSources, getProjectDllCommandsDiagnostics, isProjectDllCommandsFilePath } from '../lingCpp/projectDllCommandService';
import { materializeProjectDllDeclarationModules } from '../modules/projectDllMaterializeService';
import { materializeProjectCppSourceLibraries } from '../modules/projectCppSourceMaterializeService';
import { createProjectCppSourceDeclarationModule, createProjectCppSourceDeclarationModuleFromSources } from '../lingCpp/projectCppSourceLibraryService';
import { getEmbeddedResourceSpecsForBuild } from '../windowDesigner/embeddedResourceMigration';
import { normalizeIdentifier, parseLingCpp } from '../lingCpp/parser';
import { exportVisualStudioProject } from '../windowDesigner/visualStudioProjectExporter';
import { createDesignerAssetService } from '../windowDesigner/designerAssetService';
import { LingWindowProject } from '../windowDesigner/types';
import {
  compileWindowsExecutableResource,
  createWindowsExecutableIconService,
  WINDOWS_EXECUTABLE_RESOURCE_FILE,
  WindowsExecutableResourceCompileError
} from '../windowDesigner/windowsExecutableIconService';
import { detectNestedWorkspaceArtifacts, isNestedWorkspaceArtifactRelativePath, isProjectBuildArtifactRelativePath } from '../solution/nestedWorkspaceGuard';
import { createSolutionService, DEFAULT_PROJECT_ID, type LingBuilderSolutionProject } from '../solution/solutionService';
import { findSolutionEntryPath } from '../solution/solutionEntryFile';
import { resolveExecutableNameParts } from '../solution/externalProjectService';
import { resolveProjectBuildDirectories } from '../tasks/buildPathService';
import { exportInstallerFromManifest, readInstallerBuildManifest, resolveBuiltIconPath, resolveVcRedistInstaller, tailLogs, writeInstallerBuildManifest } from '../installer/installerExportService';
import { describeBuildOutputDirectory, formatSuccessCompileChannel } from '../tasks/buildOutputLabel';
import { createProjectCreationService, type ProjectCreationRequest, type ProjectCreationService } from '../solution/projectCreationService';
import { SdkDependencyService } from '../sdkDependencies/sdkDependencyService';
import { resolveSdkCacheRoot } from '../sdkDependencies/sdkDependencyCatalog';
import { AiBridgePermissionService } from './permissionService';
import { createModuleAccessDeniedError, formatModuleAccessDenials, type ModuleAccessCallOptions, type ModuleAccessDenial } from './moduleAccessGate';
import {
  AiBridgeBuildRunRequest,
  AiBridgeCodeOrganizationInfo,
  AiBridgeDesignerContextInfo,
  AiBridgeDesignerInventory,
  AiBridgeDesignerControlItem,
  AiBridgeDesignerWindowInfo,
  AiBridgeEditApplyRequest,
  AiBridgeEditApplyResult,
  AiBridgeEditProposeRequest,
  AiBridgeHealth,
  AiBridgeInstallerExportRequest,
  AiBridgeLingCppDiagnosticsRequest,
  AiBridgeModuleAuthorizationNotice,
  AiBridgeModuleInstallPreviewRequest,
  AiBridgeModuleInstallRequest,
  AiBridgeModuleInfoRequest,
  AiBridgeModulePackRequest,
  AiBridgeModuleScaffoldRequest,
  AiBridgeModuleValidateRequest,
  AiBridgeModuleWriteFilesRequest,
  AiBridgeNativeRequest,
  AiBridgeProjectHint,
  AiBridgeSearchMatch,
  AiBridgeSearchRequest,
  AiBridgeServerOptions,
  AiBridgeTreeEntry,
  AiBridgeWorkspaceProjectSummary
} from './types';
import { LINGBUILDER_MODULE_CATEGORIES, type ModuleCommandBinding, type ModuleCommandContribution } from '../modules/types';
import { describeModuleBindingParameterType } from '../modules/bindingValueType';
import { REQUIRE_ADMINISTRATOR_LINK_ARGS } from '../windowDesigner/windowsSystemLibraries';

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'dist-electron',
  '.lingbuilder-build',
  'coverage'
]);

const READABLE_EXTENSIONS = new Set([
  '.lcpp',
  '.cpp',
  '.c',
  '.h',
  '.hpp',
  '.rc',
  '.xml',
  '.json',
  '.ini',
  '.md',
  '.txt',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.css',
  '.html'
]);

const WRITABLE_EXTENSIONS = new Set([
  '.lcpp',
  '.cpp',
  '.c',
  '.h',
  '.hpp',
  '.rc',
  '.xml',
  '.json',
  '.ini',
  '.md',
  '.txt'
]);

const execFileAsync = promisify(execFile);

/** GBK/GB18030 严格解码回退（2026-11-04 v7）：两个编码都失败返回 undefined（交还原解码错误）。 */
function decodeLegacyEncodingBuffer(bytes: Buffer): { encoding: LegacyTextSourceEncoding; content: string } | undefined {
  for (const encoding of LEGACY_TEXT_SOURCE_ENCODINGS) {
    try {
      return { encoding, content: new TextDecoder(encoding, { fatal: true }).decode(bytes) };
    } catch {
      // 试下一个编码
    }
  }
  return undefined;
}

/**
 * MCP 工具共享的设计器上下文解析结果：
 * - caller：调用方显式传入的完整设计器模型，始终优先；
 * - workspace：按 projectId 从解决方案解析并读取磁盘设计器模型（persisted=false 表示文件缺失或无效，实为兜底空模型）；
 * - none：无任何设计器上下文（未传模型且 projectId 缺失或不在解决方案中）。
 */
type AiBridgeDesignerContextResolution =
  | { source: 'caller'; project: LingWindowProject }
  | { source: 'workspace'; project: LingWindowProject; persisted: boolean; designerPath: string; projectType: LingBuilderSolutionProject['type'] }
  | { source: 'none'; reason: 'missing-project-id' | 'project-not-found' | 'designer-optional'; projectId?: string };
const SEARCH_FILE_LIMIT = 2 * 1024 * 1024;
const SEARCH_TOTAL_LIMIT = 64 * 1024 * 1024;
const SEARCH_FILE_COUNT_LIMIT = 20_000;
const TREE_NODE_LIMIT = 10_000;

/**
 * 工作区错位是外部 AI 首次接入最常见的失败（P2，2026-09-21）：stdio 宿主的工作区=客户端启动目录，
 * 指错后所有相对路径都会 ENOENT。这里把裸 ENOENT 翻译成「当前工作区在哪 + 两种修法」，不再让 AI 从
 * 系统错误码反推。非 ENOENT（如符号链接拒绝）已有精确中文诊断，原样透出。
 */
export function wrapWorkspaceUnreachableError(error: unknown, target: string, workspaceRoot: string): unknown {
  if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') return error;
  // 保留 code='ENOENT'：内部调用方（如 edit.propose 把基准为空的文件当新文件）按同一错误码分支。
  return Object.assign(new Error(
    `工作区中不存在「${target}」。当前 AI Bridge 工作区是 ${workspaceRoot}。`
    + '两种可能：① 相对路径写错或文件尚未创建——请先调 lingbuilder.workspace.list 读首项（type="workspace"）确认工作区根，再核对相对路径；'
    + '② MCP 宿主启动目录（--workspace）指错——若上面的工作区路径不是用户项目所在目录，请让客户端切换到正确目录后重启 MCP 宿主（重连即可生效）。'
  ), { code: 'ENOENT' });
}

export type AiBridgeCompilerInfo = {
  kind: 'msvc' | 'g++' | 'clang++';
  command: string;
  setupBatch?: string;
  /** MSVC 目标架构；CEF3 等原生模块需要 x64 与对应 SDK 匹配。 */
  arch?: 'win32' | 'x64';
};

export interface AiBridgeCompileResult {
  ok: boolean;
  logs: string[];
  /** 编译器原始输出（stdout+stderr+链接，未折叠 note 行）；供结构化诊断解析，缺失时退回拼接 logs。 */
  rawOutput?: string;
}

/** build.run 返回的结构化编译诊断：file/line/code/message，已回映 .lcpp 源行。 */
export interface AiBridgeBuildCompilerDiagnostic {
  tool: 'msvc' | 'gcc' | 'clang' | 'linker';
  severity: 'error' | 'warning' | 'info';
  code?: string;
  filePath?: string;
  line?: number;
  column?: number;
  message: string;
}

/**
 * lingcpp.diagnostics 的单条诊断。单文件诊断（请求体传 filePath）与编辑器波浪线同形，不带 filePath；
 * 项目级诊断（请求体没传 filePath、只传 projectId）逐条附带 filePath 标明所属文件，
 * 不归属任何文件的项目级提示（设计器上下文、模块公开类型/常量冲突、源码集合为空）仍不带。
 */
export type AiBridgeLingCppDiagnostic = LingCppDiagnostic & { filePath?: string };

/** lingcpp.diagnostics 响应：单文件与项目级两种口径的字段集完全一致（项目级口径下顶层 filePath 为空串）。 */
export interface AiBridgeLingCppDiagnosticsResult {
  ok: boolean;
  filePath: string;
  diagnostics: AiBridgeLingCppDiagnostic[];
  designerContext: AiBridgeDesignerContextInfo;
  designerInventory: AiBridgeDesignerInventory | undefined;
  codeOrganization: AiBridgeCodeOrganizationInfo;
  moduleContextSummary: string;
  projectHint: AiBridgeProjectHint | undefined;
  moduleAuthorization?: AiBridgeModuleAuthorizationNotice;
}

/**
 * lingcpp.diagnostics 入口请求。filePath 可省略：省略时按 project build（build.run）的请求口径做项目级诊断，
 * 因此额外接受与 AiBridgeBuildRunRequest 同名同义的 project / lingCppSources / lingCppSourceFilePath / lingCppSourceCode，
 * 并走与 build.run 相同的校验函数（同一份中文报错）。
 */
export type AiBridgeLingCppDiagnosticsServiceRequest = Omit<AiBridgeLingCppDiagnosticsRequest, 'filePath'>
  & { filePath?: string }
  & Partial<Pick<AiBridgeBuildRunRequest, 'project' | 'lingCppSourceCode' | 'lingCppSourceFilePath' | 'lingCppSources'>>;

export type AiBridgeProcessManager = Pick<ManagedProcessService, 'start' | 'stop' | 'stopAll'>
  & Partial<Pick<ManagedProcessService, 'waitForExit' | 'getStatus'>>;

export interface AiBridgeServiceDependencies {
  managedProcessService?: AiBridgeProcessManager;
  projectBuildCoordinator?: ProjectBuildCoordinator;
  detectCompiler?: () => Promise<AiBridgeCompilerInfo | null>;
  compileWin32Preview?: (
    compiler: AiBridgeCompilerInfo,
    sourcePath: string,
    exePath: string,
    objDir: string,
    cwd: string,
    modulePlan?: ModuleNativeDependencyPlan,
    resourcePath?: string,
    signal?: AbortSignal,
    outputType?: 'exe' | 'dll',
    requireAdministrator?: boolean,
    buildMode?: 'Debug' | 'Release'
  ) => Promise<AiBridgeCompileResult>;
  /**
   * 收费模块权益门禁；实现可异步（cli 侧会在失败路径上惰性重取本机授权，见 moduleAccessGate）。
   * options.mode='inspect'（只读/提案类工具）时不抛出，返回仍无授权的模块；缺省按硬门禁对待。
   * 只接收一个参数的旧式注入在 inspect 下抛出的错误同样按「该批模块无授权」整理成提示，不外抛。
   */
  assertModuleAccess?: (
    moduleIds: readonly string[],
    options?: ModuleAccessCallOptions & { mode: 'enforce' | 'inspect' }
  ) => void | readonly ModuleAccessDenial[] | Promise<void | readonly ModuleAccessDenial[]>;
  buildPipelineService?: BuildPipelineService;
  requireSdkDependencies?: (moduleIds: readonly string[]) => Promise<void>;
  /** workspace.open 拉起独立 IDE 窗口的进程工厂（测试注入）；缺省 child_process.spawn。 */
  spawnWorkspaceWindow?: (command: string, args: readonly string[], options: SpawnOptions) => ChildProcess;
  /** workspace.open 独立实例 userData 根（测试注入）；缺省系统临时目录下 lingbuilder-workspace-windows。 */
  workspaceWindowUserDataRoot?: string;
}

export class AiBridgeService {
  permissions: AiBridgePermissionService;
  private workspaceRoot: string;
  private realWorkspaceRootPromise?: Promise<string>;
  private pathPolicy: WorkspacePathPolicy;
  private moduleService;
  private solutionService;
  private projectCreationService: ProjectCreationService;
  private designerAssetService;
  private windowsExecutableIconService;
  private readonly managedProcessService: AiBridgeProcessManager;
  private readonly projectBuildCoordinator: ProjectBuildCoordinator;
  private readonly projectBuildSessionService: ProjectBuildSessionService;
  private readonly compilerDetector: () => Promise<AiBridgeCompilerInfo | null>;
  /** 最近一次编译器探测结果（仅未注入自定义探测器时记录），失败时输出中文明细。 */
  private lastCompilerDetection: CompilerDetectionOutcome | null = null;
  private readonly compilerRunner: NonNullable<AiBridgeServiceDependencies['compileWin32Preview']>;
  private readonly assertModuleAccess: NonNullable<AiBridgeServiceDependencies['assertModuleAccess']>;
  private readonly buildPipelineService: BuildPipelineService;
  private readonly incrementalBuildService: IncrementalBuildService;
  private readonly buildConfigurationService: BuildConfigurationService;
  private readonly requireSdkDependencies: NonNullable<AiBridgeServiceDependencies['requireSdkDependencies']>;
  private readonly fbroVipKey: string;
  private runAdmissionClosed = false;
  private shuttingDown = false;
  private readonly spawnWorkspaceWindow: NonNullable<AiBridgeServiceDependencies['spawnWorkspaceWindow']>;
  private readonly workspaceWindowUserDataRoot?: string;
  /** 最近一次受控运行的 run.log 路径（进程退出后 status 消失，仍可读日志）。 */
  private readonly lastRunLogPaths = new Map<string, string>();

  constructor(
    private readonly options: AiBridgeServerOptions,
    dependencies: AiBridgeServiceDependencies = {}
  ) {
    this.workspaceRoot = path.resolve(options.workspaceRoot);
    this.pathPolicy = new WorkspacePathPolicy(this.workspaceRoot);
    this.permissions = new AiBridgePermissionService(this.pathPolicy, options.permission);
    this.moduleService = createModuleService(this.workspaceRoot);
    this.solutionService = createSolutionService(this.workspaceRoot);
    this.projectCreationService = createProjectCreationService(this.workspaceRoot, {
      solutionService: this.solutionService,
      moduleService: this.moduleService
    });
    this.designerAssetService = createDesignerAssetService(this.workspaceRoot);
    this.windowsExecutableIconService = createWindowsExecutableIconService(this.workspaceRoot, this.designerAssetService);
    this.managedProcessService = dependencies.managedProcessService ?? createManagedProcessService();
    this.projectBuildCoordinator = dependencies.projectBuildCoordinator ?? createProjectBuildCoordinator();
    this.projectBuildSessionService = createProjectBuildSessionService(
      this.projectBuildCoordinator,
      this.managedProcessService
    );
    // 显式 arch 只用于「本机探测为 x64、但目标必须是 32 位」的场景（例如 32 位 OCX 示例）。
    // PATH 里的 cl 无法区分位数，此时必须改用对应的 vcvars 批处理重新进入编译环境。
    // 默认探测器走 tasks/compilerDetection.ts 唯一实现（进程内缓存 + 重试 + 每步诊断）。
    const requestedArch = options.arch;
    const baseDetector = dependencies.detectCompiler
      ?? (async () => {
        const outcome = await detectCompilerDetailed();
        this.lastCompilerDetection = outcome;
        return outcome.compiler;
      });
    this.compilerDetector = requestedArch
      ? async () => {
          const detected = await baseDetector();
          if (!detected || detected.kind !== 'msvc' || detected.arch === requestedArch) return detected;
          const setupBatch = await findMsvcSetupBatch(requestedArch);
          if (!setupBatch) return detected;
          return { kind: 'msvc', command: 'cl', setupBatch, arch: requestedArch };
        }
      : baseDetector;    this.compilerRunner = dependencies.compileWin32Preview ?? compileWin32Preview;
    this.assertModuleAccess = dependencies.assertModuleAccess ?? (() => undefined);
    const sdkDependencyService = new SdkDependencyService({
      cacheRoot: resolveSdkCacheRoot(process.env),
      workspaceRoot: () => this.workspaceRoot,
      environment: process.env,
      resourcesPath: process.env.LINGBUILDER_RESOURCE_ROOT
    });
    this.requireSdkDependencies = dependencies.requireSdkDependencies
      ?? (moduleIds => sdkDependencyService.requireForModules(moduleIds));
    this.buildPipelineService = dependencies.buildPipelineService ?? new BuildPipelineService(createBuildStepProviderRegistry([
      createProtobufCodeGeneratorProvider({
        // SDK 根按需解析（用户指定 → 工作区自备 → IDE 随包只读），不再要求工作区预铺副本。
        sdkRoot: async () => (await resolveProtobufSdkLocation(this.workspaceRoot)).root,
        protocPath: async () => path.join((await resolveProtobufSdkLocation(this.workspaceRoot)).root, 'bin', 'protoc.exe'),
        expectedSha256: process.env.LINGBUILDER_PROTOC_SHA256
      })
    ]));
    this.incrementalBuildService = new IncrementalBuildService(this.workspaceRoot);
    this.buildConfigurationService = new BuildConfigurationService(this.workspaceRoot);
    this.fbroVipKey = String(process.env.LINGBUILDER_FBRO_VIP_KEY || '').trim().slice(0, 4096);
    delete process.env.LINGBUILDER_FBRO_VIP_KEY;
    this.spawnWorkspaceWindow = dependencies.spawnWorkspaceWindow ?? spawn;
    this.workspaceWindowUserDataRoot = dependencies.workspaceWindowUserDataRoot;
  }

  /** 取最近一次编译器探测的中文明细；注入自定义探测器（不经过默认探测）或探测成功时为空，供 build 失败响应携带。 */
  private compilerDetectionDiagnosticLines(): string[] {
    const outcome = this.lastCompilerDetection;
    if (!outcome || outcome.compiler) return [];
    return formatCompilerDetectionDiagnostics(outcome);
  }

  health(): AiBridgeHealth {
    return {
      ok: true,
      service: 'LingBuilder AI Bridge',
      version: 1,
      ideVersion: resolveIdeVersion(),
      workspaceRoot: this.workspaceRoot,
      permission: this.options.permission,
      mcp: this.options.enableMcp
    };
  }

  /**
   * Windows 下 os.tmpdir() 可能返回 8.3 短名（ADMINI~1），而 pathPolicy/文件枚举对目标做的
   * fs.realpath（libuv 异步实现）会展开成长名——基准与目标不同源会让相对化与目录守卫失配。
   * 把根统一归一为真实形态（必须用异步 realpath：realpathSync 在 Windows 不展开 8.3 名；
   * workspaceSearchService / projectFileMutationService 同口径）。根不存在时保持 resolve 形态。
   */
  private async ensureRealWorkspaceRoot(): Promise<void> {
    if (!this.realWorkspaceRootPromise) {
      this.realWorkspaceRootPromise = fs.realpath(this.workspaceRoot)
        .then(value => path.resolve(value))
        .catch(() => this.workspaceRoot);
    }
    const realRoot = await this.realWorkspaceRootPromise;
    if (realRoot !== this.workspaceRoot) {
      this.workspaceRoot = realRoot;
      this.pathPolicy = new WorkspacePathPolicy(realRoot);
      this.permissions = new AiBridgePermissionService(this.pathPolicy, this.permissions.getMode());
    }
  }

  async listWorkspaceTree(): Promise<AiBridgeTreeEntry[]> {
    // 先把工作区根归一为真实形态（见 ensureRealWorkspaceRoot）：外部 AI 拿根路径做自查基准，
    // 短名形态（ADMINI~1）会让它拼出的相对路径与下游 realpath 展开的目标失配。
    await this.ensureRealWorkspaceRoot();
    // 首项是合成的 workspace 根条目：外部 AI 开始工作前先读它确认自己连到的工作区，
    // 「--workspace . 落错目录」在第一次调用就能自查出来，不必等某条 ENOENT 间接暴露。
    const realRoot = await this.pathPolicy.getRealWorkspaceRoot();
    // ① 只读项目注册表视图挂首项：外部 AI 靠 projects[] 枚举项目（id/sourceRoot），不再按目录名猜。
    // 必须走 peekSolution：getSolution 在空工作区会物化默认项目，那是写副作用，只读接口做不得。
    const { projects, startupProjectId } = await this.describeWorkspaceProjects();
    try {
      const tree = await this.readDirectoryTree(realRoot, 0, { nodes: 0 });
      return [{
        path: '.', name: path.basename(realRoot), type: 'workspace',
        workspaceRoot: realRoot, ideVersion: resolveIdeVersion(),
        projects,
        ...(startupProjectId ? { startupProjectId } : {})
      }, ...tree];
    } catch (error) {
      await this.auditFailure('read', 'workspace.list', '.', error);
      throw error;
    }
  }

  /** workspace.list 首项的只读项目注册表视图：外部 AI 靠 projects[] 枚举项目（id/sourceRoot），不再按目录名猜。 */
  private async describeWorkspaceProjects(): Promise<{ projects: AiBridgeWorkspaceProjectSummary[]; startupProjectId: string }> {
    const solution = await this.solutionService.peekSolution().catch(() => null);
    return {
      projects: (solution?.projects ?? []).map(project => ({
        id: project.id,
        name: project.name,
        type: project.type,
        sourceRoot: normalizeFilePath(project.sourceRoot || '.'),
        isWindowProject: project.type === 'visual-cpp',
        ...(project.isDefault ? { isDefault: true } : {})
      })),
      startupProjectId: String(solution?.startupProjectId || '')
    };
  }

  /** 单项目工作区消歧：diagnostics / edit.propose 响应回显唯一注册项目，外部 AI 可直接引用其 projectId。 */
  private async singleProjectHint(): Promise<AiBridgeProjectHint | undefined> {
    const solution = await this.solutionService.peekSolution().catch(() => null);
    if (!solution || solution.projects.length !== 1) return undefined;
    const project = solution.projects[0];
    const sourceRoot = normalizeFilePath(project.sourceRoot || '.');
    return {
      projectId: project.id,
      name: project.name,
      type: project.type,
      sourceRoot,
      note: `当前工作区仅注册了一个项目「${project.name}」（projectId=${project.id}，sourceRoot=${sourceRoot}）；lingcpp.diagnostics / edit.propose / build.run 可直接引用该 projectId。`
    };
  }

  async readFile(filePath: string): Promise<{ filePath: string; content: string; format: TextFileFormat; legacyEncodingDecoded?: LegacyTextSourceEncoding }> {
    try {
      const absolutePath = await this.resolveReadablePath(filePath);
      const bytes = await fs.readFile(absolutePath);
      let snapshot: ReturnType<typeof decodeTextFile>;
      try {
        snapshot = decodeTextFile(bytes);
      } catch (decodeError) {
        // GBK/GB18030 回退解码（2026-11-04 v7）：外部 AI 读第三方旧编码文件（如炫语言生态 .h）时
        // 不再直接报错，内容按旧编码解码返回并标注 legacyEncodingDecoded。edit.apply 回写按
        // UTF-8 落盘——旧编码文件被 AI 编辑后自动转为 UTF-8（与编译链 /utf-8 口径一致）。
        const legacy = decodeLegacyEncodingBuffer(bytes);
        if (!legacy) throw decodeError;
        return {
          filePath: await this.pathPolicy.toWorkspaceRelative(absolutePath),
          content: legacy.content,
          format: { encoding: 'utf8', eol: resolveTextFileEol(detectTextFileEol(legacy.content)) },
          legacyEncodingDecoded: legacy.encoding
        };
      }
      return {
        filePath: await this.pathPolicy.toWorkspaceRelative(absolutePath),
        content: snapshot.content,
        format: snapshot.format
      };
    } catch (error) {
      await this.auditFailure('read', 'file.read', filePath, error);
      throw wrapWorkspaceUnreachableError(error, filePath, this.workspaceRoot);
    }
  }

  async searchFiles(request: AiBridgeSearchRequest): Promise<{ matches: AiBridgeSearchMatch[] }> {
    const query = request.query?.trim();
    if (!query) throw new Error('缺少搜索关键词。');
    const include = request.include?.length ? request.include : ['src', 'config', '.lingbuilder'];
    const maxResults = Math.max(1, Math.min(request.maxResults || 100, 500));
    const matches: AiBridgeSearchMatch[] = [];
    const budget = { files: 0, bytes: 0, deadline: Date.now() + 10_000 };

    try {
      for (const item of include) {
        let root: string;
        try {
          root = await this.pathPolicy.resolveExisting(item, { rejectSymlinks: true });
        } catch (error: any) {
          if (error?.code === 'ENOENT') continue;
          throw error;
        }
        await this.searchPath(root, query, matches, maxResults, budget);
        if (matches.length >= maxResults) break;
      }
    } catch (error) {
      await this.auditFailure('read', 'file.search', include.join(','), error);
      throw error;
    }

    return { matches };
  }

  async getLingCppDiagnostics(request: AiBridgeLingCppDiagnosticsServiceRequest): Promise<AiBridgeLingCppDiagnosticsResult> {
    // build 口径的 project = 显式设计器模型：与 build.run 共用 assertDesignerProjectShape（同一份报错）；diagnose 原生的 designerProject 优先。
    if (request?.project !== undefined) {
      assertDesignerProjectShape(request.project, 'project');
      if (request.designerProject === undefined) request = { ...request, designerProject: request.project };
    }
    // 入口分派（2026-11-27，对齐 project build 的请求口径）：
    //  - 请求体给了 filePath → 单文件诊断（原有行为不变；非法/越界路径仍由 readFile → WorkspacePathPolicy 拒绝）。
    //  - 请求体没给 filePath → 与 build.run 同口径的项目级诊断（只传 {"projectId":"x"} 即可）。
    //    旧实现在这里无条件 readFile(request.filePath)，只传 projectId 时把「没给文件」报成误导性的
    //    「WorkspacePathPolicyError: 路径不能为空或包含非法字符。」（用户实测 README 第 12 条）。
    if (request?.filePath === undefined) return await this.getProjectLingCppDiagnostics(request);
    const sourceCode = typeof request.sourceCode === 'string'
      ? request.sourceCode
      : (await this.readFile(request.filePath)).content;
    // 只读诊断不硬拦收费模块授权（2026-11-25）：授权缺失只随响应带 moduleAuthorization 提示，硬拦留给 edit.apply 与构建。
    const { moduleAuthorization, ...moduleContext } = await this.getModuleContext(request.projectId, { mode: 'inspect', action: 'lingbuilder.lingcpp.diagnostics' });
    const normalizedRequestPath = normalizeFilePath(request.filePath);
    let projectGlobals;
    let projectTypes;
    const projectSources = request.projectId
      ? await this.resolveLingCppProjectSources(request.projectId).catch(error => {
          // 项目源码目录整棵缺失是「工作区错位」的典型症状（磁盘上连 src/<id> 都没有），
          // 报错必须给出当前工作区与修法，而不是裸 ENOENT。
          throw wrapWorkspaceUnreachableError(error, `项目「${request.projectId}」的源码目录`, this.workspaceRoot);
        })
      : [];
    const effectiveSources: LingCppProjectSourceFile[] = [
      ...projectSources.filter(source => normalizeFilePath(source.filePath) !== normalizedRequestPath),
      { filePath: normalizedRequestPath, sourceCode }
    ];
    const globalSource = effectiveSources.find(source => isProjectGlobalsFilePath(source.filePath));
    if (globalSource) projectGlobals = createProjectGlobalContext(globalSource.filePath, globalSource.sourceCode);
    const typeSource = effectiveSources.find(source => isProjectDataTypesFilePath(source.filePath));
    if (typeSource) projectTypes = createProjectTypeContext(typeSource.filePath, typeSource.sourceCode);
    const dllCommandSource = effectiveSources.find(source => isProjectDllCommandsFilePath(source.filePath));
    const projectFunctions = createProjectFunctionContext(
      effectiveSources.map(source => ({ ...source, language: 'lingcpp' }))
    );
    const designerContext = await this.resolveDesignerContext(request.designerProject, request.projectId);
    const diagnostics = getLingCppSemanticDiagnostics(
      sourceCode,
      designerContext.source === 'none' ? undefined : designerContext.project,
      request.filePath,
      moduleContext,
      projectGlobals,
      projectTypes,
      projectFunctions,
      { suppressDesignerControlDiagnostics: designerContext.source === 'none', enableUnknownCommandAdmission: true }
    );
    const designerNotices = this.createDesignerContextDiagnostics(designerContext);
    if (designerNotices.length > 0) diagnostics.unshift(...designerNotices);
    const designerInventory = this.describeDesignerInventory(designerContext, effectiveSources);
    const codeOrganization = this.describeCodeOrganization({
      windowProject: designerContext.source !== 'none',
      sources: effectiveSources,
      functionLibraries: projectFunctions.libraries
    });
    diagnostics.push(...this.createCodeOrganizationDiagnostics(codeOrganization, request.filePath));
    if (dllCommandSource) diagnostics.unshift(...getProjectDllCommandsDiagnostics(dllCommandSource.sourceCode, dllCommandSource.filePath));
    return {
      ok: true,
      filePath: normalizeFilePath(request.filePath),
      diagnostics,
      designerContext: this.describeDesignerContext(designerContext),
      designerInventory,
      codeOrganization,
      moduleContextSummary: describeLingCppModuleContextForAi(moduleContext),
      projectHint: await this.singleProjectHint(),
      ...(moduleAuthorization ? { moduleAuthorization } : {})
    };
  }

  /**
   * 项目级诊断（CLI：`project diagnose --request {"projectId":"x"}`；2026-11-27 对齐 project build 的请求口径）。
   * 源码集合与 build.run 同源：显式 lingCppSources 优先（同一条 resolveLingCppProjectSources 校验、同一份中文报错），
   * 否则读取已注册项目磁盘上的全部 .lcpp；对每个文件跑与单文件诊断完全相同的语义诊断后合并。
   * 响应字段集与单文件诊断一致：顶层 filePath 为空串，逐条诊断带 filePath，不归属文件的项目级提示不带。
   */
  private async getProjectLingCppDiagnostics(
    request: AiBridgeLingCppDiagnosticsServiceRequest
  ): Promise<AiBridgeLingCppDiagnosticsResult> {
    // build 口径的内联主源码（生成器 normalizeProjectSources 在 lingCppSources 为空时的兜底分支）：
    // 诊断等价于「filePath = lingCppSourceFilePath、sourceCode = lingCppSourceCode」的单文件诊断。
    const explicitSources = Array.isArray(request?.lingCppSources) ? request.lingCppSources : undefined;
    if (!(explicitSources && explicitSources.length > 0) && typeof request?.lingCppSourceCode === 'string') {
      const inlineFilePath = typeof request.lingCppSourceFilePath === 'string' && request.lingCppSourceFilePath.trim()
        ? request.lingCppSourceFilePath
        : 'source.lcpp';
      return await this.getLingCppDiagnostics({ ...request, filePath: inlineFilePath, sourceCode: request.lingCppSourceCode });
    }
    const requestedProjectId = typeof request?.projectId === 'string' ? request.projectId.trim() : '';
    // 与 build.run 同口径：没给 projectId 但显式传了完整设计器模型时，项目 ID 取模型自身的 id。
    const modelProjectId = typeof request?.designerProject?.id === 'string' ? request.designerProject.id.trim() : '';
    const projectId = requestedProjectId || modelProjectId;
    if (!projectId) {
      throw new Error('lingbuilder.lingcpp.diagnostics 需要 filePath（诊断单个文件）或 projectId（按已注册项目诊断整个项目）二者之一；推荐只传 projectId。');
    }
    if (typeof request.sourceCode === 'string') {
      throw new Error('lingbuilder.lingcpp.diagnostics 的 sourceCode 必须与 filePath 同时传入（指明这段内联源码属于哪个文件）；要诊断整个项目只传 projectId。');
    }
    // 项目必须在解决方案中注册，否则无从确定源码集合；未注册的报错与 build.run 是同一份（requireRegisteredProject）。
    const projectRef = await this.requireRegisteredProject(projectId);
    // 与 buildRun 的 buildGateSources 同一条调用：显式 lingCppSources 的安全校验（相对路径、.lcpp、不越出项目源码目录）在其内部完成。
    const sources = await this.resolveLingCppProjectSources(projectId, request?.lingCppSources);
    // 只读诊断不硬拦收费模块授权（2026-11-25）：授权缺失只随响应带 moduleAuthorization 提示，硬拦留给 edit.apply 与构建。
    const { moduleAuthorization, ...moduleContext } = await this.getModuleContext(projectId, { mode: 'inspect', action: 'lingbuilder.lingcpp.diagnostics' });
    const globalSource = sources.find(source => isProjectGlobalsFilePath(source.filePath));
    const projectGlobals = globalSource ? createProjectGlobalContext(globalSource.filePath, globalSource.sourceCode) : undefined;
    const typeSource = sources.find(source => isProjectDataTypesFilePath(source.filePath));
    const projectTypes = typeSource ? createProjectTypeContext(typeSource.filePath, typeSource.sourceCode) : undefined;
    const dllCommandSource = sources.find(source => isProjectDllCommandsFilePath(source.filePath));
    const projectFunctions = createProjectFunctionContext(sources.map(source => ({ ...source, language: 'lingcpp' })));
    const designerContext = await this.resolveDesignerContext(request?.designerProject, projectId);
    const designerProject = designerContext.source === 'none' ? undefined : designerContext.project;
    const semanticOptions = { suppressDesignerControlDiagnostics: designerContext.source === 'none', enableUnknownCommandAdmission: true };
    // 模块公开类型/常量冲突与具体文件无关（getLingCppSemanticDiagnostics 对任何源码都会报）：逐文件跑会在每个文件下重复，
    // 所以只保留一份且不归属文件，口径同生成器 aggregateLingCppProjectSources 的项目级报法。
    const moduleConflictMessages = new Set([
      ...getEnabledModuleStructuredTypeDiagnostics(moduleContext),
      ...getEnabledModuleConstantDiagnostics(moduleContext)
    ]);
    const moduleConflictDiagnostics: AiBridgeLingCppDiagnostic[] = [];
    const fileDiagnostics: AiBridgeLingCppDiagnostic[] = [];
    for (const source of sources) {
      const filePath = normalizeFilePath(source.filePath);
      for (const diagnostic of getLingCppSemanticDiagnostics(
        source.sourceCode,
        designerProject,
        source.filePath,
        moduleContext,
        projectGlobals,
        projectTypes,
        projectFunctions,
        semanticOptions
      )) {
        if (diagnostic.line === 1 && moduleConflictMessages.has(diagnostic.message)) {
          if (!moduleConflictDiagnostics.some(item => item.id === diagnostic.id)) moduleConflictDiagnostics.push(diagnostic);
          continue;
        }
        fileDiagnostics.push({ ...diagnostic, filePath });
      }
    }
    const diagnostics: AiBridgeLingCppDiagnostic[] = [];
    if (dllCommandSource) {
      const dllFilePath = normalizeFilePath(dllCommandSource.filePath);
      diagnostics.push(...getProjectDllCommandsDiagnostics(dllCommandSource.sourceCode, dllCommandSource.filePath)
        .map(diagnostic => ({ ...diagnostic, filePath: dllFilePath })));
    }
    diagnostics.push(...this.createDesignerContextDiagnostics(designerContext));
    diagnostics.push(...moduleConflictDiagnostics);
    if (sources.length === 0) {
      // 零源码必须点名：否则「0 条诊断」会被误读成项目没有问题。
      diagnostics.push({
        id: 'lingcpp-project-sources-empty',
        line: 1,
        level: 'warning',
        message: `项目“${projectId}”没有可诊断的 .lcpp 源码（源码目录 ${normalizeFilePath(projectRef.sourceRoot || '.')} 下未找到 .lcpp 文件，或传入的 lingCppSources 全部被忽略）：本次诊断没有检查任何文件。`,
        codeSnippet: '',
        suggestion: '请先在项目源码目录下创建或写入 .lcpp 源码（窗口项目至少要有主窗口文件），再重新诊断。'
      });
    }
    diagnostics.push(...fileDiagnostics);
    const designerInventory = this.describeDesignerInventory(designerContext, sources);
    const codeOrganization = this.describeCodeOrganization({
      windowProject: designerContext.source !== 'none',
      sources,
      functionLibraries: projectFunctions.libraries
    });
    // 代码组织处方锚定窗口主文件（行数最多者），建议里的目标目录与「诊断该文件」时一致。
    const anchorFile = codeOrganization.files.find(file => file.kind === 'window-main') ?? codeOrganization.files[0];
    if (anchorFile) {
      diagnostics.push(...this.createCodeOrganizationDiagnostics(codeOrganization, anchorFile.filePath)
        .map(diagnostic => ({ ...diagnostic, filePath: anchorFile.filePath })));
    }
    return {
      ok: true,
      filePath: '',
      diagnostics,
      designerContext: this.describeDesignerContext(designerContext),
      designerInventory,
      codeOrganization,
      moduleContextSummary: describeLingCppModuleContextForAi(moduleContext),
      projectHint: await this.singleProjectHint(),
      ...(moduleAuthorization ? { moduleAuthorization } : {})
    };
  }

  async proposeEdit(request: AiBridgeEditProposeRequest, planner?: (context: LingCppEditContext) => Promise<any>) {
    const sourceCode = typeof request.sourceCode === 'string'
      ? request.sourceCode
      : (await this.readFile(request.filePath)).content;
    const designerContext = await this.resolveDesignerContext(request.designerProject, request.projectId);
    if (request.updatedDesignerProject !== undefined) assertDesignerProjectShape(request.updatedDesignerProject, 'updatedDesignerProject');
    const workspaceFiles = await this.resolveEditWorkspaceFiles(request);
    const proposedFiles = await this.normalizeProposedFiles(request, workspaceFiles);
    const designerProjectDiskBaseline = designerContext.source === 'caller'
      ? await this.readDesignerDiskBaselineFor(designerContext.project, request.projectId)
      : undefined;
    // 提案只存在进程内存、不落盘：收费模块授权缺失时不拦截，随响应带提示；编辑链的硬拦点在 edit.apply。
    const { moduleAuthorization, ...moduleContext } = await this.getModuleContext(request.projectId, { mode: 'inspect', action: 'lingbuilder.edit.propose' });
    const context: LingCppEditContext = {
      filePath: normalizeFilePath(request.filePath),
      sourceCode: normalizeLineEndings(sourceCode),
      instruction: request.instruction || '',
      // 外部 AI 自带完整文件草稿（无 planner）时允许纯源码提案；系统 AI planner 路径保持严格。
      designerEditPolicy: planner ? 'strict' : 'caller-draft',
      selection: request.selection,
      workspaceFiles,
      moduleContext,
      aiConfig: request.aiConfig,
      designerProject: designerContext.source === 'none' ? undefined : designerContext.project,
      designerOptional: (designerContext.source === 'workspace' && designerContext.projectType === 'windows-dll')
        || (designerContext.source === 'none' && designerContext.reason === 'designer-optional'),
      designerProjectDiskBaseline
    };
    if (!planner && !proposedFiles?.length) {
      throw new Error('当前独立 AI Bridge 未配置系统 AI planner；请由外部 AI 提供 files 完整文件草稿后再创建提案。');
    }
    const draft = planner ? await planner(context) : { summary: request.instruction || '外部 AI 编辑提案', explanation: '外部 AI 提供了完整文件草稿，LingBuilder 仅创建可预览提案。', files: proposedFiles, designerProject: request.updatedDesignerProject };
    if (draft.designerProject) await this.assertDesignerProjectRegistered(draft.designerProject.id);
    const proposal = proposeLingCppEdit(context, draft);
    // 响应瘦身：草稿全文不回传（服务端已留存，apply 只需 proposalId）。
    return {
      ok: true,
      projectHint: await this.singleProjectHint(),
      ...(moduleAuthorization ? { moduleAuthorization } : {}),
      proposal: {
        id: proposal.id,
        title: proposal.title,
        summary: proposal.summary,
        createdAt: proposal.createdAt,
        designerChanged: Boolean(proposal.designerProject),
        changes: proposal.changes.map(change => ({
          filePath: change.filePath,
          startLine: change.range.startLine,
          endLine: change.range.endLine
        }))
      }
    };
  }

  async applyEdit(request: AiBridgeEditApplyRequest): Promise<{ ok: true } & AiBridgeEditApplyResult> {
    const proposal = await this.resolveEditProposal(request.proposalId);
    if (!proposal) throw new Error('未找到编辑提案。');

    await this.requireWriteWithAudit('edit.apply', request.proposalId, request.approved);
    const workspaceFiles = await this.resolveApplyWorkspaceFiles(request);
    const appliedFiles = applyWorkspaceEditToFiles(workspaceFiles, proposal);
    // 收费模块硬门禁：edit.propose 已不拦截（提案不落盘），写盘是编辑链的硬拦点——按提案触达的项目检查其已启用模块。
    const proposalProject = await this.resolveEditProposalProject(proposal, appliedFiles);
    if (proposalProject) await this.assertProjectModuleAccess('lingbuilder.edit.apply', proposalProject.id);
    const gateContext = await this.resolveWindowProjectForApply(proposal, appliedFiles);
    if (gateContext) {
      await this.assertControlReferencesInDesigner({ ...gateContext, actionLabel: 'lingbuilder.edit.apply' });
    }
    const persistedFiles: Array<{ filePath: string; sourceCode: string; absolutePath: string }> = [];
    const staged: Array<{ file: typeof appliedFiles[number]; absolutePath: string; temporaryPath: string; original?: Buffer }> = [];
    let appliedDesignerProject = proposal.designerProject;

    if (proposal.designerProject) {
      const projectRef = await this.resolveAssetProject(proposal.designerProject);
      await this.assertDesignerProjectRegistered(proposal.designerProject.id);
      // Always re-read the persisted model. A caller-provided snapshot is only
      // an assertion of what it observed, never an authority that can bypass
      // external edits made after the proposal was created.
      const currentDesignerProject = await this.solutionService.readDesignerProject(projectRef);
      if (request.designerProject !== undefined) {
        assertDesignerProjectShape(request.designerProject, 'designerProject');
        // 客户端一致性守卫：比对基准是「提案生成时 planner 看到的模型」（designerCallerBaseline，
        // 面板画布/外部调用方视图），而不是磁盘——面板画布通常尚未落盘，与磁盘比对会对
        // 「只在画布上设计过」的项目结构性失败。磁盘被外部修改的漂移由下方 designerProjectOriginal 守卫负责。
        // 比较必须折算到画布归一化域：外部 AI / 内嵌 Agent 的基准是磁盘原始模型，面板提交的却是
        // normalizeWindowDesignerState 之后的画布，直接深比较会把每一条外部 AI 布局提案误判为画布漂移。
        const clientBaseline = proposal.designerCallerBaseline ?? proposal.designerProjectOriginal;
        if (clientBaseline && !areCanvasDesignerProjectsEquivalent(request.designerProject, clientBaseline)) {
          throw new Error('提交应用的窗口设计器模型与提案生成时的画布模型不一致（提案生成后画布可能又被修改），请重新生成提案。');
        }
      }
      if (proposal.designerProjectOriginal && !areDesignerProjectsEquivalent(currentDesignerProject, proposal.designerProjectOriginal)) {
        throw new Error('窗口设计器模型在 AI 提案生成后已发生变化，请重新生成提案。');
      }
      // 与服务端 apply 一致：复用提案生成时校验通过的允许类型集合，
      // 避免模块贡献控件（如 FBroBrowser）在应用阶段被默认集合误拒。
      // windows-dll 等设计器缺省项目允许零窗口模型（与 propose 的 designerOptional 同口径）。
      validateDesignerProjectEdit(proposal.designerProjectOriginal, currentDesignerProject, {
        allowedControlTypes: proposal.designerAllowedControlTypes
          ? new Set(proposal.designerAllowedControlTypes)
          : undefined,
        allowEmptyWindows: projectRef.type === 'windows-dll'
      });
      const designerPath = await this.resolveWritablePath(projectRef.designerPath);
      const format = await this.readExistingTextFileFormat(designerPath);
      await fs.mkdir(path.dirname(designerPath), { recursive: true });
      const temporaryPath = `${designerPath}.${process.pid}.${Date.now()}.ai-designer.tmp`;
      let original: Buffer | undefined;
      try { original = await fs.readFile(designerPath); } catch (error: any) { if (error?.code !== 'ENOENT') throw error; }
      await fs.writeFile(temporaryPath, encodeTextFile(JSON.stringify(proposal.designerProject, null, 2) + '\n', format));
      staged.push({
        file: { filePath: projectRef.designerPath.replace(/\\/g, '/'), sourceCode: JSON.stringify(proposal.designerProject, null, 2) + '\n' },
        absolutePath: designerPath,
        temporaryPath,
        original
      });
    }

    for (const file of appliedFiles) await this.assertDesignerFileWriteAllowed(file.filePath);
    try {
      for (const file of appliedFiles) {
        const absolutePath = await this.resolveWritablePath(file.filePath);
        const format = await this.readExistingTextFileFormat(absolutePath);
        await fs.mkdir(path.dirname(absolutePath), { recursive: true });
        const temporaryPath = `${absolutePath}.${process.pid}.${Date.now()}.ai-edit.tmp`;
        let original: Buffer | undefined;
        try { original = await fs.readFile(absolutePath); } catch (error: any) { if (error?.code !== 'ENOENT') throw error; }
        await fs.writeFile(temporaryPath, encodeTextFile(file.sourceCode, format));
        staged.push({ file, absolutePath, temporaryPath, original });
      }
      for (const item of staged) { await fs.rename(item.temporaryPath, item.absolutePath); persistedFiles.push({ ...item.file, absolutePath: item.absolutePath }); }
      for (const file of persistedFiles) await this.permissions.audit({ operation: 'write', action: 'edit.apply', ok: true, target: file.filePath });
    } catch (error) {
      for (const item of staged) {
        await fs.rm(item.temporaryPath, { force: true }).catch(() => undefined);
        if (persistedFiles.some(file => file.absolutePath === item.absolutePath)) {
          if (item.original) await fs.writeFile(item.absolutePath, item.original).catch(() => undefined);
          else await fs.rm(item.absolutePath, { force: true }).catch(() => undefined);
        }
      }
      await this.auditFailure('write', 'edit.apply', request.proposalId, error);
      throw error;
    }

    rejectWorkspaceEdit(request.proposalId);
    await this.recordBridgeWriteStampsForPersisted(persistedFiles);
    return {
      ok: true,
      appliedFiles: persistedFiles.map(file => ({ filePath: file.filePath, bytes: Buffer.byteLength(file.sourceCode, 'utf8') })),
      ...(appliedDesignerProject ? { designerProjectId: appliedDesignerProject.id } : {}),
      message: persistedFiles.length > 0
        ? `已应用 ${persistedFiles.length} 个文件的修改${appliedDesignerProject ? '，窗口设计器布局已同步更新' : ''}。`
        : appliedDesignerProject
          ? '窗口设计器布局已同步更新（本次源码未改动）。'
          : 'AI 提案未产生任何文件改动。',
    };
  }

  /**
   * apply 成功后写「Bridge 写入印章」（best-effort，绝不影响 apply 结果）：
   * 版本哈希按写盘后的实际磁盘字节计算，与服务端 readProjectFileVersionsFromDisk 同源，
   * 经编码转换（BOM/EOL）后仍能精确匹配，渲染层据此把这次写盘豁免「外部修改」确认框。
   */
  private async recordBridgeWriteStampsForPersisted(persistedFiles: Array<{ filePath: string; absolutePath: string }>): Promise<void> {
    const entries: Array<{ path: string; version: string }> = [];
    for (const file of persistedFiles) {
      try {
        entries.push({ path: file.filePath, version: createProjectFileVersion(await fs.readFile(file.absolutePath)) });
      } catch {
        // 单文件回读失败只损失该文件的印章，不影响其余文件与其他逻辑。
      }
    }
    await recordBridgeWriteStamps(this.workspaceRoot, entries, 'edit.apply');
  }

  async listModules(projectId = 'lingbuilder-ui-project') {
    const [availableModules, enabledModules, history] = await Promise.all([
      this.moduleService.scanInstalledModules(projectId),
      this.moduleService.getEnabledProjectModules(projectId),
      this.moduleService.getHistory()
    ]);
    // 模块清单是只读查询：收费模块授权缺失不拦截，随响应带 moduleAuthorization 提示（硬拦在 edit.apply 与构建）。
    const moduleAuthorization = await this.inspectModuleAccess('lingbuilder.modules.list', enabledModules.map(module => module.manifest.id));
    const enabledIds = new Set(enabledModules.map(module => module.manifest.id));
    // 完整 manifest（new_emoji 一家就有 4000+ 条命令、6MB+ JSON）绝不整体返回；
    // 未启用模块只用一行紧凑字符串列出（id + 名称 + 版本 + 命令数），
    // 外部 AI 需要命令签名时用 lingbuilder.module.info 按 moduleId 单查。
    const summarize = (module: (typeof availableModules)[number]) => ({
      id: module.manifest.id,
      name: module.manifest.name,
      version: module.manifest.version,
      commandCount: (module.manifest.contributes?.commands || []).length,
      docs: (module.manifest.contributes?.docs || []).slice(0, 3).map(doc => doc.path),
      diagnostics: module.diagnostics
    });
    const describeCompact = (module: (typeof availableModules)[number]) => {
      const suffix = module.diagnostics.length > 0 ? ' · 诊断异常' : '';
      return `${module.manifest.id} · ${module.manifest.name} v${module.manifest.version} · ${(module.manifest.contributes?.commands || []).length} 命令${suffix}`;
    };
    const recentHistory = history.slice(0, 5);
    return {
      ok: true,
      totalCount: availableModules.length,
      enabledCount: enabledModules.length,
      availableModules: availableModules
        .filter(module => !enabledIds.has(module.manifest.id))
        .map(describeCompact),
      enabledModules: enabledModules.map(summarize),
      history: recentHistory,
      historyTruncated: history.length > recentHistory.length,
      ...(moduleAuthorization ? { moduleAuthorization } : {}),
      hint: 'enabledModules 为已启用模块摘要；availableModules 为未启用模块的一行摘要（含模块 ID）。需要某个模块的完整命令签名、参数说明和示例时，调用 lingbuilder.module.info 传 moduleId 单查。'
    };
  }

  async getModuleInfo(request: AiBridgeModuleInfoRequest) {
    const moduleId = String(request.moduleId || '').trim();
    if (!moduleId) throw new Error('必须提供要查询的 moduleId，例如 lingbuilder.database.sqlite。');
    const projectId = request.projectId?.trim() || 'lingbuilder-ui-project';
    const availableModules = await this.moduleService.scanInstalledModules(projectId);
    const found = availableModules.find(module => module.manifest.id.toLowerCase() === moduleId.toLowerCase());
    if (!found) {
      const candidates = collectSimilarModuleIds(availableModules, moduleId);
      throw new Error(`未找到模块「${moduleId}」。${candidates.length ? `相近模块：${candidates.join('、')}。` : '请先用 lingbuilder.modules.list 查看可用模块。'}`);
    }
    const manifest = found.manifest;
    // P6（2026-09-21）：enabled/installPath 必须自带作用域，禁止返回「指向其他位置却未标注」的误导字段。
    const installPathOutsideWorkspace = await (async () => {
      if (found.isBuiltin === true || !path.isAbsolute(found.installPath)) return false;
      const relative = path.relative(this.workspaceRoot, found.installPath);
      if (relative.startsWith('..') || path.isAbsolute(relative)) return true;
      // 目录联接会把物理上在工作区外的目录接进 .lingbuilder/modules：按真实路径再判一次。
      const real = await fs.realpath(found.installPath).catch(() => undefined);
      if (!real) return false;
      const realRelative = path.relative(this.workspaceRoot, real);
      return realRelative.startsWith('..') || path.isAbsolute(realRelative);
    })();
    const query = request.query?.trim().toLowerCase() || '';
    const filteredCommands = (manifest.contributes?.commands || [])
      .filter(command => command.visibility !== 'internal')
      .filter(command => request.includeAdvanced === true || command.visibility !== 'advanced')
      .filter(command => matchesModuleCommandQuery(command, query));
    // 真实调用示例只在结果集有限时逐条附带：整模块全量查询时它会白白撑爆响应。
    const demoCorpus = await loadDemoCorpus(this.workspaceRoot, manifest.id);
    const withDemoExamples = filteredCommands.length <= DEMO_EXAMPLE_MAX_COMMANDS;
    const moduleProOnly = isProOnlyModuleManifest(manifest);
    const commands = filteredCommands.map(command => {
      const binding = manifest.bindings?.commands?.find(item => item.command === command.name);
      return {
        name: command.name,
        signature: command.signature,
        returnType: command.returnType,
        returnDescription: command.returnDescription,
        description: command.description,
        visibility: command.visibility,
        // Pro 专享命令标注：外部 AI 据此避免给免费用户生成会被构建门禁拦截的调用。
        ...(moduleProOnly || command.access === 'pro' || binding?.access === 'pro' ? { pro: true } : {}),
        parameters: parseModuleCommandParameterDocs(command, binding),
        example: command.insertText || command.signature,
        // 未命中演示语料时不下发空字段，避免外部 AI 把 null 当成「该命令不可用」。
        ...(withDemoExamples && demoCorpus?.invocations.has(command.name)
          ? { demoExample: demoCorpus.invocations.get(command.name) }
          : {})
      };
    });
    const MAX_COMMANDS = 500;
    const truncated = commands.length > MAX_COMMANDS;
    const componentGuides = await loadComponentGuides(found);
    const designerControls = buildDesignerControlSummaries(manifest, componentGuides);
    const uiExamples = await collectUiExamples(found, this.workspaceRoot);
    const exampleFilter = request.example?.trim() || '';
    const matchedExample = exampleFilter ? matchUiExample(uiExamples, exampleFilter) : undefined;
    if (exampleFilter && !matchedExample) {
      throw new Error(`未找到匹配「${exampleFilter}」的示例。可用示例：${uiExamples.map(example => example.title).join('、') || '该模块暂无登记示例。'}`);
    }
    const exampleContent = matchedExample
      ? await readUiExampleContent(found, this.workspaceRoot, matchedExample)
      : null;
    const controlFilter = request.control?.trim() || '';
    const controlDetails = controlFilter ? buildDesignerControlDetails(manifest, controlFilter, componentGuides) : null;
    const singleControl = controlDetails && controlDetails.matched === 1 ? controlDetails.details[0] : undefined;
    const controlGuide = singleControl?.documentation
      ? await readComponentGuide(found, singleControl.documentation, singleControl.hasHumanNotes === true)
      : null;
    if (controlFilter && controlDetails && controlDetails.matched === 0) {
      const available = designerControls.slice(0, 12).map(control => control.label).join('、');
      throw new Error(`设计器控件中没有任何项匹配「${controlFilter}」。该模块控件示例：${available}${designerControls.length > 12 ? `…（共 ${designerControls.length} 个）` : ''}。`);
    }
    return {
      ok: true,
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      description: manifest.description,
      category: manifest.category,
      tags: manifest.tags,
      isBuiltin: found.isBuiltin === true,
      // enabled 只是「enabledForProject 指定项目」的启用状态；未传 projectId 时按默认项目（lingbuilder-ui-project）计。
      enabled: found.isEnabledForProject === true,
      enabledForProject: projectId,
      enabledScopeNote: 'enabled 只表示该模块在 enabledForProject 项目中的启用状态；要查其他项目请传 projectId。当前数据扫描自 scannedWorkspaceRoot。',
      installPath: found.installPath,
      installPathScope: found.isBuiltin === true ? 'builtin' : (found.isDevLink === true ? 'dev-link' : 'workspace'),
      scannedWorkspaceRoot: this.workspaceRoot,
      ...(installPathOutsideWorkspace ? {
        installPathOutsideWorkspace: true,
        installPathNote: 'installPath 的实际内容位于当前 Bridge 工作区之外（开发源链接或目录联接指向的外部目录）；模块内容以该目录为准，lingbuilder.file.read 无法直接读取该路径。'
      } : {}),
      diagnostics: found.diagnostics,
      targets: (manifest.targets || []).map(target => ({
        id: target.id, platform: target.platform, arch: target.arch, toolchain: target.toolchain
      })),
      types: (manifest.contributes?.types || []).map(type => ({ name: type.name, description: type.description })),
      constants: (manifest.contributes?.constants || []).map(constant => ({
        name: `#${constant.name}`,
        type: constant.type,
        value: constant.value,
        description: constant.description,
        level: constant.level === 'advanced' ? 'advanced' : 'basic'
      })),
      docs: (manifest.contributes?.docs || []).map(doc => ({ title: doc.title, path: doc.path })),
      // control 已锁定具体控件时不再重复回整套概览（概览单项就有 ~20KB）。
      designerControls: controlFilter ? [] : designerControls.slice(0, DESIGNER_CONTROL_SUMMARY_MAX),
      designerControlsTotal: designerControls.length,
      ...(designerControls.length > DESIGNER_CONTROL_SUMMARY_MAX
        ? { designerControlsHint: `控件数超过 ${DESIGNER_CONTROL_SUMMARY_MAX}，概览已截断；用 control 参数按控件类型或中文名过滤可拿到完整属性、事件与代码创建契约。` }
        : {}),
      ...(controlDetails ? {
        designerControlMatched: controlDetails.matched,
        designerControlDetails: controlDetails.details,
        ...(controlDetails.matched > DESIGNER_CONTROL_DETAIL_MAX
          ? { designerControlDetailHint: `匹配 ${controlDetails.matched} 个控件，详情只返回前 ${DESIGNER_CONTROL_DETAIL_MAX} 个；请收窄 control 过滤词。` }
          : {})
      } : {}),
      ...(controlGuide ? {
        componentGuide: {
          path: singleControl?.documentation || '',
          nativePath: singleControl?.nativeDocumentation || '',
          absolutePath: controlGuide.absolutePath,
          truncated: controlGuide.truncated,
          // 有人工红线时直接内联红线正文（一次调用拿全），缺失时给机器可判字段而不是「待补」散文。
          humanNotes: controlGuide.humanNotes,
          humanNotesStatus: controlGuide.humanNotesStatus,
          content: controlGuide.content
        }
      } : {}),
      uiExamples: uiExamples.map(example => ({
        title: example.title,
        path: example.path,
        source: example.source,
        scenario: example.scenario || example.description,
        commands: (example.commands || []).slice(0, 16),
        notes: example.notes
      })),
      ...(matchedExample && exampleContent ? {
        uiExample: {
          title: matchedExample.title,
          path: matchedExample.path,
          source: matchedExample.source,
          absolutePath: exampleContent.absolutePath,
          truncated: exampleContent.truncated,
          content: exampleContent.content
        }
      } : {}),
      ...(demoCorpus ? {
        demoProject: {
          projectId: demoCorpus.projectId,
          commandCount: demoCorpus.commandCount,
          generatedAt: demoCorpus.generatedAt,
          groupCount: demoCorpus.groupCount,
          sourceRoot: demoCorpus.sourceRoot,
          designerModelPath: demoCorpus.projectId ? `.lingbuilder/projects/${demoCorpus.projectId}/window-designer.json` : '',
          sourcePackage: demoCorpus.packageName,
          stale: demoCorpus.commandCount !== (manifest.contributes?.commands || []).length,
          hint: '该模块的全量逐命令演示项目，demoExample 取自其中。未附带 demoExample 只表示语料未覆盖该命令（语料过期或命令较新），不代表命令不可用；需要刷新时执行 npm run module:demos -w lingbuilder-electron。要成段可读源码用 lingbuilder.file.read 读 <sourceRoot>/MainWindow.lcpp（文件很大，按需读取）。'
        }
      } : {}),
      commandsTotal: (manifest.contributes?.commands || []).length,
      // 只查界面视图时不回命令表：500 条命令文档就有 ~350KB，会把外部 AI 上下文直接占满。
      commandsMatched: controlFilter || exampleFilter ? 0 : commands.length,
      commandsTruncated: !controlFilter && !exampleFilter && truncated,
      commands: controlFilter || exampleFilter ? [] : (truncated ? commands.slice(0, MAX_COMMANDS) : commands),
      ...(controlFilter || exampleFilter
        ? { commandsSkippedHint: '本次按 control/example 查询界面视图，未返回命令表（命令文档体量很大）；需要命令请用 query 单独查询。' }
        : {}),
      ...(truncated && !controlFilter && !exampleFilter ? { truncationHint: `命令数超过 ${MAX_COMMANDS}，已截断；请用 query 参数按命令名过滤后分批查询。` } : {}),
      hint: '参数类型为 controlRef 的参数必须传裸控件名（不带引号）；类型为 handler 的处理器参数必须传 &处理器名；constants 为模块公开常量，源码中必须用 #常量名 引用（不带引号）。designerControls 是该模块贡献到设计器的控件概览（含代码创建命令与类型）；要某个控件的完整属性/事件/布局契约就传 control，要成段可用源码就传 example（按标题或序号命中 uiExamples 里的示例正文）。'
    };
  }

  private async assertWithinModuleArea(absolutePath: string, area: 'module-build' | 'module-packages', allowAreaRoot = false): Promise<string> {
    // 工作区根先归一（8.3 短名实锤：realRoot 长名 vs 调用方短名绝对路径会让 relative 越界误判）。
    await this.ensureRealWorkspaceRoot();
    const realRoot = await this.pathPolicy.getRealWorkspaceRoot();
    const areaRoot = path.join(realRoot, '.lingbuilder', area);
    const resolved = path.resolve(absolutePath);
    const relative = path.relative(areaRoot, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative) || (!allowAreaRoot && !relative)) {
      throw new Error(`路径必须位于工作区 .lingbuilder/${area} 目录内。`);
    }
    return resolved;
  }

  private assertModuleAreaRelativePath(value: string, area: 'module-build' | 'module-packages'): string {
    const normalized = value.trim().replace(/\\/gu, '/');
    const areaError = new Error(`路径必须位于工作区 .lingbuilder/${area} 目录内。`);
    if (!normalized || normalized.startsWith('/') || /^[a-zA-Z]:/u.test(normalized)) throw areaError;
    const parts = normalized.split('/');
    if (parts.some(part => !part || part === '.' || part === '..')) throw areaError;
    if (parts[0] !== '.lingbuilder' || parts[1] !== area) throw areaError;
    return normalized;
  }

  private async resolveModuleAreaWriteDirectory(value: string, area: 'module-build' | 'module-packages', allowAreaRoot = false): Promise<string> {
    // 必须在 pathPolicy 消费之前完成根归一（8.3 短名实锤）：否则解析出的绝对路径仍是短名，
    // assertWithinModuleArea 的长名 areaRoot 与之 relative 必越界。
    await this.ensureRealWorkspaceRoot();
    const normalized = this.assertModuleAreaRelativePath(value, area);
    const resolved = await this.pathPolicy.resolveDirectoryForWrite(normalized);
    return await this.assertWithinModuleArea(resolved, area, allowAreaRoot);
  }

  private async resolveModuleAreaExistingPath(value: string, area: 'module-build' | 'module-packages'): Promise<string> {
    await this.ensureRealWorkspaceRoot();
    const normalized = this.assertModuleAreaRelativePath(value, area);
    const resolved = await this.pathPolicy.resolveExisting(normalized, { rejectSymlinks: true });
    return await this.assertWithinModuleArea(resolved, area);
  }

  async scaffoldModule(request: AiBridgeModuleScaffoldRequest) {
    const moduleId = typeof request.id === 'string' ? request.id.trim() : '';
    if (!moduleId) throw new Error('缺少模块 ID（id）。');
    if (!/^[a-z0-9][a-z0-9._-]{2,80}$/u.test(moduleId)) throw new Error('模块 ID 只能使用小写字母、数字、点、下划线和中划线（3~81 位，字母或数字开头）。');
    const category = typeof request.category === 'string' ? request.category.trim() : '';
    if (category && !(LINGBUILDER_MODULE_CATEGORIES as readonly string[]).includes(category)) {
      throw new Error(`模块分类只允许：${LINGBUILDER_MODULE_CATEGORIES.join('、')}。`);
    }
    await this.requireWriteWithAudit('module.scaffold', `.lingbuilder/module-build/${moduleId}`, request.approved);
    const outDirRelative = request.outDir?.trim() || `.lingbuilder/module-build/${moduleId}`;
    const outDir = await this.resolveModuleAreaWriteDirectory(outDirRelative, 'module-build');
    const manifest = await createModuleTemplate({
      template: request.template?.trim() || 'cpp-source',
      outDir,
      id: moduleId,
      name: request.name?.trim() || undefined,
      category: category || undefined,
      description: typeof request.description === 'string' ? request.description.trim() || undefined : undefined
    });
    await this.permissions.audit({ operation: 'write', action: 'module.scaffold', ok: true, target: outDirRelative });
    return { ok: true as const, manifest, outDir: outDirRelative.replace(/\\/gu, '/') };
  }

  async writeModuleFiles(request: AiBridgeModuleWriteFilesRequest) {
    const files = Array.isArray(request.files) ? request.files : [];
    if (files.length === 0) throw new Error('缺少 files 文件列表；每个条目必须包含完整的 path 与 content。');
    await this.requireWriteWithAudit('module.writeFiles', request.outDir?.trim() || '.lingbuilder/module-build', request.approved);
    const normalizedFiles = files.map(file => ({
      path: typeof file?.path === 'string' ? file.path : '',
      content: typeof file?.content === 'string' ? file.content : ''
    }));
    let moduleId = '';
    const manifestEntry = normalizedFiles.find(file => file.path.replace(/\\/gu, '/').split('/').pop() === AI_MODULE_MANIFEST_FILE);
    if (manifestEntry) {
      try {
        const parsed = JSON.parse(manifestEntry.content.replace(/^\uFEFF/u, '')) as { id?: unknown };
        if (typeof parsed.id === 'string' && /^[a-z0-9][a-z0-9._-]{2,80}$/u.test(parsed.id.trim())) moduleId = parsed.id.trim();
      } catch {
        // manifest 内容非法时交给 importAiModuleFiles 的校验诊断报告。
      }
    }
    const outDirRelative = request.outDir?.trim() || (moduleId ? `.lingbuilder/module-build/${moduleId}` : '');
    if (!outDirRelative) throw new Error('无法从文件列表解析模块 ID，请显式传入 outDir（必须位于 .lingbuilder/module-build 下）。');
    const outDir = await this.resolveModuleAreaWriteDirectory(outDirRelative, 'module-build');
    const result = await importAiModuleFiles(normalizedFiles, outDir);
    await this.permissions.audit({ operation: 'write', action: 'module.writeFiles', ok: true, target: outDirRelative });
    return {
      ok: true as const,
      moduleId: result.manifest.id,
      moduleName: result.manifest.name,
      outDir: outDirRelative.replace(/\\/gu, '/'),
      fileCount: result.writtenFiles.length,
      overwrittenExisting: result.overwrittenExisting,
      diagnostics: result.diagnostics
    };
  }

  async validateModule(request: AiBridgeModuleValidateRequest) {
    const modulePath = typeof request.modulePath === 'string' ? request.modulePath.trim() : '';
    if (!modulePath) throw new Error('缺少 modulePath（.lingbuilder/module-build 下的模块目录）。');
    const resolvedModulePath = await this.resolveModuleAreaExistingPath(modulePath, 'module-build');
    const stat = await fs.stat(resolvedModulePath);
    const result = await validateModuleDirectory(
      stat.isFile() ? path.dirname(resolvedModulePath) : resolvedModulePath,
      {
        requireCommandBindings: true,
        requireNonEmptyDocumentsAndExamples: true
      }
    );
    return {
      ok: result.diagnostics.length === 0,
      modulePath: modulePath.replace(/\\/gu, '/'),
      manifest: result.manifest,
      diagnostics: result.diagnostics
    };
  }

  async packModule(request: AiBridgeModulePackRequest) {
    const moduleDirValue = typeof request.moduleDir === 'string' ? request.moduleDir.trim() : '';
    if (!moduleDirValue) throw new Error('缺少 moduleDir（.lingbuilder/module-build 下包含 lingbuilder.module.json 的目录）。');
    const requestedTarget = request.targetPath?.trim() || '';
    if (requestedTarget && !requestedTarget.toLowerCase().endsWith('.lbmod')) throw new Error('导出目标必须是 .lbmod 文件。');
    await this.requireWriteWithAudit('module.pack', requestedTarget || '.lingbuilder/module-packages', request.approved);
    const moduleDir = await this.resolveModuleAreaExistingPath(moduleDirValue, 'module-build');
    const targetRelative = requestedTarget || `.lingbuilder/module-packages/${path.basename(moduleDir)}.lbmod`;
    const targetDir = await this.resolveModuleAreaWriteDirectory(path.dirname(targetRelative), 'module-packages', true);
    const targetPath = path.join(targetDir, path.basename(targetRelative));
    await this.moduleService.exportModulePackage(moduleDir, targetPath, {
      requireCommandBindings: true,
      requireNonEmptyDocumentsAndExamples: true
    });
    await this.permissions.audit({ operation: 'write', action: 'module.pack', ok: true, target: targetRelative });
    return { ok: true as const, moduleDir: moduleDirValue.replace(/\\/gu, '/'), targetPath: targetRelative.replace(/\\/gu, '/') };
  }

  async previewModuleInstall(request: AiBridgeModuleInstallPreviewRequest) {
    const packagePath = typeof request.packagePath === 'string' ? request.packagePath.trim() : '';
    if (!packagePath) throw new Error('缺少 packagePath（.lingbuilder/module-packages 下的 .lbmod 路径）。');
    const resolvedPackagePath = await this.resolveModuleAreaExistingPath(packagePath, 'module-packages');
    const preview = await this.moduleService.previewPackageInstall(resolvedPackagePath);
    return { ok: true as const, preview };
  }

  async installModule(request: AiBridgeModuleInstallRequest) {
    const previewId = typeof request.previewId === 'string' ? request.previewId.trim() : '';
    if (!previewId) throw new Error('缺少 previewId；必须先调用 lingbuilder.module.installPreview 获取预览。');
    const projectId = typeof request.projectId === 'string' ? request.projectId.trim() : '';
    if (!projectId) throw new Error('缺少 projectId，模块安装必须指定当前项目。');
    const solution = await this.solutionService.getSolution();
    this.solutionService.getProject(solution, projectId);
    const preview = this.moduleService.getPackageInstallPreview(previewId);
    if (!preview?.manifest) throw new Error('安装预览不存在或已经失效，请重新调用 lingbuilder.module.installPreview。');
    await this.enforceModuleAccess('lingbuilder.module.install', [preview.manifest.id]);
    await this.requireWriteWithAudit('module.install', `${preview.manifest.id}@${preview.manifest.version}`, request.approved);
    const result = await this.moduleService.installPackage(previewId);
    const enableForProject = request.enableForProject !== false;
    let buildConfiguration;
    let buildConfigurationChanged = false;
    const messages: string[] = [];
    if (enableForProject) {
      await this.moduleService.enableModuleForProject(projectId, result.moduleId);
      const compatibility = await this.buildConfigurationService.ensureCompatibleWithModules(
        (await this.moduleService.getEnabledProjectModules(projectId)).map(module => module.manifest.id)
      );
      buildConfiguration = compatibility.configuration;
      buildConfigurationChanged = compatibility.changed;
      messages.push(...(compatibility.messages || []));
    }
    await this.permissions.audit({ operation: 'write', action: 'module.install', ok: true, target: `${result.moduleId}@${result.version}` });
    return { ok: true as const, result, enableForProject, buildConfiguration, buildConfigurationChanged, messages };
  }

  async listProjectTemplates() {
    return {
      ok: true as const,
      templates: this.projectCreationService.listTemplates()
    };
  }

  async createProject(request: ProjectCreationRequest = {}) {
    const preview = await this.projectCreationService.preview(request);
    const moduleIds = [
      ...preview.modules.requestedModuleIds,
      ...preview.modules.dependencyModuleIds
    ];
    await this.enforceModuleAccess('lingbuilder.project.create', moduleIds);
    if (request.approved !== true) {
      return { ok: true as const, applied: false as const, preview };
    }

    await this.requireWriteWithAudit('project.create', preview.project.id, request.approved);
    try {
      const result = await this.projectCreationService.create(request);
      await this.permissions.audit({ operation: 'write', action: 'project.create', ok: true, target: result.project.id });
      // 响应瘦身：已应用时不重复返回 preview，文件只留元数据（完整内容已落盘，可用 file.read 读取），
      // 否则外部 AI 每次创建项目都要吞下双份模板全文。
      const slimResult = {
        template: result.template,
        project: result.project,
        ...(result.designerProject ? { designerProject: result.designerProject } : {}),
        modules: result.modules,
        navigation: result.navigation,
        receipt: result.receipt,
        files: result.files.map(file => ({ relativePath: file.relativePath, kind: file.kind, bytes: file.bytes })),
        message: result.message
      };
      return { ok: true as const, applied: true as const, result: slimResult };
    } catch (error) {
      await this.auditFailure('write', 'project.create', preview.project.id, error);
      throw error;
    }
  }

  async undoProjectCreate(receiptId: string, approved?: boolean) {
    await this.requireWriteWithAudit('project.create.undo', receiptId, approved);
    try {
      const result = await this.projectCreationService.undo(receiptId);
      await this.permissions.audit({ operation: 'write', action: 'project.create.undo', ok: true, target: result.projectId });
      return result;
    } catch (error) {
      await this.auditFailure('write', 'project.create.undo', receiptId, error);
      throw error;
    }
  }

  /**
   * 把本机/工作区图片复制进项目 assets 资源目录（MCP lingbuilder.project.importImage，2026-10-15）。
   * 写权限门禁与 IDE「添加资源…」同一套；响应的 relativePath 即设计器控件图片属性引用的 assets 相对路径。
   */
  async importProjectImage(request: { projectId?: unknown; sourcePath?: unknown; approved?: boolean }) {
    const projectId = typeof request.projectId === 'string' ? request.projectId.trim() : '';
    if (!projectId) throw new Error('缺少 projectId。请传解决方案中已注册的项目 ID（lingbuilder.workspace.list 首项 projects[] 可查）。');
    const sourcePath = typeof request.sourcePath === 'string' ? request.sourcePath.trim() : '';
    if (!sourcePath) throw new Error('缺少 sourcePath：请传图片文件路径（本机绝对路径，或当前工作区内的相对路径）。');
    await this.requireWriteWithAudit('project.importImage', sourcePath, request.approved);
    const isAbsoluteSource = /^[a-zA-Z]:[\\/]/u.test(sourcePath) || sourcePath.startsWith('\\\\') || sourcePath.startsWith('/');
    const resolvedSource = isAbsoluteSource ? sourcePath : path.join(this.workspaceRoot, sourcePath);
    const sourceStat = await fs.stat(resolvedSource).catch(() => null);
    if (!sourceStat) throw new Error(`图片源文件不存在：${resolvedSource}`);
    if (!sourceStat.isFile()) throw new Error('图片源路径不是普通文件。');
    try {
      const solution = await this.solutionService.getSolution();
      const projectRef = this.solutionService.getProject(solution, projectId);
      const imported = await this.designerAssetService.importImage(projectRef, resolvedSource);
      await this.permissions.audit({
        operation: 'write',
        action: 'project.importImage',
        ok: true,
        target: imported.relativePath,
        details: { projectId, sourcePath: resolvedSource, size: imported.size }
      });
      return {
        ok: true as const,
        projectId,
        assetRoot: this.designerAssetService.getProjectAssetRoot(projectRef),
        relativePath: imported.relativePath,
        fileName: imported.fileName,
        size: imported.size
      };
    } catch (error) {
      await this.auditFailure('write', 'project.importImage', sourcePath, error);
      throw error;
    }
  }

  /**
   * workspace.open：为目标工作区拉起一个独立 IDE 窗口，不打断任何现有进程。
   * 与主进程「在新窗口打开工作区」/例程打开同一 spawn 语义（独立 userData、
   * 不经过主实例单实例锁、绝不杀现有进程）；权限按写级管控
   * （readonly 拒 / preview 需 approved=true / yolo 放行），全程进审计日志。
   */
  async openWorkspaceWindow(request: { workspacePath?: unknown; approved?: boolean }) {
    const workspacePath = typeof request.workspacePath === 'string' ? request.workspacePath.trim() : '';
    if (!workspacePath) throw new Error('缺少 workspacePath：请传目标工作区的本机绝对路径（或 .lbsln 等工作区文件路径）。');
    await this.requireWriteWithAudit('workspace.open', workspacePath, request.approved);
    try {
      if (process.platform !== 'win32') {
        throw new Error('workspace.open 目前仅支持 Windows 平台（LingBuilder IDE 当前只发布 Windows 版）。');
      }
      if (!/^[a-zA-Z]:[\\/]/u.test(workspacePath) && !workspacePath.startsWith('\\\\')) {
        throw new Error(`workspacePath 必须是本机绝对路径（收到：${workspacePath}）。请传如 D:\\projects\\demo 的完整路径。`);
      }
      const target = await this.resolveWorkspaceOpenTarget(workspacePath);
      const resolution = resolveIdeExecutableCandidate();
      if ('error' in resolution) throw new Error(resolution.error);
      const sameAsBridgeWorkspace = isSameWindowsPath(target, this.workspaceRoot);
      const plan = buildWorkspaceWindowLaunchPlan({
        workspacePath: target,
        resolution,
        userDataDir: this.workspaceWindowUserDataRoot
          ? workspaceWindowUserDataDir(target, this.workspaceWindowUserDataRoot)
          : undefined
      });
      const child = this.spawnWorkspaceWindow(plan.command, plan.args, {
        env: plan.env,
        // detached + stdio ignore：新窗口独立于 Bridge 生命周期；绝不能带 windowsHide
        // （CREATE_NO_WINDOW 会抑制 GUI 首帧，例程链路 2026-09-30 实锤）。
        detached: true,
        stdio: 'ignore'
      });
      // 等 spawn 成功或立即失败（exe 路径无效等），给外部 AI 确定性结果；unref 后不再等待子进程。
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 1500);
        child.once('error', error => {
          clearTimeout(timer);
          reject(new Error(`启动 IDE 窗口失败：${error instanceof Error ? error.message : String(error)}`));
        });
        child.once('spawn', () => { clearTimeout(timer); resolve(); });
      });
      child.unref();
      await this.permissions.audit({
        operation: 'write',
        action: 'workspace.open',
        ok: true,
        target,
        details: { executablePath: plan.command, packaged: plan.packaged, pid: child.pid ?? null, userDataDir: plan.userDataDir }
      });
      return {
        ok: true as const,
        workspacePath: target,
        pid: child.pid ?? null,
        packaged: plan.packaged,
        sameAsBridgeWorkspace,
        userDataDir: plan.userDataDir,
        message: sameAsBridgeWorkspace
          ? '已为当前 Bridge 所在工作区另起一个独立 IDE 窗口实例（不影响本 Bridge，一般无需这样做）。'
          : '已在新 IDE 窗口打开目标工作区（独立实例；本 Bridge 的工作区不变，不要把后续编辑发送到旧工作区）。'
      };
    } catch (error) {
      await this.auditFailure('write', 'workspace.open', workspacePath, error);
      throw error;
    }
  }

  /** workspace.open 目标解析：目录直接用；.lbsln 按解决方案入口解析；其余支持的工作区文件取所在目录。 */
  private async resolveWorkspaceOpenTarget(requested: string): Promise<string> {
    const resolved = path.resolve(requested);
    const stat = await fs.stat(resolved).catch(() => null);
    if (!stat) {
      throw new Error(`工作区路径不存在：${resolved}。workspace.open 不会静默创建目录，请先确认路径拼写，或让用户在 IDE 里准备好工作区后再打开。`);
    }
    if (stat.isDirectory()) return resolved;
    if (!stat.isFile()) throw new Error(`不支持的工作区目标：${requested}`);
    const lower = resolved.toLowerCase();
    if (lower.endsWith('.lbsln')) return await resolveSolutionEntryWorkspace(resolved);
    if (/\.(?:sln|code-workspace|lingbuilder|lbworkspace|lcpp|e)$/iu.test(lower)) return path.dirname(resolved);
    throw new Error(`不支持通过该文件打开工作区：${path.basename(resolved)}。支持目录、.lbsln，或 .sln/.code-workspace/.lingbuilder/.lbworkspace/.lcpp/.e 工作区文件（取其所在目录）。`);
  }

  /**
   * 解析项目的生成产物形态：windows-console 项目使用控制台入口（wmain + “公开 启动()”），
   * dll 输出使用动态库入口（DllMain + 导出包装），其余为窗口应用（wWinMain + 消息循环）。
   */
  private async resolveProjectOutputKind(projectId: string): Promise<'application' | 'dynamic-library' | 'console-application'> {
    try {
      const solutionForOutputType = await this.solutionService.getSolution();
      const recordForOutputType = solutionForOutputType.projects.find(item => item.id === projectId);
      if (recordForOutputType?.type === 'windows-console') return 'console-application';
      // windows-dll 模板项目本身就是动态库：即使 buildProperties.outputType 缺失也按动态库生成。
      if (recordForOutputType?.type === 'windows-dll') return 'dynamic-library';
      return recordForOutputType?.buildProperties?.outputType === 'dll' ? 'dynamic-library' : 'application';
    } catch {
      // 解决方案尚未建立时按窗口应用模式处理。
      return 'application';
    }
  }

  /** 与 IDE F5 同口径：读取解决方案项目记录的 requireAdministrator，决定生成的 exe 是否请求管理员权限（UAC）。 */
  private async resolveProjectRequireAdministrator(projectId: string): Promise<boolean> {
    try {
      const solution = await this.solutionService.getSolution();
      const record = solution.projects.find(item => item.id === projectId);
      return record?.buildProperties?.requireAdministrator === true;
    } catch {
      // 解决方案尚未建立时按 asInvoker 处理。
      return false;
    }
  }

  /** 读取「禁止内嵌 C++」项目策略（buildProperties.forbidInlineCpp + inlineCppAllowFiles，默认关闭）。 */
  private async resolveProjectInlineCppPolicy(projectId: string): Promise<{ forbidInlineCpp: boolean; inlineCppAllowFiles: string[] }> {
    try {
      const solution = await this.solutionService.getSolution();
      const record = solution.projects.find(item => item.id === projectId);
      return {
        forbidInlineCpp: record?.buildProperties?.forbidInlineCpp === true,
        inlineCppAllowFiles: Array.isArray(record?.buildProperties?.inlineCppAllowFiles) ? record!.buildProperties!.inlineCppAllowFiles! : []
      };
    } catch {
      // 解决方案尚未建立时按未开启处理。
      return { forbidInlineCpp: false, inlineCppAllowFiles: [] };
    }
  }

  /**
   * 「禁止内嵌 C++」门禁（2026-09-27 批⑥）：项目显式开启 forbidInlineCpp 后，对未豁免的 @ 行
   * 在 build.run / native.preview（export 继承 preview）做中文阻断；默认关闭，不参与任何默认链路。
   */
  private async assertInlineCppAdmission(request: {
    projectId: string;
    sources: Array<{ filePath: string; sourceCode: string }>;
    actionLabel: string;
  }): Promise<void> {
    const policy = await this.resolveProjectInlineCppPolicy(request.projectId);
    const problems = collectInlineCppAdmissionProblems({ sources: request.sources, policy });
    if (problems.length > 0) {
      throw new Error(formatInlineCppAdmissionBlock(request.actionLabel, problems));
    }
  }

  /**
   * 控件引用门禁（apply/build 共用）：窗口项目的最终源码引用了设计器模型不存在的控件
   * （controlRef 缺失/歧义/越界/带引号等 error 级诊断）时阻断，杜绝「源码有控件、设计器没有」
   * 导致 IDE 画布空白、生成 exe 无控件的脱节状态。
   */
  private async assertControlReferencesInDesigner(request: {
    projectId: string;
    designerProject: LingWindowProject | undefined;
    sources: Array<{ filePath: string; sourceCode: string }>;
    actionLabel: string;
  }): Promise<void> {
    if (!request.designerProject) return;
    const moduleContext = await this.getModuleContext(request.projectId, { mode: 'enforce', action: request.actionLabel });
    const problems = collectControlReferenceAdmissionProblems({
      designerProject: request.designerProject,
      sources: request.sources,
      moduleContext
    });
    if (problems.length > 0) {
      throw new Error(formatControlReferenceAdmissionBlock(request.actionLabel, problems));
    }
  }

  /**
   * 模块命令实参类型门禁（build/preview 共用，export 经 preview 继承）：
   * 字节集等已知类型传给文本型等不相容形参时在生成前阻断，给出中文诊断与转换建议，
   * 不让 MSVC 的 C2665/C2660 错误恢复级联外泄。控制台/DLL 项目同样生效（不依赖设计器模型）。
   */
  private async assertModuleCommandArgumentTypes(request: {
    projectId: string;
    sources: Array<{ filePath: string; sourceCode: string }>;
    actionLabel: string;
  }): Promise<void> {
    const moduleContext = await this.getModuleContext(request.projectId, { mode: 'enforce', action: request.actionLabel });
    const problems = collectArgumentTypeAdmissionProblems({ sources: request.sources, moduleContext });
    if (problems.length > 0) {
      throw new Error(formatArgumentTypeAdmissionBlock(request.actionLabel, problems));
    }
  }

  /**
   * Pro 专享命令门禁（build/preview 共用，export 经 preview 继承）：
   * 源码调用 access:'pro' 命令而当前无生效 Pro 授权时在生成前阻断，
   * 中文诊断给出行列与开通指引。控制台/DLL 项目同样生效（不依赖设计器模型）。
   */
  private async assertProCommandsAuthorized(request: {
    projectId: string;
    sources: Array<{ filePath: string; sourceCode: string }>;
    actionLabel: string;
  }): Promise<void> {
    const moduleContext = await this.getModuleContext(request.projectId, { mode: 'enforce', action: request.actionLabel });
    const problems = collectProCommandAdmissionProblems({ sources: request.sources, moduleContext });
    if (problems.length > 0) {
      throw new Error(formatProCommandAdmissionBlock(request.actionLabel, problems));
    }
  }

  /** 提案触达的项目：按提案模型 ID 或变更 .lcpp 的 sourceRoot 最长前缀解析；解析不出返回 undefined。 */
  private async resolveEditProposalProject(
    proposal: NonNullable<ReturnType<typeof getWorkspaceEditProposal>>,
    appliedFiles: Array<{ filePath: string; sourceCode: string }>
  ): Promise<LingBuilderSolutionProject | undefined> {
    try {
      const solution = await this.solutionService.getSolution();
      const directId = typeof proposal.designerProject?.id === 'string' ? proposal.designerProject.id : '';
      const direct = directId ? solution.projects.find(item => item.id === directId) : undefined;
      if (direct) return direct;
      const firstSource = appliedFiles.find(file => file.filePath.toLocaleLowerCase().endsWith('.lcpp'));
      if (!firstSource) return undefined;
      const filePath = normalizeFilePath(firstSource.filePath);
      let best: LingBuilderSolutionProject | undefined;
      let bestLength = -1;
      for (const candidate of solution.projects) {
        const root = normalizeFilePath(candidate.sourceRoot || '');
        if (!root || root === '.') continue;
        if ((filePath === root || filePath.startsWith(`${root}/`)) && root.length > bestLength) { best = candidate; bestLength = root.length; }
      }
      return best;
    } catch {
      return undefined;
    }
  }

  /** edit.apply 门禁上下文：按提案模型 ID 或变更 .lcpp 的 sourceRoot 最长前缀解析窗口项目，并合并「磁盘 + 提案后」最终源码。解析不出窗口项目则跳过门禁。 */
  private async resolveWindowProjectForApply(
    proposal: NonNullable<ReturnType<typeof getWorkspaceEditProposal>>,
    appliedFiles: Array<{ filePath: string; sourceCode: string }>
  ): Promise<{ projectId: string; designerProject: LingWindowProject; sources: Array<{ filePath: string; sourceCode: string }> } | undefined> {
    try {
      const projectRef = await this.resolveEditProposalProject(proposal, appliedFiles);
      if (!projectRef) return undefined;
      const snapshot = await this.solutionService.readDesignerProjectSnapshot(projectRef);
      const designerProject = (proposal.designerProject as LingWindowProject | undefined) ?? (snapshot.persisted ? snapshot.project : undefined);
      if (!designerProject) return undefined;
      const diskFiles = await this.solutionService.readProjectFiles(projectRef);
      const overrides = new Map(appliedFiles.map(file => [normalizeFilePath(file.filePath).toLocaleLowerCase(), file.sourceCode]));
      const sources = Object.entries(diskFiles).map(([filePath, sourceCode]) => ({
        filePath: normalizeFilePath(filePath),
        sourceCode: String(overrides.get(normalizeFilePath(filePath).toLocaleLowerCase()) ?? sourceCode ?? '')
      }));
      for (const file of appliedFiles) {
        const filePath = normalizeFilePath(file.filePath);
        if (!sources.some(source => source.filePath === filePath)) sources.push({ filePath, sourceCode: file.sourceCode });
      }
      return { projectId: projectRef.id, designerProject, sources };
    } catch {
      return undefined;
    }
  }

  /**
   * 按 projectId 取解决方案中的项目记录。未注册项目的报错文本是 build.run / native.preview / native.export 与
   * lingcpp.diagnostics（项目级口径）共用的同一份：只能改这一处，禁止在调用方各抄一份。
   */
  private async requireRegisteredProject(projectId: string): Promise<LingBuilderSolutionProject> {
    const solution = await this.solutionService.getSolution();
    const projectRef = solution.projects.find(item => item.id === projectId);
    if (!projectRef) throw new Error(`项目“${projectId}”未在解决方案（.lingbuilder/solution.json）中注册，无法读取磁盘设计器模型。`);
    return projectRef;
  }

  /**
   * 构建/预览/导出的设计器模型解析：显式传入完整 project 优先；缺省按 projectId 读取磁盘快照。
   * 外部 AI 因此不必每次重发全量模型——磁盘模型即 IDE 设计器的权威状态。
   */
  private async resolveNativeDesignerProject(
    request: { project?: LingWindowProject; projectId?: string },
    toolLabel: string
  ): Promise<LingWindowProject> {
    if (request.project !== undefined) {
      assertDesignerProjectShape(request.project, 'project');
      return request.project;
    }
    const projectId = typeof request.projectId === 'string' ? request.projectId.trim() : '';
    if (!projectId) {
      throw new Error(`${toolLabel} 需要 project（完整设计器模型）或 projectId（按已注册项目读取磁盘模型）二者之一；推荐只传 projectId。`);
    }
    const projectRef = await this.requireRegisteredProject(projectId);
    const snapshot = await this.solutionService.readDesignerProjectSnapshot(projectRef);
    if (!snapshot.persisted) {
      // windows-dll 模板项目按设计不携带设计器模型（纯接口 DLL，无窗口）；磁盘无快照时
      // 返回零窗口空模型，由生成器按动态库输出合成名义宿主窗口，不按“设计器缺失”阻断。
      // outputType=dll 的窗口模板项目（含转成无窗口的存量项目）同口径：DLL 本就不需要窗口。
      if (projectRef.type === 'windows-dll' || projectRef.buildProperties?.outputType === 'dll') {
        return { schemaVersion: 2, id: projectRef.id, name: projectRef.name, resources: [], windows: [] };
      }
      throw new Error(`项目“${projectId}”的磁盘设计器模型缺失或无效（${projectRef.designerPath}）；请先通过 edit.apply 同步布局或重新创建项目。`);
    }
    return snapshot.project;
  }

  async nativePreview(request: AiBridgeNativeRequest) {
    request.project = await this.resolveNativeDesignerProject(request, 'lingbuilder.native.preview');
    const projectId = request.project.id || 'lingbuilder-ui-project';
    const [enabledModules, lingCppSources] = await Promise.all([
      this.moduleService.getEnabledProjectModules(projectId),
      this.resolveLingCppProjectSources(projectId, request.lingCppSources)
    ]);
    await this.assertControlReferencesInDesigner({ projectId, designerProject: request.project, sources: lingCppSources, actionLabel: 'lingbuilder.native.preview' });
    await this.assertModuleCommandArgumentTypes({ projectId, sources: lingCppSources, actionLabel: 'lingbuilder.native.preview' });
    await this.assertProCommandsAuthorized({ projectId, sources: lingCppSources, actionLabel: 'lingbuilder.native.preview' });
    await this.assertInlineCppAdmission({ projectId, sources: lingCppSources, actionLabel: 'lingbuilder.native.preview' });
    await this.enforceModuleAccess('lingbuilder.native.preview', enabledModules.map(module => module.manifest.id));
    await this.requireSdkDependencies(enabledModules.map(module => module.manifest.id));
    // 与 executeBuildRun 同口径：预览产物跟随解决方案项目记录的输出形态（窗口应用缺省 / dll / 控制台）。
    const previewOutputKind = await this.resolveProjectOutputKind(projectId);
    const generatedProject = generateLingCppNativeWin32Project(request.project, {
      activeWindowId: request.activeWindowId,
      lingCppSourceCode: request.lingCppSourceCode || '',
      lingCppSourceFilePath: request.lingCppSourceFilePath,
      lingCppSources,
      enabledModules,
      outputKind: previewOutputKind,
      requireAdministrator: await this.resolveProjectRequireAdministrator(projectId),
      proCommandAuthorization: readProAccessStateFile()
    });
    const projectRef = await this.resolveAssetProject(request.project);
    const compiler = await this.compilerDetector();
    const architecture = compiler?.arch === 'x64' ? 'x64' : 'win32';
    const previewRoot = await this.pathPolicy.resolveDirectoryForWrite(
      normalizeFilePath(path.join('.lingbuilder-build', 'native-preview', sanitizeFilename(projectId)))
    );
    await fs.rm(previewRoot, { recursive: true, force: true });
    await fs.mkdir(previewRoot, { recursive: true });
    const codeGeneratorResult = await runProjectCodeGenerators({
      service: this.buildPipelineService,
      workspaceRoot: this.workspaceRoot,
      projectRoot: path.resolve(this.workspaceRoot, projectRef.sourceRoot || '.'),
      outputRoot: previewRoot,
      exportRoot: previewRoot,
      projectId,
      modules: enabledModules,
      target: createWindowsMsvcBuildTarget(architecture),
      cache: this.incrementalBuildService,
      cacheKey: `${projectId}:native-preview-code-generators:${architecture}`
    });
    const files = [...generatedProject.files, ...codeGeneratorResult.textFiles];
    const designerMismatchWarning = await this.describeDesignerModelMismatchWarning(request.project);
    return {
      ok: true,
      generatedFiles: generatedProject.files,
      files,
      diagnostics: [...generatedProject.diagnostics, ...codeGeneratorResult.diagnostics, ...(designerMismatchWarning ? [designerMismatchWarning] : [])],
      blockingDiagnostics: generatedProject.blockingDiagnostics,
      selectedWindow: generatedProject.selectedWindow,
      enabledModules,
      logs: [...codeGeneratorResult.logs, ...(designerMismatchWarning ? [designerMismatchWarning] : [])],
      codeGenerators: {
        fingerprint: codeGeneratorResult.fingerprint,
        incrementalHit: codeGeneratorResult.incrementalHit,
        artifacts: codeGeneratorResult.artifacts.map(({ relativePath, kind, size, sha256 }) => ({ relativePath, kind, size, sha256 }))
      }
    };
  }

  async nativeExport(request: AiBridgeNativeRequest) {
    request.project = await this.resolveNativeDesignerProject(request, 'lingbuilder.native.export');
    await this.requireWriteWithAudit('native.export', request.project?.id, request.approved);
    try {
      const preview = await this.nativePreview(request);
      if (preview.blockingDiagnostics.length > 0) {
        throw new Error(`LCPP 项目源码存在阻止导出的错误：\n${preview.blockingDiagnostics.join('\n')}`);
      }
      const exportDir = await this.pathPolicy.resolveDirectoryForWrite(
        normalizeFilePath(path.join('generated', 'cpp', sanitizeFilename(request.project.id || 'window-preview')))
      );
      await fs.mkdir(exportDir, { recursive: true });
      const projectRef = await this.resolveAssetProject(request.project);
      const compiler = await this.compilerDetector();
      const architecture = compiler?.arch === 'x64' ? 'x64' : 'win32';
      const codeGeneratorResult = await runProjectCodeGenerators({
        service: this.buildPipelineService,
        workspaceRoot: this.workspaceRoot,
        projectRoot: path.resolve(this.workspaceRoot, projectRef.sourceRoot || '.'),
        outputRoot: exportDir,
        exportRoot: exportDir,
        projectId: request.project.id || 'window-preview',
        modules: preview.enabledModules,
        target: createWindowsMsvcBuildTarget(architecture),
        cache: this.incrementalBuildService,
        cacheKey: `${request.project.id || 'window-preview'}:native-export-code-generators:${architecture}`
      });
      const generatedFiles = [...preview.generatedFiles, ...codeGeneratorResult.textFiles];
      await Promise.all(generatedFiles.map(async file => {
        const targetPath = path.join(exportDir, file.relativePath);
        await fs.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.writeFile(targetPath, file.content, 'utf8');
      }));
      const copiedAssets = await this.designerAssetService.copyProjectAssets(projectRef, [exportDir]);
      const executableIcon = await this.windowsExecutableIconService.materialize(projectRef, preview.selectedWindow, [exportDir]);
      const moduleDiagnostics = await exportModuleNativeDependencies(preview.enabledModules, exportDir);
      let previewExecutableBaseName = 'LingBuilderPreview';
      try {
        const exportSolution = await this.solutionService.getSolution();
        const exportProjectRecord = exportSolution.projects.find(item => item.id === (request.project.id || 'window-preview'));
        previewExecutableBaseName = resolveExecutableNameParts(exportProjectRecord?.buildProperties?.executableName).baseName;
      } catch {
        // 解决方案尚未建立或名称非法时按默认命名导出。
      }
      const visualStudioProject = await exportVisualStudioProject({
        projectDir: exportDir,
        projectId: request.project.id || 'window-preview',
        executableBaseName: previewExecutableBaseName,
        generatedFiles,
        enabledModules: preview.enabledModules,
        // DLL 项目导出的 VS 工程必须同为 DynamicLibrary 并挂 exports.def，否则 vcxproj 按应用形态
        // 链接（找不到 wWinMain 入口），且导出表与 IDE 直编产物不一致。
        projectKind: await this.resolveProjectOutputKind(request.project.id || 'window-preview'),
        definitionFile: generatedFiles.some(file => file.relativePath === 'exports.def') ? 'exports.def' : undefined,
        contentFiles: [
          ...copiedAssets.map(file => normalizeFilePath(path.relative(exportDir, file))),
          ...executableIcon.files.map(file => normalizeFilePath(path.relative(exportDir, file))),
          ...codeGeneratorResult.artifacts
            .filter(artifact => artifact.kind === 'descriptor' || artifact.kind === 'runtime')
            .map(artifact => normalizeFilePath(artifact.relativePath))
        ],
        requireAdministrator: await this.resolveProjectRequireAdministrator(request.project.id || 'window-preview')
      });
      await this.permissions.audit({ operation: 'write', action: 'native.export', ok: true, target: exportDir });
      return {
        ...preview,
        files: [
          ...generatedFiles.map(file => path.join(exportDir, file.relativePath)),
          ...codeGeneratorResult.artifacts.map(artifact => path.join(exportDir, artifact.relativePath)),
          ...visualStudioProject.files
        ],
        exportDir,
        visualStudioProject,
        diagnostics: [...preview.diagnostics, ...codeGeneratorResult.diagnostics, ...moduleDiagnostics],
        logs: [...(preview.logs || []), ...codeGeneratorResult.logs]
      };
    } catch (error) {
      await this.auditFailure('write', 'native.export', request.project?.id, error);
      throw error;
    }
  }

  async buildRun(request: AiBridgeBuildRunRequest) {
    // captureAdmission 必须保持在第一个 await 之前：跨入口停止代次竞态检测依赖这个同步前缀。
    const projectId = sanitizeFilename((request.project?.id || request.projectId || 'window-preview').trim());
    const buildAdmission = this.projectBuildCoordinator.captureAdmission(projectId);
    request.project = await this.resolveNativeDesignerProject(request, 'lingbuilder.build.run');
    await this.requireExecuteWithAudit('build.run', request.project?.id, request.approved);
    if (this.runAdmissionClosed || this.shuttingDown) {
      return await this.createCancelledBuildResult(
        projectId,
        this.shuttingDown ? 'AI Bridge 正在关闭。' : 'AI Bridge 正在停止受控运行任务。'
      );
    }
    const buildGateSources = await this.resolveLingCppProjectSources(request.project.id || projectId, request.lingCppSources);
    await this.assertControlReferencesInDesigner({
      projectId: request.project.id || projectId,
      designerProject: request.project,
      sources: buildGateSources,
      actionLabel: 'lingbuilder.build.run'
    });
    await this.assertModuleCommandArgumentTypes({
      projectId: request.project.id || projectId,
      sources: buildGateSources,
      actionLabel: 'lingbuilder.build.run'
    });
    await this.assertProCommandsAuthorized({
      projectId: request.project.id || projectId,
      sources: buildGateSources,
      actionLabel: 'lingbuilder.build.run'
    });
    await this.assertInlineCppAdmission({
      projectId: request.project.id || projectId,
      sources: buildGateSources,
      actionLabel: 'lingbuilder.build.run'
    });

    let buildLease: ProjectBuildLease | undefined;
    let preBuildLogs: string[] = [];
    try {
      const buildSession = await this.projectBuildSessionService.begin(projectId, buildAdmission);
      buildLease = buildSession.lease;
      if (buildSession.previousRun.found) preBuildLogs = [buildSession.previousRun.message];
      const designerMismatchWarning = await this.describeDesignerModelMismatchWarning(request.project);
      if (designerMismatchWarning) preBuildLogs = [...preBuildLogs, designerMismatchWarning];
      // 内嵌 C++ 用量汇总行（2026-09-27 批②）：只在项目确实有 @ 行时输出，不制造噪音。
      const inlineCppSummary = buildInlineCppUsageSummaryLine(buildGateSources);
      if (inlineCppSummary) preBuildLogs = [...preBuildLogs, inlineCppSummary];
      if (buildLease.isCancelled()) {
        return await this.createCancelledBuildResult(projectId, '任务在生成前已被停止。', preBuildLogs);
      }
      return await this.executeBuildRun(request, buildLease, preBuildLogs);
    } catch (error) {
      await this.auditFailure('execute', 'build.run', request.project?.id, error);
      if (
        error instanceof ProjectBuildBusyError
        || error instanceof ProjectBuildCancelledBeforeStartError
        || error instanceof ProjectBuildPreparationError
      ) {
        return {
          ok: false,
          stage: error instanceof ProjectBuildBusyError
            ? 'busy'
            : error instanceof ProjectBuildCancelledBeforeStartError
              ? 'cancelled'
              : error.stage,
          error: error.message,
          logs: [error.message]
        };
      }
      throw error;
    } finally {
      buildLease?.finish();
    }
  }

  async stopRuns(): Promise<ManagedProcessStopAllResult> {
    this.runAdmissionClosed = true;
    this.projectBuildCoordinator.cancelAll('user');
    try {
      await this.projectBuildCoordinator.waitForIdle();
      return await this.managedProcessService.stopAll();
    } finally {
      if (!this.shuttingDown) this.runAdmissionClosed = false;
    }
  }

  /** 停止单个项目的受控运行进程；停止操作不新增任何写入或执行，只回收 Bridge 自己启动的进程，所有权限模式都可用。 */
  async stopRun(projectId?: string) {
    const rawProjectId = String(projectId || '').trim();
    if (!rawProjectId) throw new Error('必须提供要停止运行的项目 ID（project.create 返回的 project.id）。');
    const normalizedProjectId = sanitizeFilename(rawProjectId);
    this.projectBuildCoordinator.cancel(normalizedProjectId, 'user');
    const stopped = await this.managedProcessService.stop(normalizedProjectId);
    await this.permissions.audit({ operation: 'execute', action: 'build.stop', ok: stopped.stopped || !stopped.found, target: normalizedProjectId });
    return stopped;
  }

  async waitForRun(projectId?: string, timeoutSeconds?: number) {
    const rawProjectId = String(projectId || '').trim();
    if (!rawProjectId) throw new Error('必须提供要等待的项目 ID（project.create 返回的 project.id）。');
    const normalizedProjectId = sanitizeFilename(rawProjectId);
    const requestedSeconds = Number(timeoutSeconds);
    const timeoutMs = Number.isFinite(requestedSeconds) && requestedSeconds > 0
      ? Math.min(Math.trunc(requestedSeconds), 600) * 1000
      : 30_000;
    const status = this.managedProcessService.getStatus
      ? this.managedProcessService.getStatus(normalizedProjectId)
      : null;
    if (!status) {
      return {
        projectId: normalizedProjectId,
        found: false,
        message: `项目“${normalizedProjectId}”当前没有受控运行进程。`
      };
    }
    if (!this.managedProcessService.waitForExit) {
      return { projectId: normalizedProjectId, found: true, running: true, status, message: '当前进程管理器不支持等待运行结束。' };
    }
    const exit = await Promise.race([
      this.managedProcessService.waitForExit(normalizedProjectId).then(result => ({ result })),
      new Promise<{ result?: undefined }>(resolve => {
        const timer = setTimeout(() => resolve({}), timeoutMs);
        timer.unref?.();
      })
    ]);
    if (!exit.result) {
      return {
        projectId: normalizedProjectId,
        found: true,
        running: true,
        pid: status.pid,
        message: `等待超时（${Math.round(timeoutMs / 1000)} 秒）：项目“${normalizedProjectId}”的运行进程仍在运行（PID ${status.pid}）。可用 lingbuilder.run.log 查看输出，或 lingbuilder.build.stop 停止。`
      };
    }
    return { projectId: normalizedProjectId, ...exit.result };
  }

  async readRunLog(projectId?: string, tailLines?: number) {
    const rawProjectId = String(projectId || '').trim();
    if (!rawProjectId) throw new Error('必须提供要读取运行日志的项目 ID（project.create 返回的 project.id）。');
    const normalizedProjectId = sanitizeFilename(rawProjectId);
    const status = this.managedProcessService.getStatus
      ? this.managedProcessService.getStatus(normalizedProjectId)
      : null;
    const logFilePath = status?.logFilePath || this.lastRunLogPaths.get(normalizedProjectId);
    if (!logFilePath) {
      return {
        projectId: normalizedProjectId,
        ok: false,
        logFilePath: undefined,
        content: '',
        message: `项目“${normalizedProjectId}”还没有受控运行记录；先用 lingbuilder.build.run（run=true）启动一次。`
      };
    }
    let content = '';
    try {
      content = await fs.readFile(logFilePath, 'utf8');
    } catch (error: any) {
      if (error?.code === 'ENOENT') {
        return {
          projectId: normalizedProjectId,
          ok: true,
          logFilePath,
          content: '',
          running: Boolean(status),
          message: '运行日志文件尚未生成（GUI 程序通常没有控制台输出）。'
        };
      }
      throw error;
    }
    const requestedTail = Number(tailLines);
    const tail = Number.isFinite(requestedTail) && requestedTail > 0 ? Math.min(Math.trunc(requestedTail), 1000) : 200;
    const lines = content.split(/\r?\n/);
    const truncated = lines.length > tail;
    const visibleLines = truncated ? lines.slice(-tail) : lines;
    return {
      projectId: normalizedProjectId,
      ok: true,
      logFilePath,
      running: Boolean(status),
      totalLines: lines.length,
      truncated,
      content: visibleLines.join('\n')
    };
  }

  private async resolveLingCppProjectSources(
    projectId: string,
    explicitSources?: LingCppProjectSourceFile[]
  ): Promise<LingCppProjectSourceFile[]> {
    const solution = await this.solutionService.getSolution();
    let projectRef: LingBuilderSolutionProject;
    try {
      projectRef = this.solutionService.getProject(solution, projectId);
    } catch (error) {
      if (explicitSources?.length) throw error;
      return [];
    }
    // sourceRoot 为空串或 '.' 都表示源码就在项目根（与 resolveAssetProject 的 `|| '.'` 口径统一）：
    // 前缀校验与相对路径计算按无前缀处理，不能退化成「要求路径以 / 开头」或「必须带 ./」。
    const sourceRoot = normalizeFilePath(projectRef.sourceRoot || '.').replace(/\/+$/u, '').replace(/^\.$/u, '');
    const nestedWorkspacePlan = await detectNestedWorkspaceArtifacts(path.resolve(this.workspaceRoot, sourceRoot));
    if (Array.isArray(explicitSources) && explicitSources.length > 0) {
      let totalSize = 0;
      const unique = new Map<string, LingCppProjectSourceFile>();
      for (const source of explicitSources) {
        if (!source || typeof source.filePath !== 'string' || typeof source.sourceCode !== 'string') throw new Error('项目源码集合包含无效条目。');
        const filePath = normalizeFilePath(source.filePath).replace(/^\.\//u, '');
        if (!filePath.toLocaleLowerCase().endsWith('.lcpp') || filePath.split('/').includes('..') || path.isAbsolute(filePath)) throw new Error(`项目源码路径不安全：${source.filePath}`);
        if (sourceRoot && !filePath.startsWith(`${sourceRoot}/`)) {
          throw new Error(
            `项目源码路径不属于当前项目源码目录：${source.filePath}（本项目 sourceRoot = ${sourceRoot}）。`
            + `若源码就在项目根目录，请把解决方案里该项目的 sourceRoot 设为 '.'；否则把 .lcpp 源码移入 ${sourceRoot}/ 子目录后再提交。`
          );
        }
        const sourceRelativePath = sourceRoot ? filePath.slice(sourceRoot.length + 1) : filePath;
        if (isProjectBuildArtifactRelativePath(sourceRelativePath)) continue;
        if (isNestedWorkspaceArtifactRelativePath(sourceRelativePath, nestedWorkspacePlan)) continue;
        totalSize += Buffer.byteLength(source.sourceCode, 'utf8');
        if (totalSize > 8 * 1024 * 1024) throw new Error('项目 LCPP 源码集合超过 8 MB 限制。');
        unique.set(filePath.toLocaleLowerCase(), { filePath, sourceCode: source.sourceCode });
      }
      return [...unique.values()];
    }
    const files = await this.solutionService.readProjectFiles(projectRef);
    return Object.entries(files)
      .filter(([filePath]) => filePath.toLocaleLowerCase().endsWith('.lcpp')
        && (!sourceRoot || normalizeFilePath(filePath).startsWith(`${sourceRoot}/`))
        && !isProjectBuildArtifactRelativePath(normalizeFilePath(filePath).slice(sourceRoot ? sourceRoot.length + 1 : 0)))
      .map(([filePath, sourceCode]) => ({ filePath: normalizeFilePath(filePath), sourceCode: String(sourceCode || '') }));
  }

  async shutdown(): Promise<ManagedProcessStopAllResult> {
    this.shuttingDown = true;
    this.runAdmissionClosed = true;
    this.projectBuildCoordinator.shutdown();
    await this.projectBuildCoordinator.waitForIdle();
    return await this.managedProcessService.stopAll();
  }

  private async executeBuildRun(
    request: AiBridgeBuildRunRequest,
    buildLease: ProjectBuildLease,
    preBuildLogs: string[]
  ) {
    const sourceProjectId = request.project.id || 'lingbuilder-ui-project';
    const [enabledModules, lingCppSources] = await Promise.all([
      this.moduleService.getEnabledProjectModules(sourceProjectId),
      this.resolveLingCppProjectSources(sourceProjectId, request.lingCppSources)
    ]);
    await this.enforceModuleAccess('lingbuilder.build.run', enabledModules.map(module => module.manifest.id));
    await this.requireSdkDependencies(enabledModules.map(module => module.manifest.id));
    // 项目级 DLL 命令声明 + C++ 源码库：扫描全部源码解析声明（虚拟模块由生成器内部合成，这里准备物化数据）。
    const parsedBuildPrograms = lingCppSources.map(source => ({ source, program: parseLingCpp(source.sourceCode).program }));
    const projectDllLibraries = parsedBuildPrograms.flatMap(item => item.program.dllLibraries || []);
    const projectCppSourceLibraries = parsedBuildPrograms.flatMap(item => item.program.cppLibraries || []);
    // 输出形态来自解决方案项目记录（windows-console / buildProperties.outputType）；
    // 必须在生成前解析：DLL 模式生成 DllMain + “公开”子程序导出包装，控制台模式生成 wmain + “启动()”入口。
    const outputKind = await this.resolveProjectOutputKind(buildLease.projectId);
    // 与 IDE F5 同口径：requireAdministrator 提前解析，供 VS 工程导出与直编链接参数共用。
    const requireAdministrator = await this.resolveProjectRequireAdministrator(buildLease.projectId);
    const outputType: 'exe' | 'dll' = outputKind === 'dynamic-library' ? 'dll' : 'exe';
    const generatedProject = generateLingCppNativeWin32Project(request.project, {
      activeWindowId: request.activeWindowId,
      lingCppSourceCode: request.lingCppSourceCode || '',
      lingCppSourceFilePath: request.lingCppSourceFilePath,
      lingCppSources,
      enabledModules,
      outputKind,
      requireAdministrator: await this.resolveProjectRequireAdministrator(buildLease.projectId),
      proCommandAuthorization: readProAccessStateFile()
    });
    if (generatedProject.blockingDiagnostics.length > 0) {
      throw new Error(`LCPP 项目源码存在阻止构建的错误：\n${generatedProject.blockingDiagnostics.join('\n')}`);
    }
    const managedProjectId = buildLease.projectId;
    const projectId = sanitizeFilename(managedProjectId);
    // 与 IDE F5 相同的目录解析规则：项目模板覆盖工作区默认，再回退内置缺省。
    const buildConfiguration = await this.buildConfigurationService.read();
    let pathTemplateOverrides: { projectName?: string; buildDirectory?: string; generatedSourceDirectory?: string } = {};
    let executableNameParts = { baseName: 'LingBuilderPreview', fileName: 'LingBuilderPreview.exe' };
    try {
      const solution = await this.solutionService.getSolution();
      const projectRecord = solution.projects.find(item => item.id === managedProjectId);
      if (projectRecord) {
        pathTemplateOverrides = {
          projectName: projectRecord.name,
          buildDirectory: projectRecord.buildProperties?.buildDirectory?.trim() || buildConfiguration.buildDirectory,
          generatedSourceDirectory: projectRecord.buildProperties?.generatedSourceDirectory?.trim() || buildConfiguration.generatedSourceDirectory
        };
        try {
          executableNameParts = resolveExecutableNameParts(projectRecord.buildProperties?.executableName, outputType);
        } catch (nameError) {
          preBuildLogs.push(nameError instanceof Error ? nameError.message : '项目可执行文件名无效，已回退默认命名。');
        }
      }
    } catch {
      // 解决方案尚未建立时按工作区默认目录构建。
    }
    const resolvedBuildPaths = resolveProjectBuildDirectories({
      workspaceRoot: this.workspaceRoot,
      projectDirName: projectId,
      projectName: pathTemplateOverrides.projectName,
      platform: buildConfiguration.architecture,
      configuration: buildConfiguration.mode,
      templates: {
        buildDirectory: pathTemplateOverrides.buildDirectory,
        generatedSourceDirectory: pathTemplateOverrides.generatedSourceDirectory
      }
    });
    const [buildDir, exportDir] = await Promise.all([
      this.pathPolicy.resolveDirectoryForWrite(resolvedBuildPaths.relativeBuildDir),
      this.pathPolicy.resolveDirectoryForWrite(resolvedBuildPaths.relativeExportDir)
    ]);
    const sourceDir = path.join(buildDir, 'src');
    const binDir = path.join(buildDir, 'bin');
    const objDir = path.join(buildDir, 'obj');
    // These directories contain only reproducible build products. Recreate
    // them so disabled modules cannot leave stale DLLs, libs or sources in a
    // later build (for example after switching away from new_emoji).
    // objDir 例外：保留作为编译缓存目录（按源码内容+编译参数指纹复用 obj），
    // 陈旧 obj 由编译阶段按本次编译清单清理，禁用模块不会留下参与链接的产物。
    await Promise.all([
      fs.rm(binDir, { recursive: true, force: true }),
      fs.rm(path.join(buildDir, 'modules'), { recursive: true, force: true }),
      fs.rm(path.join(sourceDir, 'modules'), { recursive: true, force: true }),
      fs.rm(path.join(exportDir, 'modules'), { recursive: true, force: true })
    ]);
    await Promise.all([
      fs.mkdir(sourceDir, { recursive: true }),
      fs.mkdir(binDir, { recursive: true }),
      fs.mkdir(objDir, { recursive: true }),
      fs.mkdir(exportDir, { recursive: true })
    ]);

    const activeWindow = request.project.windows.find(window => window.id === request.activeWindowId) || request.project.windows[0];
    if (activeWindow && request.lingCppSourceCode?.trim()) {
      const fileName = `${activeWindow.className || activeWindow.fileName.replace(/\.xml$/i, '')}.lcpp`;
      await fs.writeFile(path.join(sourceDir, fileName), request.lingCppSourceCode, 'utf8');
    }

    await Promise.all(generatedProject.files.map(async file => {
      const sourcePath = path.join(sourceDir, file.relativePath);
      const exportPath = path.join(exportDir, file.relativePath);
      await Promise.all([
        fs.mkdir(path.dirname(sourcePath), { recursive: true }),
        fs.mkdir(path.dirname(exportPath), { recursive: true })
      ]);
      await Promise.all([
        fs.writeFile(sourcePath, file.content, 'utf8'),
        fs.writeFile(exportPath, file.content, 'utf8')
      ]);
    }));

    const projectRef = await this.resolveAssetProject(request.project);
    const compiler = await this.compilerDetector();
    let codeGeneratorResult: ProjectCodeGeneratorResult;
    try {
      await fs.rm(path.join(binDir, 'LingBuilderPreview.exe'), { force: true });
      if (executableNameParts.fileName !== 'LingBuilderPreview.exe') {
        await fs.rm(path.join(binDir, executableNameParts.fileName), { force: true });
      }
      codeGeneratorResult = await runProjectCodeGenerators({
        service: this.buildPipelineService,
        workspaceRoot: this.workspaceRoot,
        projectRoot: path.resolve(this.workspaceRoot, projectRef.sourceRoot || '.'),
        outputRoot: sourceDir,
        exportRoot: exportDir,
        projectId: managedProjectId,
        modules: enabledModules,
        target: createWindowsMsvcBuildTarget(compiler?.arch === 'x64' ? 'x64' : 'win32'),
        signal: buildLease.signal,
        cache: this.incrementalBuildService,
        cacheKey: `${managedProjectId}:code-generators:${compiler?.arch === 'x64' ? 'x64' : 'win32'}`
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const result = {
        ok: false,
        stage: 'code-generators',
        error: reason,
        ideVersion: resolveIdeVersion(),
        buildDir,
        sourceDir,
        binDir,
        objDir,
        exportDir,
          logs: [...preBuildLogs, `代码生成阶段失败：${reason}`]
      };
      await this.permissions.audit({ operation: 'execute', action: 'build.run', ok: false, target: buildDir, details: result.stage });
      return result;
    }
    const generatedCodegenFiles = codeGeneratorResult.textFiles;
    // 生成器指纹 + IDE 版本随 build.run 返回：外部 AI 据此对账「打包版 CLI vs 开发树」两套生成器
    // （native.preview 此前已带 fingerprint，build.run 一直缺失，实踩：旧生成器静默参与构建）。
    const buildMetadata = {
      ideVersion: resolveIdeVersion(),
      codeGenerators: {
        fingerprint: codeGeneratorResult.fingerprint,
        incrementalHit: codeGeneratorResult.incrementalHit
      }
    };
    const copiedAssets = await this.designerAssetService.copyProjectAssets(projectRef, [buildDir, binDir, exportDir]);
    const executableIcon = await this.windowsExecutableIconService.materialize(projectRef, generatedProject.selectedWindow, [buildDir, exportDir, sourceDir], { embeddedResourceSpecs: getEmbeddedResourceSpecsForBuild(request.project) });
    const copiedBuildContent = [...copiedAssets, ...executableIcon.files];
    const buildContentFiles = copiedBuildContent
      .filter(file => file.startsWith(`${path.resolve(buildDir)}${path.sep}`))
      .map(file => normalizeFilePath(path.relative(buildDir, file)));
    const exportContentFiles = copiedBuildContent
      .filter(file => file.startsWith(`${path.resolve(exportDir)}${path.sep}`))
      .map(file => normalizeFilePath(path.relative(exportDir, file)));

    const preferredTargetId = compiler?.arch === 'x64' ? 'windows-msvc-x64' : 'windows-msvc-win32';
    const moduleNativePlan = await materializeModuleNativeDependencies(enabledModules, {
      buildDir,
      sourceDir,
      binDir,
      exportDir,
      preferredTargetId
    });
    // 项目级 DLL 命令声明物化：声明头 + 按实际导出表生成导入库 + DLL 拷到 exe 目录。
    const projectDllBuildNotes: string[] = [];
    if (projectDllLibraries.length > 0) {
      const projectDllSourceRoot = path.resolve(this.workspaceRoot, projectRef.sourceRoot || 'src');
      const { blocking: projectDllBlocking, libFiles: projectDllLibFiles, notes: projectDllNotes } = await materializeProjectDllDeclarationModules({
        dllLibraries: projectDllLibraries,
        sourceRootAbsolute: projectDllSourceRoot,
        buildDir,
        sourceDir,
        binDir,
        exportDir,
        machine: preferredTargetId === 'windows-msvc-x64' ? 'X64' : 'X86',
        logs: []
      });
      moduleNativePlan.blockingDiagnostics.push(...projectDllBlocking);
      moduleNativePlan.libFiles.push(...projectDllLibFiles);
      projectDllBuildNotes.push(...projectDllNotes);
    }
    // 项目级 C++ 源码库物化：用户源码并入 modules/lingbuilder.project.cppsrc/sources/，声明头写 include/，源码进多 TU 编译。
    const projectCppSourceBuildNotes: string[] = [];
    const projectCppSourceExportModule = createProjectCppSourceDeclarationModule(projectCppSourceLibraries, managedProjectId);
    if (projectCppSourceLibraries.length > 0) {
      const projectCppSourceRoot = path.resolve(this.workspaceRoot, projectRef.sourceRoot || 'src');
      const { blocking: cppSourceBlocking, sourceFiles: cppSourceFiles, notes: cppSourceNotes } = await materializeProjectCppSourceLibraries({
        cppLibraries: projectCppSourceLibraries,
        sourceRootAbsolute: projectCppSourceRoot,
        buildDir,
        sourceDir,
        binDir,
        exportDir,
        logs: []
      });
      moduleNativePlan.blockingDiagnostics.push(...cppSourceBlocking);
      moduleNativePlan.sourceFiles.push(...cppSourceFiles);
      projectCppSourceBuildNotes.push(...cppSourceNotes);
    }
    if (moduleNativePlan.blockingDiagnostics.length > 0) {
      const result = {
        ok: false,
        stage: 'native-dependencies',
        error: moduleNativePlan.blockingDiagnostics.join('\n'),
        buildDir,
        sourceDir,
        binDir,
        objDir,
        exportDir,
          logs: [...preBuildLogs, ...generatedProject.diagnostics, ...moduleNativePlan.diagnostics, '原生依赖未准备完整，已阻止编译和运行。']
      };
      await this.permissions.audit({ operation: 'execute', action: 'build.run', ok: false, target: buildDir, details: result.stage });
      return result;
    }
    const generatedNativeSources = codeGeneratorResult.outputFiles.filter((file): file is string => typeof file === 'string' && /\.(?:c|cc|cpp|cxx)$/iu.test(file));
    moduleNativePlan.sourceFiles.push(...generatedNativeSources);
    moduleNativePlan.includeDirs.push(...new Set(generatedNativeSources.map(file => path.dirname(file))));
    moduleNativePlan.sourceFiles = [...new Set(moduleNativePlan.sourceFiles)];
    moduleNativePlan.includeDirs = [...new Set(moduleNativePlan.includeDirs)];
    // descriptor / runtime 产物（如 protobuf descriptor.pb）是 exe 运行期输入，
    // F5 直接编译路径不经过 msbuild 的 contentFiles 复制，这里显式落进 exe 目录。
    for (const artifact of codeGeneratorResult.artifacts.filter(item => item.kind === 'descriptor' || item.kind === 'runtime')) {
      const target = path.join(binDir, artifact.relativePath);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(artifact.absolutePath, target);
    }
    // VS 导出并入 C++ 源码库虚拟模块：targets.sources 映射为 modules/<id>/sources/<file> 的 ClCompile 条目，
    // 导出的 vcxproj 才能独立编译用户源码（与直编 plan.sourceFiles 同一份文件）。
    const exportEnabledModules = projectCppSourceLibraries.length > 0 && projectCppSourceExportModule
      ? [...enabledModules, projectCppSourceExportModule]
      : enabledModules;
    const buildVisualStudioProject = await exportVisualStudioProject({
      projectDir: buildDir,
      projectId,
      generatedFiles: [...generatedProject.files, ...generatedCodegenFiles].map(file => ({
        ...file,
        relativePath: normalizeFilePath(path.join('src', file.relativePath))
      })),
      enabledModules: exportEnabledModules,
      contentFiles: [...buildContentFiles, ...codeGeneratorResult.artifacts.filter(artifact => artifact.kind === 'descriptor' || artifact.kind === 'runtime').map(artifact => normalizeFilePath(path.join('src', artifact.relativePath)))],
      requiredCppStandard: moduleNativePlan.requiredCppStandard,
      requiresDynamicCrt: moduleNativePlan.requiresDynamicCrt,
      projectKind: outputKind,
      definitionFile: generatedProject.files.some(file => file.relativePath === 'exports.def') ? path.join('src', 'exports.def') : undefined,
      fbroRuntimeFromBuildBin: true,
      executableBaseName: executableNameParts.baseName,
      requireAdministrator
    });
    const exportVisualStudioProjectResult = await exportVisualStudioProject({
      projectDir: exportDir,
      projectId,
      generatedFiles: [...generatedProject.files, ...generatedCodegenFiles],
      enabledModules: exportEnabledModules,
      contentFiles: [...exportContentFiles, ...codeGeneratorResult.artifacts.filter(artifact => artifact.kind === 'descriptor' || artifact.kind === 'runtime').map(artifact => normalizeFilePath(artifact.relativePath))],
      requiredCppStandard: moduleNativePlan.requiredCppStandard,
      requiresDynamicCrt: moduleNativePlan.requiresDynamicCrt,
      projectKind: outputKind,
      definitionFile: generatedProject.files.some(file => file.relativePath === 'exports.def') ? 'exports.def' : undefined,
      executableBaseName: executableNameParts.baseName,
      requireAdministrator
    });
    if (buildLease.isCancelled()) {
      return await this.createCancelledBuildResult(
        managedProjectId,
        '已完成源码导出，但任务在编译前被停止。',
        preBuildLogs,
        buildDir
      );
    }
    let solutionEntryPathForLogs: string | undefined;
    try {
      solutionEntryPathForLogs = await findSolutionEntryPath(this.workspaceRoot, (await this.solutionService.getSolution()).name || '');
    } catch {
      // 解决方案尚未建立时省略该行，不阻断构建。
    }
    const baseLogs = [
      ...preBuildLogs,
      ...(solutionEntryPathForLogs ? [`解决方案：${solutionEntryPathForLogs}`] : []),
      `AI Bridge 已生成 Win32 C++ 工程：${buildDir}`,
      `可复制 Visual Studio 工程（含 .sln）：${exportDir}`,
      ...generatedProject.diagnostics,
      ...codeGeneratorResult.logs,
      ...projectDllBuildNotes,
      ...projectCppSourceBuildNotes,
      ...moduleNativePlan.diagnostics
    ];

    if (!compiler) {
      const result = {
        ok: false,
        stage: 'compiler',
        buildDir,
        sourceDir,
        binDir,
        objDir,
        exportDir,
        files: [...generatedProject.files, ...generatedCodegenFiles].map(file => path.join(sourceDir, file.relativePath)),
        visualStudioProject: buildVisualStudioProject,
        exportVisualStudioProject: exportVisualStudioProjectResult,
        logs: [
          ...baseLogs,
          '未检测到可用 C++ 编译器。请安装 Visual Studio Build Tools、MinGW g++ 或 LLVM clang++ 后重试。',
          ...this.compilerDetectionDiagnosticLines()
        ]
      };
      await this.permissions.audit({ operation: 'execute', action: 'build.run', ok: false, target: buildDir, details: result.stage });
      return result;
    }

    const sourcePath = path.join(sourceDir, 'main.cpp');
    const exePath = path.join(binDir, executableNameParts.fileName);
    const executableResourcePath = generatedProject.files.some(file => file.relativePath === WINDOWS_EXECUTABLE_RESOURCE_FILE)
      ? path.join(sourceDir, WINDOWS_EXECUTABLE_RESOURCE_FILE)
      : undefined;
    // new_emoji 运行时 DLL 内嵌：把按目标架构解析出的 DLL 以 RCDATA 资源追加进图标 rc，
    // 配合 main.cpp 中的延迟加载钩子（首次 EU_* 调用时解压到 EXE 目录后 LoadLibrary），
    // 生成单文件即可运行的 EXE。资源缺失时钩子自动回退为同目录加载。
    const newEmojiRuntimeDllBase = moduleNativePlan.runtimeFiles.find(file => path.basename(file).toLowerCase() === 'new_emoji.dll');
    // 内嵌源必须与编译器实际位数一致：CLI 默认编译器是 x64 而 buildDir 目录名可能仍是
    // Win32（目录名只反映构建配置），按目录名猜架构会把 32 位 DLL 内嵌进 64 位 EXE。
    // 因此以 preferredTargetId（已按 compiler.arch 选择）为准，优先取模块安装目录中
    // 对应架构子目录的 DLL；缺失时回退 runtimeFiles 已按同一 target 复制进 bin 的副本。
    let newEmojiRuntimeDll = newEmojiRuntimeDllBase;
    const newEmojiModule = enabledModules.find(module => module.manifest.id === 'lingbuilder.new_emoji.ui');
    const newEmojiTargetArch = preferredTargetId === 'windows-msvc-x64' ? 'x64' : 'Win32';
    if (newEmojiRuntimeDllBase && newEmojiModule?.installPath) {
      const architectureCandidate = path.join(newEmojiModule.installPath, 'bin', newEmojiTargetArch, 'new_emoji.dll');
      try {
        await fs.access(architectureCandidate);
        newEmojiRuntimeDll = architectureCandidate;
      } catch {
        // 安装目录缺少对应架构 DLL 时保持原路径，由后续资源/链接步骤给出诊断。
      }
    }
    if (executableResourcePath && newEmojiRuntimeDll && compiler.kind === 'msvc') {
      try {
        // 把 DLL 复制进链接工作目录（rc 引用校验与 rc.exe 均以该目录解析相对路径），
        // rc 行用相对链接目录的路径引用，保证可复制工程在同类环境下同样可编译。
        const embeddedDllDir = path.join(sourceDir, 'modules', 'lingbuilder.new_emoji.ui', 'bin', newEmojiTargetArch);
        await fs.mkdir(embeddedDllDir, { recursive: true });
        const embeddedDllPath = path.join(embeddedDllDir, 'new_emoji.dll');
        let embeddedFresh = false;
        try {
          const [existing, sourceStat] = await Promise.all([fs.stat(embeddedDllPath), fs.stat(newEmojiRuntimeDll)]);
          // 只比字节数会把「内容变了但大小不变」的引擎更新当成已是最新：new_emoji 的 x64 DLL
          // 新旧都可能是同一个字节数（DPI 修复轮实测同为 2817024），构建产物会继续内嵌旧 DLL，
          // 用户重编也看不到修复。大小相同时再比内容哈希，换引擎就一定刷新内嵌副本。
          embeddedFresh = existing.size === sourceStat.size
            && crypto.createHash('sha256').update(await fs.readFile(embeddedDllPath)).digest('hex')
              === crypto.createHash('sha256').update(await fs.readFile(newEmojiRuntimeDll)).digest('hex');
        } catch {
          embeddedFresh = false;
        }
        if (!embeddedFresh) await fs.copyFile(newEmojiRuntimeDll, embeddedDllPath);
        const rcOriginal = await fs.readFile(executableResourcePath, 'utf8');
        // 幂等且自愈：先剥离历史（含带引号坏行）再追加规范行，避免旧产物残留导致重复或失效条目。
        const rcLines = rcOriginal
          .split(/\r?\n/)
          .filter(line => !(line.includes('NEW_EMOJI_DLL') && line.includes('RCDATA')));
        // rc 字符串里反斜杠是转义符，须双写；否则 `\new_emoji.dll` 中的 \n 被解析为换行导致文件找不到。
        // 资源名必须用不带引号的裸标识符：实测 rc.exe（VS18 工具链）会把裸未定义标识符编译为
        // 字符串资源名，与 FindResourceW(L"NEW_EMOJI_DLL") 对齐；若写成 "NEW_EMOJI_DLL"，引号
        // 会被原样保留在资源名里（15 字符），运行期反而查不到资源。
        const rcRelative = path.relative(sourceDir, embeddedDllPath).replace(/\\/g, '\\\\').replace(/\//g, '\\');
        const rcLine = 'NEW_EMOJI_DLL RCDATA "' + rcRelative + '"';
        await fs.writeFile(executableResourcePath, rcLines.join('\n').trimEnd() + '\n' + rcLine + '\n', 'utf8');
        baseLogs.push(`已内嵌 new_emoji 运行时 DLL（延迟解压）：${path.relative(sourceDir, embeddedDllPath)}`);
      } catch (error: any) {
        baseLogs.push(`new_emoji 运行时 DLL 内嵌失败（回退为同目录加载）：${error?.message || error}`);
      }
    }
    const compileResult = await this.compilerRunner(compiler, sourcePath, exePath, objDir, buildDir, moduleNativePlan, executableResourcePath, buildLease.signal, outputType, requireAdministrator, buildConfiguration.mode);
    // 结构化编译诊断：解析 MSVC error/warning 并经 manifest sourceMap 回映 .lcpp 源行，
    // 外部 AI 不再从生成文件行号反查（实踩：main.cpp(36795) 反推 .lcpp 花费最多时间）。
    const compilerDiagnostics = await this.collectBuildCompilerDiagnostics(compileResult, sourceDir);
    const compilerDiagnosticLogs = compilerDiagnostics.length > 0
      ? [`结构化编译诊断：${compilerDiagnostics.filter(item => item.severity === 'error').length} 个错误 / ${compilerDiagnostics.filter(item => item.severity === 'warning').length} 个警告（line 已回映 .lcpp 源行，详见 compilerDiagnostics 字段）。`]
      : [];
    const logs = [
      ...baseLogs,
      `生成器指纹：${codeGeneratorResult.fingerprint} · IDE ${resolveIdeVersion()}${codeGeneratorResult.incrementalHit ? '（增量命中）' : ''}`,
      ...compilerDiagnosticLogs,
      `${describeBuildOutputDirectory(outputKind)}：${binDir}`,
      `编译器：${compiler.kind} (${compiler.command})`,
      executableNameParts.fileName !== 'LingBuilderPreview.exe' ? `项目自定义输出文件名：${executableNameParts.fileName}` : '',
      moduleNativePlan.runtimeFiles.length ? `已复制模块运行时文件：${moduleNativePlan.runtimeFiles.map(file => path.basename(file)).join(', ')}` : '',
      ...compileResult.logs
    ].filter(Boolean);

    if (!compileResult.ok) {
      // 编译失败即失效编译器缓存：VS 升级/卸载后不拿着失效的 vcvars 路径反复失败，
      // 下一次构建强制重走完整探测（成功后会重新入缓存）。
      if (compiler.kind === 'msvc') invalidateCachedCompiler();
      const result = {
        ok: false,
        stage: 'compile',
        ...buildMetadata,
        compilerDiagnostics,
        buildDir,
        sourceDir,
        binDir,
        objDir,
        exePath,
        compiler,
        exportDir,
        visualStudioProject: buildVisualStudioProject,
        exportVisualStudioProject: exportVisualStudioProjectResult,
          logs
      };
      await this.permissions.audit({ operation: 'execute', action: 'build.run', ok: false, target: buildDir, details: result.stage });
      return result;
    }

    if (outputType === 'exe') {
      // 安装包导出消费最近一次成功构建的清单（<构建目录>/installer/）；
      // 写失败只影响「导出安装包」可用性，绝不阻断构建结果。
      await writeInstallerBuildManifest(buildDir, {
        schemaVersion: 1,
        projectId: managedProjectId,
        projectName: pathTemplateOverrides.projectName || managedProjectId,
        outputFileName: executableNameParts.fileName,
        buildDir,
        binDir,
        architecture: buildConfiguration.architecture === 'x64' ? 'x64' : 'x86',
        buildMode: buildConfiguration.mode,
        requireAdministrator,
        requiresDynamicCrt: moduleNativePlan.requiresDynamicCrt,
        outputType: 'exe',
        builtAt: new Date().toISOString(),
        iconPath: resolveBuiltIconPath(buildDir, executableIcon.files)
      }, logs);
    }

    if (buildLease.isCancelled()) {
      return await this.createCancelledBuildResult(
        managedProjectId,
        '编译已结束，但启动请求已被停止；不会启动生成的 exe。',
        logs,
        buildDir
      );
    }

    if (outputType === 'dll') {
      // 动态库没有运行入口：链接完成即产物。产物路径不再依赖 run 播报，
      // run 请求也不再尝试把 .dll 当进程启动。
      if (request.run !== false) logs.push('动态库输出模式：编译完成后不启动运行进程。');
      logs.push(`DLL 产物：${exePath}`, `导入库：${exePath.replace(/\.dll$/iu, '.lib')}`);
    } else {
      logs.push(`程序产物：${exePath}`);
    }
    if (request.run !== false && outputType !== 'dll') {
      try {
        const logFile = path.join(buildDir, 'run.log');
        this.lastRunLogPaths.set(managedProjectId, logFile);
        const started = await this.managedProcessService.start(managedProjectId, exePath, {
          cwd: binDir,
          env: {
            ...process.env,
            ...(this.fbroVipKey ? { LINGBUILDER_FBRO_VIP_KEY: this.fbroVipKey } : {})
          },
          detached: false,
          // 控制台程序的输出经 run.log 返回；隐藏宿主控制台，避免弹出空黑窗。
          windowsHide: outputKind === 'console-application',
          logFilePath: logFile
        });
        if (buildLease.isCancelled()) {
          const stopped = await this.managedProcessService.stop(managedProjectId);
          return await this.createCancelledBuildResult(
            managedProjectId,
            '运行进程在登记期间收到停止请求，已回收且不会遗留后台进程。',
            [...logs, stopped.message],
            buildDir
          );
        }
        logs.push(started.message, `运行文件：${exePath}`);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        const failedLogs = [...logs, `运行启动失败：${reason || '无法启动生成的 exe'}`];
        await this.permissions.audit({
          operation: 'execute',
          action: 'build.run',
          ok: false,
          target: buildDir,
          details: { stage: 'run-start', reason }
        });
        return {
          ok: false,
          stage: 'run-start',
          ...buildMetadata,
          compilerDiagnostics,
          buildDir,
          sourceDir,
          binDir,
          objDir,
          exePath,
          compiler,
          exportDir,
          visualStudioProject: buildVisualStudioProject,
          exportVisualStudioProject: exportVisualStudioProjectResult,
              logs: failedLogs
        };
      }
    }

    await this.permissions.audit({
      operation: 'execute',
      action: 'build.run',
      ok: true,
      target: buildDir,
      details: { run: request.run !== false }
    });
    return {
      ok: true,
      stage: request.run === false ? 'build' : 'run',
      ...buildMetadata,
      compilerDiagnostics,
      buildDir,
      sourceDir,
      binDir,
      objDir,
      exePath,
      compiler,
      exportDir,
      visualStudioProject: buildVisualStudioProject,
      exportVisualStudioProject: exportVisualStudioProjectResult,
      logs
    };
  }

  /**
   * 导出安装包（NSIS）：把项目构建产物打包为单个安装程序 exe。
   * 权限与 build.run 同口径（execute 语义）；内部先执行一次「只构建不运行」，
   * 保证安装包永远反映当前源码而不是陈旧的 bin 目录；DLL 项目中文拒绝。
   */
  async installerExport(request: AiBridgeInstallerExportRequest): Promise<{
    ok: boolean;
    error?: string;
    stage?: string;
    projectId?: string;
    installerPath?: string;
    installerFileName?: string;
    /** bin 目录中的主程序文件名（安装后的主程序名）。 */
    outputFileName?: string;
    fileCount?: number;
    installerSizeBytes?: number;
    version?: string;
    architecture?: string;
    requiresVcRedist?: boolean;
    builtAt?: string;
    logs: string[];
  }> {
    const projectId = (request.projectId || '').trim();
    if (!projectId) {
      return { ok: false, error: '缺少 projectId。请传解决方案中已注册的项目 ID（lingbuilder.workspace.list 首项 projects[] 可查）。', logs: [] };
    }
    await this.requireExecuteWithAudit('installer.export', projectId, request.approved);
    // 动态库没有可安装的主程序，安装包不适用。
    try {
      const solution = await this.solutionService.getSolution();
      const record = solution.projects.find(item => item.id === projectId);
      if (record && (record.type === 'windows-dll' || record.buildProperties?.outputType === 'dll')) {
        return { ok: false, error: `项目「${record.name || projectId}」是动态库（DLL）项目，没有可安装的主程序，不支持导出安装包。`, projectId, logs: [] };
      }
    } catch {
      // 解决方案尚未建立时按 exe 继续走构建（构建阶段会给出明确错误）。
    }
    // buildRun 返回分支较多（含不含 buildDir 的早退分支），安装包链路只消费这几个字段。
    const build = await this.buildRun({ projectId, run: false, approved: request.approved }) as { ok?: boolean; buildDir?: string; stage?: string; logs?: string[] };
    if (build.ok !== true || !build.buildDir) {
      return {
        ok: false,
        stage: 'build',
        projectId,
        error: `构建未成功，无法导出安装包（构建阶段：${build.stage || '未知'}）。请根据日志修复后重试。`,
        logs: tailLogs(build.logs || [], 40)
      };
    }
    const manifest = await readInstallerBuildManifest(build.buildDir);
    if (!manifest) {
      return { ok: false, projectId, error: '构建成功但安装包清单缺失或已损坏；请重试一次（构建会重新生成清单）。', logs: [] };
    }
    const result = await exportInstallerFromManifest({
      manifest,
      version: request.version,
      useProjectIcon: request.useProjectIcon,
      bundleVcRedist: request.bundleVcRedist,
      installMode: request.installMode,
      resolveVcRedist: architecture => resolveVcRedistInstaller(architecture)
    });
    if (!result.ok) {
      return { ok: false, projectId, error: result.error, logs: tailLogs(result.logs, 40) };
    }
    await this.permissions.audit({ operation: 'execute', action: 'installer.export', ok: true, target: result.installerPath, details: { fileCount: result.fileCount } });
    return {
      ok: true,
      projectId,
      installerPath: result.installerPath,
      installerFileName: result.installerFileName,
      outputFileName: manifest.outputFileName,
      fileCount: result.fileCount,
      installerSizeBytes: result.totalBytes,
      version: result.version,
      architecture: manifest.architecture,
      requiresVcRedist: result.requiresVcRedist,
      builtAt: manifest.builtAt,
      logs: tailLogs(result.logs, 40)
    };
  }

  /** 读取生成 manifest 中的 sourceMap（缺失/损坏时返回空表，不阻断构建返回）。 */
  private async readNativeSourceMap(sourceDir: string): Promise<LingCppNativeSourceMapEntry[]> {
    try {
      const manifest = JSON.parse(await fs.readFile(path.join(sourceDir, 'lingbuilder-native-manifest.json'), 'utf8'));
      return Array.isArray(manifest?.sourceMap) ? manifest.sourceMap : [];
    } catch {
      return [];
    }
  }

  /** 解析编译原始输出为结构化诊断（error/warning，note 不进数组），并经 sourceMap 回映 .lcpp 源行。 */
  private async collectBuildCompilerDiagnostics(
    compileResult: AiBridgeCompileResult,
    sourceDir: string
  ): Promise<AiBridgeBuildCompilerDiagnostic[]> {
    const rawOutput = compileResult.rawOutput
      ?? compileResult.logs.filter(line => /^(?:link )?(?:stdout|stderr):\n/u.test(line)).join('\n');
    if (!rawOutput?.trim()) return [];
    const parsed = parseCompilerDiagnostics(rawOutput).filter(item => item.severity !== 'info');
    if (parsed.length === 0) return [];
    const mapped = mapCompilerDiagnostics(parsed, await this.readNativeSourceMap(sourceDir), this.workspaceRoot);
    return mapped.slice(0, 200).map(item => ({
      tool: item.tool,
      severity: item.severity,
      code: item.code,
      filePath: item.filePath,
      line: item.line,
      column: item.column,
      message: item.message
    }));
  }

  /** 设计器上下文统一解析：调用方显式传入的模型优先；否则按 projectId 从解决方案加载磁盘设计器模型；
   *  两者都不可用时返回 none——控件引用改为“未校验”并附说明，不得误报成“找不到控件”。 */
  private async resolveDesignerContext(
    designerProject: LingWindowProject | undefined,
    projectId?: string
  ): Promise<AiBridgeDesignerContextResolution> {
    if (designerProject !== undefined) {
      assertDesignerProjectShape(designerProject, 'designerProject');
      return { source: 'caller', project: designerProject };
    }
    if (!projectId) return { source: 'none', reason: 'missing-project-id' };
    const solution = await this.solutionService.getSolution();
    const projectRef = solution.projects.find(item => item.id === projectId);
    if (!projectRef) return { source: 'none', reason: 'project-not-found', projectId };
    const snapshot = await this.solutionService.readDesignerProjectSnapshot(projectRef);
    // windows-dll 模板项目按设计不携带设计器模型：磁盘无快照时按「无设计器上下文」处理，
    // 不把合成出来的默认窗口模型当真实画布（否则零窗口提案会被误判成「删除窗口」）。
    // outputType=dll 的窗口模板项目（含转成无窗口的存量项目）同口径：DLL 本就不需要窗口。
    if (!snapshot.persisted && (projectRef.type === 'windows-dll' || projectRef.buildProperties?.outputType === 'dll')) {
      return { source: 'none', reason: 'designer-optional', projectId };
    }
    return { source: 'workspace', project: snapshot.project, persisted: snapshot.persisted, designerPath: projectRef.designerPath, projectType: projectRef.type };
  }

  /** 设计器上下文不足以做控件校验时，给外部 AI 的根因说明（warning 级，附修复路径）。 */
  private createDesignerContextDiagnostics(context: AiBridgeDesignerContextResolution): LingCppDiagnostic[] {
    if (context.source === 'caller') return this.createEmptyDesignerModelDiagnostics(context.project);
    if (context.source === 'workspace') {
      if (!context.persisted) {
        return [{
          id: 'lingcpp-designer-model-missing',
          line: 1,
          level: 'warning',
          message: `项目“${context.project.id}”的设计器模型文件缺失或无效（${context.designerPath}）：本轮控件引用按空窗口模型校验，可能产生“找不到控件”诊断。`,
          codeSnippet: '',
          suggestion: '请通过 lingbuilder.edit.apply 携带 updatedDesignerProject 重建设计器模型，或使用 lingbuilder.project.create 重新创建项目。'
        }];
      }
      return this.createEmptyDesignerModelDiagnostics(context.project, context.projectType);
    }
    const message = context.reason === 'project-not-found'
      ? `未提供窗口设计器模型，且项目“${context.projectId}”不在当前解决方案中：控件引用与设计器事件绑定本轮未校验。`
      : context.reason === 'designer-optional'
        ? `项目“${context.projectId}”是 windows-dll 动态库项目：按设计不携带窗口设计器模型，无窗口界面，控件引用本轮未校验。`
        : '未提供窗口设计器模型：控件引用与设计器事件绑定本轮未校验。';
    return [{
      id: 'lingcpp-designer-context-missing',
      line: 1,
      level: 'warning',
      message,
      codeSnippet: '',
      suggestion: '请传 designerProject 提供完整设计器模型；对解决方案中的已注册项目，可只传 projectId 由工作区设计器模型自动补齐。'
    }];
  }

  /** 模型已加载却一个控件都没有：这就是「IDE 画布空白、exe 里没有组件」的根因，必须点名并给修复路径。 */
  private createEmptyDesignerModelDiagnostics(
    project: LingWindowProject,
    projectType?: LingBuilderSolutionProject['type']
  ): LingCppDiagnostic[] {
    if (project.windows.length === 0) return [];
    const totalControls = project.windows.reduce((total, window) => total + window.controls.length, 0);
    if (totalControls > 0) return [];
    // 控制台项目按模板自带一个 0 控件的窗口模型（生成器只取它的 className 建控制台单例，
    // 运行期不创建窗口、不进消息循环）：对这类项目报「画布空白、exe 里没有控件」是纯噪声，
    // 会把真正的零控件根因淹没（实测：src/ocr 等全部 windows-console 工程都吃这条）。
    if (AiBridgeService.isWindowlessProjectType(projectType)) return [];
    return [{
      id: 'lingcpp-designer-controls-empty',
      line: 1,
      level: 'warning',
      message: `项目“${project.id}”的设计器模型里没有任何控件（${project.windows.length} 个窗口的 controls 全为空）：因此 IDE 界面设计器画布是空白的，构建出的 exe 窗口里也不会出现任何组件。这不是显示问题，而是控件从未进入设计器模型——只写 .lcpp 源码不会产生界面。`,
      codeSnippet: '',
      suggestion: '在 lingbuilder.edit.propose 里携带 updatedDesignerProject（完整设计器模型对象，windows[].controls 补齐目标控件，type 用规范英文标识如 Button/TextBox/ListView，每项都要带 content），经 edit.apply 落盘后再构建；需要控件显示出来还要保证 visibility 不为 Collapsed。'
    }];
  }

  private describeDesignerContext(context: AiBridgeDesignerContextResolution): AiBridgeDesignerContextInfo {
    if (context.source === 'caller') {
      return { source: 'caller', controlReferencesChecked: true, summary: '控件引用按调用方提供的设计器模型校验。' };
    }
    if (context.source === 'workspace') {
      return {
        source: 'workspace',
        projectId: context.project.id,
        persisted: context.persisted,
        controlReferencesChecked: true,
        summary: context.persisted
          ? `控件引用按工作区设计器模型校验（${context.designerPath}）。`
          : `工作区设计器模型文件缺失或无效（${context.designerPath}），已按空窗口模型校验。`
      };
    }
    return {
      source: 'none',
      ...(context.projectId ? { projectId: context.projectId } : {}),
      controlReferencesChecked: false,
      summary: '未提供设计器模型，控件引用与设计器事件绑定未校验。'
    };
  }

  private static readonly DESIGNER_INVENTORY_MAX_CONTROLS_PER_WINDOW = 160;
  private static readonly CODE_ORGANIZATION_MAX_FILES = 40;

  /**
   * 无窗口项目：设计器模型只是模板自带的占位（控制台工程靠它的 className 建控制台单例，
   * 运行期不创建窗口），因此「0 控件 = 画布空白」这类判断对它们一律不适用。
   * windows-dll 不在此列——它在 resolveDesignerContext 里已按 designer-optional 直接不进模型校验。
   */
  private static isWindowlessProjectType(projectType?: LingBuilderSolutionProject['type']): boolean {
    return projectType === 'windows-console';
  }
  private static readonly CODE_ORGANIZATION_SPLIT_LINES = 300;
  private static readonly CODE_ORGANIZATION_HEAVY_LINES = 800;

  /**
   * 设计器组件清单：把已解析的设计器模型导出为「窗口 → 控件（名称/类型/内容/位置/可见性/事件绑定）」
   * 的权威表，外部 AI 一次 diagnostics 调用即可回答「我的窗口里到底有哪些组件、为什么没显示」，
   * 不需要猜 window-designer.json 路径或从源码反推。
   */
  private describeDesignerInventory(
    context: AiBridgeDesignerContextResolution,
    sources: Array<{ filePath: string; sourceCode: string }>
  ): AiBridgeDesignerInventory | undefined {
    if (context.source === 'none') return undefined;
    const project = context.project;
    const handlersByClass = new Map<string, string[]>();
    for (const source of sources.slice(0, AiBridgeService.CODE_ORGANIZATION_MAX_FILES)) {
      if (!source.filePath.toLocaleLowerCase().endsWith('.lcpp')) continue;
      let parsed;
      try {
        parsed = parseLingCpp(source.sourceCode);
      } catch {
        continue;
      }
      for (const classDecl of parsed.program.classes) {
        const key = normalizeIdentifier(classDecl.name);
        const handlers = classDecl.methods.filter(method => method.kind === 'event').map(method => method.name);
        handlersByClass.set(key, [...(handlersByClass.get(key) ?? []), ...handlers]);
      }
    }
    const controlNameById = new Map<string, string>(
      project.windows.flatMap(window => window.controls.map(control => [control.id, control.name] as [string, string]))
    );
    const maxPerWindow = AiBridgeService.DESIGNER_INVENTORY_MAX_CONTROLS_PER_WINDOW;
    let hiddenTotal = 0;
    const windows: AiBridgeDesignerWindowInfo[] = project.windows.map(window => {
      const hiddenCount = window.controls.filter(control => control.visibility === 'Collapsed').length;
      hiddenTotal += hiddenCount;
      return {
        id: window.id,
        fileName: window.fileName,
        className: window.className,
        title: window.title,
        ...(window.designerBackend ? { designerBackend: window.designerBackend } : {}),
        width: window.width,
        height: window.height,
        controlCount: window.controls.length,
        hiddenControlCount: hiddenCount,
        sourceEventHandlers: handlersByClass.get(normalizeIdentifier(window.className)) ?? [],
        truncated: window.controls.length > maxPerWindow,
        controls: window.controls.slice(0, maxPerWindow).map(control => {
          const item: AiBridgeDesignerControlItem = {
            name: control.name,
            type: control.designerType || control.type,
            x: control.x,
            y: control.y,
            width: control.width,
            height: control.height,
            visible: control.visibility !== 'Collapsed',
            enabled: control.isEnabled !== false,
            eventBindings: { ...(control.events ?? {}) }
          };
          const content = typeof control.content === 'string' ? control.content.trim() : '';
          if (content) item.content = content.length > 80 ? `${content.slice(0, 80)}…` : content;
          const parentName = control.parentId ? controlNameById.get(control.parentId) : undefined;
          if (parentName) item.parentName = parentName;
          return item;
        })
      };
    });
    const controlCount = windows.reduce((total, window) => total + window.controlCount, 0);
    const windowlessProject = context.source === 'workspace' && AiBridgeService.isWindowlessProjectType(context.projectType);
    const summary = windows.length === 0
      ? '设计器模型没有任何窗口。'
      : controlCount === 0
        ? windowlessProject
          ? `这是 windows-console 控制台项目：设计器模型自带一个占位窗口（生成器只按它的 className 建控制台单例），运行期不创建窗口、不进消息循环，所以 ${windows.length} 个窗口 0 组件是该项目的正常形态。界面反馈请用 调试输出/控制台输出，本清单里的控件数不参与控制台项目的界面判断。`
          : `设计器有 ${windows.length} 个窗口但**没有任何组件**：这正是 IDE 画布空白、exe 窗口里没有控件的直接原因（只写 .lcpp 源码不会产生界面）。请在 edit.propose 携带 updatedDesignerProject 补齐控件后 apply 落盘，再构建。`
        : `设计器共 ${windows.length} 个窗口、${controlCount} 个组件${hiddenTotal > 0 ? `，其中 ${hiddenTotal} 个 visibility=Collapsed（画布与运行时都不显示）` : ''}。控件必须存在于本清单才会出现在 IDE 画布和生成的 exe 里；补齐或隐藏控件请在 edit.propose 携带 updatedDesignerProject。`;
    const designerPath = context.source === 'workspace' ? context.designerPath : undefined;
    return {
      source: context.source,
      ...(designerPath ? { designerPath } : {}),
      windowCount: windows.length,
      controlCount,
      windows,
      nonVisualResources: (project.resources ?? []).map(resource => ({
        name: String((resource as { name?: unknown }).name ?? ''),
        type: String((resource as { type?: unknown }).type ?? '')
      })),
      summary
    };
  }

  /**
   * 代码组织度量：统计项目内每个 .lcpp 的行数与角色（窗口主体/功能库/固定文件），并给出中文处方。
   * 配合 MCP_INSTRUCTIONS 第 7 条，把「别把整个项目堆进单个 MainWindow.lcpp」从引导语
   * 变成外部 AI 每次诊断都能拿到的可执行指标。
   */
  private describeCodeOrganization(request: {
    windowProject: boolean;
    sources: Array<{ filePath: string; sourceCode: string }>;
    functionLibraries: Array<{ name: string; filePath: string; methods: Array<{ name: string; access?: string }> }>;
  }): AiBridgeCodeOrganizationInfo {
    type FileMetric = AiBridgeCodeOrganizationInfo['files'][number];
    const files: FileMetric[] = request.sources
      .filter(source => source.filePath.toLocaleLowerCase().endsWith('.lcpp'))
      .map((source): FileMetric => {
        const normalized = normalizeFilePath(source.filePath);
        let functionLibraryCount = 0;
        let classNames: string[] = [];
        try {
          const parsed = parseLingCpp(source.sourceCode);
          functionLibraryCount = parsed.program.functionLibraries.length;
          classNames = parsed.program.classes.map(classDecl => classDecl.name);
        } catch {
          // 语法问题由常规诊断负责，这里只做角色归类。
        }
        const kind: FileMetric['kind'] = isProjectGlobalsFilePath(normalized) || isProjectDataTypesFilePath(normalized) || isProjectDllCommandsFilePath(normalized)
          ? 'fixed'
          : functionLibraryCount > 0
            ? 'function-library'
            : classNames.length > 0
              ? 'window-main'
              : 'other';
        return {
          filePath: normalized,
          lineCount: source.sourceCode === '' ? 0 : source.sourceCode.split(/\r?\n/u).length,
          kind,
          functionLibraryCount,
          classNames,
          inlineCppLines: collectInlineCppLines(source.sourceCode).length
        };
      })
      .filter(file => file.kind !== 'fixed')
      .sort((left, right) => right.lineCount - left.lineCount);
    // 内嵌 C++ 用量统计要覆盖全部 .lcpp（含被视图裁掉的 fixed 文件与 40 个之外的文件），
    // 所以基于原始 sources 而不是 capped 列表计算（2026-09-27 批②）。
    const inlineCppUsageSource = summarizeInlineCppUsage(request.sources);
    const inlineCppUsage: AiBridgeCodeOrganizationInfo['inlineCppUsage'] = {
      totalLines: inlineCppUsageSource.totalLines,
      exemptLines: inlineCppUsageSource.exemptLines,
      replaceableLines: inlineCppUsageSource.replaceableLines,
      fileCount: inlineCppUsageSource.fileCount,
      suggestions: inlineCppUsageSource.suggestions.map(item => ({ ...item, commands: [...item.commands] }))
    };
    const capped = files.slice(0, AiBridgeService.CODE_ORGANIZATION_MAX_FILES);
    const largestFile = capped[0];
    const functionLibraries = request.functionLibraries.map(library => ({
      name: library.name,
      filePath: normalizeFilePath(library.filePath),
      publicMethods: library.methods.filter(method => method.access !== '私有' && method.access !== '保护').map(method => method.name)
    }));
    const splitLines = AiBridgeService.CODE_ORGANIZATION_SPLIT_LINES;
    const heavyLines = AiBridgeService.CODE_ORGANIZATION_HEAVY_LINES;
    let summary: string;
    if (!request.windowProject) {
      summary = '非窗口项目：不适用功能库拆分建议。';
    } else if (functionLibraries.length === 0 && largestFile && largestFile.lineCount >= splitLines) {
      summary = `全部逻辑集中在 ${largestFile.filePath}（${largestFile.lineCount} 行）且项目没有任何功能库：功能库（用户口中的“功能代码/功能性代码/公共代码”就是指它）是独立 .lcpp 文件里的“功能库 名称 … 结束功能库”块，不是把代码改写成更多本地函数——请新建一个文件一个功能库，统一放项目源码根的 功能/ 目录下（可按分类建子目录，如 功能/网络/请求工具.lcpp），把可复用逻辑与大批量 @ 内嵌 C++ 下沉进去，跨文件用 库名.功能(...) 限定调用，窗口主 .lcpp 只保留事件处理器与程序主体。`;
    } else if (largestFile && largestFile.lineCount >= heavyLines) {
      summary = `${largestFile.filePath} 已达 ${largestFile.lineCount} 行：继续按分类新增功能库文件（“功能库 名称 … 结束功能库”，即“功能代码”文件，统一放 功能/ 目录下、可按分类建子目录）并迁移逻辑，避免单文件持续膨胀。`;
    } else if (functionLibraries.length > 0) {
      summary = `代码组织良好：项目已有 ${functionLibraries.length} 个功能库，最大 .lcpp 为 ${largestFile?.lineCount ?? 0} 行；新增“功能代码”请继续落到对应功能库文件。`;
    } else {
      summary = `当前最大 .lcpp 为 ${largestFile?.lineCount ?? 0} 行，尚未需要拆分；新增可复用逻辑（“功能代码”）时优先放进独立功能库文件（“功能库 名称 … 结束功能库”，统一放 功能/ 目录下、可按分类建子目录），不要继续追加进窗口主 .lcpp。`;
    }
    return {
      windowProject: request.windowProject,
      files: capped,
      functionLibraries,
      ...(largestFile ? { largestFile } : {}),
      inlineCppUsage,
      summary
    };
  }

  /** 代码组织处方诊断：info/warning 级，绝不阻断构建。 */
  private createCodeOrganizationDiagnostics(organization: AiBridgeCodeOrganizationInfo, filePath: string): LingCppDiagnostic[] {
    if (!organization.windowProject) return [];
    const oversized = organization.files.filter(file => file.lineCount >= AiBridgeService.CODE_ORGANIZATION_HEAVY_LINES);
    const needsSplit = organization.functionLibraries.length === 0
      && (organization.largestFile?.lineCount ?? 0) >= AiBridgeService.CODE_ORGANIZATION_SPLIT_LINES;
    if (!needsSplit && oversized.length === 0) return [];
    const current = organization.files.find(file => file.filePath === normalizeFilePath(filePath));
    const currentDirectory = current ? path.posix.dirname(current.filePath) : path.posix.dirname(normalizeFilePath(filePath));
    const baseDirectory = currentDirectory === '.' ? 'src' : currentDirectory;
    // 被诊断文件本身已在 功能/ 目录时不再追加一层（避免示例写成 功能/功能/xxx.lcpp）。
    const libraryDirectory = /(?:^|\/)功能$/u.test(baseDirectory) ? baseDirectory : `${baseDirectory}/功能`;
    const message = needsSplit
      ? `代码组织：${organization.summary}`
      : `代码组织：${oversized.map(file => `${file.filePath}（${file.lineCount} 行）`).join('、')} 体量过大。${organization.summary}`;
    return [{
      id: 'lingcpp-code-organization-split-suggestion',
      line: Math.max(1, current?.lineCount ?? 1),
      level: needsSplit && oversized.length === 0 ? 'info' : 'warning',
      message,
      codeSnippet: '',
      suggestion: `新建一个功能库文件（文件名即功能库名，统一放项目源码根的 功能/ 目录下、可按分类建子目录，例如 ${libraryDirectory}/文本工具.lcpp），照下面的骨架写（公开段可被其他文件限定调用，私有段只能库内调用），把可复用命令与 @ 内嵌 C++ 从窗口主文件迁进去，调用处改为 文本工具.功能名(...)；窗口主 .lcpp 只保留事件处理器与程序主体。\n${createFunctionLibraryTemplate('文本工具')}`
    }];
  }

  /** 设计器模型与项目数据只允许写入解决方案中已注册的项目，封堵“文件落盘但 IDE 看不到项目”的幻影项目。 */
  private async assertDesignerProjectRegistered(projectId: string): Promise<void> {
    const solution = await this.solutionService.getSolution();
    if (solution.projects.some(project => project.id === projectId)) return;
    throw new Error(`项目“${projectId}”未在解决方案（.lingbuilder/solution.json）中注册：禁止为未注册项目写入设计器模型或项目数据。请先使用 lingbuilder.project.create 创建项目，或改为操作已注册项目。`);
  }

  /** 设计器模型本体必须走提案的 updatedDesignerProject 校验通道，不允许绕过布局校验直接改文件。 */
  private async assertDesignerFileWriteAllowed(filePath: string): Promise<void> {
    const normalized = normalizeFilePath(filePath);
    const projectsMatch = normalized.match(/^\.lingbuilder\/projects\/([^/]+)(?:\/|$)/u);
    if (projectsMatch) await this.assertDesignerProjectRegistered(projectsMatch[1]);
    const solution = await this.solutionService.getSolution();
    const designerOwner = solution.projects.find(project => normalizeFilePath(project.designerPath) === normalized);
    if (designerOwner) {
      throw new Error(`设计器模型文件（${normalized}）不能通过普通文件草稿写入：请在提案中携带 updatedDesignerProject，经布局校验后原子应用。`);
    }
  }

  /** 构建/导出前检查传入模型与磁盘设计器是否脱节；只提示不阻断，避免静默生成与 IDE 不一致的结果。 */
  private async describeDesignerModelMismatchWarning(project: LingWindowProject): Promise<string | undefined> {
    try {
      if (!project?.id) return undefined;
      const solution = await this.solutionService.getSolution();
      const projectRef = solution.projects.find(item => item.id === project.id);
      if (!projectRef) return undefined;
      const snapshot = await this.solutionService.readDesignerProjectSnapshot(projectRef);
      if (!snapshot.persisted) return undefined;
      if (areDesignerProjectsEquivalent(snapshot.project, project)) return undefined;
      return `警告：传入的窗口设计器模型与磁盘版本（${projectRef.designerPath}）不一致，生成结果可能与 IDE 设计器脱节；请重新读取最新设计器模型后重试，或先通过 lingbuilder.edit.apply 同步磁盘。`;
    } catch {
      return undefined;
    }
  }

  private async resolveAssetProject(project: LingWindowProject): Promise<LingBuilderSolutionProject> {
    try {
      return this.solutionService.getProject(await this.solutionService.getSolution(), project.id);
    } catch {
      const projectId = String(project.id || 'window-preview');
      return {
        id: projectId,
        name: project.name || projectId,
        type: 'visual-cpp',
        sourceRoot: `src/${projectId}`,
        configRoot: `config/${projectId}`,
        designerPath: `.lingbuilder/projects/${projectId}/window-designer.json`,
        isDefault: projectId === DEFAULT_PROJECT_ID
      };
    }
  }

  private async createCancelledBuildResult(
    projectId: string,
    reason: string,
    logs: string[] = [],
    target = projectId
  ) {
    const error = `项目“${projectId}”的 AI Bridge 生成运行任务已取消：${reason}`;
    try {
      await this.permissions.audit({
        operation: 'execute',
        action: 'build.run',
        ok: false,
        target,
        details: { stage: 'cancelled', reason }
      });
    } catch {
      // Audit failure must not turn a safe cancellation into an unhandled error.
    }
    return { ok: false, stage: 'cancelled', error, projectId, logs: [...logs, error] };
  }

  /**
   * 项目模块上下文（诊断 / 提案 / 各类构建门禁共用）。access.mode 决定收费模块授权缺失时的处置：
   * enforce（缺省，写盘/构建链路）直接拒绝并入审计；inspect（只读诊断与提案）不拦截，结论放进 moduleAuthorization 随响应带回。
   */
  private async getModuleContext(
    projectId = 'lingbuilder-ui-project',
    access: { mode: 'enforce' | 'inspect'; action: string } = { mode: 'enforce', action: '当前操作' }
  ) {
    const [availableModules, enabledModules] = await Promise.all([
      this.moduleService.scanInstalledModules(projectId),
      this.moduleService.getEnabledProjectModules(projectId)
    ]);
    const moduleIds = enabledModules.map(module => module.manifest.id);
    let moduleAuthorization: AiBridgeModuleAuthorizationNotice | undefined;
    if (access.mode === 'enforce') await this.enforceModuleAccess(access.action, moduleIds);
    else moduleAuthorization = await this.inspectModuleAccess(access.action, moduleIds);
    // 项目级 DLL 命令声明 + C++ 源码库：合成虚拟模块并入上下文，使诊断/补全/AI 描述覆盖声明命令。
    const sources = await this.resolveLingCppProjectSources(projectId);
    const projectDllModule = createProjectDllDeclarationModuleFromSources(sources, projectId);
    const projectCppSourceModule = createProjectCppSourceDeclarationModuleFromSources(sources, projectId);
    const mergedEnabled = [
      ...enabledModules,
      ...(projectDllModule ? [projectDllModule] : []),
      ...(projectCppSourceModule ? [projectCppSourceModule] : [])
    ];
    return { availableModules, enabledModules: mergedEnabled, moduleAuthorization };
  }

  /** 按项目已启用的模块做收费模块硬门禁（已知 projectId、不需要完整模块上下文的入口使用）。 */
  private async assertProjectModuleAccess(action: string, projectId: string): Promise<void> {
    const enabledModules = await this.moduleService.getEnabledProjectModules(projectId);
    await this.enforceModuleAccess(action, enabledModules.map(module => module.manifest.id));
  }

  /** 收费模块硬门禁（写盘/构建/安装类入口）：拒绝先入审计日志再抛出，事后按工具名即可还原是哪个模块被拒。 */
  private async enforceModuleAccess(action: string, moduleIds: readonly string[]): Promise<void> {
    if (moduleIds.length === 0) return;
    const proOnlyModuleIds = moduleIds.filter(isProOnlyModuleId);
    if (proOnlyModuleIds.length > 0 && !isProAccessActive(readProAccessStateFile())) {
      const moduleId = proOnlyModuleIds[0];
      const denied = Object.assign(
        new Error(formatProModuleRequiredError(moduleId, action)),
        { status: 402, code: PRO_MODULE_ERROR_CODE, moduleId }
      );
      await this.auditModuleAccessFailure(action, moduleIds, denied);
      throw denied;
    }
    if (!this.assertModuleAccess) return;
    let denied: unknown = null;
    let refused = false;
    try {
      const outcome = await this.assertModuleAccess(moduleIds, { mode: 'enforce', action });
      if (Array.isArray(outcome) && outcome.length > 0) {
        denied = createModuleAccessDeniedError(outcome, action);
        refused = true;
      }
    } catch (error) {
      denied = error;
      refused = true;
    }
    if (!refused) return;
    await this.auditModuleAccessFailure(action, moduleIds, denied);
    throw denied;
  }

  /** 只读/提案类工具：不拦截，把仍无授权的收费模块整理成提示随响应返回（undefined=授权齐全）。 */
  private async inspectModuleAccess(action: string, moduleIds: readonly string[]): Promise<AiBridgeModuleAuthorizationNotice | undefined> {
    if (moduleIds.length === 0) return undefined;
    const proOnlyDenials: ModuleAccessDenial[] = !isProAccessActive(readProAccessStateFile())
      ? moduleIds.filter(isProOnlyModuleId).map(moduleId => ({
        moduleId,
        code: PRO_MODULE_ERROR_CODE,
        category: 'no-entitlement' as const,
        reason: formatProModuleRequiredError(moduleId, action),
        remediation: formatProCommandHint()
      }))
      : [];
    let denials: readonly ModuleAccessDenial[] = [];
    if (this.assertModuleAccess) {
      try {
        const outcome = await this.assertModuleAccess(moduleIds, { mode: 'inspect', action });
        denials = Array.isArray(outcome) ? outcome : [];
      } catch (error) {
        // 只收一个参数的旧式注入不认 inspect，照旧抛出：按「这批模块无授权」整理成提示，原因取报错原文。
        const failure = error as (NodeJS.ErrnoException & { moduleId?: string }) | null;
        denials = [{
          moduleId: typeof failure?.moduleId === 'string' ? failure.moduleId : moduleIds.join('、'),
          code: failure?.code || 'MODULE_PAYMENT_REQUIRED',
          category: 'no-permit',
          reason: error instanceof Error ? error.message : String(error),
          remediation: '请确认当前登录的账号拥有该模块的权益（Pro 会员或已购买用户无需重复购买）；没有权益时需要购买，或等待限时免费活动。'
        }];
      }
    }
    const mergedDenials = [...proOnlyDenials, ...denials.filter(item => !proOnlyDenials.some(pro => pro.moduleId === item.moduleId))];
    if (mergedDenials.length === 0) return undefined;
    return {
      blocked: true,
      modules: mergedDenials.map(({ moduleId, code, category, reason, remediation }) => ({ moduleId, code, category, reason, remediation })),
      message: formatModuleAccessDenials(mergedDenials, { action, mode: 'inspect' })
    };
  }

  /** 门禁拒绝入审计：details 带结构化原因（分类 / 错误码 / 模块），不必翻 IDE 日志就能还原拒绝经过。 */
  private async auditModuleAccessFailure(action: string, moduleIds: readonly string[], error: unknown): Promise<void> {
    try {
      const failure = error as (NodeJS.ErrnoException & { denial?: ModuleAccessDenial }) | null;
      await this.permissions.audit({
        operation: /^(lingbuilder\.build\.run|lingbuilder\.native\.|lingbuilder\.installer\.)/u.test(action) ? 'execute' : 'write',
        action,
        ok: false,
        target: failure?.denial?.moduleId || moduleIds.join(','),
        details: {
          kind: 'module-access',
          code: failure?.denial?.code || failure?.code || '',
          category: failure?.denial?.category || '',
          reason: failure?.denial?.reason || (error instanceof Error ? error.message : String(error))
        }
      });
    } catch {
      // 审计失败绝不替换原始的安全拒绝原因。
    }
  }

  /**
   * files[] 归一化：updatedSource（全量）、updatedLines（按行）、edits（行级增量）三选一，
   * 统一转成完整 updatedSource 再进入提案管线；增量形态把换行从 JSON 转义中解放出来。
   */
  private async normalizeProposedFiles(
    request: AiBridgeEditProposeRequest,
    workspaceFiles: LingCppWorkspaceFile[]
  ): Promise<Array<{ filePath: string; updatedSource: string }> | undefined> {
    if (!request.files?.length) return undefined;
    const MAX_INLINE_SOURCE_BYTES = 256 * 1024;
    return request.files.map(file => {
      if (!file || typeof file !== 'object' || !file.filePath) throw new Error('files[] 每项必须包含 filePath。');
      const filePath = normalizeFilePath(file.filePath);
      const provided = [file.updatedSource !== undefined, Array.isArray(file.updatedLines), Array.isArray(file.edits)].filter(Boolean).length;
      if (provided !== 1) {
        throw new Error(`${filePath} 的 files[] 项必须且只能提供 updatedSource、updatedLines、edits 之一。`);
      }
      if (file.updatedSource !== undefined) {
        if (typeof file.updatedSource !== 'string') throw new Error(`${filePath} 的 updatedSource 必须是字符串。`);
        const bytes = Buffer.byteLength(file.updatedSource, 'utf8');
        if (bytes > MAX_INLINE_SOURCE_BYTES) {
          throw new Error(`${filePath} 的 updatedSource 约 ${Math.round(bytes / 1024)} KB，超过 ${MAX_INLINE_SOURCE_BYTES / 1024} KB 内联上限；请改用 updatedLines（按行数组，换行无需转义）或 edits（行级增量替换）。`);
        }
        return { filePath, updatedSource: normalizeLineEndings(file.updatedSource) };
      }
      if (Array.isArray(file.updatedLines)) {
        if (!file.updatedLines.every(line => typeof line === 'string')) throw new Error(`${filePath} 的 updatedLines 每一项都必须是字符串（不含行尾换行符）。`);
        return { filePath, updatedSource: file.updatedLines.join('\n') };
      }
      const current = workspaceFiles.find(item => normalizeFilePath(item.filePath).toLocaleLowerCase() === filePath.toLocaleLowerCase());
      if (!current) throw new Error(`${filePath} 使用 edits 增量编辑，但未能解析到其当前内容作为基准；请确认文件已存在于工作区。`);
      return { filePath, updatedSource: applyLineEdits(current.sourceCode, file.edits!, filePath) };
    });
  }

  /** caller 显式传入设计器模型时读取其磁盘快照，作为 apply 阶段「提案后漂移检测」的基准；无磁盘模型时返回 undefined。 */
  private async readDesignerDiskBaselineFor(designerProject: LingWindowProject, requestProjectId?: string): Promise<LingWindowProject | undefined> {
    try {
      const baselineId = typeof designerProject?.id === 'string' && designerProject.id ? designerProject.id : requestProjectId;
      if (!baselineId) return undefined;
      const solution = await this.solutionService.getSolution();
      const projectRef = solution.projects.find(item => item.id === baselineId);
      if (!projectRef) return undefined;
      const snapshot = await this.solutionService.readDesignerProjectSnapshot(projectRef);
      return snapshot.persisted ? snapshot.project : undefined;
    } catch {
      return undefined;
    }
  }

  /** 解析提案的工作区基准内容：显式传入时原样采用（未匹配文件由提案校验报错）；
   *  缺省时按 draft 文件清单自动读盘（磁盘上不存在的路径按新建空文件处理）。 */
  private async resolveEditWorkspaceFiles(request: AiBridgeEditProposeRequest): Promise<LingCppWorkspaceFile[]> {
    if (Array.isArray(request.workspaceFiles)) {
      return request.workspaceFiles.map(file => ({
        ...file,
        filePath: normalizeFilePath(file.filePath),
        sourceCode: normalizeLineEndings(file.sourceCode)
      }));
    }
    const targetPaths: string[] = [];
    for (const filePath of [request.filePath, ...(request.files || []).map(file => file.filePath)]) {
      if (!filePath) continue;
      const normalized = normalizeFilePath(filePath);
      if (targetPaths.some(existing => existing.toLocaleLowerCase() === normalized.toLocaleLowerCase())) continue;
      targetPaths.push(normalized);
    }
    // 每个目标文件都从磁盘补读；外部 AI 因此可以不再手工回传 workspaceFiles。
    const MAX_AUTO_READ_FILES = 8;
    if (targetPaths.length > MAX_AUTO_READ_FILES) {
      throw new Error(`一次提案最多处理 ${MAX_AUTO_READ_FILES} 个文件；请拆分提案后分批提交。`);
    }
    const resolved: LingCppWorkspaceFile[] = [];
    for (const filePath of targetPaths) {
      try {
        const content = await this.readFile(filePath);
        resolved.push({ filePath, sourceCode: normalizeLineEndings(content.content) });
      } catch (error: any) {
        if (error?.code !== 'ENOENT') throw error;
        // 磁盘上不存在：按新建文件处理，基准内容为空；应用阶段仍受写入白名单与权限门禁约束。
        resolved.push({ filePath, sourceCode: '' });
      }
    }
    return resolved;
  }

  /**
   * 按 ID 取提案：只查本进程内存 store。
   */
  private async resolveEditProposal(proposalId: string | undefined): Promise<WorkspaceEditProposal | undefined> {
    if (!proposalId) return undefined;
    return getWorkspaceEditProposal(proposalId);
  }

  private async resolveApplyWorkspaceFiles(request: AiBridgeEditApplyRequest): Promise<LingCppWorkspaceFile[]> {
    if (Array.isArray(request.workspaceFiles) && request.workspaceFiles.length > 0) {
      return request.workspaceFiles.map(file => ({
        ...file,
        filePath: normalizeFilePath(file.filePath),
        sourceCode: normalizeLineEndings(file.sourceCode)
      }));
    }
    const proposal = await this.resolveEditProposal(request.proposalId);
    if (!proposal?.changes.length) return [];
    return await Promise.all(proposal.changes.map(async (change, index) => {
      if (index === 0 && typeof request.sourceCode === 'string') {
        return { filePath: change.filePath, sourceCode: normalizeLineEndings(request.sourceCode) };
      }
      try {
        const content = await this.readFile(change.filePath);
        return { filePath: change.filePath, sourceCode: normalizeLineEndings(content.content) };
      } catch (error: any) {
        if (error?.code !== 'ENOENT') throw error;
        // 提案生成时基准内容为空的文件按新建文件应用。
        return { filePath: change.filePath, sourceCode: '' };
      }
    }));
  }

  private async readDirectoryTree(directory: string, depth: number, budget: { nodes: number }): Promise<AiBridgeTreeEntry[]> {
    if (depth > 10 || budget.nodes >= TREE_NODE_LIMIT) return [];
    const entries = await fs.readdir(directory, { withFileTypes: true });
    const result: AiBridgeTreeEntry[] = [];
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (budget.nodes >= TREE_NODE_LIMIT) break;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) continue;
      const absolutePath = path.join(directory, entry.name);
      const relativePath = await this.pathPolicy.toWorkspaceRelative(absolutePath);
      budget.nodes += 1;
      if (entry.isDirectory()) {
        result.push({
          path: relativePath,
          name: entry.name,
          type: 'directory',
          children: await this.readDirectoryTree(absolutePath, depth + 1, budget)
        });
      } else if (entry.isFile() && isReadableExtension(entry.name)) {
        const stat = await fs.stat(absolutePath);
        result.push({ path: relativePath, name: entry.name, type: 'file', size: stat.size });
      }
    }
    return result;
  }

  private async searchPath(targetPath: string, query: string, matches: AiBridgeSearchMatch[], maxResults: number, budget: { files: number; bytes: number; deadline: number }): Promise<void> {
    if (Date.now() > budget.deadline) throw new Error('AI Bridge 搜索超过 10 秒资源上限。');
    const stat = await fs.lstat(targetPath);
    if (stat.isSymbolicLink()) return;
    if (stat.isDirectory()) {
      const entries = await fs.readdir(targetPath, { withFileTypes: true });
      for (const entry of entries) {
        if (matches.length >= maxResults) return;
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) continue;
        await this.searchPath(path.join(targetPath, entry.name), query, matches, maxResults, budget);
      }
      return;
    }
    if (!stat.isFile() || !isReadableExtension(targetPath)) return;
    if (stat.size > SEARCH_FILE_LIMIT) return;
    budget.files += 1; budget.bytes += stat.size;
    if (budget.files > SEARCH_FILE_COUNT_LIMIT || budget.bytes > SEARCH_TOTAL_LIMIT) throw new Error('AI Bridge 搜索超过文件数或 64 MiB 总扫描上限。');
    const content = decodeTextFile(await fs.readFile(targetPath)).content;
    const workspacePath = await this.pathPolicy.toWorkspaceRelative(targetPath);
    const lines = content.split(/\r?\n/);
    for (let index = 0; index < lines.length && matches.length < maxResults; index += 1) {
      const line = lines[index];
      const column = line.indexOf(query);
      if (column >= 0) {
        matches.push({
          filePath: workspacePath,
          line: index + 1,
          column: column + 1,
          preview: line.trim()
        });
      }
    }
  }

  private async resolveReadablePath(filePath: string): Promise<string> {
    const absolutePath = await this.pathPolicy.resolveExisting(filePath, { rejectSymlinks: true });
    if (!isReadableExtension(absolutePath)) throw new Error('该文件类型不允许通过 AI Bridge 读取。');
    return absolutePath;
  }

  private async resolveWritablePath(filePath: string): Promise<string> {
    const absolutePath = await this.pathPolicy.resolveForWrite(filePath);
    if (!WRITABLE_EXTENSIONS.has(path.extname(absolutePath).toLowerCase())) {
      throw new Error('该文件类型不允许通过 AI Bridge 写入。');
    }
    return absolutePath;
  }

  private async readExistingTextFileFormat(filePath: string): Promise<TextFileFormat> {
    try {
      return decodeTextFile(await fs.readFile(filePath)).format;
    } catch (error: any) {
      if (error?.code === 'ENOENT') return { encoding: 'utf8', eol: 'lf' };
      throw error;
    }
  }

  private async requireWriteWithAudit(action: string, target: string | undefined, approved?: boolean): Promise<void> {
    try {
      this.permissions.requireWrite(approved);
    } catch (error) {
      await this.auditFailure('write', action, target, error);
      throw error;
    }
  }

  private async requireExecuteWithAudit(action: string, target: string | undefined, approved?: boolean): Promise<void> {
    try {
      this.permissions.requireExecute(approved);
    } catch (error) {
      await this.auditFailure('execute', action, target, error);
      throw error;
    }
  }

  private async auditFailure(
    operation: 'read' | 'write' | 'execute',
    action: string,
    target: string | undefined,
    error: unknown
  ): Promise<void> {
    try {
      await this.permissions.audit({
        operation,
        action,
        ok: false,
        target,
        details: error instanceof Error ? error.message : String(error)
      });
    } catch {
      // Never replace the original security or operation error with an audit-log failure.
    }
  }
}

/** Windows 路径等价比较（大小写不敏感、正反斜杠归一）；用于「目标工作区是否就是 Bridge 当前工作区」。 */
function isSameWindowsPath(left: string, right: string): boolean {
  const normalize = (value: string) => path.resolve(value).replace(/[\\/]+$/u, '').toLowerCase();
  return normalize(left) === normalize(right);
}

/**
 * 「未找到模块」提示的相近候选：除 ID 子串外，再按 ID/名称/标签分词互含匹配——
 * 外部 AI 常按俗称查询（如 usbhid），模块 ID 里没有该子串，但名称/标签里的
 * HID/USB 等词能命中，至少把正确 ID 提示出来。ID 子串命中（score 3）排在分词命中（score 1）前。
 */
function collectSimilarModuleIds(availableModules: Array<{ manifest: { id: string; name: string; tags?: string[] } }>, moduleId: string): string[] {
  const query = moduleId.trim().toLowerCase();
  if (!query) return [];
  // 分词：按非字母数字/中日韩字符切分；过滤 vendor 前缀 lingbuilder，避免所有模块全部命中。
  const tokenize = (value: string): string[] =>
    value.toLowerCase().split(/[^a-z0-9一-鿿]+/u).filter(token => token.length >= 2 && token !== 'lingbuilder');
  const queryTokens = tokenize(moduleId);
  const scored: Array<{ id: string; score: number }> = [];
  for (const module of availableModules) {
    const manifest = module.manifest;
    let score = 0;
    if (manifest.id.toLowerCase().includes(query)) {
      score = 3;
    } else if (queryTokens.length > 0) {
      const moduleTokens = [
        ...tokenize(manifest.id),
        ...tokenize(manifest.name || ''),
        ...(manifest.tags || []).flatMap(tag => tokenize(tag))
      ];
      const matched = queryTokens.some(queryToken =>
        moduleTokens.some(token => token.includes(queryToken) || queryToken.includes(token)));
      if (matched) score = 1;
    }
    if (score > 0) scored.push({ id: manifest.id, score });
  }
  return scored
    .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
    .slice(0, 8)
    .map(item => item.id);
}

/** MCP module.info 命令搜索联想词表：同义词/常见口语写法互相展开，避免「键盘 vs 按键」「鼠标 vs 点击/滚轮」零命中。 */
const MODULE_COMMAND_QUERY_SYNONYMS: ReadonlyArray<readonly string[]> = [
  ['键盘', '键盘事件', '按键', '按键事件', '键码', 'keyevent', 'dispatchkeyevent', 'sendkeyevent', 'keyboard'],
  ['鼠标', '鼠标事件', '单击', '双击', '滚轮', '左键', '右键', '中键', '点击', 'mouseevent', 'dispatchmouseevent', 'sendmouse'],
  ['触摸', '触摸事件', '触控', 'touchevent', 'dispatchtouchevent', 'sendtouchevent']
];

/** 复合词单向展开：查「键鼠/键盘鼠标」同时命中键盘与鼠标，但单查「键盘」或「鼠标」不会互相污染。 */
const MODULE_COMMAND_QUERY_COMPOUND_EXPANSIONS: Readonly<Record<string, readonly string[]>> = {
  键鼠: ['键鼠', '键盘', '按键', '键码', '鼠标', '单击', '滚轮', '点击', 'keyevent', 'mouseevent', 'dispatchkeyevent', 'dispatchmouseevent'],
  键盘鼠标: ['键盘', '按键', '键码', '鼠标', '单击', '滚轮', '点击', 'keyevent', 'mouseevent', 'dispatchkeyevent', 'dispatchmouseevent'],
  鼠标键盘: ['键盘', '按键', '键码', '鼠标', '单击', '滚轮', '点击', 'keyevent', 'mouseevent', 'dispatchkeyevent', 'dispatchmouseevent']
};

export function expandModuleCommandQueryTerms(token: string): string[] {
  const normalized = token.trim().toLowerCase();
  if (!normalized) return [];
  const terms = new Set<string>([normalized]);
  const compound = MODULE_COMMAND_QUERY_COMPOUND_EXPANSIONS[normalized];
  if (compound) {
    for (const item of compound) terms.add(item);
  }
  for (const group of MODULE_COMMAND_QUERY_SYNONYMS) {
    if (group.includes(normalized)) {
      for (const item of group) terms.add(item);
    }
  }
  return [...terms];
}

function matchesModuleCommandQuery(command: ModuleCommandContribution, rawQuery: string): boolean {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return true;
  const haystack = [
    command.name,
    command.description || '',
    ...(command.aliases || [])
  ].join('\n').toLowerCase();
  // 支持空格分隔多词（如 "实例 键盘"、"VIP 鼠标"）：每个词组经联想展开后至少命中一个词。
  const tokens = trimmed.split(/\s+/u).filter(Boolean);
  return tokens.every(token => expandModuleCommandQueryTerms(token).some(term => haystack.includes(term)));
}

/** 从命令 signature 与 binding 提取逐参数中文说明；供 lingbuilder.module.info 返回。 */
function parseModuleCommandParameterDocs(command: ModuleCommandContribution, binding?: ModuleCommandBinding): Array<{ name: string; type: string; description: string }> {
  const signature = command.signature || '';
  const match = signature.match(/^[^(（]+[（(](.*)[）)]/u);
  if (!match || !match[1].trim()) return [];
  return match[1]
    .split(/[，,]/u)
    .map(part => part.trim())
    .filter(Boolean)
    .map((part, index) => {
      const [name, type] = part.split(/[:：]/u).map(value => value.trim());
      const bindingParameter = binding?.parameters?.[index];
      return {
        name: bindingParameter?.name || name || part,
        type: bindingParameter?.type
          ? describeModuleBindingParameterType(bindingParameter)
          : type || '参数',
        description: bindingParameter?.description || command.description || '模块尚未提供这个参数的详细说明。'
      };
    });
}

async function compileWin32Preview(
  compiler: AiBridgeCompilerInfo,
  sourcePath: string,
  exePath: string,
  objDir: string,
  cwd: string,
  modulePlan?: ModuleNativeDependencyPlan,
  resourcePath?: string,
  signal?: AbortSignal,
  outputType: 'exe' | 'dll' = 'exe',
  requireAdministrator = false,
  buildMode: 'Debug' | 'Release' = 'Debug'
): Promise<AiBridgeCompileResult> {
  const buildDynamicLibrary = outputType === 'dll';
  // Release 构建配置下启用优化与函数级 COMDAT（/Gy），配合链接 /OPT:REF /OPT:ICF
  // 剔除无引用运行时；Debug 保持无优化参数现状不变（可调试性优先）。
  const releaseOptimizationArgs = buildMode === 'Release' && compiler.kind === 'msvc'
    ? ['/O2', '/Gy', '/DNDEBUG']
    : [];
  if (buildDynamicLibrary && compiler.kind !== 'msvc') {
    return {
      ok: false,
      logs: [
        '编译失败。',
        '动态库输出模式当前仅支持 MSVC/Visual Studio Build Tools：需要链接生成 .dll 与导入库 .lib；请安装 Visual Studio Build Tools 后重试。'
      ]
    };
  }
  const includeArgs = (modulePlan?.includeDirs || []).flatMap(includeDir => ['/I', includeDir]);
  const moduleSources = modulePlan?.sourceFiles || [];
  const moduleLibs = modulePlan?.libFiles || [];
  if (compiler.kind !== 'msvc' && modulePlan?.requiresMsvc) {
    return {
      ok: false,
      logs: [
        '编译失败。',
        '当前启用模块需要 MSVC/Visual Studio Build Tools；检测到的编译器不能直接链接 .lib 导入库。'
      ]
    };
  }

  let resourceOutputPath: string | undefined;
  let resourceLogs: string[] = [];
  try {
    const resourceResult = await compileWindowsExecutableResource({ compiler, resourcePath, objDir, cwd, signal });
    resourceOutputPath = resourceResult.outputPath;
    resourceLogs = resourceResult.logs;
  } catch (error) {
    if (error instanceof WindowsExecutableResourceCompileError) {
      return { ok: false, logs: error.logs };
    }
    return { ok: false, logs: ['资源脚本编译失败。', error instanceof Error ? error.message : String(error)] };
  }

  const objectPath = path.join(objDir, 'main.obj');
  // 动态库强制动态 CRT（与 Visual Studio 导出器的 DynamicLibrary 行为一致）：
  // 消费方工程链接导入库并传 std::wstring，跨 DLL 边界要求两侧共用同一 CRT。
  const useDynamicCrt = modulePlan?.requiresDynamicCrt === true || buildDynamicLibrary;
  const requiredCppStandard = modulePlan?.requiredCppStandard === 20 ? 20 : 17;
  const extraDefineArgs = (modulePlan?.extraCompileDefines || []).map(define => `/D${define}`);
  const newEmojiDelayLoadLinkArgs = modulePlan?.runtimeFiles.some(file => path.basename(file).toLowerCase() === 'new_emoji.dll')
    // 经 cl 调起链接时，纯链接器选项必须放在 /link 之后；否则 cl 会静默丢弃
    // /DELAYLOAD（连 D9002 都不报），new_emoji.dll 退回静态导入，EXE 离开同目录
    // DLL 直接 0xC0000135 无法启动，内嵌资源与延迟加载钩子全部失效。
    ? ['delayimp.lib', '/link', '/DELAYLOAD:new_emoji.dll']
    : [];
  if (compiler.kind === 'msvc' && moduleSources.length > 0) {
    return await compileMsvcPreviewWithModules(compiler, sourcePath, exePath, objDir, cwd, includeArgs, moduleSources, moduleLibs, requiredCppStandard, useDynamicCrt, extraDefineArgs, resourceOutputPath, resourceLogs, newEmojiDelayLoadLinkArgs, signal, buildDynamicLibrary, requireAdministrator, buildMode);
  }

  const commandArgs = compiler.kind === 'msvc'
    ? [
        '/nologo',
        '/EHsc',
        `/std:c++${requiredCppStandard}`,
        '/utf-8',
        '/bigobj',
        ...releaseOptimizationArgs,
        ...extraDefineArgs,
        ...(useDynamicCrt ? ['/MD'] : []),
        ...(buildDynamicLibrary ? ['/LD'] : []),
        '/DUNICODE',
        '/D_UNICODE',
        ...includeArgs,
        sourcePath,
        '/Fo:' + objectPath,
        '/Fe:' + exePath,
        'user32.lib',
        'gdi32.lib',
        'comctl32.lib',
        'ole32.lib',
        ...(resourceOutputPath ? [resourceOutputPath] : []),
        ...moduleLibs,
        // 清单内嵌为 RT_MANIFEST（与 Visual Studio 工程默认行为一致）：
        // exe 目录不再出现外置 .exe.manifest，支持真正的单文件分发。
        '/link',
        '/MANIFEST:EMBED',
        // Release：按函数剔除无引用运行时并折叠等价 COMDAT（体积瘦身组合，
        // 与 Visual Studio 导出工程 Release 配置的 OptimizeReferences/
        // EnableCOMDATFolding 同口径）；Debug 不加，保持链接行为不变。
        ...(buildMode === 'Release' ? ['/OPT:REF', '/OPT:ICF'] : []),
        // 动态库导出表：与 compileMsvcPreviewWithModules 同口径，/DEF 必须落在 /link 区段内。
        ...(buildDynamicLibrary ? await resolveDllDefinitionFileArgs(sourcePath) : []),
        // requireAdministrator：项目 buildProperties 要求时请求 UAC 提权（与 VS 导出工程一致）。
        ...(requireAdministrator ? [...REQUIRE_ADMINISTRATOR_LINK_ARGS] : [])
      ]
    : [
        '-municode',
        `-std=c++${requiredCppStandard}`,
        '-finput-charset=UTF-8',
        '-fexec-charset=UTF-8',
        '-DUNICODE',
        '-D_UNICODE',
        '-c',
        sourcePath,
        '-o',
        objectPath
      ];
  const linkArgs = compiler.kind === 'msvc'
    ? []
    : [
        '-municode',
        objectPath,
        ...(resourceOutputPath ? [resourceOutputPath] : []),
        '-o',
        exePath,
        '-luser32',
        '-lgdi32',
        '-lcomctl32'
      ];

  try {
    const command = compiler.kind === 'msvc' && compiler.setupBatch ? 'cmd.exe' : compiler.command;
    const args = compiler.kind === 'msvc' && compiler.setupBatch
      ? ['/d', '/c', `call ${quoteCmdArg(compiler.setupBatch)} >nul && ${compiler.command} ${commandArgs.map(quoteCmdArg).join(' ')}`]
      : commandArgs;

    const compileResult = await execCompilerFileAsync(command, args, {
      cwd,
      timeout: 60000,
      windowsHide: true,
      windowsVerbatimArguments: command === 'cmd.exe',
      maxBuffer: 1024 * 1024 * 4
      , signal
    });
    const linkResult = linkArgs.length > 0
      ? await execCompilerFileAsync(compiler.command, linkArgs, {
          cwd,
          timeout: 60000,
          windowsHide: true,
          maxBuffer: 1024 * 1024 * 4
          , signal
        })
      : undefined;

    return {
      ok: true,
      logs: [
        ...resourceLogs,
        '编译成功。',
        formatSuccessCompileChannel('stdout', compileResult.stdout),
        formatSuccessCompileChannel('stderr', compileResult.stderr),
        formatSuccessCompileChannel('link stdout', linkResult?.stdout),
        formatSuccessCompileChannel('link stderr', linkResult?.stderr)
      ].filter(Boolean)
    };
  } catch (error: any) {
    return {
      ok: false,
      logs: [
        '编译失败。',
        error.stdout?.trim() ? `stdout:\n${error.stdout.trim()}` : '',
        error.stderr?.trim() ? `stderr:\n${error.stderr.trim()}` : '',
        error.message ? `错误：${error.message}` : ''
      ].filter(Boolean)
    };
  }
}

/**
 * 解析动态库链接的 /DEF 参数：生成器把 exports.def（无装饰 stdcall 导出表）写在 main.cpp 同目录。
 * def 缺失（无 ASCII 公开子程序或产物目录异常）时返回空数组，仅装饰名导出，不阻断构建。
 */
async function resolveDllDefinitionFileArgs(sourcePath: string): Promise<string[]> {
  const definitionCandidate = path.join(path.dirname(sourcePath), 'exports.def');
  try {
    await fs.access(definitionCandidate);
    return [`/DEF:${definitionCandidate}`];
  } catch {
    return [];
  }
}

async function compileMsvcPreviewWithModules(
  compiler: AiBridgeCompilerInfo,
  sourcePath: string,
  exePath: string,
  objDir: string,
  cwd: string,
  includeArgs: string[],
  moduleSources: string[],
  moduleLibs: string[],
  requiredCppStandard: 17 | 20,
  useDynamicCrt: boolean,
  extraDefineArgs: string[],
  resourceOutputPath: string | undefined,
  resourceLogs: string[],
  newEmojiDelayLoadLinkArgs: string[],
  signal?: AbortSignal,
  buildDynamicLibrary = false,
  requireAdministrator = false,
  buildMode: 'Debug' | 'Release' = 'Debug'
): Promise<{ ok: boolean; logs: string[]; rawOutput?: string }> {
  const sources = [sourcePath, ...moduleSources];
  // Release 构建配置下的优化/链接参数（Debug 保持现状不变）。
  const releaseOptimizationArgs = buildMode === 'Release' ? ['/O2', '/Gy', '/DNDEBUG'] : [];
  const releaseLinkArgs = buildMode === 'Release' ? ['/OPT:REF', '/OPT:ICF'] : [];
  // 编译输入指纹：编译器 + 目标架构 + 语言标准 + CRT + 宏 + 包含目录 + 构建模式。
  // 构建模式必须入指纹：Debug/Release 的优化参数不同，切换模式后不得复用对方模式的旧 obj。
  const fingerprint = [
    compiler.kind,
    compiler.arch || '',
    compiler.command,
    compiler.setupBatch || '',
    `/std:c++${requiredCppStandard}`,
    useDynamicCrt ? '/MD' : '/MT',
    buildDynamicLibrary ? '/LD' : '',
    buildMode,
    ...extraDefineArgs,
    ...includeArgs
  ].join('\u0000');
  // include 目录下的头文件内容也必须参与指纹：#include 的 SDK 头（如 FBro 的
  // LingBuilderFbroProcessRuntime.hpp）可以独立于生成源码变化（手工同步替换 SDK include），
  // 源文件文本不变时缺了这一项会让 obj 缓存跨头文件版本错误复用旧产物（2026-09-28 实踩：
  // hpp 加入冷启动重试逻辑后 main.cpp 未变，旧 obj 直接复用，运行行为停留在旧版）。
  const headerEntries: string[] = [];
  for (const includeArg of includeArgs.filter(arg => arg.startsWith('/I'))) {
    const includeRoot = includeArg.slice(2);
    const walkHeaders = async (directory: string): Promise<void> => {
      let entries: Array<{ name: string; isDirectory: () => boolean }> = [];
      try {
        entries = (await fs.readdir(directory, { withFileTypes: true })) as unknown as Array<{ name: string; isDirectory: () => boolean }>;
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.join(directory, entry.name);
        if (entry.isDirectory()) await walkHeaders(full);
        else if (/\.(h|hpp)$/iu.test(entry.name)) {
          const digest = crypto.createHash('sha256').update(await fs.readFile(full)).digest('hex');
          headerEntries.push(`${normalizeFilePath(full).toLocaleLowerCase()}:${digest}`);
        }
      }
    };
    await walkHeaders(includeRoot);
  }
  // 生成目录里的头文件（如拆分形态的 lingbuilder_runtime.h）不经 /I 解析（#include "" 同目录优先），
  // 但同样独立于 main.cpp 文本变化（裁剪/控件组合变化只改头文件）：不纳入指纹会在源文件未变时
  // 错误复用旧 obj。只扫生成目录顶层，避免误吸 lcpp-sources/ 等子目录内容。
  try {
    const generatedDir = path.dirname(sourcePath);
    const generatedEntries = (await fs.readdir(generatedDir, { withFileTypes: true })) as unknown as Array<{ name: string; isDirectory: () => boolean }>;
    for (const entry of generatedEntries) {
      if (entry.isDirectory()) continue;
      if (!/\.(h|hpp)$/iu.test(entry.name)) continue;
      const full = path.join(generatedDir, entry.name);
      const digest = crypto.createHash('sha256').update(await fs.readFile(full)).digest('hex');
      headerEntries.push(`${normalizeFilePath(full).toLocaleLowerCase()}:${digest}`);
    }
  } catch {
    // 生成目录不可读时跳过该部分指纹（与 /I 目录缺失的处理口径一致）。
  }
  const headersFingerprint = crypto.createHash('sha256')
    .update(headerEntries.sort().join('\u0000'))
    .digest('hex');
  // obj 名按源码路径哈希稳定命名：源码列表顺序变化不会错误复用旧 obj。
  const compilePlans = sources.map(source => {
    const isMain = source === sourcePath;
    const hash12 = crypto.createHash('sha256').update(normalizeFilePath(source).toLocaleLowerCase()).digest('hex').slice(0, 12);
    const objectFile = path.join(objDir, isMain ? 'main.obj' : `module_${hash12}.obj`);
    return { source, objectFile, sidecarFile: `${objectFile}.inputs`, isMain };
  });

  // 清理已不在本次编译清单中的陈旧 obj/指纹（例如禁用模块后），保持与
  // “禁用模块不得在后续构建中留下陈旧产物”的既有约定一致。
  const keepObjects = new Set(compilePlans.flatMap(plan => [plan.objectFile.toLowerCase(), plan.sidecarFile.toLowerCase()]));
  try {
    const existingObjs = (await fs.readdir(objDir)).filter(name => /\.obj(?:\.inputs)?$/iu.test(name));
    await Promise.all(existingObjs
      .filter(name => !keepObjects.has(path.join(objDir, name).toLowerCase()))
      .map(name => fs.rm(path.join(objDir, name), { force: true })));
  } catch {
    // 目录尚未创建等清理失败不阻断构建；编译阶段会正常覆盖产物。
  }

  const compileCommands: Array<{ source: string; objectFile: string; sidecarFile: string; expectedKey: string }> = [];
  let reusedCount = 0;
  for (const plan of compilePlans) {
    const sourceHash = crypto.createHash('sha256').update(await fs.readFile(plan.source)).digest('hex');
    const expectedKey = crypto.createHash('sha256').update(`${fingerprint}\u0000${headersFingerprint}\u0000${plan.source}\u0000${sourceHash}`).digest('hex');
    let cached = false;
    try {
      const [recordedKey, objectStat] = await Promise.all([
        fs.readFile(plan.sidecarFile, 'utf8').then(content => content.trim()),
        fs.stat(plan.objectFile)
      ]);
      cached = Boolean(objectStat.size) && recordedKey === expectedKey;
    } catch {
      cached = false;
    }
    if (cached) {
      reusedCount += 1;
      continue;
    }
    compileCommands.push({ source: plan.source, objectFile: plan.objectFile, sidecarFile: plan.sidecarFile, expectedKey });
  }
  const cacheLogs = reusedCount > 0
    ? [`编译缓存：${reusedCount}/${sources.length} 个源文件未变化，已复用上次 obj。`]
    : [];

  const objectsToLink = compilePlans.map(plan => plan.objectFile);
  // 动态库导出表：生成器随源码写出 exports.def（无装饰 stdcall 导出名），链接时经 /DEF 传给链接器。
  // /DEF 必须落在 cl 命令的 /link 区段内（区外会被 cl 以 D9002 静默忽略）；def 缺失时跳过该参数，
  // ASCII 导出名失去无装饰别名但不阻断构建（非 ASCII 导出名仍有 dllexport 装饰名兜底）。
  const dllDefinitionFileArgs = buildDynamicLibrary ? await resolveDllDefinitionFileArgs(sourcePath) : [];
  const linkArgs = [
    '/nologo',
    ...(buildDynamicLibrary ? ['/DLL'] : []),
    ...objectsToLink,
    '/Fe:' + exePath,
    'user32.lib',
    'gdi32.lib',
    'comctl32.lib',
    'ole32.lib',
    ...(resourceOutputPath ? [resourceOutputPath] : []),
    ...moduleLibs,
    // 清单内嵌为 RT_MANIFEST（与 Visual Studio 工程默认行为一致），不落外置 .exe.manifest。
    // /link 区段只能开启一次：延迟加载参数自带 '/link'，必须真实展开并入该区段——
    // 只判空不展开会让 new_emoji.dll 退回硬导入，EXE 离开同目录即 0xC0000135，
    // 且 /MANIFEST:EMBED 落在 /link 外被 cl 以 D9002 静默忽略。
    ...(newEmojiDelayLoadLinkArgs.length > 0
      ? [...newEmojiDelayLoadLinkArgs, '/MANIFEST:EMBED']
      : ['/link', '/MANIFEST:EMBED']),
    ...releaseLinkArgs,
    ...dllDefinitionFileArgs,
    ...(requireAdministrator ? [...REQUIRE_ADMINISTRATOR_LINK_ARGS] : [])
  ];

  try {
    const outputs: string[] = [];
    const rawParts: string[] = [];
    let foldedNotesTotal = 0;
    for (const { source, objectFile, sidecarFile, expectedKey } of compileCommands) {
      const args = [
        '/nologo',
        '/EHsc',
        `/std:c++${requiredCppStandard}`,
        '/utf-8',
        '/bigobj',
        ...releaseOptimizationArgs,
        ...extraDefineArgs,
        ...(useDynamicCrt ? ['/MD'] : []),
        '/DUNICODE',
        '/D_UNICODE',
        ...includeArgs,
        '/c',
        source,
        '/Fo:' + objectFile
      ];
      const result = await runMsvcCommand(compiler, args, cwd, signal);
      // 指纹必须只在编译成功后落盘：否则失败编译会留下「旧 obj + 新指纹」，
      // 下次构建误命中缓存、把陈旧 obj 链接进产物。
      await fs.writeFile(sidecarFile, `${expectedKey}\n`, 'utf8').catch(() => undefined);
      const foldedStdout = foldMsvcNoteLines(result.stdout?.trim() || '');
      const foldedStderr = foldMsvcNoteLines(result.stderr?.trim() || '');
      foldedNotesTotal += foldedStdout.foldedNotes + foldedStderr.foldedNotes;
      if (result.stdout?.trim()) rawParts.push(result.stdout.trim());
      if (result.stderr?.trim()) rawParts.push(result.stderr.trim());
      outputs.push(
        formatSuccessCompileChannel('stdout', foldedStdout.text),
        formatSuccessCompileChannel('stderr', foldedStderr.text)
      );
    }
    // 源文件有变化时才需要链接；全部命中缓存且 exe 仍在时也要重链接（exe 每轮构建前会被删除）。
    const linkResult = await runMsvcCommand(compiler, linkArgs, cwd, signal);
    const foldedLinkStdout = foldMsvcNoteLines(linkResult.stdout?.trim() || '');
    const foldedLinkStderr = foldMsvcNoteLines(linkResult.stderr?.trim() || '');
    foldedNotesTotal += foldedLinkStdout.foldedNotes + foldedLinkStderr.foldedNotes;
    if (linkResult.stdout?.trim()) rawParts.push(linkResult.stdout.trim());
    if (linkResult.stderr?.trim()) rawParts.push(linkResult.stderr.trim());
    outputs.push(
      formatSuccessCompileChannel('link stdout', foldedLinkStdout.text),
      formatSuccessCompileChannel('link stderr', foldedLinkStderr.text)
    );
    const rawOutput = rawParts.join('\n');
    const logs = [...cacheLogs, ...resourceLogs, '编译成功。', ...outputs.filter(Boolean)];
    if (foldedNotesTotal > 0) logs.push(`已折叠 ${foldedNotesTotal} 条 note 备注/候选行，避免刷屏；错误/警告行全部保留。`);
    return { ok: true, logs, rawOutput };
  } catch (error: any) {
    const rawOutput = [error.stdout?.trim(), error.stderr?.trim()].filter(Boolean).join('\n');
    const foldedStdout = foldMsvcNoteLines(error.stdout?.trim() || '');
    const foldedStderr = foldMsvcNoteLines(error.stderr?.trim() || '');
    return {
      ok: false,
      logs: [
        '编译失败。',
        foldedStdout.text ? `stdout:\n${foldedStdout.text}` : '',
        foldedStderr.text ? `stderr:\n${foldedStderr.text}` : '',
        foldedStdout.foldedNotes + foldedStderr.foldedNotes > 0 ? `已折叠 ${foldedStdout.foldedNotes + foldedStderr.foldedNotes} 条 note 备注/候选行。` : '',
        error.message ? `错误：${error.message}` : ''
      ].filter(Boolean),
      rawOutput
    };
  }
}

async function runMsvcCommand(compiler: AiBridgeCompilerInfo, commandArgs: string[], cwd: string, signal?: AbortSignal) {
  const command = compiler.setupBatch ? 'cmd.exe' : compiler.command;
  const args = compiler.setupBatch
    ? ['/d', '/c', `call ${quoteCmdArg(compiler.setupBatch)} >nul && ${compiler.command} ${commandArgs.map(quoteCmdArg).join(' ')}`]
    : commandArgs;
  return await execCompilerFileAsync(command, args, {
    cwd,
    timeout: 60000,
    windowsHide: true,
    windowsVerbatimArguments: command === 'cmd.exe',
    maxBuffer: 1024 * 1024 * 4
    , signal
  });
}

function quoteCmdArg(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

async function execCompilerFileAsync(command: string, args: string[], options: Record<string, unknown>): Promise<{ stdout: string; stderr: string }> {
  try {
    const result = await execFileAsync(command, args, { ...options, encoding: 'buffer' } as any);
    return { stdout: decodeCompilerOutput(result.stdout), stderr: decodeCompilerOutput(result.stderr) };
  } catch (error: any) {
    error.stdout = decodeCompilerOutput(error.stdout);
    error.stderr = decodeCompilerOutput(error.stderr);
    throw error;
  }
}

function isReadableExtension(filePath: string): boolean {
  return READABLE_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function normalizeLineEndings(value: string): string {
  return value.replace(/\r\n?/g, '\n');
}

function normalizeFilePath(value: string): string {
  return value.replace(/\\/g, '/').trim();
}

/** 设计器模型必须是 JSON object；字符串形态多为二次 JSON.stringify 所致，须在入口给出可指导的中文错误。 */
function assertDesignerProjectShape(value: unknown, label: string): asserts value is object {
  if (value === null || value === undefined) return;
  if (Array.isArray(value) || typeof value !== 'object') {
    const received = Array.isArray(value) ? 'array' : typeof value;
    throw new Error(`${label} 必须是 JSON object，收到 ${received}。（常见误因：把设计器模型二次 JSON.stringify 后作为字符串传入；请直接传对象或省略该参数由服务端按 projectId 自动读取。）`);
  }
}

/** 行级增量替换：行号 1 起、含端点；endLine 缺省等于 startLine；空 newText 表示删除该区间。 */
function applyLineEdits(
  currentContent: string,
  edits: Array<{ startLine: number; endLine?: number; newText: string }>,
  filePath: string
): string {
  const lines = currentContent.split('\n');
  const normalized = edits.map((edit, index) => {
    if (!edit || typeof edit !== 'object') throw new Error(`${filePath} 的 edits[${index}] 不是对象。`);
    const startLine = Number(edit.startLine);
    const endLine = edit.endLine === undefined ? startLine : Number(edit.endLine);
    if (!Number.isInteger(startLine) || startLine < 1) throw new Error(`${filePath} 的 edits[${index}].startLine 必须是从 1 开始的整数。`);
    if (!Number.isInteger(endLine) || endLine < startLine) throw new Error(`${filePath} 的 edits[${index}].endLine 必须不小于 startLine。`);
    if (typeof edit.newText !== 'string') throw new Error(`${filePath} 的 edits[${index}].newText 必须是字符串。`);
    if (startLine > lines.length + 1 || endLine > lines.length) {
      throw new Error(`${filePath} 的 edits[${index}] 行区间 ${startLine}-${endLine} 超出当前文件行数（${lines.length}）。`);
    }
    return { startLine, endLine, newText: edit.newText };
  });
  // 先按 startLine 排序再逐对比较：交错提交（如 [1-8, 20-25, 3-5]）若按调用方顺序只比相邻对会漏检，
  // 而降序应用会把未检出的重叠区间变成静默错位替换。
  const ordered = [...normalized].sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine);
  for (let i = 1; i < ordered.length; i += 1) {
    if (ordered[i].startLine <= ordered[i - 1].endLine) {
      throw new Error(`${filePath} 的 edits 行区间存在重叠（${ordered[i - 1].startLine}-${ordered[i - 1].endLine} 与 ${ordered[i].startLine}-${ordered[i].endLine}），请按顺序拆分为不重叠区间。`);
    }
  }
  // 降序应用，避免先替换导致后续行号漂移。
  for (const edit of [...normalized].sort((a, b) => b.startLine - a.startLine)) {
    const replacement = edit.newText === '' ? [] : edit.newText.split('\n');
    lines.splice(edit.startLine - 1, edit.endLine - edit.startLine + 1, ...replacement);
  }
  return lines.join('\n');
}

function sanitizeFilename(value: string): string {
  return value.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 80) || 'window-preview';
}
