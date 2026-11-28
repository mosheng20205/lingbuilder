import path from 'node:path';

import {
  validateShortcutOverrides,
  WORKBENCH_DEFAULT_COMMAND_BINDINGS
} from '../commands';
import { LINGCPP_TOKEN_COLOR_PRESETS } from '../lingCpp/semanticTheme';
import { ConfigurationService } from './configurationService';
import { createJsonFileConfigurationStorageAdapter } from './storageAdapters';
import {
  ConfigurationDiagnostic,
  ConfigurationInspection,
  ConfigurationPersistenceError,
  ConfigurationSchema,
  ConfigurationTarget,
  ConfigurationValidationError,
  ConfigurationValue
} from './types';

export const WORKBENCH_CONFIGURATION_KEYS = [
  'editor.fontSize',
  'editor.experienceMode',
  'editor.tokenTheme',
  'editor.tokenColorOverrides',
  'files.autoSave',
  'files.autoSaveDelay',
  'updates.autoCheck',
  'updates.skippedVersion',
  'workbench.colorTheme',
  'workbench.accentColor',
  'workbench.ui.motion',
  'workbench.sidebar.visible',
  'workbench.sidebar.width',
  'workbench.sidebar.fontSize',
  'workbench.panel.visible',
  'workbench.panel.fontSize',
  'keyboard.shortcuts'
] as const;

export type WorkbenchConfigurationKey = typeof WORKBENCH_CONFIGURATION_KEYS[number];

export type WorkbenchConfigurationCategory = '编辑器' | '编辑器颜色' | '工作台' | '更新' | '键盘快捷键';

export interface WorkbenchConfigurationEnumOption {
  value: string;
  label: string;
  description: string;
}

export interface WorkbenchConfigurationMetadata {
  key: WorkbenchConfigurationKey;
  category: WorkbenchConfigurationCategory;
  title: string;
  description: string;
  targets: readonly ConfigurationTarget[];
  enumOptions?: readonly WorkbenchConfigurationEnumOption[];
  minimum?: number;
  maximum?: number;
}

export const WORKBENCH_CONFIGURATION_SCHEMA: ConfigurationSchema = {
  'editor.fontSize': {
    type: 'integer',
    default: 13,
    minimum: 10,
    maximum: 24,
    description: '中文代码编辑器字号，单位为像素。'
  },
  'editor.experienceMode': {
    type: 'string',
    default: 'beginner',
    enum: ['beginner', 'professional', 'native'],
    description: '中文代码编辑器的使用体验模式。'
  },
  'editor.tokenTheme': {
    type: 'string',
    default: 'default',
    enum: LINGCPP_TOKEN_COLOR_PRESETS.map(preset => preset.id),
    description: '中文代码编辑器的令牌配色主题（新手结构编辑器与专业编辑器共用）。'
  },
  'editor.tokenColorOverrides': {
    type: 'object',
    default: {},
    additionalProperties: {
      type: 'string',
      minLength: 7,
      maxLength: 7,
      pattern: '^#[0-9a-fA-F]{6}$'
    },
    description: '令牌角色的自定义颜色覆盖，键为「角色.light/dark」，值为 #rrggbb 十六进制颜色。'
  },
  'files.autoSave': {
    type: 'string', default: 'off', enum: ['off', 'afterDelay'],
    description: '是否在编辑停止一段时间后自动保存。'
  },
  'files.autoSaveDelay': {
    type: 'integer', default: 1200, minimum: 300, maximum: 10000,
    description: '自动保存延迟，单位为毫秒。'
  },
  'updates.autoCheck': {
    type: 'boolean', default: true,
    description: '启动及运行期间自动联网检查更新；关闭后仍可在帮助菜单手动检查。'
  },
  'updates.skippedVersion': {
    type: 'string', default: '', maxLength: 40,
    description: '用户选择跳过的稳定版版本号；该版本只保留标题栏徽标提示，不再弹窗打扰。'
  },
  'workbench.colorTheme': {
    type: 'string',
    default: 'dark',
    enum: ['dark', 'midnight', 'graphite', 'light'],
    description: '工作台当前使用的颜色主题（曜石深空、极光午夜、石墨经典、瓷白极简）。'
  },
  'workbench.accentColor': {
    type: 'string',
    default: 'cobalt',
    enum: ['cobalt', 'indigo', 'emerald', 'amber'],
    description: '工作台主强调色预设（科技钴蓝、星云靛紫、翡翠矩阵、流金琥珀）。'
  },
  'workbench.ui.motion': {
    type: 'string',
    default: 'full',
    enum: ['full', 'subtle', 'reduced'],
    description: '工作台界面动效偏好（完整动效、微弱动效、减少动态）。'
  },
  'workbench.sidebar.visible': {
    type: 'boolean',
    default: true,
    description: '是否显示左侧资源管理器。'
  },
  'workbench.sidebar.width': {
    type: 'integer',
    default: 264,
    minimum: 160,
    maximum: 600,
    description: '左侧解决方案资源管理器的宽度，单位为像素。'
  },
  'workbench.sidebar.fontSize': {
    type: 'integer',
    default: 13,
    minimum: 10,
    maximum: 20,
    description: '左侧解决方案树行文字的字号，单位为像素。'
  },
  'workbench.panel.visible': {
    type: 'boolean',
    default: false,
    description: '是否显示底部面板。默认收起，为编辑器保留主要工作空间。'
  },
  'workbench.panel.fontSize': {
    type: 'integer',
    default: 12,
    minimum: 10,
    maximum: 20,
    description: '底部面板输出与调试日志正文的字号，单位为像素。'
  },
  'keyboard.shortcuts': {
    type: 'object',
    default: {},
    additionalProperties: {
      type: 'string',
      minLength: 1,
      pattern: '^(?:(?=.*(?:Ctrl|Meta|Alt)\\+)(?:(?:Ctrl|Meta|Alt|Shift)\\+)+[^+\\s]+|(?:Shift\\+)?F(?:[1-9]|1\\d|2[0-4]))$'
    },
    description: '命令标识到快捷键文本的自定义映射。'
  }
};

