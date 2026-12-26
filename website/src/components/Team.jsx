import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import Reveal, { SectionHead } from './Reveal'
import { TEAM, ORGS } from '../config'

// lucide-react versiyasida brend ikonkalari yo'q — LinkedIn belgisi inline SVG
const LinkedInIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
    <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
  </svg>
)

// Rasm bo'lmasa: ism-familiya bosh harflari
const initials = (name) => name.split(' ').map((w) => w[0]).join('')

function Photo({ m, className }) {
  return (
    <div className={`relative mx-auto overflow-hidden ${className}`}>
      {m.photo ? (
        <img
          src={m.photo}
          alt={m.name}
          loading="lazy"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center bg-primary-600 text-3xl font-bold text-white"
        >
          {initials(m.name)}
        </div>
      )}
      <div className="absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-black/5 dark:ring-white/10" />
    </div>
  )
}

function LinkedIn({ m }) {
  if (!m.linkedin) return null
  return (
    <a
      href={m.linkedin}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${m.name} — LinkedIn`}
      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[#0A66C2] transition hover:bg-[#0A66C2]/10 dark:text-sky-400"
    >
      <LinkedInIcon className="h-3.5 w-3.5" />
      LinkedIn
    </a>
  )
}

// Grand-final a'zosi: katta rasm + tashkilot logolari qatori
function LeadCard({ m }) {
  const { t } = useTranslation()
  const orgs = (m.orgs || []).filter((k) => ORGS[k])

  return (
    <motion.div
      whileHover={{ y: -6 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
      className="glass group flex h-full flex-col items-center overflow-hidden p-6 text-center sm:p-7"
    >
      <div className="relative">
        <div
          aria-hidden="true"
          className="absolute -inset-3 rounded-[2rem] bg-gradient-to-br from-primary-500/25 via-purple-500/15 to-transparent opacity-0 blur-xl transition duration-500 group-hover:opacity-100 dark:opacity-60"
        />
        <Photo m={m} className="h-36 w-36 rounded-3xl sm:h-40 sm:w-40" />
      </div>

      <h3 className="mt-5 text-lg font-bold leading-tight text-gray-900 dark:text-white">{m.name}</h3>
      <p className="mt-1.5 text-sm font-semibold text-primary-600 dark:text-primary-400">
        {t(`team.roles.${m.roleKey}`)}
      </p>
      {m.years && (
        <p className="mt-2 inline-flex rounded-full bg-gray-100 px-3 py-0.5 text-xs font-medium text-gray-600 dark:bg-white/[0.06] dark:text-gray-300">
          {t('team.experience', { count: m.years })}
        </p>
      )}

      {orgs.length > 0 && (
        <div className="mt-5 w-full border-t border-gray-100 pt-4 dark:border-white/10">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
            {t('team.orgsLabel')}
          </p>
          <ul aria-label={t('team.orgsLabel')} className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {orgs.map((k) => {
              const label = t(`team.orgs.${k}`)
              return (
                <li
                  key={k}
                  title={label}
                  className="flex h-14 items-center rounded-xl bg-white px-2 py-1 shadow-sm ring-1 ring-gray-200 dark:shadow-none dark:ring-white/15"
                >
                  <img src={ORGS[k]} alt={label} loading="lazy" className="h-full w-auto max-w-[8rem] object-contain" />
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <div className="mt-auto pt-4">
        <LinkedIn m={m} />
      </div>
    </motion.div>
  )
}

// Jamoaning qolgan a'zolari — ixcham karta (oldingi ko'rinish)
function MemberCard({ m }) {
  const { t } = useTranslation()
  return (
    <motion.div
      whileHover={{ y: -6 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
      className="glass group h-full overflow-hidden p-5 text-center"
    >
      <Photo m={m} className="h-28 w-28 rounded-2xl" />
      <h3 className="mt-4 text-sm font-bold leading-tight text-gray-900 dark:text-white">{m.name}</h3>
      <p className="mt-1 text-xs font-medium text-primary-600 dark:text-primary-400">{t(`team.roles.${m.roleKey}`)}</p>
      {m.years && (
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('team.experience', { count: m.years })}</p>
      )}
      {m.linkedin && (
        <div className="mt-3">
          <LinkedIn m={m} />
        </div>
      )}
    </motion.div>
  )
}

export default function Team() {
  const { t } = useTranslation()
  const leads = TEAM.filter((m) => m.grandFinal)
  const others = TEAM.filter((m) => !m.grandFinal)

  return (
    <section id="team" className="relative py-24 sm:py-32">
      <div className="container-x">
        <SectionHead eyebrow={t('team.badge')} title={t('team.title')} subtitle={t('team.subtitle')} />

        {leads.length > 0 && (
          <>
            <Reveal>
              <h3 className="mt-14 text-center text-sm font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                {t('team.grandFinal')}
              </h3>
            </Reveal>
            <div className="mx-auto mt-6 grid max-w-sm gap-5 md:max-w-none md:grid-cols-3 lg:max-w-6xl">
              {leads.map((m, i) => (
                <Reveal key={m.name} delay={i * 0.08} className="h-full">
                  <LeadCard m={m} />
                </Reveal>
              ))}
            </div>
          </>
        )}

        {others.length > 0 && (
          <>
            <Reveal>
              <h3 className="mt-16 text-center text-sm font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                {t('team.others')}
              </h3>
            </Reveal>
            <div className="mx-auto mt-6 grid max-w-md grid-cols-2 gap-5">
              {others.map((m, i) => (
                <Reveal key={m.name} delay={i * 0.07} className="h-full">
                  <MemberCard m={m} />
                </Reveal>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
