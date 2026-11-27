/**
 * 全局 Toast 通知服务（2026-11-21 UI 审核落地，替代「写输出页签冒充 toast」与残留 alert()）。
 *
 * 非渲染层框架依赖的纯 TS store：showToast/dismissToast + 订阅快照，
 * ToastHost 用 useSyncExternalStore 消费。成功/提示 4.5s、警告 6.5s 自动消失；
 * 错误默认常驻直到用户关闭（durationMs 传 0 也表示常驻）。栈深上限 5，溢出丢最旧。
 */

export type ToastKind = 'success' | 'info' | 'warning' | 'error';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface ToastOptions {
  kind?: ToastKind;
  message: string;
  detail?: string;
  /** 自动消失毫秒数；0 = 常驻（错误默认）。 */
  durationMs?: number;
  actions?: ToastAction[];
}

export interface ToastEntry {
  id: number;
  kind: ToastKind;
  message: string;
  detail?: string;
  actions: ToastAction[];
  createdAt: number;
  durationMs: number;
}

const DEFAULT_DURATION_MS: Record<ToastKind, number> = {
  success: 4500,
  info: 4500,
  warning: 6500,
  error: 0
};

const MAX_STACK = 5;

let toasts: ToastEntry[] = [];
let sequence = 0;
type ToastTimer = ReturnType<typeof setTimeout>;
const timers = new Map<number, ToastTimer>();
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach(listener => listener());
}

export function subscribeToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getToasts(): ToastEntry[] {
  return toasts;
}

export function dismissToast(id: number): void {
  const timer = timers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(id);
  }
  if (!toasts.some(entry => entry.id === id)) return;
  toasts = toasts.filter(entry => entry.id !== id);
  emit();
}

export function showToast(options: ToastOptions): number {
  const kind = options.kind ?? 'info';
  const id = ++sequence;
  const durationMs = options.durationMs !== undefined ? options.durationMs : DEFAULT_DURATION_MS[kind];
  const entry: ToastEntry = {
    id,
    kind,
    message: options.message,
    detail: options.detail,
    actions: options.actions ?? [],
    createdAt: Date.now(),
    durationMs
  };
  toasts = [...toasts, entry].slice(-MAX_STACK);
  if (durationMs > 0) {
    timers.set(id, setTimeout(() => dismissToast(id), durationMs));
  }
  emit();
  return id;
}
