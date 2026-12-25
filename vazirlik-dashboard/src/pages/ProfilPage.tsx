import type { LucideIcon } from 'lucide-react';
import { Shield, Settings, BarChart3, Check, Bell, Clock, Zap, Activity, School, Users, GraduationCap, User } from 'lucide-react';
import TopBar from '../components/layout/TopBar';
import { PageBody, Card, Metric } from '../components/shared/Glass';
import { getKPI } from '../data';
import { formatNumber } from '../utils/format';

const VAKOLATLAR = [
  "Viloyatlar bo'yicha xarita monitoringi",
  "O'quvchilar reyting tahlili",
  'Fan va mavzular statistikasi',
  'Muammoli hududlarni aniqlash',
  'Kasb moyilliklari tahlili',
  "AI tekshiruv natijalarini ko'rish",
];

function SettingRow({ icon: Icon, label, value, valueClass = 'text-slate-900' }: { icon: LucideIcon; label: string; value: string; valueClass?: string }) {
  return (
    <li className="flex items-center gap-2.5 py-2.5">
      <Icon size={15} className="text-slate-400 shrink-0" />
      <span className="text-sm text-slate-700 flex-1">{label}</span>
      <span className={`text-sm ${valueClass}`}>{value}</span>
    </li>
  );
}

export default function ProfilPage() {
  const kpi = getKPI();

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <TopBar title="Profil" subtitle="Tizim ma'lumotlari" />

      <PageBody>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
          <section className="glass rounded-2xl p-5 flex items-center gap-4 min-w-0">
            <img src="/avatars/teacher.jpg" alt="" className="w-14 h-14 rounded-full object-cover border border-white shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">Xalq ta'limi vazirligi</h2>
              <p className="text-xs text-slate-500 mt-0.5">Monitoring tizimi administratori</p>
              <p className="text-xs text-slate-500 mt-2">TekshirAI platformasi · admin panel v1.0</p>
            </div>
          </section>

          <Card title="Tizim ko'rsatkichlari" icon={BarChart3} iconColor="#3b82f6" className="lg:col-span-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4">
              <Metric label="Maktablar" icon={School} color="#2563eb" value={formatNumber(kpi.jami_maktablar)} />
              <Metric label="O'quvchilar" icon={Users} color="#9333ea" value={formatNumber(kpi.jami_oquvchilar)} />
              <Metric label="O'qituvchilar" icon={GraduationCap} color="#4f46e5" value={formatNumber(kpi.jami_oqituvchilar)} />
              <Metric label="AI tekshiruvlar" icon={Zap} color="#db2777" value={formatNumber(kpi.ai_tekshiruvlar)} />
              <Metric label="O'rtacha ball" icon={BarChart3} color="#d97706" value={kpi.ortacha_ball + '%'} />
              <Metric label="Davomat" icon={Activity} color="#16a34a" value={kpi.ortacha_davomat + '%'} />
              <Metric label="Tejalgan vaqt" icon={Clock} color="#0d9488" value={formatNumber(kpi.tejangan_vaqt)} hint="soat" />
              <Metric label="Premium" icon={User} color="#ea580c" value={formatNumber(kpi.premium_users)} />
            </div>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          <Card title="Vakolatlar" icon={Shield} iconColor="#22c55e">
            <ul className="divide-y divide-slate-200/60">
              {VAKOLATLAR.map(text => (
                <li key={text} className="flex items-center gap-2.5 py-2.5">
                  <Check size={15} className="text-green-500 shrink-0" />
                  <span className="text-sm text-slate-700">{text}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Tizim sozlamalari" icon={Settings}>
            <ul className="divide-y divide-slate-200/60">
              <SettingRow icon={Bell} label="Bildirishnomalar" value="Yoqilgan" />
              <SettingRow icon={Clock} label="Ma'lumot yangilanishi" value="Real vaqtda" />
              <SettingRow icon={Shield} label="Xavfsizlik" value="JWT autentifikatsiya" />
              <SettingRow icon={Zap} label="AI model" value="Gemini 2.5 Flash" />
              <SettingRow icon={Activity} label="API holati" value="Ishlayapti" valueClass="text-green-600" />
            </ul>
          </Card>
        </div>
      </PageBody>
    </div>
  );
}
