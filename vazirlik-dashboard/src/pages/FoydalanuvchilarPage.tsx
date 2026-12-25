import { useState, useEffect } from 'react';
import { Users, Star, MapPin, UserPlus, GraduationCap, UserCheck, CalendarPlus, ScanLine, Zap } from 'lucide-react';
import TopBar from '../components/layout/TopBar';
import { PageBody, Card, Metric, MeterBar } from '../components/shared/Glass';

interface UserData {
  id: string;
  full_name: string;
  role: string;
  gender: string | null;
  grade: number | null;
  subject: string | null;
  viloyat: string | null;
  tuman: string | null;
  maktab: string | null;
  created_at: string | null;
}

interface AdminStats {
  students: number;
  teachers: number;
  parents: number;
  total_users: number;
  today_registrations: number;
  total_submissions: number;
  today_submissions: number;
  by_viloyat: { viloyat: string; count: number }[];
}

interface RatingData {
  average: number;
  total: number;
  ratings: { stars: number; comment: string; created_at: string }[];
}

const API_BASE = import.meta.env.VITE_API_URL || '';

const ROLE_FILTERS = [
  { value: '', label: 'Barchasi' },
  { value: 'student', label: "O'quvchilar" },
  { value: 'teacher', label: "O'qituvchilar" },
  { value: 'parent', label: 'Ota-onalar' },
];

const ROLE_COLOR: Record<string, string> = { student: '#2563eb', teacher: '#16a34a', parent: '#ea580c' };

function roleLabel(role: string): string {
  if (role === 'student') return "O'quvchi";
  if (role === 'teacher') return "O'qituvchi";
  if (role === 'parent') return 'Ota-ona';
  return role;
}

function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="flex gap-0.5" aria-label={`${value} / 5`}>
      {[1, 2, 3, 4, 5].map(i => (
        <Star key={i} size={size} className={i <= value ? 'text-yellow-400 fill-yellow-400' : 'text-slate-300'} />
      ))}
    </span>
  );
}

