import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useTasksStore } from '../store/useTasksStore'
import { useIdeasStore } from '../store/useIdeasStore'
import { useHabitsStore } from '../store/useHabitsStore'
import { buildTodayRows } from '../features/tasks/todayRows'
import { todayISO, addDays } from '../features/tasks/taskLogic'
import { greetingKey } from './greeting'

// Dashboard home (Settings → «Главная»): the look of the Paperclip dashboard — a notice, a short list,
// four big numbers, three small cards and two «recent» lists.

const DAYS = 14
const isTasksListRow = (x) => x.status === 'active' && x.createdIn !== 'myday'
  && !(x.recurrence && x.recurrence !== 'none' && x.stage !== 'tasks')

function Stat({ value, label, sub, icon }) {
  return (
    <div className="dash-stat">
      <div className="dash-stat__v">{value}</div>
      <div className="dash-stat__l">{label}</div>
      <div className="dash-stat__s">{sub}</div>
      <span className="dash-stat__ic" aria-hidden="true">{icon}</span>
    </div>
  )
}

const I = (d) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
)

export default function DashboardHome() {
  const { t, i18n } = useTranslation()
  const tasks = useTasksStore((s) => s.tasks)
  const projects = useTasksStore((s) => s.projects)
  const ideaCount = useIdeasStore((s) => s.ideas.length)
  const habitCount = useHabitsStore((s) => s.habits.length)
  const today = todayISO()
  const now = new Date()

  const todayRows = useMemo(() => buildTodayRows(tasks, projects, today), [tasks, projects, today])
  const done = todayRows.filter((x) => x.status === 'done').length
  const left = todayRows.length - done
  const open = useMemo(() => tasks.filter(isTasksListRow).length, [tasks])
  const next = todayRows.filter((x) => x.status !== 'done').slice(0, 5)

  // Last 14 days: tasks closed per day, how many of them succeeded.
  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => addDays(today, i - (DAYS - 1))), [today])
  const stats = useMemo(() => {
    const perDay = Object.fromEntries(days.map((d) => [d, 0]))
    let ok = 0
    let failed = 0
    tasks.forEach((tk) => {
      if (tk.status !== 'done' || !tk.completedAt) return
      const d = tk.completedAt.slice(0, 10)
      if (!(d in perDay)) return
      perDay[d] += 1
      if (tk.failed) failed += 1
      else ok += 1
    })
    return { perDay, ok, failed }
  }, [tasks, days])
  const maxDay = Math.max(1, ...Object.values(stats.perDay))
  const totalDone = stats.ok + stats.failed
  const active = tasks.filter((x) => x.status === 'active').length
  const doneAll = tasks.filter((x) => x.status === 'done').length

  const recentDone = useMemo(() => tasks.filter((x) => x.status === 'done' && x.completedAt).sort((a, b) => b.completedAt.localeCompare(a.completedAt)).slice(0, 5), [tasks])
  const recentNew = useMemo(() => tasks.filter((x) => x.status === 'active' && !x.mapProjectId).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, 5), [tasks])
  const fmt = (iso) => new Date(iso).toLocaleDateString(i18n.language || 'ru', { day: 'numeric', month: 'short' })

  return (
    <div className="dash">
      <p className="dash__hi">{t(greetingKey(now.getHours()))} · {now.toLocaleDateString(i18n.language || 'ru', { weekday: 'long', day: 'numeric', month: 'long' })}</p>

      <div className={'dash-banner' + (left === 0 && todayRows.length > 0 ? ' dash-banner--ok' : '')}>
        <div>
          <b>{todayRows.length === 0 ? t('dashboard.bannerEmpty') : left === 0 ? t('dashboard.bannerDone') : t('mobile.dayLeft', { count: left })}</b>
          <span>{todayRows.length === 0 ? t('dashboard.bannerEmptySub') : left === 0 ? t('dashboard.bannerDoneSub') : t('dashboard.bannerSub')}</span>
        </div>
        <Link to="/upcoming/today" className="dash-banner__go">{t('dashboard.open')}</Link>
      </div>

      <h2 className="dash__h">{t('dashboard.today')}</h2>
      <div className="dash-box">
        {next.length === 0 ? <span className="dash-box__empty">{t('dashboard.noTasks')}</span> : (
          <ul className="dash-list">
            {next.map((x, i) => <li key={x.id}><span className="dash-list__n">{i + 1}</span><span>{x.title}</span></li>)}
          </ul>
        )}
      </div>

      <div className="dash-stats">
        <Stat value={left} label={t('dashboard.statLeft')} sub={t('dashboard.statLeftSub', { total: todayRows.length })} icon={I('M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z')} />
        <Stat value={done} label={t('dashboard.statDone')} sub={t('dashboard.statDoneSub')} icon={I('M5 12.5l4.5 4.5L19 7.5')} />
        <Stat value={open} label={t('dashboard.statOpen')} sub={t('dashboard.statOpenSub')} icon={I('M4 6h16M4 12h16M4 18h10')} />
        <Stat value={habitCount + ideaCount} label={t('dashboard.statNotes')} sub={t('dashboard.statNotesSub', { habits: habitCount, ideas: ideaCount })} icon={I('M12 3a6 6 0 0 0-4 10.5V17h8v-3.5A6 6 0 0 0 12 3zM9 21h6')} />
      </div>

      <div className="dash-cards">
        <div className="dash-card">
          <h3>{t('dashboard.activity')}</h3>
          <small>{t('dashboard.last14')}</small>
          {totalDone === 0 ? <p>{t('dashboard.noRuns')}</p> : (
            <div className="dash-bars" aria-hidden="true">
              {days.map((d) => <i key={d} style={{ height: `${Math.max(6, (stats.perDay[d] / maxDay) * 100)}%` }} className={stats.perDay[d] ? 'on' : ''} />)}
            </div>
          )}
        </div>
        <div className="dash-card">
          <h3>{t('dashboard.byStatus')}</h3>
          <small>{t('dashboard.allTime')}</small>
          {active + doneAll === 0 ? <p>{t('dashboard.noTasksYet')}</p> : (
            <>
              <div className="dash-split" aria-hidden="true"><i className="a" style={{ flex: active }} /><i className="d" style={{ flex: doneAll }} /></div>
              <p className="dash-legend"><span className="a">{t('dashboard.statusActive')} {active}</span><span className="d">{t('dashboard.statusDone')} {doneAll}</span></p>
            </>
          )}
        </div>
        <div className="dash-card">
          <h3>{t('dashboard.success')}</h3>
          <small>{t('dashboard.last14')}</small>
          {totalDone === 0 ? <p>{t('dashboard.noRuns')}</p> : <p className="dash-big">{Math.round((stats.ok / totalDone) * 100)}%</p>}
        </div>
      </div>

      <div className="dash-two">
        <div>
          <h2 className="dash__h">{t('dashboard.recentDone')}</h2>
          <div className="dash-box">
            {recentDone.length === 0 ? <span className="dash-box__empty">{t('dashboard.noTasksYet')}</span> : (
              <ul className="dash-list dash-list--plain">{recentDone.map((x) => <li key={x.id}><span>{x.title}</span><small>{fmt(x.completedAt)}</small></li>)}</ul>
            )}
          </div>
        </div>
        <div>
          <h2 className="dash__h">{t('dashboard.recentNew')}</h2>
          <div className="dash-box">
            {recentNew.length === 0 ? <span className="dash-box__empty">{t('dashboard.noTasksYet')}</span> : (
              <ul className="dash-list dash-list--plain">{recentNew.map((x) => <li key={x.id}><span>{x.title}</span>{x.createdAt && <small>{fmt(x.createdAt)}</small>}</li>)}</ul>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
