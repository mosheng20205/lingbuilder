/**
 * LingBuilder 工作台商业化设计系统与外观主题服务
 * 
 * 定义 4 套商业皮肤预设、4 套强调色与 3 档动效偏好，
 * 并提供 DOM 根级外观属性同步函数。
 */

export type WorkbenchThemePreset = 'dark' | 'midnight' | 'graphite' | 'light';

export interface WorkbenchThemePresetOption {
  readonly id: WorkbenchThemePreset;
  readonly label: string;
  readonly englishLabel: string;
  readonly description: string;
  readonly isDark: boolean;
}

export const WORKBENCH_THEME_PRESETS: readonly WorkbenchThemePresetOption[] = [
  {
    id: 'dark',
    label: '曜石深空',
    englishLabel: 'Obsidian',
    description: '深邃高对比的曜石黑底色，现代科技感主视觉（默认）。',
    isDark: true
  },
  {
    id: 'midnight',
    label: '极光午夜',
    englishLabel: 'Aurora',
    description: '深蓝灰与暗夜极光色调，柔和防疲劳。',
    isDark: true
  },
  {
    id: 'graphite',
    label: '石墨经典',
    englishLabel: 'Graphite',
    description: '中性深石墨灰阶，沉稳内敛。',
    isDark: true
  },
  {
    id: 'light',
    label: '瓷白极简',
    englishLabel: 'Porcelain',
    description: '纯净透亮的明亮界面，高清晰度办公体验。',
    isDark: false
  }
] as const;

export function isDarkTheme(theme: string | null | undefined): boolean {
  return theme !== 'light';
}

export type WorkbenchAccentColor = 'cobalt' | 'indigo' | 'emerald' | 'amber';

export interface WorkbenchAccentOption {
  readonly id: WorkbenchAccentColor;
  readonly label: string;
  readonly englishLabel: string;
  readonly hex: string;
  readonly description: string;
}

export const WORKBENCH_ACCENT_COLORS: readonly WorkbenchAccentOption[] = [
  {
    id: 'cobalt',
    label: '科技钴蓝',
    englishLabel: 'Cobalt',
    hex: '#2589ff',
    description: '经典专业科技蓝，冷静清晰（默认）。'
  },
  {
    id: 'indigo',
    label: '星云靛紫',
    englishLabel: 'Indigo',
    hex: '#6366f1',
    description: '优雅深邃的靛紫色，富有创造力。'
  },
  {
    id: 'emerald',
    label: '翡翠矩阵',
    englishLabel: 'Emerald',
    hex: '#10b981',
    description: '清新现代的生机绿，专注舒适。'
  },
  {
    id: 'amber',
    label: '流金琥珀',
    englishLabel: 'Amber',
    hex: '#f59e0b',
    description: '温暖活力的琥珀金色，醒目雅致。'
  }
] as const;

export type WorkbenchMotionPreference = 'full' | 'subtle' | 'reduced';

export interface WorkbenchMotionOption {
  readonly id: WorkbenchMotionPreference;
  readonly label: string;
  readonly description: string;
}

export const WORKBENCH_MOTION_PREFERENCES: readonly WorkbenchMotionOption[] = [
  {
    id: 'full',
    label: '完整动效',
    description: '流畅的弹簧物理动效与平滑过渡（默认）。'
  },
  {
    id: 'subtle',
    label: '微弱动效',
    description: '缩短过渡时长，保留轻量反馈。'
  },
  {
    id: 'reduced',
    label: '减少动态',
    description: '最小化视觉跳动与位移，适合高专注或辅助功能需求。'
  }
] as const;

export interface WorkbenchAppearanceOptions {
  theme?: WorkbenchThemePreset | string | null;
  accent?: WorkbenchAccentColor | string | null;
  motion?: WorkbenchMotionPreference | string | null;
}

/**
 * 在 document.body 上同步主题类名与外观 dataset 属性。
 * 
 * 同步属性：
 * - class: theme-dark / theme-light
 * - data-theme-preset: dark | midnight | graphite | light
 * - data-accent: cobalt | indigo | emerald | amber
 * - data-motion: full | subtle | reduced
 */
export function applyWorkbenchAppearanceToDocument(options: WorkbenchAppearanceOptions = {}): void {
  if (typeof document === 'undefined') return;
  const body = document.body;
  if (!body) return;

  const rawTheme = options.theme || 'dark';
  const theme: WorkbenchThemePreset = (
    rawTheme === 'midnight' || rawTheme === 'graphite' || rawTheme === 'light'
  ) ? rawTheme : 'dark';

  const rawAccent = options.accent || 'cobalt';
  const accent: WorkbenchAccentColor = (
    rawAccent === 'indigo' || rawAccent === 'emerald' || rawAccent === 'amber'
  ) ? rawAccent : 'cobalt';

  const rawMotion = options.motion || 'full';
  const motion: WorkbenchMotionPreference = (
    rawMotion === 'subtle' || rawMotion === 'reduced'
  ) ? rawMotion : 'full';

  const isDark = isDarkTheme(theme);
  body.classList.toggle('theme-dark', isDark);
  body.classList.toggle('theme-light', !isDark);
  body.setAttribute('data-theme-preset', theme);
  body.setAttribute('data-accent', accent);
  body.setAttribute('data-motion', motion);

  const root = document.documentElement;
  if (root) {
    root.classList.toggle('theme-dark', isDark);
    root.classList.toggle('theme-light', !isDark);
    root.setAttribute('data-theme-preset', theme);
    root.setAttribute('data-accent', accent);
    root.setAttribute('data-motion', motion);
  }
}
