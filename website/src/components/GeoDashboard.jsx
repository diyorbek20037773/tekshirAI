import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, MousePointerClick, Map, BarChart3, School, AlertTriangle } from 'lucide-react'
import Reveal, { SectionHead } from './Reveal'
import { LINKS } from '../config'

const POINTS = [
  { key: 'map', Icon: Map },
  { key: 'rating', Icon: BarChart3 },
  { key: 'schools', Icon: School },
  { key: 'problems', Icon: AlertTriangle },
]

// Vazirlik geovizual dashboardi — alohida servisda ishlaydi, bu yerda iframe orqali ko'rsatiladi.
export default function GeoDashboard() {
  const { t } = useTranslation()
  // Xarita sahifa scrollini "tutib qolmasligi" uchun bosilmaguncha interaktiv emas
  const [active, setActive] = useState(false)

  return (
    <section id="dashboard" className="relative py-24 sm:py-32">
      <div className="container-x">
        <SectionHead eyebrow={t('geo.badge')} title={t('geo.title')} subtitle={t('geo.subtitle')} />

        <Reveal delay={0.05}>
          <ul className="mx-auto mt-10 grid max-w-4xl grid-cols-2 gap-3 sm:grid-cols-4">
            {POINTS.map(({ key, Icon }) => (
              <li key={key} className="glass flex items-center gap-2.5 px-4 py-3 text-sm font-medium text-gray-700 dark:text-gray-200">
                <Icon className="h-4 w-4 shrink-0 text-primary-600 dark:text-primary-400" aria-hidden="true" />
                {t(`geo.points.${key}`)}
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal delay={0.1}>
          <div className="relative mx-auto mt-8 max-w-6xl">
            <div className="glass overflow-hidden !rounded-[1.5rem] p-2">
              <div className="relative h-[70vh] min-h-[420px] max-h-[760px] overflow-hidden rounded-2xl bg-gray-100 dark:bg-ink-900">
                <iframe
                  src={LINKS.dashboard}
                  title={t('geo.title')}
                  loading="lazy"
                  className={`absolute inset-0 h-full w-full ${active ? '' : 'pointer-events-none'}`}
                />
                {!active && (
                  <button
                    type="button"
                    onClick={() => setActive(true)}
                    className="group absolute inset-0 flex items-end justify-center bg-gradient-to-t from-black/50 via-black/5 to-transparent pb-8"
                  >
                    <span className="btn-primary inline-flex items-center gap-2 !px-5 !py-3 text-sm">
                      <MousePointerClick className="h-4 w-4" aria-hidden="true" />
                      {t('geo.activate')}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </Reveal>

        <Reveal delay={0.15}>
          <div className="mx-auto mt-6 flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
            <p className="text-center text-xs leading-relaxed text-gray-500 dark:text-gray-400 sm:text-left">
              <span className="mr-2 inline-block rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">
                {t('geo.demoBadge')}
              </span>
              {t('geo.demoNote')}
            </p>
            <a href={LINKS.dashboard} target="_blank" rel="noopener noreferrer" className="btn-ghost inline-flex shrink-0 items-center gap-2 !px-5 !py-2.5 text-sm">
              {t('geo.open')}
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
