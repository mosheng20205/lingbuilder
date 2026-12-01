import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_BUILD_DIRECTORY_TEMPLATE, DEFAULT_GENERATED_SOURCE_DIRECTORY_TEMPLATE, validateBuildPathTemplate } from './buildPathService';

export type BuildMode = 'Debug' | 'Release';
export type BuildArchitecture = 'Win32' | 'x64';
export interface BuildConfiguration {
  schemaVersion: 1;
  mode: BuildMode;
  architecture: BuildArchitecture;
  /** 工作区默认构建目录模板（工作区相对，支持 $(ProjectId) 等宏）；未设置时使用内置缺省。 */
  buildDirectory?: string;
  /** 工作区默认可复制生成源码目录模板；未设置时使用内置缺省。 */
  generatedSourceDirectory?: string;
}
export const DEFAULT_BUILD_CONFIGURATION: BuildConfiguration = { schemaVersion: 1, mode: 'Debug', architecture: 'Win32' };
export interface ModuleCompatibleBuildConfiguration {
  configuration: BuildConfiguration;
  changed: boolean;
  messages: string[];
}

const MODULE_ARCHITECTURE_REQUIREMENTS: Readonly<Record<string, BuildArchitecture>> = {
  'lingbuilder.cef3.browser': 'x64',
  'lingbuilder.fbro.browser': 'x64',
  'lingbuilder.opencv': 'x64',
  // 微信 OCR 组件只有 64 位（微信 4.x 无 32 位组件）：Win32 构建能编过，但每条 OCR 命令
  // 只会返回「仅支持 64 位程序」的中文错误。标准工厂给这类内置模块同时声明了双架构 target
  // （否则单架构内置模块会在生成期断链），所以构建架构拦不住它，只能靠这里在 F5 前自动切。
  'lingbuilder.ocr': 'x64',
  'lingbuilder.myfox': 'x64'
};

const MODULE_ARCHITECTURE_LABELS: Readonly<Record<string, string>> = {
  'lingbuilder.cef3.browser': 'CEF3 浏览器模块',
  'lingbuilder.fbro.browser': 'FBro 浏览器模块',
  'lingbuilder.opencv': 'OpenCV 模块',
  'lingbuilder.ocr': '微信OCR识别模块',
  'lingbuilder.myfox': 'MyFox 后台浏览器自动化模块'
};

export class BuildConfigurationService {
  private readonly filePath: string;
  constructor(private readonly workspaceRoot: string) { this.filePath = path.join(workspaceRoot, '.lingbuilder', 'build-configuration.json'); }
  async read(): Promise<BuildConfiguration> {
    try { return validateBuildConfiguration(JSON.parse(await fs.readFile(this.filePath, 'utf8'))); }
    catch (error: any) { if (error?.code === 'ENOENT' || error instanceof SyntaxError) return { ...DEFAULT_BUILD_CONFIGURATION }; throw error; }
  }
  async write(value: unknown): Promise<BuildConfiguration> {
    const configuration = validateBuildConfiguration(value);
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.${process.pid}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(configuration, null, 2), 'utf8'); await fs.rename(temporary, this.filePath);
    return configuration;
  }

  async ensureCompatibleWithModules(moduleIds: readonly string[]): Promise<ModuleCompatibleBuildConfiguration> {
    const resolved = resolveModuleCompatibleBuildConfiguration(await this.read(), moduleIds);
    if (resolved.changed) await this.write(resolved.configuration);
    return resolved;
  }
}

export function resolveModuleCompatibleBuildConfiguration(
  configuration: BuildConfiguration,
  moduleIds: readonly string[]
): ModuleCompatibleBuildConfiguration {
  const requiredArchitectures = new Set(moduleIds.map(moduleId => MODULE_ARCHITECTURE_REQUIREMENTS[moduleId]).filter(Boolean));
  if (requiredArchitectures.size === 0) {
    return { configuration: { ...configuration }, changed: false, messages: [] };
  }
  if (requiredArchitectures.size > 1) {
    throw new Error(`已启用模块要求互不兼容的构建架构：${[...requiredArchitectures].join('、')}。`);
  }
  const architecture = [...requiredArchitectures][0];
  if (architecture === configuration.architecture) {
    return { configuration: { ...configuration }, changed: false, messages: [] };
  }
  return {
    configuration: { ...configuration, architecture },
    changed: true,
    messages: [`${MODULE_ARCHITECTURE_LABELS[moduleIds.find(moduleId => MODULE_ARCHITECTURE_REQUIREMENTS[moduleId] === architecture) || ''] || '当前模块'}仅支持 ${architecture}，构建架构已自动从 ${configuration.architecture} 切换为 ${architecture}。`]
  };
}

export function validateBuildConfiguration(value: any): BuildConfiguration {
  if (!value || (value.mode !== 'Debug' && value.mode !== 'Release') || (value.architecture !== 'Win32' && value.architecture !== 'x64')) {
    throw new Error('构建配置必须为 Debug/Release 和 Win32/x64 的有效组合。');
  }
  const result: BuildConfiguration = { schemaVersion: 1, mode: value.mode, architecture: value.architecture };
  const buildDirectory = typeof value.buildDirectory === 'string' ? validateBuildPathTemplate(value.buildDirectory, '构建目录', DEFAULT_BUILD_DIRECTORY_TEMPLATE) : '';
  const generatedSourceDirectory = typeof value.generatedSourceDirectory === 'string'
    ? validateBuildPathTemplate(value.generatedSourceDirectory, '生成源码目录', DEFAULT_GENERATED_SOURCE_DIRECTORY_TEMPLATE)
    : '';
  if (typeof value.buildDirectory === 'string' && value.buildDirectory.trim()) result.buildDirectory = buildDirectory;
  if (typeof value.generatedSourceDirectory === 'string' && value.generatedSourceDirectory.trim()) result.generatedSourceDirectory = generatedSourceDirectory;
  return result;
}

export function getBuildCompilerFlags(configuration: BuildConfiguration, compiler: 'msvc' | 'g++' | 'clang++'): string[] {
  const debug = configuration.mode === 'Debug';
  // /bigobj 常开：x64 Debug（/Zi + /RTC1）下约 2MB 的 main.cpp 会产生超过 COFF 65,535 节
  // 上限的展开信息（C1128），该开关只提高节数上限，不影响语义、优化与调试信息。
  if (compiler === 'msvc') return debug
    ? ['/Od', '/Zi', '/D_DEBUG', '/RTC1', '/MDd', '/bigobj']
    // /Gy 显式化：/O2 虽隐含函数级 COMDAT，但显式写出保证显式 /OPT:REF /OPT:ICF
    // 链接参数在 /O 被单独调整时仍能按函数剔除无引用运行时（体积瘦身依赖此组合）。
    : ['/O2', '/Gy', '/DNDEBUG', '/GL', '/MD', '/bigobj'];
  const architecture = configuration.architecture === 'x64' ? '-m64' : '-m32';
  return debug ? [architecture, '-O0', '-g', '-D_DEBUG'] : [architecture, '-O2', '-DNDEBUG'];
}

export const getModuleTargetId = (configuration: BuildConfiguration) => `windows-msvc-${configuration.architecture === 'x64' ? 'x64' : 'win32'}`;
export const getBuildOutputSegment = (configuration: BuildConfiguration) => path.join(configuration.architecture, configuration.mode);
