import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useSplitViewStore } from '../store/useSplitViewStore'
import FloatingTimerWidget from '../features/focus/FloatingTimerWidget'
import VoiceRecorderWidget from '../features/tasks/VoiceRecorderWidget'
import HeaderTimer from '../features/focus/HeaderTimer'
import HomeClock from '../features/home/HomeClock'
import { SECTIONS, getSectionTitle } from '../constants/sections'
import { useSettingsStore } from '../store/useSettingsStore'
import { useCustomSectionsStore } from '../store/useCustomSectionsStore'

// Where «‹» goes on a phone: a page opened from a hub goes back to that hub,
// a section goes back to the home screen (see mobile/MobileHome.jsx).
const PARENTS = [
  ['/tasks', '/razbor'],
  ['/ideas', '/razbor'],
  ['/reference-info', '/razbor'],
  ['/qaydlar/notes/', '/qaydlar/notes'],
  ['/qaydlar/notes', '/home'],
  ['/sport/', '/sport'],
  ['/projects/', '/projects'],
  ['/completed', '/settings'],
  ['/trash', '/settings'],
  ['/focus', '/settings'],
]
const parentOf = (pathname) => (PARENTS.find(([p]) => pathname === p || (p.endsWith('/') && pathname.startsWith(p))) || [])[1] || '/home'

// The header's title: the section whose route is the longest match. `rename` is set for the pages that are
// a whole section (built-in or custom): a double click on the title renames it (wide screens).
function usePageTitle(pathname) {
  const { t } = useTranslation()
  const overrides = useSettingsStore((s) => s.sectionNameOverrides)
  const setSectionName = useSettingsStore((s) => s.setSectionName)
  const customSections = useCustomSectionsStore((s) => s.sections)
  const renameCustomSection = useCustomSectionsStore((s) => s.renameSection)
  const extra = { '/ideas': t('tasksList.ideasTitle'), '/settings': t('nav.settings'), '/completed': t('nav.completedGroup'), '/trash': t('nav.trashGroup') }
  if (extra[pathname]) return { title: extra[pathname] }
  const custom = customSections.find((c) => pathname === `/custom/${c.id}`)
  if (custom) return { title: custom.name, rename: (name) => renameCustomSection(custom.id, name) }
  const hit = SECTIONS
    .filter((s) => pathname === s.route || pathname.startsWith(s.route + '/'))
    .sort((a, b) => b.route.length - a.route.length)[0]
  if (!hit) return { title: '' }
  return { title: getSectionTitle(hit, overrides, t), rename: pathname === hit.route ? (name) => setSectionName(hit.id, name) : undefined }
}

// The title of the page; on a wide screen a double click turns it into a field to rename the section.
function PageTitle({ title, rename }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(title)
  const ref = useRef(null)
  useEffect(() => { if (editing) ref.current?.select() }, [editing])
  if (editing) {
    const save = () => { rename(value); setEditing(false) }
    return (
      <input
        ref={ref}
        className="topbar__title topbar__title-input"
        value={value}
        maxLength={30}
        autoFocus
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false) }}
        onBlur={save}
      />
    )
  }
  return (
    <h1
      className="topbar__title"
      onDoubleClick={() => {
        if (!rename || !window.matchMedia('(min-width: 721px)').matches) return
        setValue(title)
        setEditing(true)
      }}
    >
      {title}
    </h1>
  )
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
  const { title, rename } = usePageTitle(pathname)
  const home = pathname === '/home'
  const splitOpen = useSplitViewStore((s) => s.open)
  const toggleSplit = useSplitViewStore((s) => s.toggle)
  const label = splitOpen ? t('splitView.close') : t('splitView.toggle')
  return (
    <header className={'topbar' + (home ? ' topbar--home' : '')}>
      {/* On every width: back to the parent page. */}
      {!home && (
        <div className="topbar__m">
          <button type="button" className={'topbar__back' + (parentOf(pathname) === '/home' ? ' topbar__back--root' : '')} onClick={() => navigate(parentOf(pathname))} aria-label={t('mobile.back')}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <PageTitle title={title} rename={rename} />
        </div>
      )}
      {home && <div className="topbar__m"><HomeClock /></div>}
      <div className="topbar__timer-slot">
        <FloatingTimerWidget />
        <VoiceRecorderWidget />
      </div>
      <HeaderTimer />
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
      <button
        type="button"
        className={'topbar__split-btn' + (pathname === '/settings' ? ' topbar__split-btn--on' : '')}
        onClick={() => navigate('/settings')}
        title={t('nav.settings')}
        aria-label={t('nav.settings')}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3.2" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
      </button>
    </header>
  )
}