const USER_AND_WORKSPACE_TARGETS = ['user', 'workspace'] as const;
const USER_ONLY_TARGETS = ['user'] as const;

export const WORKBENCH_CONFIGURATION_METADATA: readonly WorkbenchConfigurationMetadata[] = [
  {
    key: 'editor.fontSize',
    category: '编辑器',
    title: '编辑器字号',
    description: '设置中文代码编辑器字号（10-24 像素）。',
    targets: USER_AND_WORKSPACE_TARGETS,
    minimum: 10,
    maximum: 24
  },
  {
    key: 'editor.experienceMode',
    category: '编辑器',
    title: '编辑器体验模式',
    description: '选择新手、专业 Monaco 编辑器或原生 C++ 预览体验。',
    targets: USER_AND_WORKSPACE_TARGETS,
    enumOptions: [
      { value: 'beginner', label: '新手', description: '提供结构化中文代码编辑与引导。' },
      { value: 'professional', label: '专业', description: '使用完整 Monaco 中文代码编辑器。' },
      { value: 'native', label: '原生预览', description: '查看确定性生成的原生 C++ 结果。' }
    ]
  },
  {
    key: 'editor.tokenTheme',
    category: '编辑器颜色',
    title: '编辑器配色主题',
    description: '选择新手结构编辑器与专业编辑器共用的令牌配色主题；可在下方逐色自定义覆盖。',
    targets: USER_AND_WORKSPACE_TARGETS,
    enumOptions: LINGCPP_TOKEN_COLOR_PRESETS.map(preset => ({
      value: preset.id,
      label: preset.label,
      description: preset.description
    }))
  },
  {
    key: 'editor.tokenColorOverrides',
    category: '编辑器颜色',
    title: '编辑器自定义令牌颜色',
    description: '按「角色.light / 角色.dark」覆盖当前主题的单个颜色（#rrggbb）；留空表示沿用主题色。',
    targets: USER_AND_WORKSPACE_TARGETS
  },
  {
    key: 'files.autoSave', category: '编辑器', title: '自动保存',
    description: '选择关闭或在编辑停止后保存。', targets: USER_AND_WORKSPACE_TARGETS,
    enumOptions: [
      { value: 'off', label: '关闭', description: '仅手动保存。' },
      { value: 'afterDelay', label: '延迟后', description: '在指定延迟后自动保存。' }
    ]
  },
  {
    key: 'files.autoSaveDelay', category: '编辑器', title: '自动保存延迟',
    description: '自动保存前等待的毫秒数（300-10000）。', targets: USER_AND_WORKSPACE_TARGETS,
    minimum: 300, maximum: 10000
  },
  {
    key: 'updates.autoCheck', category: '更新', title: '自动检查更新',
    description: '启动及运行期间自动联网检查更新；关闭后可在「帮助 → 检查更新」手动检查。',
    targets: USER_ONLY_TARGETS
  },
  {
    key: 'updates.skippedVersion', category: '更新', title: '已跳过的稳定版版本号',
    description: '在更新提示中选择「跳过此版本」时自动记录；该版本不再弹窗，只保留标题栏徽标。',
    targets: USER_ONLY_TARGETS
  },
  {
    key: 'workbench.colorTheme',
    category: '工作台',
    title: '颜色主题',
    description: '选择工作台外观皮肤：曜石深空（默认）、极光午夜、石墨经典或瓷白极简。',
    targets: USER_AND_WORKSPACE_TARGETS,
    enumOptions: [
      { value: 'dark', label: '曜石深空', description: '深邃高对比的曜石黑底色，现代科技感主视觉（默认）。' },
      { value: 'midnight', label: '极光午夜', description: '深蓝灰与暗夜极光色调，柔和防疲劳。' },
      { value: 'graphite', label: '石墨经典', description: '中性深石墨灰阶，沉稳内敛。' },
      { value: 'light', label: '瓷白极简', description: '纯净透亮的明亮界面，高清晰度办公体验。' }
    ]
  },
  {
    key: 'workbench.accentColor',
    category: '工作台',
    title: '强调色',
    description: '选择工作台按钮、选中态与光标的强调色预设。',
    targets: USER_AND_WORKSPACE_TARGETS,
    enumOptions: [
      { value: 'cobalt', label: '科技钴蓝', description: '经典专业科技蓝，冷静清晰（默认）。' },
      { value: 'indigo', label: '星云靛紫', description: '优雅深邃的靛紫色，富有创造力。' },
      { value: 'emerald', label: '翡翠矩阵', description: '清新现代的生机绿，专注舒适。' },
      { value: 'amber', label: '流金琥珀', description: '温暖活力的琥珀金色，醒目雅致。' }
    ]
  },
  {
    key: 'workbench.ui.motion',
    category: '工作台',
    title: '动效偏好',
    description: '控制界面弹窗、下拉与切换的动画强度。',
    targets: USER_AND_WORKSPACE_TARGETS,
    enumOptions: [
      { value: 'full', label: '完整动效', description: '流畅的弹簧物理动效与平滑过渡（默认）。' },
      { value: 'subtle', label: '微弱动效', description: '缩短过渡时长，保留轻量反馈。' },
      { value: 'reduced', label: '减少动态', description: '最小化视觉跳动与位移，适合高专注或辅助功能需求。' }
    ]
  },
  {
    key: 'workbench.sidebar.visible',
    category: '工作台',
    title: '显示侧边栏',
    description: '控制左侧资源管理器是否可见。',
    targets: USER_AND_WORKSPACE_TARGETS
  },
  {
    key: 'workbench.sidebar.width',
    category: '工作台',
    title: '侧边栏宽度',
    description: '设置左侧解决方案资源管理器的宽度（160-600 像素）。',
    targets: USER_AND_WORKSPACE_TARGETS,
    minimum: 160,
    maximum: 600
  },
  {
    key: 'workbench.sidebar.fontSize',
    category: '工作台',
    title: '资源管理器字号',
    description: '设置左侧解决方案树文字的大小（10-20 像素）。',
    targets: USER_AND_WORKSPACE_TARGETS,
    minimum: 10,
    maximum: 20
  },
  {
    key: 'workbench.panel.visible',
    category: '工作台',
    title: '显示底部面板',
    description: '控制终端、输出和问题等底部面板是否可见；默认按需打开。',
    targets: USER_AND_WORKSPACE_TARGETS
  },
  {
    key: 'workbench.panel.fontSize',
    category: '工作台',
    title: '底部面板字号',
    description: '设置输出、调试日志等底部面板正文文字的大小（10-20 像素）。',
    targets: USER_AND_WORKSPACE_TARGETS,
    minimum: 10,
    maximum: 20
  },
  {
    key: 'keyboard.shortcuts',
    category: '键盘快捷键',
    title: '自定义快捷键',
    description: '使用命令标识为键、快捷键文本为值的对象覆盖默认快捷键。',
    targets: USER_AND_WORKSPACE_TARGETS
  }
];

