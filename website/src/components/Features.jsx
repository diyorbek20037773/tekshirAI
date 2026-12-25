import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import {
  ScanText,
  MessageCircleQuestion,
  Send,
  BrainCircuit,
  Boxes,
  FlaskConical,
  AudioLines,
  Trophy,
  LayoutDashboard,
  ClipboardList,
  BarChart3,
  BellRing,
  Compass,
  Map as MapIcon,
  Fingerprint,
  MapPin,
  Smartphone,
  MousePointerClick,
  Sparkles,
  GraduationCap,
  Users,
  ShieldCheck,
} from 'lucide-react'
import Reveal, { SectionHead } from './Reveal'
import { SUBJECT_CHIPS, STATS } from '../config'

// Feature groups. Copy lives in locales under features.groups.<group>.items.<item>.
// isNew → "Yangi" badge; wide → spans 2 columns (sm and up);
// wideSm → spans 2 columns only in the 2-column (sm/md) layout, so odd groups have no hole.
const GROUPS = [
  {
    key: 'ai',
    Icon: Sparkles,
    tint: 'primary',
    items: [
      { key: 'check', Icon: ScanText, tint: 'primary', wideSm: true },
      { key: 'chat', Icon: MessageCircleQuestion, tint: 'purple' },
      { key: 'bot', Icon: Send, tint: 'primary' },
    ],
  },
  {
    key: 'learn',
    Icon: GraduationCap,
    tint: 'success',
    items: [
      { key: 'quiz', Icon: BrainCircuit, tint: 'accent', isNew: true, wide: true },
      { key: 'lessons3d', Icon: Boxes, tint: 'purple' },
      { key: 'lab', Icon: FlaskConical, tint: 'rose' },
      { key: 'voice', Icon: AudioLines, tint: 'success' },
      { key: 'gamification', Icon: Trophy, tint: 'accent' },
    ],
  },
  {
    key: 'school',
    Icon: Users,
    tint: 'purple',
    items: [
      { key: 'dashboards', Icon: LayoutDashboard, tint: 'success' },
      { key: 'teacher', Icon: ClipboardList, tint: 'primary' },
      { key: 'risk', Icon: BarChart3, tint: 'rose' },
      { key: 'parentNotify', Icon: BellRing, tint: 'accent' },
      { key: 'career', Icon: Compass, tint: 'purple' },
      { key: 'geo', Icon: MapIcon, tint: 'primary' },
    ],
  },
  {
    key: 'secure',
    Icon: ShieldCheck,
    tint: 'rose',
    items: [
      { key: 'biometric', Icon: Fingerprint, tint: 'rose' },
      { key: 'gps', Icon: MapPin, tint: 'primary' },
      { key: 'pwa', Icon: Smartphone, tint: 'success' },
      { key: 'demo', Icon: MousePointerClick, tint: 'accent' },
    ],
  },
]

const TINT = {
  primary: 'bg-primary-500/10 text-primary-500',
  accent: 'bg-accent-500/10 text-accent-500',
  purple: 'bg-purple-500/10 text-purple-500',
  success: 'bg-success-500/10 text-success-500',
  rose: 'bg-rose-500/10 text-rose-500',
}

// Fill whole rows on large screens: 3 columns, or 4 when the count fits 4 exactly.
function lgCols(items) {
  const cells = items.reduce((n, it) => n + (it.wide ? 2 : 1), 0)
  return cells % 3 !== 0 && cells % 4 === 0 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
}

// Numbers inside descriptions come from STATS, not from the locale files
const VARS = {
  subjects: STATS.subjects,
  models: STATS.lessonModels3d,
  experiments: STATS.labExperiments,
  levels: STATS.levels,
  badges: STATS.badges,
  regions: STATS.regions,
  districts: STATS.districts,
  roles: STATS.roles,
  quizSubjects: STATS.quizSubjects,
}

function FeatureCard({ group, item, delay }) {
  const { t } = useTranslation()
  const { key, Icon, tint, isNew, wide, wideSm } = item
  const span = wide ? 'sm:col-span-2' : wideSm ? 'sm:col-span-2 lg:col-span-1' : ''
  const base = `features.groups.${group}.items.${key}`

  return (
    <Reveal delay={delay} className={`h-full ${span}`}>
      <motion.div
        whileHover={{ y: -6 }}
        transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        className={`group glass relative h-full overflow-hidden p-7 ${
          isNew ? 'border-accent-400/60 dark:border-accent-400/30' : ''
        }`}
      >
        {isNew && (
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-accent-500/[0.07] via-transparent to-primary-500/[0.07]" />
        )}
        <div className="relative flex items-start justify-between gap-3">
          <div className={`grid h-12 w-12 place-items-center rounded-2xl ${TINT[tint]}`}>
            <Icon className="h-6 w-6" aria-hidden="true" />
          </div>
          {isNew && (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent-500 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white shadow-sm shadow-accent-500/30">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t('features.new')}
            </span>
          )}
        </div>
        <h4 className="relative mt-5 text-lg font-bold text-gray-900 dark:text-white">{t(`${base}.title`)}</h4>
        <p className={`relative mt-2 text-sm leading-relaxed text-gray-500 dark:text-gray-400 ${wide ? 'max-w-2xl' : ''}`}>
          {t(`${base}.desc`, VARS)}
        </p>
        {/* hover glow */}
        <div className="pointer-events-none absolute -right-16 -top-16 h-32 w-32 rounded-full bg-primary-500/0 blur-2xl transition-all duration-500 group-hover:bg-primary-500/20" />
      </motion.div>
    </Reveal>
  )
}

export default function Features() {
  const { t } = useTranslation()
  const moreSubjects = STATS.subjects - SUBJECT_CHIPS.length

  return (
    <section id="features" className="relative py-24 sm:py-32">
      <div className="container-x">
        <SectionHead eyebrow={t('features.badge')} title={t('features.title')} subtitle={t('features.subtitle')} />

        <div className="mt-14 space-y-14 sm:space-y-16">
          {GROUPS.map((g) => (
            <div key={g.key}>
              <Reveal>
                <div className="flex items-center gap-3">
                  <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${TINT[g.tint]}`}>
                    <g.Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </div>
                  <h3 className="text-xl font-extrabold tracking-tight text-gray-900 dark:text-white sm:text-2xl">
                    {t(`features.groups.${g.key}.title`)}
                  </h3>
                  <span className="ml-2 hidden h-px flex-1 bg-gray-200 dark:bg-white/10 sm:block" aria-hidden="true" />
                </div>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-gray-500 dark:text-gray-400 sm:pl-12">
                  {t(`features.groups.${g.key}.desc`)}
                </p>
              </Reveal>

              <div className={`mt-6 grid gap-5 sm:grid-cols-2 ${lgCols(g.items)}`}>
                {g.items.map((it, i) => (
                  <FeatureCard key={it.key} group={g.key} item={it} delay={(i % 3) * 0.08} />
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* subject chips */}
        <Reveal delay={0.1}>
          <div className="mt-14 flex flex-wrap justify-center gap-2.5">
            {SUBJECT_CHIPS.map((s) => (
              <span
                key={s.label}
                className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-600 dark:border-white/10 dark:bg-white/5 dark:text-gray-300"
              >
                <span>{s.emoji}</span>
                {s.label}
              </span>
            ))}
            {moreSubjects > 0 && (
              <span className="inline-flex items-center rounded-full bg-primary-600 px-4 py-2 text-sm font-semibold text-white">
                +{moreSubjects}
              </span>
            )}
          </div>
        </Reveal>
      </div>
    </section>
  )
}
