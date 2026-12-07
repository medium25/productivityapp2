import { useEffect, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { SECTIONS, getSectionTitle } from '../constants/sections'
import { useSettingsStore } from '../store/useSettingsStore'
import { useTasksStore } from '../store/useTasksStore'
import { useIdeasStore } from '../store/useIdeasStore'
import { buildTodayRows } from '../features/tasks/todayRows'
import { todayISO } from '../features/tasks/taskLogic'

// Phone bottom bar (web version, variant 2): Домой · big «+» · Мой день. Shown
// only on narrow screens (CSS hides it above 720px, where the sidebar is used).
// «+» opens a quick-add sheet: one field and where the new item goes.

function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-6h-6v6H5.5A1.5 1.5 0 0 1 4 19z" />
    </svg>
  )
}

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
    </svg>
  )
}

const DESTINATIONS = ['myDay', 'tasks', 'ideas']

export default function MobileNav() {
  const { t } = useTranslation()
  const overrides = useSettingsStore((s) => s.sectionNameOverrides)
  const [open, setOpen] = useState(false)
  const [dest, setDest] = useState('myDay')
  const [text, setText] = useState('')
  const [toast, setToast] = useState('')
  const inputRef = useRef(null)

  useEffect(() => {
    if (!toast) return undefined
    const id = setTimeout(() => setToast(''), 1800)
    return () => clearTimeout(id)
  }, [toast])

  const titleOf = (id) => {
    const section = SECTIONS.find((s) => s.id === id)
    return section ? getSectionTitle(section, overrides, t) : ''
  }
  const destLabel = { myDay: titleOf('myDay'), tasks: titleOf('tasksList'), ideas: t('tasksList.ideasTitle') }

  // The field is always mounted, so it can be focused inside the tap itself —
  // iOS opens the keyboard only for a focus that happens during the gesture.
  const openSheet = () => {
    setOpen(true)
    inputRef.current?.focus()
  }
  const close = () => {
    setOpen(false)
    inputRef.current?.blur()
  }

  // Same fields as the add rows on each page: «Мой день» (UpcomingPage), «Задачи» and «Идеи» (TasksListPage).
  const submit = () => {
    const title = text.trim()
    if (!title) return
    if (dest === 'ideas') {
      useIdeasStore.getState().addIdea(title)
    } else if (dest === 'tasks') {
      useTasksStore.getState().addTask({ title, stage: 'tasks', projectId: null, createdIn: 'tasks' })
    } else {
      const today = todayISO()
      const store = useTasksStore.getState()
      const order = buildTodayRows(store.tasks, store.projects, today).map((r) => r.id)
      const id = store.addTask({ title, stage: 'tasks', createdIn: 'myday', whenDate: today, deadline: null })
      store.reorderDay([...order, id])
    }
    setText('')
    setToast(t('mobile.added', { place: destLabel[dest] }))
    close()
  }

  return (
    <>
      <nav className="mnav" aria-label={t('mobile.navLabel')}>
        <NavLink to="/home" className={({ isActive }) => 'mnav__tab' + (isActive ? ' mnav__tab--on' : '')}>
          <span className="mnav__ic"><HomeIcon /></span>
          <span>{t('mobile.home')}</span>
        </NavLink>
        <button type="button" className="mnav__add" onClick={openSheet} aria-label={t('mobile.quickAdd')}>
          <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
        <NavLink to="/upcoming/today" className={({ isActive }) => 'mnav__tab' + (isActive ? ' mnav__tab--on' : '')}>
          <span className="mnav__ic"><SunIcon /></span>
          <span>{destLabel.myDay}</span>
        </NavLink>
      </nav>

      <div className={'mquick' + (open ? ' mquick--open' : '')} aria-hidden={!open}>
        <div className="mquick__dim" onClick={close} />
        <form
          className="mquick__sheet"
          onSubmit={(e) => { e.preventDefault(); submit() }}
        >
          <span className="mquick__grab" aria-hidden="true" />
          <input
            ref={inputRef}
            className="mquick__input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') close() }}
            placeholder={dest === 'ideas' ? t('mobile.newIdea') : t('mobile.newTask')}
            enterKeyHint="done"
            tabIndex={open ? 0 : -1}
          />
          <div className="mquick__row">
            <div className="mquick__dests" role="radiogroup">
              {DESTINATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={dest === d}
                  className={'mquick__dest' + (dest === d ? ' mquick__dest--on' : '')}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => setDest(d)}
                  tabIndex={open ? 0 : -1}
                >
                  {destLabel[d]}
                </button>
              ))}
            </div>
            <button type="submit" className="mquick__go" disabled={!text.trim()} onPointerDown={(e) => e.preventDefault()} tabIndex={open ? 0 : -1} aria-label={t('mobile.add')}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
            </button>
          </div>
        </form>
      </div>

      {toast && <div className="mtoast" role="status">✓ {toast}</div>}
    </>
  )
}
