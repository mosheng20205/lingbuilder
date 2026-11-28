import { useEffect, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SPRING_TOAST } from './ui/motionPresets';

import {
  ToastEntry,
  dismissToast,
  getToasts,
  subscribeToasts
} from '../services/ui/toastService';

const KIND_META: Record<ToastEntry['kind'], { icon: typeof Info; accent: string; bar: string; glow: string }> = {
  success: {
    icon: CheckCircle2,
    accent: 'text-emerald-500',
    bar: 'bg-emerald-500',
    glow: 'shadow-emerald-500/10'
  },
  info: {
    icon: Info,
    accent: 'text-sky-500',
    bar: 'bg-sky-500',
    glow: 'shadow-sky-500/10'
  },
  warning: {
    icon: AlertTriangle,
    accent: 'text-amber-500',
    bar: 'bg-amber-500',
    glow: 'shadow-amber-500/10'
  },
  error: {
    icon: XCircle,
    accent: 'text-rose-500',
    bar: 'bg-rose-500',
    glow: 'shadow-rose-500/10'
  }
};

/**
 * 全局 Toast 呈现层：右上角堆叠（避开标题栏），容器不拦截点击，
 * 卡片本体可交互。错误用 role="alert"，其余 role="status"，由同一 aria-live 区播报。
 * 接入 AnimatePresence mode="popLayout" 与 motion.div 弹性滑入、淡出与自动重排。
 * 卡片左侧 3px 语义色条、毛玻璃背景与立体层级阴影。
 */
export default function ToastHost() {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts, getToasts);
  const [keepMounted, setKeepMounted] = useState(false);

  useEffect(() => {
    if (toasts.length > 0) setKeepMounted(true);
  }, [toasts.length]);

  if (toasts.length === 0 && !keepMounted) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-3 top-9 z-[20000] flex w-[min(360px,calc(100vw-24px))] flex-col gap-2.5"
      data-workbench-toast-host
    >
      <AnimatePresence
        mode="popLayout"
        onExitComplete={() => {
          if (getToasts().length === 0) setKeepMounted(false);
        }}
      >
        {toasts.map(toast => {
          const meta = KIND_META[toast.kind];
          const Icon = meta.icon;
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, x: 28, scale: 0.94 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, x: 20, transition: { duration: 0.15 } }}
              transition={SPRING_TOAST}
              role={toast.kind === 'error' ? 'alert' : 'status'}
              data-toast-kind={toast.kind}
              className={`pointer-events-auto relative flex items-start gap-2.5 overflow-hidden rounded-lg border border-app-border/80 bg-app-overlay/90 backdrop-blur-md p-3 text-app-text shadow-xl ${meta.glow}`}
            >
              {/* 左侧 3px 语义色条 */}
              <div
                className={`absolute inset-y-0 left-0 w-[3px] ${meta.bar}`}
                aria-hidden="true"
              />

              <Icon className={`mt-0.5 ml-1 h-4 w-4 shrink-0 ${meta.accent}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="break-words text-xs font-medium leading-5 text-app-text-strong">{toast.message}</div>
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
                        className="cursor-pointer rounded border border-app-border-soft bg-app-raised/50 px-2 py-0.5 text-[11px] font-medium text-app-text-secondary transition-colors hover:bg-app-raised hover:text-app-text-strong active:scale-95"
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
                className="-mr-1 -mt-1 shrink-0 rounded-md p-1 text-app-text-muted transition-colors hover:bg-app-raised hover:text-app-text-strong active:scale-90"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
