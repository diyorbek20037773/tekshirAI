import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** Scrollable page body under the TopBar. */
export function PageBody({ children }: { children: ReactNode }) {
  return <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-4 sm:space-y-5">{children}</div>;
}

/** Glass card with an optional neutral header (icon + title + right-side slot). */
export function Card({ title, subtitle, icon: Icon, iconColor, aside, children, className = '', flush = false }: {
  title?: string;
  iconColor?: string;
  subtitle?: string;
  icon?: LucideIcon;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  flush?: boolean;   // no body padding (tables)
}) {
  return (
    <section className={`glass rounded-2xl min-w-0 ${className}`}>
      {title && (
        <header className={`flex items-start gap-2 px-4 sm:px-5 pt-4 ${flush ? 'pb-3 border-b border-white/70' : ''}`}>
          {Icon && <Icon size={16} className="mt-0.5 shrink-0" style={{ color: iconColor ?? '#94a3b8' }} />}
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          {aside}
        </header>
      )}
      <div className={flush ? '' : 'px-4 sm:px-5 pb-4 pt-3'}>{children}</div>
    </section>
  );
}

/** Number with a label on a neutral surface; `color` tints the value and the icon only. */
export function Metric({ label, value, hint, icon: Icon, color }: {
  label: string; value: ReactNode; hint?: string; icon?: LucideIcon; color?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
        {Icon && <Icon size={12} style={color ? { color } : undefined} className={color ? '' : 'text-slate-400'} />}
        {label}
      </p>
      <p className="text-xl font-semibold tabular-nums leading-tight mt-0.5" style={{ color: color ?? '#0f172a' }}>{value}</p>
      {hint && <p className="text-[11px] text-slate-400 mt-0.5">{hint}</p>}
    </div>
  );
}

/** Thin bar on a neutral track; `color` is the series colour (default neutral gray). */
export function MeterBar({ value, max = 100, color = '#94a3b8' }: { value: number; max?: number; color?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="h-1.5 rounded-full bg-slate-200/70 overflow-hidden">
      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
    </div>
  );
}
