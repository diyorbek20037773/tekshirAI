import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useInView, useReducedMotion } from 'framer-motion'
import {
  MapPin,
  School,
  Users,
  Gauge,
  BookOpen,
  GraduationCap,
  UserCog,
  Boxes,
  FlaskConical,
  Star,
  Map as MapIcon,
  Award,
} from 'lucide-react'
import Reveal, { SectionHead } from './Reveal'
import { STATS } from '../config'

// Thousands separator per language: "12 900" (uz/ru), "12,900" (en)
function formatNumber(n, lang) {
  const sep = lang === 'en' ? ',' : '\u00A0'
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep)
}

// Animated count-up, starts once when scrolled into view.
// Screen readers get the final value; reduced-motion users see it immediately.
function CountUp({ to, prefix = '', suffix = '' }) {
  const { i18n } = useTranslation()
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-40px' })
  const reduce = useReducedMotion()
  const [n, setN] = useState(0)

  useEffect(() => {
    if (!inView) return
    if (reduce) {
      setN(to)
      return
    }
    let raf
    const start = performance.now()
    const dur = 1600
    const tick = (now) => {
      const p = Math.min((now - start) / dur, 1)
      const eased = 1 - Math.pow(1 - p, 3)
      setN(Math.round(eased * to))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [inView, to, reduce])

  const lang = i18n.language
  return (
    <span ref={ref} className="tabular-nums">
      <span className="sr-only">
        {prefix}
        {formatNumber(to, lang)}
        {suffix}
      </span>
      <span aria-hidden="true">
        {prefix}
        {formatNumber(n, lang)}
        {suffix}
      </span>
    </span>
  )
}

const TINT = {
  primary: 'bg-primary-500/10 text-primary-500',
  accent: 'bg-accent-500/10 text-accent-500',
  purple: 'bg-purple-500/10 text-purple-500',
  success: 'bg-success-500/10 text-success-500',
  rose: 'bg-rose-500/10 text-rose-500',
}

// Platform facts — every value comes from STATS (src/config.js)
const ITEMS = [
  { key: 'subjects', value: STATS.subjects, Icon: BookOpen, tint: 'primary' },
  { key: 'grades', value: STATS.grades, prefix: '1–', Icon: GraduationCap, tint: 'success' },
  { key: 'roles', value: STATS.roles, Icon: UserCog, tint: 'purple' },
  { key: 'models3d', value: STATS.lessonModels3d, Icon: Boxes, tint: 'accent' },
  { key: 'lab', value: STATS.labExperiments, Icon: FlaskConical, tint: 'rose' },
  { key: 'levels', value: STATS.levels, Icon: Star, tint: 'accent' },
  { key: 'districts', value: STATS.districts, Icon: MapIcon, tint: 'primary' },
  { key: 'hackathon', value: STATS.hackathonPlace, Icon: Award, tint: 'success', localSuffix: true },
]

function PilotMetric({ Icon, value, prefix, suffix, label, tone }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-gray-50/80 p-5 dark:border-white/10 dark:bg-white/[0.04]">
      <Icon className={`h-5 w-5 ${tone}`} aria-hidden="true" />
      <div className="mt-3 text-3xl font-extrabold text-gray-900 dark:text-white sm:text-4xl">
        <CountUp to={value} prefix={prefix} suffix={suffix} />
      </div>
      <div className="mt-1 text-sm font-medium leading-snug text-gray-500 dark:text-gray-400">{label}</div>
    </div>
  )
}

export default function Stats() {
  const { t } = useTranslation()
  const { schools, studentsPerSchool } = STATS.pilot
  const coverage = schools * studentsPerSchool
  const showLoadTest = STATS.loadTest.verified === true

  return (
    <section id="stats" className="relative py-24 sm:py-32">
      <div className="pointer-events-none absolute inset-0 mesh-light opacity-70 dark:mesh-dark dark:opacity-50" />
      <div className="container-x relative">
        <SectionHead eyebrow={t('stats.badge')} title={t('stats.title')} subtitle={t('stats.subtitle')} />

        {/* Pilot card */}
        <Reveal delay={0.05}>
          <div className="glass relative mx-auto mt-14 max-w-6xl overflow-hidden p-7 sm:p-10">
            <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-primary-500/15 blur-3xl dark:bg-primary-500/20" />
            <div className="pointer-events-none absolute -bottom-28 -left-20 h-64 w-64 rounded-full bg-success-500/10 blur-3xl" />

            {/* With the load-test metric (3 metrics) the card stacks so the numbers keep room */}
            <div className={`relative grid items-center gap-8 ${showLoadTest ? '' : 'lg:grid-cols-[1fr_1.15fr]'}`}>
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-success-500/10 px-3 py-1 text-sm font-semibold text-success-600 dark:text-success-400">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  {t('stats.pilot.region')}
                </span>
                <h3 className="mt-5 text-2xl font-extrabold leading-tight tracking-tight text-gray-900 dark:text-white sm:text-3xl">
                  {t('stats.pilot.title', { count: schools })}
                </h3>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-gray-500 dark:text-gray-400 sm:text-base">
                  {t('stats.pilot.desc')}
                </p>
              </div>

              <div className={`grid gap-4 ${showLoadTest ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                <PilotMetric
                  Icon={School}
                  value={schools}
                  label={t('stats.pilot.schools', { count: schools })}
                  tone="text-primary-500"
                />
                <PilotMetric
                  Icon={Users}
                  value={coverage}
                  prefix="≈"
                  label={t('stats.pilot.students', { count: coverage })}
                  tone="text-success-500"
                />
                {showLoadTest && (
                  <PilotMetric
                    Icon={Gauge}
                    value={STATS.loadTest.students}
                    suffix="+"
                    label={t('stats.pilot.loadTest')}
                    tone="text-purple-500"
                  />
                )}
              </div>
            </div>

            <p className="relative mt-6 border-t border-gray-200 pt-4 text-xs leading-relaxed text-gray-500 dark:border-white/10 dark:text-gray-400">
              {t('stats.pilot.note', { schools, perSchool: studentsPerSchool })}
            </p>
          </div>
        </Reveal>

        {/* Platform facts */}
        <div className="mx-auto mt-5 grid max-w-6xl grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
          {ITEMS.map(({ key, value, prefix, Icon, tint, localSuffix }, i) => (
            <Reveal key={key} delay={(i % 4) * 0.07} className="h-full">
              <div className="glass flex h-full flex-col p-5 sm:p-6">
                <div className={`grid h-10 w-10 place-items-center rounded-xl ${TINT[tint]}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="mt-4 text-3xl font-extrabold text-gradient sm:text-4xl">
                  <CountUp to={value} prefix={prefix} suffix={localSuffix ? t(`stats.items.${key}.suffix`) : ''} />
                </div>
                <div className="mt-1.5 text-sm font-semibold text-gray-800 dark:text-gray-100">
                  {t(`stats.items.${key}.label`, { count: value })}
                </div>
                <div className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                  {t(`stats.items.${key}.hint`, { subjects: STATS.lessonSubjects3d, regions: STATS.regions, badges: STATS.badges })}
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
