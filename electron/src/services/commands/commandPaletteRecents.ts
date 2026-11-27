/**
 * 命令面板「最近使用」记录（2026-11-21 UI 审核落地）。
 *
 * localStorage 按命令 ID 记录最近执行顺序（最新在前），跨工作区生效；
 * 读取/写入全部 try-catch 兜底，存储不可用时静默退化为无最近记录。
 */

const STORAGE_KEY = 'lingbuilder.commandPalette.recents';
const RECENTS_LIMIT = 8;

export function loadCommandPaletteRecents(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0).slice(0, RECENTS_LIMIT);
  } catch {
    return [];
  }
}

/** 记录一次执行：已存在则移到最前，否则插入最前并裁剪到上限。返回最新列表。 */
export function recordCommandPaletteRecent(commandId: string): string[] {
  const previous = loadCommandPaletteRecents().filter(id => id !== commandId);
  const next = [commandId, ...previous].slice(0, RECENTS_LIMIT);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 存储不可用（隐私模式等）时仅保留内存态，不影响本次面板展示。
  }
  return next;
}

export function getCommandPaletteRecentsLimit(): number {
  return RECENTS_LIMIT;
}
