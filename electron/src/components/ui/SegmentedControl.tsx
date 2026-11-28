import React, { useId } from 'react';
import { motion } from 'motion/react';
import { SPRING_SNAPPY } from './motionPresets';

export interface SegmentedControlOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string> {
  options: readonly SegmentedControlOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  layoutId?: string;
  disabled?: boolean;
  ariaLabel?: string;
}

export function SegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  className = '',
  size = 'md',
  layoutId,
  disabled = false,
  ariaLabel
}: SegmentedControlProps<T>) {
  const generatedId = useId();
  const indicatorLayoutId = layoutId || `segmented-pill-${generatedId}`;

  const sizeClasses = {
    sm: 'p-0.5 text-xs h-7',
    md: 'p-1 text-xs h-8',
    lg: 'p-1.5 text-sm h-9'
  }[size];

  const itemPaddingClasses = {
    sm: 'px-2 py-0.5',
    md: 'px-2.5 py-1',
    lg: 'px-3 py-1.5'
  }[size];

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const enabledOptions = options.filter(opt => !opt.disabled);
    const currentIndex = enabledOptions.findIndex(opt => opt.value === value);
    if (currentIndex === -1) return;

    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIndex = (currentIndex + 1) % enabledOptions.length;
      onChange(enabledOptions[nextIndex].value);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      const prevIndex = (currentIndex - 1 + enabledOptions.length) % enabledOptions.length;
      onChange(enabledOptions[prevIndex].value);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={`inline-flex items-center rounded-lg bg-app-panel/90 border border-app-border p-0.5 text-app-text select-none ${sizeClasses} ${
        disabled ? 'opacity-50 pointer-events-none' : ''
      } ${className}`}
    >
      {options.map(option => {
        const isSelected = option.value === value;
        const isOptionDisabled = disabled || option.disabled;

        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={isSelected}
            disabled={isOptionDisabled}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => {
              if (!isOptionDisabled && !isSelected) {
                onChange(option.value);
              }
            }}
            className={`relative flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-app-accent focus-visible:ring-offset-1 focus-visible:ring-offset-app-bg ${itemPaddingClasses} ${
              isSelected ? 'text-app-text-strong font-semibold' : 'text-app-text-secondary hover:text-app-text'
            } ${isOptionDisabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}
          >
            {isSelected && (
              <motion.div
                layoutId={indicatorLayoutId}
                transition={SPRING_SNAPPY}
                className="absolute inset-0 rounded-md bg-app-raised border border-app-border/80 shadow-sm"
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5 pointer-events-none">
              {option.icon}
              <span>{option.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
