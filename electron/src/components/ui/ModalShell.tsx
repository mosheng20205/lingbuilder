import React, { useEffect, useId, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { EASE_MICRO, SPRING_MODAL } from './motionPresets';

/** 模块级模态栈：确保嵌套弹窗按 Esc 时仅栈顶弹窗响应，不串关底层弹窗。 */
const openModalStack: string[] = [];

function isTopModal(modalId: string): boolean {
  return openModalStack.length > 0 && openModalStack[openModalStack.length - 1] === modalId;
}

export interface ModalShellProps {
  open: boolean;
  onClose?: () => void;
  titleId?: string;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  ariaBusy?: boolean;
  children: React.ReactNode;
  className?: string;
  backdropClassName?: string;
  closeOnEsc?: boolean;
  closeOnOutsideClick?: boolean;
  zIndex?: number;
}

export const ModalShell: React.FC<ModalShellProps> = ({
  open,
  onClose,
  titleId,
  ariaLabel,
  ariaDescribedBy,
  ariaBusy,
  children,
  className = '',
  backdropClassName = '',
  closeOnEsc = true,
  closeOnOutsideClick = true,
  zIndex = 100
}) => {
  const modalId = useId();
  const modalRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const existingIndex = openModalStack.indexOf(modalId);
    if (existingIndex !== -1) openModalStack.splice(existingIndex, 1);
    openModalStack.push(modalId);
    return () => {
      const index = openModalStack.indexOf(modalId);
      if (index !== -1) openModalStack.splice(index, 1);
    };
  }, [open, modalId]);

  useEffect(() => {
    if (!open || !closeOnEsc) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (!isTopModal(modalId)) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      onCloseRef.current?.();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, closeOnEsc, modalId]);

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget && closeOnOutsideClick && onClose) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 flex items-center justify-center p-4 overflow-hidden"
          style={{ zIndex }}
        >
          {/* 毛玻璃与深色渐隐背景遮罩 */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={EASE_MICRO}
            onClick={handleBackdropClick}
            className={`absolute inset-0 bg-black/60 backdrop-blur-sm ${backdropClassName}`}
          />

          {/* 模态对话框主体 */}
          <motion.div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-label={ariaLabel}
            aria-describedby={ariaDescribedBy}
            aria-busy={ariaBusy}
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={SPRING_MODAL}
            className={`relative w-full max-w-lg rounded-xl overflow-hidden bg-app-surface text-app-text border border-app-border shadow-2xl ${className}`}
          >
            {/* 顶部 1px 细微高光边 */}
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent"
              aria-hidden="true"
            />
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