export interface WorkbenchConfigurationSnapshotItem {
  metadata: WorkbenchConfigurationMetadata;
  inspection: ConfigurationInspection;
}

export interface WorkbenchConfigurationSnapshot {
  schemaVersion: 1;
  settings: WorkbenchConfigurationSnapshotItem[];
  diagnostics: ConfigurationDiagnostic[];
}

export function getWorkbenchConfigurationMutationTarget(
  snapshot: WorkbenchConfigurationSnapshot | null | undefined,
  key: WorkbenchConfigurationKey,
  fallback: ConfigurationTarget = 'user'
): ConfigurationTarget {
  const inspection = snapshot?.settings.find(item => item.metadata.key === key)?.inspection;
  return inspection?.workspaceValue !== undefined ? 'workspace' : fallback;
}

export interface WorkbenchConfigurationServiceOptions {
  workspaceRoot: string;
  userSettingsPath: string;
}

interface WorkbenchConfigurationPaths {
  workspaceRoot: string;
  workspaceSettingsPath: string;
  userSettingsPath: string;
}

export class WorkbenchConfigurationService extends ConfigurationService {
  readonly workspaceRoot: string;
  readonly workspaceSettingsPath: string;
  readonly userSettingsPath: string;

  constructor(paths: WorkbenchConfigurationPaths) {
    super({
      schema: WORKBENCH_CONFIGURATION_SCHEMA,
      userStorage: createJsonFileConfigurationStorageAdapter({
        id: 'workbench-user-settings',
        resolveFilePath: () => paths.userSettingsPath
      }),
      workspaceStorage: createJsonFileConfigurationStorageAdapter({
        id: 'workbench-workspace-settings',
        resolveFilePath: () => paths.workspaceSettingsPath
      })
    });
    this.workspaceRoot = paths.workspaceRoot;
    this.workspaceSettingsPath = paths.workspaceSettingsPath;
    this.userSettingsPath = paths.userSettingsPath;
  }

