import { useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { BookOpen, TrendingDown, Lightbulb, Compass, BarChart3 } from 'lucide-react';
import TopBar from '../components/layout/TopBar';
import { PageBody, Card, MeterBar } from '../components/shared/Glass';
import { generateFanStats, generateZaifMavzular } from '../data';
import { formatNumber } from '../utils/format';
import { interpolateColor } from '../utils/colors';

/* Career score colour as in the original page. */
const careerColor = (s: number) => (s >= 75 ? '#10b981' : s >= 60 ? '#f59e0b' : '#ef4444');


interface Career { name: string; subjects: string[]; score: number; demand: 'yuqori' | "o'rtacha" }

export default function MavzularPage() {
  const fanlar = useMemo(() => generateFanStats(), []);
  const zaifMavzular = useMemo(() => generateZaifMavzular(), []);

  // Weakest first: the inspector looks at the bottom of the scale.
  const byBall = useMemo(() => [...fanlar].sort((a, b) => a.ortacha_ball - b.ortacha_ball), [fanlar]);
  const weakest = byBall[0]?.fan_nomi;
  const chartData = useMemo(() => byBall.map(f => ({ name: f.fan_nomi, ball: f.ortacha_ball })), [byBall]);

  const careers = useMemo<Career[]>(() => {
    const s: Record<string, number> = {};
    for (const f of fanlar) s[f.fan_nomi] = f.ortacha_ball;
    const avg = (...k: string[]) => Math.round(k.reduce((t, x) => t + (s[x] || 0), 0) / k.length);
    const list: Career[] = [
      { name: 'IT / Dasturlash', subjects: ['Matematika', 'Informatika'], score: avg('Matematika', 'Informatika'), demand: (s['Informatika'] || 0) > 70 ? 'yuqori' : "o'rtacha" },
      { name: 'Tibbiyot', subjects: ['Biologiya', 'Kimyo'], score: avg('Biologiya', 'Kimyo'), demand: (s['Biologiya'] || 0) > 75 ? 'yuqori' : "o'rtacha" },
      { name: 'Muhandislik', subjects: ['Fizika', 'Matematika'], score: avg('Fizika', 'Matematika'), demand: (s['Fizika'] || 0) > 70 ? 'yuqori' : "o'rtacha" },
      { name: 'Huquq / Diplomatiya', subjects: ['Tarix', 'Ona tili', 'Ingliz tili'], score: avg('Tarix', 'Ona tili', 'Ingliz tili'), demand: (s['Tarix'] || 0) > 70 ? 'yuqori' : "o'rtacha" },
      { name: 'Iqtisod / Moliya', subjects: ['Matematika', 'Ingliz tili'], score: avg('Matematika', 'Ingliz tili'), demand: (s['Matematika'] || 0) > 75 ? 'yuqori' : "o'rtacha" },
    ];
    return list.sort((a, b) => b.score - a.score);
  }, [fanlar]);

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <TopBar title="Mavzular" subtitle="Fan va mavzu tahlili" />

      <PageBody>
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-4 sm:gap-5">
          <Card title="Eng zaif 3 mavzu" subtitle="Butun O'zbekiston bo'yicha" icon={TrendingDown} iconColor="#ef4444" className="xl:col-span-2">
            <ol className="divide-y divide-slate-200/60">
              {zaifMavzular.map((zm, i) => (
                <li key={zm.mavzu} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-baseline gap-2">
                    <span className="w-4 text-[11px] text-slate-400 tabular-nums">{i + 1}</span>
                    <p className="text-sm font-medium text-slate-900 flex-1 min-w-0">{zm.mavzu}</p>
                    <span className="text-sm font-semibold text-red-500 tabular-nums">{zm.ortacha_ball}%</span>
                  </div>
                  <p className="ml-6 mt-0.5 text-xs text-slate-500">{zm.fan} · {formatNumber(zm.oquvchilar_soni)} o'quvchi</p>
                  <div className="ml-6 mt-2 flex flex-wrap gap-1.5">
                    {zm.viloyatlar.map(v => <span key={v} className="tag">{v}</span>)}
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-4 rounded-xl bg-white/60 border border-white/80 p-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-800"><Lightbulb size={13} className="text-blue-600" />Tavsiya</p>
              <ul className="mt-1.5 space-y-1 text-xs text-slate-600 leading-relaxed list-disc pl-5">
                <li>Shu 3 mavzu bo'yicha respublika miqyosida mashq dasturi tayyorlansin.</li>
                <li>TekshirAI'da shu mavzular uchun maxsus mashqlar moduli yoqilsin.</li>
                <li>Eng zaif viloyatlarda qo'shimcha dars soatlari ajratilsin.</li>
              </ul>
            </div>
          </Card>

          <Card title="Fanlar bo'yicha o'rtacha ball" subtitle={weakest ? `Eng past natija: ${weakest}` : undefined} icon={BarChart3} iconColor="#3b82f6" className="xl:col-span-3">
            <div className="h-64 sm:h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} layout="vertical" margin={{ left: 0, right: 16, top: 4, bottom: 0 }}>
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" interval={0} tick={{ fontSize: 12, fill: '#334155' }} width={92} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                    formatter={(value) => [value + '%', "O'rtacha ball"]}
                    contentStyle={{ borderRadius: 10, border: '1px solid rgba(255,255,255,0.8)', background: 'rgba(255,255,255,0.9)', fontSize: 12, boxShadow: '0 6px 20px rgba(15,23,42,0.1)' }}
                  />
                  <Bar dataKey="ball" radius={[0, 5, 5, 0]} barSize={18} isAnimationActive={false}>
                    {chartData.map(entry => <Cell key={entry.name} fill={interpolateColor(entry.ball, 100)} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>

        <Card title="Fanlar va zaif mavzular" subtitle="Eng past natijadan boshlab" icon={BookOpen} iconColor="#3b82f6">
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
            {byBall.map(fan => (
              <li key={fan.fan_nomi} className="py-3 border-b border-slate-200/60 last:border-b-0 md:[&:nth-last-child(2)]:border-b-0">
                <div className="flex items-baseline gap-2">
                  <p className="text-sm font-medium text-slate-900 flex-1">{fan.fan_nomi}</p>
                  <span className="text-xs text-slate-500">{formatNumber(fan.tekshiruvlar_soni)} tekshiruv</span>
                  <span className="w-10 text-right text-sm font-semibold tabular-nums" style={{ color: interpolateColor(fan.ortacha_ball, 100) }}>{fan.ortacha_ball}%</span>
                </div>
                <div className="mt-1.5"><MeterBar value={fan.ortacha_ball} color={interpolateColor(fan.ortacha_ball, 100)} /></div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {fan.eng_zaif_mavzular.map(m => <span key={m} className="tag">{m}</span>)}
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Kasb moyilliklari" subtitle="Fan natijalariga asoslangan umumiy tahlil (respublika bo'yicha)" icon={Compass} iconColor="#a855f7">
          <ul className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {careers.map(c => (
              <li key={c.name} className="rounded-xl bg-white/55 border border-white/80 p-3.5 min-w-0">
                <p className="text-xs font-medium text-slate-800">{c.name}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums" style={{ color: careerColor(c.score) }}>{c.score}%</p>
                <div className="mt-2"><MeterBar value={c.score} color={careerColor(c.score)} /></div>
                <p className="mt-2 text-[11px] text-slate-500">{c.subjects.join(', ')}</p>
                <span className="tag mt-2">{c.demand === 'yuqori' ? 'Yuqori talab' : "O'rtacha talab"}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-slate-500">
            Har bir o'quvchining shaxsiy kasb tavsiyasi ota-ona va o'qituvchi panelida.
          </p>
        </Card>
      </PageBody>
    </div>
  );
}
