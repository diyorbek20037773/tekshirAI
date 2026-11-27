// Virtual laboratoriya menyusi: tajribalar, erkin rejim, vazifalar va oflayn tayyorgarlik.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, FlaskConical, Hand, WifiOff, Download, CheckCircle2, ClipboardList, Sparkles } from 'lucide-react'
import { EXPERIMENTS, SUBJECTS, FREE_LAB, getExperiment } from '../../lab/engine/experiments'
import { fetchLabAssignments, fetchStudentAttempts, flushOutbox, isStudentRole, localResults, pendingCount } from '../../lab/engine/labApi'
import { offlineStatus, prepareOffline, OFFLINE_ASSETS } from '../../lab/engine/offline'

const BENCH_ART = {
  chem: 'from-cyan-500/90 via-sky-500/80 to-blue-700/90',
  ohm: 'from-amber-400/90 via-orange-500/80 to-rose-600/90',
  pendulum: 'from-violet-500/90 via-indigo-500/80 to-blue-700/90',
}

const homeFor = role => ({ teacher: '/teacher', student: '/student', parent_student: '/student' }[role] || '/')

export default function LabHome() {
  const navigate = useNavigate()
  const role = localStorage.getItem('userRole')
  const student = isStudentRole()
  const [subject, setSubject] = useState('kimyo')
  const [assignments, setAssignments] = useState([])
  const [attempts, setAttempts] = useState([])
  const [off, setOff] = useState({ supported: false, ready: 0, total: OFFLINE_ASSETS.length })
  const [prep, setPrep] = useState(null)
  const [online, setOnline] = useState(navigator.onLine)
  const [pending, setPending] = useState(pendingCount())

  useEffect(() => {
    flushOutbox().then(() => setPending(pendingCount()))
    offlineStatus().then(setOff)
    if (student) {
      fetchLabAssignments().then(setAssignments)
      fetchStudentAttempts().then(setAttempts)
    }
    const on = () => { setOnline(true); flushOutbox().then(() => setPending(pendingCount())) }
    const offH = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', offH)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', offH) }
  }, [student])

  const best = slug => {
    const fromServer = attempts.filter(a => a.experiment_slug === slug).map(a => a.score)
    const fromLocal = localResults().filter(r => r.experiment_slug === slug).map(r => r.score)
    const all = [...fromServer, ...fromLocal]
    return all.length ? Math.max(...all) : null
  }
  const assignmentDone = id => attempts.find(a => a.assignment_id === id) || localResults().find(r => r.assignment_id === id)

  const runPrep = async () => {
    setPrep({ done: 0, total: OFFLINE_ASSETS.length })
    const st = await prepareOffline((done, total) => setPrep({ done, total }))
    setOff(st); setPrep(null)
  }

  const list = EXPERIMENTS.filter(e => e.subject === subject)
  const offlineReady = off.ready >= off.total

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.25),transparent_70%)] pointer-events-none" />
      <header className="relative max-w-5xl mx-auto px-4 pt-4 flex items-center gap-3">
        <button onClick={() => navigate(homeFor(role))} className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10" aria-label="Orqaga">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-lg font-extrabold tracking-tight">Virtual laboratoriya</h1>
          <p className="text-xs text-slate-400">3D tajribalar — qo'l harakati, sichqoncha yoki barmoq bilan</p>
        </div>
        {!online && <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-200 bg-amber-500/15 border border-amber-400/30 px-2.5 py-1 rounded-full"><WifiOff className="w-3.5 h-3.5" />Oflayn</span>}
      </header>

      <main className="relative max-w-5xl mx-auto px-4 pb-16">
        {/* Hero */}
        <section className="mt-5 rounded-3xl border border-white/10 bg-gradient-to-br from-sky-500/15 via-slate-900 to-indigo-500/15 p-5 sm:p-6 overflow-hidden relative">
          <div className="absolute -right-10 -top-10 w-56 h-56 rounded-full bg-cyan-400/20 blur-3xl" />
          <div className="relative flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-cyan-200 bg-cyan-400/10 border border-cyan-300/25 px-2.5 py-1 rounded-full"><Hand className="w-3.5 h-3.5" />Kamera qo'lingizni taniydi</div>
              <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold leading-tight">Shishani oling, quying —<br className="hidden sm:block" /> reaksiyani ko'z oldingizda ko'ring</h2>
              <p className="mt-2 text-sm text-slate-300 max-w-xl">Haqiqiy kimyoviy hisob-kitob (pH, cho'kma, gaz, harorat) va fizika qonunlari asosida ishlaydi. AI o'qituvchi har bir qadamni kuzatadi.</p>
            </div>
            <button onClick={() => navigate('/lab/free')} className="shrink-0 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 px-5 py-4 text-left transition">
              <div className="text-2xl">{FREE_LAB.icon}</div>
              <div className="mt-1 font-extrabold">{FREE_LAB.title}</div>
              <div className="text-xs text-slate-400 max-w-[200px]">{FREE_LAB.short}</div>
            </button>
          </div>
        </section>

        {/* Oflayn tayyorgarlik */}
        <section className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className={`w-10 h-10 rounded-xl grid place-items-center ${offlineReady ? 'bg-emerald-500/20 text-emerald-300' : 'bg-sky-500/15 text-sky-300'}`}>
            {offlineReady ? <CheckCircle2 className="w-5 h-5" /> : <Download className="w-5 h-5" />}
          </div>
          <div className="flex-1">
            <div className="text-sm font-bold">{offlineReady ? 'Internetsiz ishlashga tayyor' : 'Internetsiz ishlash uchun tayyorlang'}</div>
            <p className="text-xs text-slate-400">
              {offlineReady
                ? "Qo'l va bosh kuzatuvi modellari qurilmangizda saqlangan. Natijalar internet bo'lmasa navbatga yoziladi."
                : `Qo'l va bosh kuzatuvi modellarini (≈27 MB) bir marta yuklab oling — keyin laboratoriya internetsiz ishlaydi. Tayyor: ${off.ready}/${off.total}.`}
              {pending > 0 && <span className="text-amber-300"> Yuborilmagan natijalar: {pending}.</span>}
            </p>
          </div>
          {!offlineReady && (
            <button onClick={runPrep} disabled={!!prep || !online} className="rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-bold text-sm px-4 py-2">
              {prep ? `Yuklanmoqda ${prep.done}/${prep.total}` : 'Yuklab olish'}
            </button>
          )}
        </section>

        {/* O'quvchi vazifalari */}
        {student && assignments.length > 0 && (
          <section className="mt-6">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-2"><ClipboardList className="w-4 h-4" />Topshiriqlarim</h3>
            <div className="mt-2 grid sm:grid-cols-2 gap-3">
              {assignments.map(a => {
                const e = getExperiment(a.lab_experiment)
                const done = assignmentDone(a.id)
                return (
                  <button key={a.id} onClick={() => navigate(`/lab/${a.lab_experiment}?assignment=${a.id}`)}
                    className="text-left rounded-2xl border border-amber-300/25 bg-amber-400/[0.06] hover:bg-amber-400/10 p-4 transition">
                    <div className="flex items-center gap-2">
                      <span className="text-xl">{e?.icon || '🧪'}</span>
                      <span className="font-extrabold">{a.title}</span>
                      {done
                        ? <span className="ml-auto text-[11px] font-bold text-emerald-200 bg-emerald-500/20 px-2 py-0.5 rounded-full">Bajarildi · {done.score}</span>
                        : <span className="ml-auto text-[11px] font-bold text-amber-200 bg-amber-500/20 px-2 py-0.5 rounded-full">Yangi</span>}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{a.teacher_name}{a.due_date ? ` · muddati: ${new Date(a.due_date).toLocaleDateString('uz')}` : ''}</p>
                    {a.description && <p className="mt-1 text-xs text-slate-300 line-clamp-2">{a.description}</p>}
                  </button>
                )
              })}
            </div>
          </section>
        )}

        {/* Fanlar */}
        <section className="mt-6">
          <div className="flex gap-2" role="tablist" aria-label="Fanlar">
            {SUBJECTS.map(s => (
              <button key={s.id} role="tab" aria-selected={subject === s.id} onClick={() => setSubject(s.id)}
                className={`px-4 py-2 rounded-xl text-sm font-bold border transition ${subject === s.id ? 'bg-white text-slate-900 border-white' : 'bg-white/5 border-white/10 hover:bg-white/10'}`}>
                {s.icon} {s.title}
              </button>
            ))}
          </div>
          <div className="mt-3 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {list.map(e => {
              const b = best(e.slug)
              return (
                <button key={e.slug} onClick={() => navigate(`/lab/${e.slug}`)}
                  className="group text-left rounded-2xl border border-white/10 bg-white/[0.03] hover:border-sky-300/40 hover:bg-white/[0.06] overflow-hidden transition">
                  <div className={`h-24 bg-gradient-to-br ${BENCH_ART[e.bench]} relative`}>
                    <span className="absolute left-4 bottom-2 text-5xl drop-shadow-lg transition-transform group-hover:scale-110">{e.icon}</span>
                    <span className="absolute right-3 top-3 text-[11px] font-bold bg-black/30 px-2 py-0.5 rounded-full">{e.grade}-sinf</span>
                    {b != null && <span className="absolute right-3 bottom-3 text-[11px] font-bold bg-emerald-500/90 text-white px-2 py-0.5 rounded-full">Eng yaxshi baho: {b}</span>}
                  </div>
                  <div className="p-4">
                    <div className="font-extrabold">{e.title}</div>
                    <p className="mt-1 text-xs text-slate-400 leading-snug">{e.short}</p>
                    <div className="mt-2 font-mono text-[11.5px] text-emerald-200/90">{e.equation}</div>
                    <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-sky-300"><FlaskConical className="w-4 h-4" />Tajribani boshlash</div>
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {role === 'teacher' && (
          <p className="mt-6 text-xs text-slate-400 flex items-start gap-2"><Sparkles className="w-4 h-4 shrink-0 text-amber-300" />Tajribani o'quvchilarga topshiriq sifatida berish uchun: bosh sahifada «Topshiriqlar» → «Yangi» → «Virtual laboratoriya» ni tanlang. Natijalar (baho, xatolar, vaqt) avtomatik keladi.</p>
        )}
      </main>
    </div>
  )
}