  snapshot(): WorkbenchConfigurationSnapshot {
    return {
      schemaVersion: 1,
      settings: WORKBENCH_CONFIGURATION_METADATA.map(metadata => ({
        metadata: cloneMetadata(metadata),
        inspection: this.inspect(metadata.key)
      })),
      diagnostics: this.getDiagnostics()
    };
  }

  serializeSnapshot(space?: number): string {
    return JSON.stringify(this.snapshot(), null, space);
  }

  get<T extends ConfigurationValue = ConfigurationValue>(key: WorkbenchConfigurationKey): T {
    return super.get<T>(key);
  }

  inspect<T extends ConfigurationValue = ConfigurationValue>(key: WorkbenchConfigurationKey): ConfigurationInspection<T> {
    return super.inspect<T>(key);
  }

  async update(
    key: WorkbenchConfigurationKey,
    value: ConfigurationValue,
    target: ConfigurationTarget
  ): Promise<void> {
    let nextValue = value;
    if (
      key === 'keyboard.shortcuts'
      && isStringRecord(value)
      && Object.values(value).every(shortcut => shortcut.trim().length > 0)
    ) {
      const validation = validateShortcutOverrides(value, WORKBENCH_DEFAULT_COMMAND_BINDINGS);
      const details = Array.from(new Set(Object.entries(validation.errors).map(
        ([commandId, message]) => `${commandId}：${message}`
      )));
      if (details.length > 0) throw new ConfigurationValidationError(key, details);
      nextValue = validation.normalized;
    }
    await super.update(key, nextValue, target);
  }

  async delete(key: WorkbenchConfigurationKey, target: ConfigurationTarget): Promise<void> {
    await super.delete(key, target);
  }
}

export function createWorkbenchConfigurationService(
  options: WorkbenchConfigurationServiceOptions
): WorkbenchConfigurationService {
  const workspaceRoot = validateAbsolutePath(options?.workspaceRoot, '工作区根目录');
  const userSettingsPath = validateAbsolutePath(options?.userSettingsPath, '用户设置文件');
  const workspaceSettingsPath = path.join(workspaceRoot, '.lingbuilder', 'settings.json');

  return new WorkbenchConfigurationService({
    workspaceRoot,
    workspaceSettingsPath,
    userSettingsPath
  });
}

function validateAbsolutePath(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0') || !path.isAbsolute(value)) {
    throw new ConfigurationPersistenceError(
      'UNSAFE_PATH',
      `${label}必须是有效的绝对路径。`
    );
  }
  return path.resolve(value);
}

function cloneMetadata(metadata: WorkbenchConfigurationMetadata): WorkbenchConfigurationMetadata {
  return {
    ...metadata,
    targets: [...metadata.targets],
    enumOptions: metadata.enumOptions?.map(option => ({ ...option }))
  };
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return Boolean(value)
    && typeof value === 'object'
    && !Array.isArray(value)
    && Object.values(value as Record<string, unknown>).every(item => typeof item === 'string');
}
