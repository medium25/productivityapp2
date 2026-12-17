import { startTransition, useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getSectionTitle } from '../constants/sections'
import { useSettingsStore } from '../store/useSettingsStore'
import { useCustomSectionsStore } from '../store/useCustomSectionsStore'
import { useNavSections, SECTION_HUE, ALSO_ACTIVE } from './useNavSections'
import { preloadRoute } from './pageRoutes'

// The side panel layout (Settings → «Навигация»): a column of sections on the left, the page on the
// right. Wide screens only — the phone keeps the tile home screen and the bottom bar.

// Date and time at the top of the panel (replaces the «Главная» row; a click still opens the home screen).
function SideClock({ active }) {
  const { i18n } = useTranslation()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer
    const tick = () => {
      const d = new Date()
      setNow(d)
      timer = setTimeout(tick, 1000 - d.getMilliseconds() + 5)
    }
    tick()
    return () => clearTimeout(timer)
  }, [])
  const lang = i18n.language || 'ru'
  const time = now.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hour12: false })
  const date = now.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <NavLink to="/home" className={'sidenav__clock' + (active ? ' sidenav__clock--on' : '')} aria-label={`${date}, ${time}`}>
      <span className="sidenav__time">{time}</span>
      <span className="sidenav__date">{date}</span>
    </NavLink>
  )
}
function GearGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  )
}

function Item({ to, hue, icon, children, active }) {
  const navigate = useNavigate()
  const warm = () => { preloadRoute(to) }
  return (
    <NavLink
      to={to}
      className={'sidenav__item' + (active ? ' sidenav__item--on' : '')}
      style={{ '--h': hue }}
      onPointerEnter={warm}
      onPointerDown={warm}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
        e.preventDefault()
        startTransition(() => navigate(to))
      }}
    >
      <span className="sidenav__ic">{icon}</span>
      <span className="sidenav__name">{children}</span>
    </NavLink>
  )
}

export default function SideNav() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const overrides = useSettingsStore((s) => s.sectionNameOverrides)
  const rows = useNavSections()
  const customSections = useCustomSectionsStore((s) => s.sections)
  // Flags the page while the panel is shown: the plain dark theme then gets the flat grey look of the panel.
  useEffect(() => {
    document.documentElement.classList.add('has-sidenav')
    return () => document.documentElement.classList.remove('has-sidenav')
  }, [])

  const isOn = (route, id) => {
    const extra = ALSO_ACTIVE[id] || []
    return [route, ...extra].some((r) => pathname === r || pathname.startsWith(`${r}/`))
  }

  return (
    <nav className="sidenav" aria-label={t('nav.settings')}>
      <SideClock active={pathname === '/home'} />
      <div className="sidenav__sep" />
      {rows.map((r) => {
        const Icon = r.section.Icon
        return (
          <Item key={r.id} to={r.section.route} hue={SECTION_HUE[r.id] || '#9aa3b5'} icon={Icon ? <Icon size={18} /> : null} active={isOn(r.section.route, r.id)}>
            {getSectionTitle(r.section, overrides, t)}
          </Item>
        )
      })}
      {customSections.map((s) => (
        <Item key={s.id} to={`/custom/${s.id}`} hue="#9aa3b5" icon={<span className="sidenav__dot" />} active={pathname.startsWith(`/custom/${s.id}`)}>{s.name}</Item>
      ))}
      <div className="sidenav__grow" />
      <Item to="/settings" hue={SECTION_HUE.settings} icon={<GearGlyph />} active={pathname.startsWith('/settings')}>{t('nav.settings')}</Item>
    </nav>
  )
}
