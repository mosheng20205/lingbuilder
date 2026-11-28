import type { Transition } from 'motion/react';

/**
 * LingBuilder 商业化动效物理预设（可中断弹簧）
 */

/** 敏捷物理弹簧，适用于按键、选中滑块指示器（layoutId）、微交互 */
export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 450,
  damping: 32,
  mass: 0.8
};

/** 模态对话框与大抽屉弹簧进出 */
export const SPRING_MODAL: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
  mass: 1
};

/** 消息浮条/Toast 通知弹簧 */
export const SPRING_TOAST: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 28,
  mass: 0.9
};

/** 微观平滑过渡，适用于透明度与纯色微弱缓动 */
export const EASE_MICRO: Transition = {
  type: 'tween',
  duration: 0.18,
  ease: [0.16, 1, 0.3, 1]
};
