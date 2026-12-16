import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import Reveal, { SectionHead } from './Reveal'
import { TEAM } from '../config'

// lucide-react versiyasida brend ikonkalari yo'q — LinkedIn belgisi inline SVG
const LinkedInIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
    <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
  </svg>
)

// Rasm bo'lmasa: ism-familiya bosh harflari
const initials = (name) => name.split(' ').map((w) => w[0]).join('')

export default function Team() {
  const { t } = useTranslation()

  return (
    <section id="team" className="relative py-24 sm:py-32">
      <div className="container-x">
        <SectionHead eyebrow={t('team.badge')} title={t('team.title')} subtitle={t('team.subtitle')} />

        <div className="mt-14 grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
          {TEAM.map((m, i) => (
            <Reveal key={m.name} delay={(i % 5) * 0.07}>
              <motion.div
                whileHover={{ y: -6 }}
                transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                className="glass group h-full overflow-hidden p-5 text-center"
              >
                <div className="relative mx-auto h-28 w-28 overflow-hidden rounded-2xl">
                  {m.photo ? (
                    <img src={m.photo} alt={m.name} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="flex h-full w-full items-center justify-center bg-primary-600 text-3xl font-bold text-white"
                    >
                      {initials(m.name)}
                    </div>
                  )}
                  <div className="absolute inset-0 rounded-2xl ring-1 ring-inset ring-black/5 dark:ring-white/10" />
                </div>
                <h3 className="mt-4 text-sm font-bold leading-tight text-gray-900 dark:text-white">{m.name}</h3>
                <p className="mt-1 text-xs font-medium text-primary-600 dark:text-primary-400">
                  {t(`team.roles.${m.roleKey}`)}
                </p>
                {m.years && (
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('team.experience', { count: m.years })}</p>
                )}
                {m.linkedin && (
                  <a
                    href={m.linkedin}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${m.name} — LinkedIn`}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[#0A66C2] transition hover:bg-[#0A66C2]/10 dark:text-sky-400"
                  >
                    <LinkedInIcon className="h-3.5 w-3.5" />
                    LinkedIn
                  </a>
                )}
              </motion.div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
