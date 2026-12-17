import { startTransition, useMemo } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { SECTIONS, getSectionTitle } from '../constants/sections'
import { useSettingsStore } from '../store/useSettingsStore'
import { useTasksStore } from '../store/useTasksStore'
import { useIdeasStore } from '../store/useIdeasStore'
import { useHabitsStore } from '../store/useHabitsStore'
import { useInsightsStore } from '../store/useInsightsStore'
import { usePrinciplesStore } from '../store/usePrinciplesStore'
import { useReferenceInfoStore } from '../store/useReferenceInfoStore'
import { useCustomSectionsStore } from '../store/useCustomSectionsStore'
import { buildTodayRows } from '../features/tasks/todayRows'
import { todayISO } from '../features/tasks/taskLogic'
import { useNavSections, SECTION_HUE, EXTRA_HUES } from '../layout/useNavSections'
import { preloadRoute } from '../layout/pageRoutes'
import { greetingKey } from './greeting'
import DashboardHome from './DashboardHome'

// Phone home screen (web version, picked by the user as variant 2): a «Мой день»
// card with the day's progress, then a tile for every section in the sidebar's
// order. The bottom bar (MobileNav.jsx) brings you back here.

// The same rows the «Задачи» page lists (see RazborHubPage.jsx).
const isTasksListRow = (x) => x.status === 'active' && x.createdIn !== 'myday'
  && !(x.recurrence && x.recurrence !== 'none' && x.stage !== 'tasks')

function DayRing({ done, total }) {
  const pct = total ? done / total : 0
  const r = 24
  const c = 2 * Math.PI * r
  return (
    <span className="mhome-ring" aria-hidden="true">
      <svg viewBox="0 0 56 56" width="56" height="56">
        <circle cx="28" cy="28" r={r} className="mhome-ring__track" />
        <circle cx="28" cy="28" r={r} className="mhome-ring__fill" strokeDasharray={`${c * pct} ${c}`} />
      </svg>
      <span className="mhome-ring__num">{done}/{total}</span>
    </span>
  )
}

// One tile. It opens the section at once on press (the page is warmed up on pointer-down and
// switched inside a React transition, so the home screen stays put until the page is ready,
// instead of flashing blank). Renaming a section: double click its title in the page header
// (see TopBar.jsx).
function Tile({ x, number }) {
  const navigate = useNavigate()
  const warm = () => { preloadRoute(x.to) }
  return (
    <Link
      to={x.to}
      className={'mhome-tile' + (x.key === 'settings' ? ' mhome-tile--settings' : '')}
      style={{ '--h': x.hue }}
      onPointerEnter={warm}
      onPointerDown={warm}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
        e.preventDefault()
        startTransition(() => navigate(x.to))
      }}
    >
      <span className="mhome-tile__ic" aria-hidden="true">{number}</span>
      <span className="mhome-tile__body">
        <span className="mhome-tile__name">{x.name}</span>
        {x.meta && <span className="mhome-tile__meta">{x.meta}</span>}
      </span>
    </Link>
  )
}

function TilesHome() {
  const { t, i18n } = useTranslation()
  const overrides = useSettingsStore((s) => s.sectionNameOverrides)
  const myDayOn = useSettingsStore((s) => s.enabledSections.myDay !== false)
  const rows = useNavSections()
  const customSections = useCustomSectionsStore((s) => s.sections)
  const tasks = useTasksStore((s) => s.tasks)
  const projects = useTasksStore((s) => s.projects)
  const ideaCount = useIdeasStore((s) => s.ideas.length)
  const habitCount = useHabitsStore((s) => s.habits.length)
  const insightCount = useInsightsStore((s) => s.messages.length)
  const diaryCount = usePrinciplesStore((s) => s.messages.length)
  const noteCount = useReferenceInfoStore((s) => s.messages.length)

  const today = todayISO()
  const todayRows = useMemo(() => buildTodayRows(tasks, projects, today), [tasks, projects, today])
  const doneToday = todayRows.filter((x) => x.status === 'done').length
  const left = todayRows.length - doneToday
  const taskCount = useMemo(() => tasks.filter(isTasksListRow).length, [tasks])

  const now = new Date()
  const dateLabel = now.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })
  const myDay = SECTIONS.find((s) => s.id === 'myDay')

  const meta = {
    razbor: `${t('razbor.taskCount', { count: taskCount })} · ${t('mobile.ideaCount', { count: ideaCount })}`,
    tasksList: t('razbor.taskCount', { count: taskCount }),
    referenceInfo: t('razbor.noteCount', { count: noteCount }),
    habits: t('mobile.habitCount', { count: habitCount }),
    insights: t('razbor.noteCount', { count: insightCount }),
    principles: t('razbor.noteCount', { count: diaryCount }),
  }

  const tiles = [
    ...rows.filter((r) => r.id !== 'myDay').map((r) => ({
      key: r.id,
      to: r.section.route,
      name: getSectionTitle(r.section, overrides, t),
      hue: SECTION_HUE[r.id] || '#9aa3b5',
      meta: meta[r.id],
    })),
    ...customSections.map((s, i) => ({ key: s.id, to: `/custom/${s.id}`, name: s.name, hue: EXTRA_HUES[i % EXTRA_HUES.length] })),
    { key: 'settings', to: '/settings', name: t('nav.settings'), hue: SECTION_HUE.settings },
  ]

  return (
    <div className="mhome">
      <header className="mhome__hello">
        <h1>{t(greetingKey(now.getHours()))}</h1>
        <p>{dateLabel}</p>
      </header>

      {myDay && myDayOn && (
        <Link to={myDay.route} className="mhome-today">
          <DayRing done={doneToday} total={todayRows.length} />
          <span className="mhome-today__text">
            <span className="mhome-today__head">
              <b>{getSectionTitle(myDay, overrides, t)}</b>
              <span className="mhome-today__count">{doneToday}/{todayRows.length}</span>
            </span>
            {/* Wide screens only (CSS): done = green, what is left = red. */}
            <span className={'mhome-today__bar' + (todayRows.length === 0 ? ' mhome-today__bar--empty' : '')} aria-hidden="true">
              <i style={{ width: todayRows.length ? `${(doneToday / todayRows.length) * 100}%` : '0%' }} />
            </span>
            <small>
              {todayRows.length === 0 ? t('mobile.dayEmpty')
                : left === 0 ? t('mobile.dayDone')
                : t('mobile.dayLeft', { count: left })}
            </small>
          </span>
          <span className="mhome-today__go" aria-hidden="true">›</span>
        </Link>
      )}

      <div className="mhome-grid">
        {tiles.map((x, i) => <Tile key={x.key} x={x} number={i + 1} />)}
      </div>
    </div>
  )
}

// Which home: tiles (default) or the Paperclip-style dashboard (Settings → «Главная»).
// With the side panel on a wide screen there is no home screen: the panel does the switching, so «/home»
// opens the first section instead.
export default function MobileHome() {
  const homeLayout = useSettingsStore((s) => s.homeLayout)
  const navLayout = useSettingsStore((s) => s.navLayout)
  const rows = useNavSections()
  if (navLayout === 'panel' && rows.length > 0 && window.matchMedia('(min-width: 721px)').matches) {
    return <Navigate to={rows[0].section.route} replace />
  }
  return homeLayout === 'dashboard' ? <DashboardHome /> : <TilesHome />
}
