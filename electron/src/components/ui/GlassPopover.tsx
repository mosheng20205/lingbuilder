import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { SPRING_SNAPPY } from './motionPresets';

export interface GlassPopoverProps {
  open: boolean;
  onClose?: () => void;
  anchorRef?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
  className?: string;
  closeOnEsc?: boolean;
  closeOnOutsideClick?: boolean;
  align?: 'left' | 'right' | 'center';
  role?: string;
  ariaLabel?: string;
  zIndex?: number;
}

export const GlassPopover: React.FC<GlassPopoverProps> = ({
  open,
  onClose,
  anchorRef,
  children,
  className = '',
  closeOnEsc = true,
  closeOnOutsideClick = true,
  align = 'left',
  role = 'menu',
  ariaLabel,
  zIndex = 120
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (closeOnEsc && event.key === 'Escape' && onClose) {
        event.stopPropagation();
        onClose();
      }
    };

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (!closeOnOutsideClick || !onClose) return;
      const target = event.target as Node | null;
      if (!target) return;

      if (popoverRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;

      onClose();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('mousedown', handlePointerDown, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('mousedown', handlePointerDown, true);
    };
  }, [open, closeOnEsc, closeOnOutsideClick, onClose, anchorRef]);

  const alignClass =
    align === 'right' ? 'right-0' : align === 'center' ? 'left-1/2 -translate-x-1/2' : 'left-0';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={popoverRef}
          role={role}
          aria-label={ariaLabel}
          initial={{ opacity: 0, scale: 0.95, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -4 }}
          transition={SPRING_SNAPPY}
          style={{ zIndex }}
          className={`absolute ${alignClass} mt-1.5 rounded-lg border border-app-border bg-app-surface/90 text-app-text shadow-xl backdrop-blur-md overflow-hidden ${className}`}
        >
          {/* 顶部高光微细线 */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
            aria-hidden="true"
          />
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
