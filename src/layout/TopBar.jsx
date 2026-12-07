import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useSplitViewStore } from '../store/useSplitViewStore'
import FloatingTimerWidget from '../features/focus/FloatingTimerWidget'
import VoiceRecorderWidget from '../features/tasks/VoiceRecorderWidget'
import { SECTIONS, getSectionTitle } from '../constants/sections'
import { useSettingsStore } from '../store/useSettingsStore'

// Where «‹» goes on a phone: a page opened from a hub goes back to that hub,
// a section goes back to the home screen (see mobile/MobileHome.jsx).
const PARENTS = [
  ['/tasks', '/razbor'],
  ['/ideas', '/razbor'],
  ['/reference-info', '/razbor'],
  ['/qaydlar/', '/qaydlar'],
  ['/sport/', '/sport'],
  ['/projects/', '/projects'],
  ['/completed', '/settings'],
  ['/trash', '/settings'],
  ['/focus', '/settings'],
]
const parentOf = (pathname) => (PARENTS.find(([p]) => pathname === p || (p.endsWith('/') && pathname.startsWith(p))) || [])[1] || '/home'

// The phone header's title: the section whose route is the longest match.
function usePageTitle(pathname) {
  const { t } = useTranslation()
  const overrides = useSettingsStore((s) => s.sectionNameOverrides)
  const extra = { '/ideas': t('tasksList.ideasTitle'), '/settings': t('nav.settings'), '/completed': t('nav.completedGroup'), '/trash': t('nav.trashGroup') }
  if (extra[pathname]) return extra[pathname]
  const hit = SECTIONS
    .filter((s) => pathname === s.route || pathname.startsWith(s.route + '/'))
    .sort((a, b) => b.route.length - a.route.length)[0]
  return hit ? getSectionTitle(hit, overrides, t) : ''
}

// The running Pomodoro session's own status pill lives here (see
// FloatingTimerWidget.jsx) — per user report, rendering it as an
// independently `position: fixed` bubble sat awkwardly disconnected from
// the app's own header instead of reading as part of it. It's a proper
// flex child of this row now, not overlaid on top of it.
export default function TopBar() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const title = usePageTitle(pathname)
  const home = pathname === '/home'
  const splitOpen = useSplitViewStore((s) => s.open)
  const toggleSplit = useSplitViewStore((s) => s.toggle)
  const label = splitOpen ? t('splitView.close') : t('splitView.toggle')
  return (
    <header className={'topbar' + (home ? ' topbar--home' : '')}>
      {/* Phone only (CSS hides it on wide screens, where the sidebar is the way around). */}
      {!home && (
        <div className="topbar__m">
          <button type="button" className="topbar__back" onClick={() => navigate(parentOf(pathname))} aria-label={t('mobile.back')}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <h1 className="topbar__title">{title}</h1>
        </div>
      )}
      <div className="topbar__timer-slot">
        <FloatingTimerWidget />
        <VoiceRecorderWidget />
      </div>
      <button
        type="button"
        className={'topbar__split-btn' + (splitOpen ? ' topbar__split-btn--on' : '')}
        onClick={toggleSplit}
        title={label}
        aria-label={label}
        aria-pressed={splitOpen}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="14" rx="3" />
          <path d="M12 5v14" />
        </svg>
      </button>
    </header>
  )
}
