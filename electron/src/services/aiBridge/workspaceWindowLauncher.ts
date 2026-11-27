import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

/**
 * AI Bridge 侧「为新工作区拉起独立 IDE 窗口」的启动计划构造器。
 *
 * 与主进程 moduleDemoService / workspaceService 的同名机制同一语义：
 * - 子进程带 LINGBUILDER_REC_USER_DATA 独立 userData，不经过主实例单实例锁；
 * - userData 目录按工作区绝对路径稳定哈希，同一工作区重复拉起会撞该实例目录
 *   自己的单实例锁、把焦点交回已开窗口，天然防重复开；
 * - 父进程环境必须剥掉 ELECTRON_RUN_AS_NODE——IDE 托管桥正是以该变量被 Electron
 *   以 node 模式拉起的，原样继承会把新窗口也变成无界面的 node 进程。
 *
 * 与主进程的差异：Bridge 是纯 Node/Electron-node 子进程，没有 app 对象，
 * IDE 可执行文件路径靠解析链（显式环境变量 → ELECTRON_RUN_AS_NODE → cli 入口反推）。
 */

export interface WorkspaceWindowLaunchPlan {
  command: string;
  args: string[];
  /** 传给新 IDE 进程的完整环境（父环境剥 ELECTRON_RUN_AS_NODE + 注入独立 userData）。 */
  env: NodeJS.ProcessEnv;
  /** true = 打包版形态（exe 自带应用）；false = 开发态形态（electron.exe + app 目录参数）。 */
  packaged: boolean;
  /** 本实例独立 userData 目录（按工作区路径稳定哈希）。 */
  userDataDir: string;
}

/** IDE 可执行文件解析结果：packaged=false 时 appPath 是开发态应用目录（electron.exe 的位置参数）。 */
export interface IdeExecutableResolution {
  executablePath: string;
  appPath?: string;
  packaged: boolean;
}

/**
 * 解析「能拉起 IDE GUI 的可执行文件」。
 * 解析链：
 * 1. LINGBUILDER_EXECUTABLE_PATH（IDE 托管桥由 aiBridgeManagerService 注入；独立 CLI 用户可设）；
 *    配 LINGBUILDER_APP_PATH（开发态应用目录）区分打包/开发形态。
 * 2. ELECTRON_RUN_AS_NODE=1 → 本进程正被 Electron 以 node 模式拉起，process.execPath 即
 *    Electron/打包版 exe；再按 cli 入口（argv[1]）判打包（app.asar）或开发（dist/cli.cjs）形态。
 * 3. 其余（普通 node 跑独立 CLI）→ 无法定位 GUI exe，中文报错给修法。
 */
export function resolveIdeExecutableCandidate(input?: {
  env?: NodeJS.ProcessEnv;
  execPath?: string;
  cliEntryPath?: string;
}): IdeExecutableResolution | { error: string } {
  const env = input?.env || process.env;
  const execPath = input?.execPath || process.execPath;
  const cliEntryPath = input?.cliEntryPath !== undefined ? input.cliEntryPath : (process.argv[1] || '');

  const explicitExecutable = env.LINGBUILDER_EXECUTABLE_PATH?.trim();
  if (explicitExecutable) {
    const explicitAppPath = env.LINGBUILDER_APP_PATH?.trim();
    if (explicitAppPath) {
      return { executablePath: explicitExecutable, appPath: explicitAppPath, packaged: false };
    }
    return { executablePath: explicitExecutable, packaged: true };
  }

  if (env.ELECTRON_RUN_AS_NODE === '1' && cliEntryPath) {
    // 打包版：cli 入口在 resources/app.asar 内，execPath 即 LingBuilder.exe。
    if (cliEntryPath.toLowerCase().includes('app.asar')) {
      return { executablePath: execPath, packaged: true };
    }
    // 开发态：cli 入口是 <应用目录>/dist/cli.cjs，app 目录上推两级。
    if (/[/\\]dist[/\\]cli\.cjs$/iu.test(cliEntryPath)) {
      return { executablePath: execPath, appPath: path.resolve(cliEntryPath, '..', '..'), packaged: false };
    }
  }

  return {
    error: '无法定位 LingBuilder IDE 可执行文件（当前 AI Bridge 是独立 CLI 进程，不带 GUI 宿主信息）。'
      + '修法：设置环境变量 LINGBUILDER_EXECUTABLE_PATH 指向 LingBuilder.exe（打包版）或 electron.exe 并配 LINGBUILDER_APP_PATH（开发态应用目录）后重启 AI Bridge。'
  };
}

/** 独立 userData 根：例程实例走主进程 userData，Bridge 拉起的临时工作区实例放系统临时目录。 */
export function defaultWorkspaceWindowUserDataRoot(): string {
  return path.join(os.tmpdir(), 'lingbuilder-workspace-windows');
}

/** 同一工作区路径稳定哈希出同一实例目录，防重复开（与主进程 windowUserDataRoot 同一口径）。 */
export function workspaceWindowUserDataDir(workspacePath: string, userDataRoot?: string): string {
  const digest = crypto.createHash('sha1').update(path.resolve(workspacePath)).digest('hex').slice(0, 16);
  return path.join(userDataRoot || defaultWorkspaceWindowUserDataRoot(), digest);
}

/**
 * 组装启动计划。packaged：`<exe> --workspace <路径> --new-window`；
 * 开发态：`<electron.exe> <应用目录> --workspace <路径> --new-window --managed-dev-server`。
 * 开发态带 --managed-dev-server 与主进程「在新窗口打开工作区」的子进程形态一致（main.ts 按它接管开发服务）。
 */
export function buildWorkspaceWindowLaunchPlan(input: {
  workspacePath: string;
  resolution: IdeExecutableResolution;
  userDataDir?: string;
  parentEnv?: NodeJS.ProcessEnv;
}): WorkspaceWindowLaunchPlan {
  const { resolution } = input;
  const userDataDir = input.userDataDir || workspaceWindowUserDataDir(input.workspacePath);
  const args = [
    ...(resolution.packaged ? [] : [resolution.appPath || '']),
    '--workspace', path.resolve(input.workspacePath),
    '--new-window',
    ...(resolution.packaged ? [] : ['--managed-dev-server'])
  ];
  // 剥 ELECTRON_RUN_AS_NODE：新窗口必须是 GUI 进程，绝不能继承 node 模式。
  const { ELECTRON_RUN_AS_NODE: _stripped, ...restEnv } = input.parentEnv || process.env;
  return {
    command: resolution.executablePath,
    args,
    env: { ...restEnv, LINGBUILDER_REC_USER_DATA: userDataDir },
    packaged: resolution.packaged,
    userDataDir
  };
}