export default function FoydalanuvchilarPage() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<UserData[]>([]);
  const [ratings, setRatings] = useState<RatingData | null>(null);
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => {
      const params = new URLSearchParams({ limit: '50' });
      if (roleFilter) params.set('role', roleFilter);
      Promise.all([
        fetch(`${API_BASE}/api/admin/stats`).then(r => (r.ok ? r.json() : null)).catch(() => null),
        fetch(`${API_BASE}/api/admin/users?${params}`).then(r => (r.ok ? r.json() : [])).catch(() => []),
        fetch(`${API_BASE}/api/admin/ratings`).then(r => (r.ok ? r.json() : null)).catch(() => null),
      ]).then(([s, u, r]) => {
        if (!alive) return;
        setStats(s);
        setUsers(Array.isArray(u) ? u : []);
        setRatings(r);
        setFailed(!s);
      }).finally(() => { if (alive) setLoading(false); });
    };
    load();
    const interval = setInterval(load, 15000);
    return () => { alive = false; clearInterval(interval); };
  }, [roleFilter]);

  const byViloyat = stats ? [...stats.by_viloyat].sort((a, b) => b.count - a.count) : [];
  const maxViloyat = byViloyat.length ? byViloyat[0].count : 0;

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <TopBar title="Foydalanuvchilar" subtitle="Real ro'yxatdan o'tish statistikasi" />

      <PageBody>
        {loading ? (
          <div className="flex items-center justify-center py-20" role="status">
            <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
            <span className="sr-only">Yuklanmoqda...</span>
          </div>
        ) : (
          <>
            {failed && (
              <div className="glass rounded-2xl p-4 text-sm text-slate-700">
                Statistikani yuklab bo'lmadi. Sahifa har 15 soniyada qayta urinadi.
              </div>
            )}

            {stats && (
              <Card title="Ro'yxatdan o'tganlar" icon={Users} iconColor="#3b82f6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4">
                  <Metric label="Jami foydalanuvchilar" icon={Users} color="#2563eb" value={stats.students + stats.teachers + stats.parents} />
                  <Metric label="O'quvchilar" icon={GraduationCap} color="#9333ea" value={stats.students} />
                  <Metric label="O'qituvchilar" icon={UserCheck} color="#16a34a" value={stats.teachers} />
                  <Metric label="Ota-onalar" icon={Users} color="#ea580c" value={stats.parents} />
                </div>
                <div className="mt-4 pt-4 border-t border-slate-200/60 grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4">
                  <Metric label="Bugun ro'yxatdan o'tdi" icon={CalendarPlus} color="#2563eb" value={stats.today_registrations} />
                  <Metric label="Jami tekshiruvlar" icon={ScanLine} color="#059669" value={stats.total_submissions} />
                  <Metric label="Bugungi tekshiruvlar" icon={Zap} color="#d97706" value={stats.today_submissions} />
                </div>
              </Card>
            )}

            <Card title="Oxirgi ro'yxatdan o'tganlar" icon={UserPlus} iconColor="#3b82f6" flush
              aside={
                <div role="tablist" aria-label="Rol bo'yicha" className="segmented hidden sm:grid">
                  {ROLE_FILTERS.map(f => (
                    <button key={f.value} type="button" role="tab" aria-selected={roleFilter === f.value} onClick={() => setRoleFilter(f.value)}>{f.label}</button>
                  ))}
                </div>
              }>
              <div role="tablist" aria-label="Rol bo'yicha" className="segmented sm:hidden mx-4 mt-3">
                {ROLE_FILTERS.map(f => (
                  <button key={f.value} type="button" role="tab" aria-selected={roleFilter === f.value} onClick={() => setRoleFilter(f.value)}>{f.label}</button>
                ))}
              </div>
              {users.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-slate-500">
                  {failed ? "Ro'yxat hozircha mavjud emas." : "Bu rol bo'yicha hali foydalanuvchi yo'q."}
                </p>
              ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px]">
                  <thead>
                    <tr className="border-b border-slate-200/60">
                      {['#', 'Ism', 'Rol', 'Viloyat', 'Maktab', 'Sana'].map(h => (
                        <th key={h} scope="col" className="px-3 py-2.5 text-left text-[11px] font-medium text-slate-500">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u, i) => (
                      <tr key={u.id} className="border-t border-slate-200/50 hover:bg-white/50">
                        <td className="px-3 py-2.5 text-xs text-slate-400 tabular-nums">{i + 1}</td>
                        <td className="px-3 py-2.5">
                          <p className="text-sm text-slate-800">{u.full_name}</p>
                          {u.grade && <p className="text-[11px] text-slate-500">{u.grade}-sinf{u.subject ? ` · ${u.subject}` : ''}</p>}
                        </td>
                        <td className="px-3 py-2.5"><span className="tag"><span className="risk-dot" style={{ width: 8, height: 8, backgroundColor: ROLE_COLOR[u.role] ?? '#94a3b8' }} />{roleLabel(u.role)}</span></td>
                        <td className="px-3 py-2.5 text-xs text-slate-600">{u.viloyat ? u.viloyat.replace(' viloyati', '').replace(' shahar', ' sh.') : '—'}</td>
                        <td className="px-3 py-2.5 text-xs text-slate-600">{u.maktab || '—'}</td>
                        <td className="px-3 py-2.5 text-xs text-slate-500 tabular-nums">{u.created_at ? new Date(u.created_at).toLocaleDateString('uz') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
              {byViloyat.length > 0 && (
                <Card title="Viloyat bo'yicha" icon={MapPin} iconColor="#3b82f6">
                  <ul className="space-y-2.5">
                    {byViloyat.map(v => (
                      <li key={v.viloyat}>
                        <div className="flex items-baseline gap-2">
                          <span className="text-xs text-slate-700 flex-1 truncate">{v.viloyat}</span>
                          <span className="text-xs font-semibold text-slate-900 tabular-nums">{v.count}</span>
                        </div>
                        <div className="mt-1"><MeterBar value={v.count} max={maxViloyat} color="#3b82f6" /></div>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              {ratings && ratings.total > 0 && (
                <Card title="Mini App baholari" icon={Star} iconColor="#eab308">
                  <div className="flex items-center gap-3">
                    <p className="text-3xl font-semibold text-yellow-500 tabular-nums">{ratings.average}</p>
                    <div>
                      <Stars value={Math.round(ratings.average)} />
                      <p className="text-[11px] text-slate-500 mt-0.5">{ratings.total} ta baho</p>
                    </div>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {ratings.ratings.slice(0, 3).map((r, i) => (
                      <li key={i} className="rounded-lg bg-white/55 border border-white/80 p-2.5">
                        <Stars value={r.stars} size={12} />
                        {r.comment && <p className="mt-1 text-xs text-slate-600">{r.comment}</p>}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </>
        )}
      </PageBody>
    </div>
  );
}
