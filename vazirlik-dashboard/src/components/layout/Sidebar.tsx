import { NavLink } from 'react-router-dom';
import { Map, Trophy, BookOpen, AlertTriangle, Users, GraduationCap, X } from 'lucide-react';

const links = [
  { to: '/', icon: Map, label: 'Xarita' },
  { to: '/reyting', icon: Trophy, label: 'Reyting' },
  { to: '/mavzular', icon: BookOpen, label: 'Mavzular' },
  { to: '/muammolar', icon: AlertTriangle, label: 'Muammolar' },
  { to: '/foydalanuvchilar', icon: Users, label: 'Foydalanuvchilar' },
  { to: '/profil', icon: GraduationCap, label: 'Profil' },
];

interface Props {
  onClose?: () => void;
}

export default function Sidebar({ onClose }: Props) {
  return (
    <aside className="glass w-56 h-full flex flex-col shrink-0 lg:rounded-2xl">
      <div className="px-5 pt-5 pb-4 flex items-center justify-between">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-slate-900">TekshirAI</h1>
          <p className="text-[11px] text-slate-500 mt-0.5">Xalq ta'limi vazirligi</p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="icon-btn lg:hidden" aria-label="Menyuni yopish">
            <X size={18} />
          </button>
        )}
      </div>

      <nav aria-label="Bo'limlar" className="px-3 space-y-0.5">
        {links.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={onClose}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                isActive
                  ? 'bg-[#2563EB] text-white font-medium shadow-sm'
                  : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon size={17} className={isActive ? 'text-white' : 'text-slate-400'} />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto px-5 py-4">
        <p className="text-[10px] text-slate-400">Xalq ta'limi monitoringi</p>
      </div>
    </aside>
  );
}
