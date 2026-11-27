import { useSyncExternalStore } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

import {
  ToastEntry,
  dismissToast,
  getToasts,
  subscribeToasts
} from '../services/ui/toastService';

const KIND_META: Record<ToastEntry['kind'], { icon: typeof Info; accent: string }> = {
  success: { icon: CheckCircle2, accent: 'text-emerald-500' },
  info: { icon: Info, accent: 'text-sky-500' },
  warning: { icon: AlertTriangle, accent: 'text-amber-500' },
  error: { icon: XCircle, accent: 'text-rose-500' }
};

/**
 * 全局 Toast 呈现层：右上角堆叠（避开标题栏），容器不拦截点击，
 * 卡片本体可交互。错误用 role="alert"，其余 role="status"，由同一 aria-live 区播报。
 * 表面/文字消费 index.css 语义令牌（bg-app-* 等）自动适配暗亮主题；
 * 状态图标用固定调色板保证两主题可读。
 */
export default function ToastHost() {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts, getToasts);
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-3 top-9 z-[20000] flex w-[min(360px,calc(100vw-24px))] flex-col gap-2"
      data-workbench-toast-host
    >
      {toasts.map(toast => {
        const meta = KIND_META[toast.kind];
        const Icon = meta.icon;
        return (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            data-toast-kind={toast.kind}
            className="pointer-events-auto flex items-start gap-2.5 rounded-md border border-app-border bg-app-overlay p-3 text-app-text shadow-2xl"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.accent}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="break-words text-xs leading-5">{toast.message}</div>
              {toast.detail && (
                <div className="mt-1 break-words text-[11px] leading-4 text-app-text-secondary">
                  {toast.detail}
                </div>
              )}
              {toast.actions.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {toast.actions.map(action => (
                    <button
                      key={action.label}
                      type="button"
                      onClick={() => {
                        action.run();
                        dismissToast(toast.id);
                      }}
                      className="cursor-pointer rounded border border-app-border-soft px-2 py-0.5 text-[11px] text-app-text-secondary transition-colors hover:bg-app-raised hover:text-app-text-strong"
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="关闭通知"
              title="关闭通知"
              className="-mr-1 -mt-1 shrink-0 rounded p-1 text-app-text-muted transition-colors hover:bg-app-raised hover:text-app-text-strong"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
