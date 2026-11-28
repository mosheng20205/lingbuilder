import React, { Fragment, useEffect, useId, useRef, useState } from 'react';
import { Command as CommandIcon, CornerDownLeft, History, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { EASE_MICRO, SPRING_MODAL } from './ui/motionPresets';

import type { CommandPresentation } from '../services/commands';
import {
  clampCommandPaletteSelection,
  moveCommandPaletteSelection,
  scrollCommandPaletteOptionIntoView
} from '../services/commands';

interface CommandPaletteProps {
  open: boolean;
  query: string;
  commands: CommandPresentation[];
  isDarkMode: boolean;
  /** 最近执行的命令 ID（最新在前）：空查询时置顶展示「最近使用」分组。 */
  recentCommandIds?: string[];
  onQueryChange: (query: string) => void;
  onExecute: (commandId: string) => Promise<boolean | void>;
  onClose: () => void;
}

/** 搜索命中字符高亮：标题包含查询串时把命中段染色，帮助用户理解「为什么命中」。 */
function HighlightedCommandTitle({ text, query, isDarkMode }: { text: string; query: string; isDarkMode: boolean }) {
  const trimmed = query.trim();
  if (!trimmed) return <>{text}</>;
  const index = text.toLowerCase().indexOf(trimmed.toLowerCase());
  if (index < 0) return <>{text}</>;
  const markClass = `bg-transparent font-semibold ${isDarkMode ? 'text-sky-300' : 'text-blue-700'}`;
  return (
    <>
      {text.slice(0, index)}
      <mark className={markClass}>{text.slice(index, index + trimmed.length)}</mark>
      {text.slice(index + trimmed.length)}
    </>
  );
}

/** 分类彩色胶囊样式映射 */
function getCategoryBadgeClass(category: string, isDarkMode: boolean): string {
  switch (category) {
    case '文件':
      return isDarkMode ? 'bg-blue-500/15 text-blue-300 border-blue-500/30' : 'bg-blue-50 text-blue-700 border-blue-200';
    case '生成':
    case '调试':
      return isDarkMode ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200';
    case '视图':
    case '窗口':
      return isDarkMode ? 'bg-purple-500/15 text-purple-300 border-purple-500/30' : 'bg-purple-50 text-purple-700 border-purple-200';
    case '编辑':
      return isDarkMode ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case '项目':
      return isDarkMode ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' : 'bg-cyan-50 text-cyan-700 border-cyan-200';
    default:
      return isDarkMode ? 'bg-slate-500/15 text-slate-300 border-slate-500/30' : 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

export default function CommandPalette({
  open,
  query,
  commands,
  isDarkMode,
  recentCommandIds,
  onQueryChange,
  onExecute,
  onClose
}: CommandPaletteProps) {
  const titleId = useId();
  const listboxId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  // 空查询时把最近执行的命令置顶（去重），其余命令按原顺序跟随；有查询词时不干预排序。
  const trimmedQuery = query.trim();
  const recentCommands = trimmedQuery.length === 0 && recentCommandIds && recentCommandIds.length > 0
    ? recentCommandIds
      .map(id => commands.find(command => command.id === id))
      .filter((command): command is CommandPresentation => Boolean(command))
    : [];
  const recentIdSet = new Set(recentCommands.map(command => command.id));
  const orderedCommands = recentCommands.length > 0
    ? [...recentCommands, ...commands.filter(command => !recentIdSet.has(command.id))]
    : commands;

  useEffect(() => {
    if (!open) return;
    setExecutingId(null);
    setStatus(orderedCommands.length > 0 ? `找到 ${orderedCommands.length} 个命令。` : '没有匹配的命令。');
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(frame);
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    setSelectedIndex(current => clampCommandPaletteSelection(current, orderedCommands.length));
    setStatus(orderedCommands.length > 0 ? `找到 ${orderedCommands.length} 个命令。` : '没有匹配的命令。');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderedCommands.length]);

  useEffect(() => {
    setSelectedIndex(orderedCommands.length > 0 ? 0 : -1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  useEffect(() => {
    if (!open) return;
    scrollCommandPaletteOptionIntoView(listboxRef.current, selectedIndex);
  }, [orderedCommands.length, open, selectedIndex]);

  if (!open) return null;

  const selected = selectedIndex >= 0 ? orderedCommands[selectedIndex] : undefined;
  const execute = async (command: CommandPresentation) => {
    if (!command.enabled || executingId) return;
    setExecutingId(command.id);
    setStatus(`正在执行“${command.title}”…`);
    try {
      const shouldClose = await onExecute(command.id);
      if (shouldClose === false) {
        setStatus(`“${command.title}”未完成或已取消，请查看输出面板。`);
        return;
      }
      setStatus(`已执行“${command.title}”。`);
      onClose();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '命令执行失败。');
    } finally {
      setExecutingId(null);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const move = event.key === 'ArrowDown'
        ? 'next'
        : event.key === 'ArrowUp'
          ? 'previous'
          : event.key === 'Home'
            ? 'first'
            : 'last';
      setSelectedIndex(current => moveCommandPaletteSelection(current, orderedCommands.length, move));
      return;
    }
    if (event.key === 'Enter' && selected) {
      event.preventDefault();
      void execute(selected);
      return;
    }
    if (event.key === 'Tab') trapFocus(event, dialogRef.current);
  };

  const activeDescendant = selected ? `${listboxId}-option-${selectedIndex}` : undefined;
  const surface = isDarkMode
    ? 'bg-[#1e1e24]/90 text-slate-100 border-white/10 shadow-[0_24px_50px_rgba(0,0,0,0.65)]'
    : 'bg-white/92 text-slate-900 border-slate-200/80 shadow-[0_20px_45px_rgba(0,0,0,0.18)]';
  const muted = isDarkMode ? 'text-slate-400' : 'text-slate-600';
  const groupHeaderClass = `flex items-center gap-1.5 px-3 pb-1 pt-2.5 text-[10.5px] font-semibold uppercase tracking-wider ${muted}`;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[100] flex items-start justify-center bg-black/60 backdrop-blur-md px-4 pt-[9vh]"
        onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}
      >
        <motion.div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onKeyDown={handleKeyDown}
          initial={{ opacity: 0, scale: 0.96, y: -12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: -8 }}
          transition={SPRING_MODAL}
          className={`relative w-[min(680px,calc(100vw-32px))] overflow-hidden rounded-xl border backdrop-blur-xl ${surface}`}
        >
          {/* 顶部微光高光线 */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/35 to-transparent"
            aria-hidden="true"
          />

          <div className={`flex items-center gap-3 border-b px-4 ${isDarkMode ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200/80 bg-slate-50/50'}`}>
            <Search className={`h-4 w-4 shrink-0 ${muted}`} aria-hidden="true" />
            <label id={titleId} htmlFor="lingbuilder-command-query" className="sr-only">命令面板</label>
            <input
              ref={inputRef}
              id="lingbuilder-command-query"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded="true"
              aria-controls={listboxId}
              aria-activedescendant={activeDescendant}
              value={query}
              onChange={event => onQueryChange(event.target.value)}
              placeholder="输入中文命令、英文 alias 或命令 ID..."
              className={`h-12 min-w-0 flex-1 bg-transparent text-sm outline-none font-medium ${isDarkMode ? 'placeholder:text-slate-500' : 'placeholder:text-slate-400'}`}
            />
            <kbd className={`rounded-md border px-2 py-0.5 text-[10.5px] font-mono shadow-[0_1px_2px_rgba(0,0,0,0.15)] ${
              isDarkMode
                ? 'border-slate-700 bg-slate-800 text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                : 'border-slate-300 bg-slate-100 text-slate-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]'
            }`}>Esc</kbd>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭命令面板"
              className={`rounded-md p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${isDarkMode ? 'hover:bg-white/10 text-slate-400 hover:text-slate-200' : 'hover:bg-slate-200 text-slate-500 hover:text-slate-800'}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div ref={listboxRef} id={listboxId} role="listbox" aria-label="可用命令" className="max-h-[min(56vh,420px)] overflow-y-auto p-2">
            {orderedCommands.length === 0 ? (
              <div className={`flex min-h-32 flex-col items-center justify-center gap-2.5 px-4 text-center text-xs ${muted}`}>
                <div className="rounded-full bg-slate-500/10 p-3">
                  <CommandIcon className="h-6 w-6 opacity-70" aria-hidden="true" />
                </div>
                <span>没有匹配命令。可尝试“保存”“设置”“build”等关键词。</span>
              </div>
            ) : orderedCommands.map((command, index) => {
              const active = index === selectedIndex;
              const disabled = !command.enabled || executingId !== null;
              const showRecentHeader = index === 0 && recentCommands.length > 0;
              const showAllHeader = index === recentCommands.length && recentCommands.length > 0;
              return (
                <Fragment key={command.id}>
                  {showRecentHeader && (
                    <div role="presentation" className={groupHeaderClass}>
                      <History className="h-3 w-3" aria-hidden="true" />
                      最近使用
                    </div>
                  )}
                  {showAllHeader && (
                    <div role="presentation" className={groupHeaderClass}>全部命令</div>
                  )}
                  <button
                    type="button"
                    role="option"
                    id={`${listboxId}-option-${index}`}
                    data-command-index={index}
                    aria-selected={active}
                    aria-disabled={disabled}
                    disabled={disabled}
                    onMouseEnter={() => setSelectedIndex(index)}
                    onClick={() => void execute(command)}
                    className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500 ${
                      active
                        ? isDarkMode
                          ? 'bg-sky-600/20 text-white shadow-sm'
                          : 'bg-sky-100 text-sky-950 shadow-sm'
                        : isDarkMode
                          ? 'hover:bg-white/5 text-slate-300 hover:text-slate-100'
                          : 'hover:bg-slate-100/80 text-slate-700 hover:text-slate-900'
                    } ${disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'}`}
                  >
                    {/* 选中项左高光指示条 */}
                    {active && (
                      <div
                        className="absolute inset-y-1.5 left-0.5 w-[3px] rounded-full bg-sky-500"
                        aria-hidden="true"
                      />
                    )}

                    <CommandIcon className={`h-4 w-4 shrink-0 ${active ? 'text-sky-400' : 'opacity-60'}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-medium">
                          <HighlightedCommandTitle text={command.title} query={trimmedQuery} isDarkMode={isDarkMode} />
                        </span>
                        {command.category && (
                          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getCategoryBadgeClass(command.category, isDarkMode)}`}>
                            {command.category}
                          </span>
                        )}
                      </span>
                      <span className={`block truncate font-mono text-[10.5px] ${active ? (isDarkMode ? 'text-sky-300/80' : 'text-sky-800/80') : muted}`}>{command.id}</span>
                    </span>
                    {command.keybindings[0] && (
                      <kbd className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[10.5px] shadow-[0_1px_2px_rgba(0,0,0,0.12)] ${
                        active
                          ? isDarkMode
                            ? 'border-sky-400/40 bg-sky-950/60 text-sky-200'
                            : 'border-sky-300 bg-sky-200/60 text-sky-900'
                          : isDarkMode
                            ? 'border-slate-700 bg-slate-800/80 text-slate-300'
                            : 'border-slate-300 bg-slate-50 text-slate-600'
                      }`}>
                        {command.keybindings[0]}
                      </kbd>
                    )}
                    {active && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />}
                  </button>
                </Fragment>
              );
            })}
          </div>
          <div className={`flex min-h-8 items-center justify-between border-t px-4 py-1.5 text-[10.5px] ${isDarkMode ? 'border-white/10 bg-black/20 text-slate-400' : 'border-slate-200/80 bg-slate-50 text-slate-600'}`}>
            <span>↑↓ 选择 · Enter 执行 · Esc 关闭</span>
            <span aria-live="polite" aria-atomic="true">{status}</span>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

function trapFocus(event: React.KeyboardEvent, container: HTMLElement | null): void {
  if (!container) return;
  const focusable = [...container.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')];
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
