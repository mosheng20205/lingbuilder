import { useEffect } from 'react';
import { BookOpen, CalendarDays, Sparkles, X } from 'lucide-react';
import {
  LINGBUILDER_DISPLAY_VERSION,
  LINGBUILDER_RELEASE_NOTES
} from '../services/product/productInfo';

interface HelpCenterDialogProps {
  open: boolean;
  isDarkMode?: boolean;
  onClose: () => void;
}

export default function HelpCenterDialog({ open, isDarkMode = true, onClose }: HelpCenterDialogProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs animate-fade-in select-none"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="lingbuilder-help-center-title"
        className="flex max-h-[78vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-app-border bg-app-overlay text-app-text shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-app-border-soft bg-app-overlay-header px-4 py-3">
          <div className="flex items-center gap-2">
            <BookOpen className={`h-4 w-4 ${isDarkMode ? 'text-cyan-400' : 'text-cyan-700'}`} />
            <span id="lingbuilder-help-center-title" className="text-xs font-bold text-app-text-strong">LingBuilder 帮助中心</span>
            <span className={`rounded px-1.5 py-0.5 font-mono text-[9px] ${isDarkMode ? 'bg-cyan-500/10 text-cyan-300' : 'bg-cyan-500/15 text-cyan-800'}`}>
              {LINGBUILDER_DISPLAY_VERSION}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md p-1 text-app-text-muted transition-colors hover:bg-app-raised hover:text-app-text-strong"
            title="关闭"
            aria-label="关闭帮助中心"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </header>

        <div className="overflow-y-auto p-5">
          <div className="mb-4 flex items-start gap-3 rounded-lg border border-cyan-500/20 bg-cyan-500/[0.06] p-4">
            <div className={`rounded-md p-2 ${isDarkMode ? 'bg-cyan-500/15 text-cyan-300' : 'bg-cyan-500/20 text-cyan-800'}`}>
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-app-text-strong">更新日志</h2>
              <p className="mt-1 text-[10.5px] leading-5 text-app-text-secondary">
                查看当前版本的新功能与体验改进。更新日志随 LingBuilder 一同安装，可离线阅读。
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {LINGBUILDER_RELEASE_NOTES.map((release, releaseIndex) => (
              <article key={`${release.version}-${release.date}`} className="overflow-hidden rounded-lg border border-app-border-soft bg-app-surface">
                <div className="flex items-start justify-between gap-3 border-b border-app-border-soft bg-app-overlay-header px-4 py-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-xs font-bold text-app-text-strong">{release.title}</h3>
                      {releaseIndex === 0 && (
                        <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${isDarkMode ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-500/15 text-emerald-700'}`}>当前版本</span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-3 font-mono text-[9.5px] text-app-text-muted">
                      <span>v{release.version}</span>
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" />
                        {release.date}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="grid gap-4 px-4 py-3 sm:grid-cols-2">
                  {release.sections.map(section => (
                    <section key={section.title}>
                      <h4 className={`mb-2 text-[10.5px] font-semibold ${isDarkMode ? 'text-cyan-300' : 'text-cyan-800'}`}>{section.title}</h4>
                      <ul className="space-y-1.5 text-[10.5px] leading-5 text-app-text-secondary">
                        {section.items.map(item => (
                          <li key={item} className="flex items-start gap-2">
                            <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-app-text-muted" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>

        <footer className="flex items-center justify-between border-t border-app-border-soft bg-app-overlay-header px-4 py-2.5">
          <span className="text-[9.5px] text-app-text-muted">当前安装版本：{LINGBUILDER_DISPLAY_VERSION}</span>
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="cursor-pointer rounded bg-blue-600 px-4 py-1 text-[11px] font-semibold text-white shadow transition-colors hover:bg-blue-500"
          >
            关闭
          </button>
        </footer>
      </section>
    </div>
  );
}
