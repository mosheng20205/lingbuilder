import React from 'react';

/** 属性面板折叠分组外壳：供 WpfDesigner 属性面板与独立资源编辑器共用。 */
export function PropertyGroup({
  title,
  isDarkMode,
  defaultOpen = true,
  children
}: {
  title: string;
  isDarkMode: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details
      open={defaultOpen}
      className={`overflow-hidden rounded-lg border transition-all ${
        isDarkMode ? 'border-app-border/80 bg-app-surface/90 shadow-sm' : 'border-slate-200 bg-white shadow-sm'
      }`}
    >
      <summary className={`flex h-7.5 cursor-pointer select-none items-center px-2.5 text-[10px] font-bold uppercase tracking-wider transition-colors ${
        isDarkMode ? 'bg-app-raised/80 text-app-text-strong hover:bg-app-raised' : 'bg-slate-100/90 text-slate-700 hover:bg-slate-200/80'
      }`}>
        {title}
      </summary>
      <div className={`divide-y ${isDarkMode ? 'divide-app-divider/80' : 'divide-slate-200'}`}>
        {children}
      </div>
    </details>
  );
}
