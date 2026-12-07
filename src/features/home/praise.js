import { addDays, recursOnDate, isoFromDate } from '../tasks/taskLogic'
import { doneStreak } from '../tasks/MissedHabitBell'

// What the home screen can praise the user for. Everything here is a plain function of the data, so the
// same day always gives the same list; a line is produced only when it is really worth a compliment
// (a threshold per kind), nothing negative is ever shown.
//
//  - timer      ≥ 30 min of Pomodoro / focus time yesterday («Вчера вы работали с таймером 3 ч 10 мин»)
//  - tasks      ≥ 3 tasks finished yesterday (≥ 8: a «productive day» line)
//  - habitsAll  every habit that was due yesterday was done (at least 3 of them)
//  - streak     a habit done N days in a row, N ≥ 7 — the three longest runs
//  - quran      ≥ 15 min of recitation listened yesterday
//  - insights   insights noted yesterday
//  - diary      «Фидбек» entries written yesterday
//  - workout    an exercise or a run logged yesterday
//  - week       ≥ 15 tasks finished over the last 7 days
//
// Each result is { id, key, params } — `key` is a translation key under «praise», `params` its values;
// durations are passed as { h, m } and formatted by the caller.
const minutes = (sec) => Math.floor(sec / 60)

export function buildPraise({ today, tasks, habits, focusSeconds, listenedSeconds, insights, diary, workoutLogs, runningLogs }) {
  const yesterday = addDays(today, -1)
  const out = []

  const focusMin = minutes(focusSeconds[yesterday] || 0)
  if (focusMin >= 30) out.push({ id: 'timer', key: focusMin >= 120 ? 'timerLong' : 'timer', params: { h: Math.floor(focusMin / 60), m: focusMin % 60 } })

  const doneOn = (iso) => tasks.filter((t) => t.status === 'done' && !t.failed && !t.cleared && t.completedAt && isoFromDate(new Date(t.completedAt)) === iso).length
  const doneYesterday = doneOn(yesterday)
  if (doneYesterday >= 3) out.push({ id: 'tasks', key: doneYesterday >= 8 ? 'tasksMany' : 'tasks', params: { count: doneYesterday } })

  const applies = (h, iso) => recursOnDate({ recurrence: h.recurrence, recurrenceDays: h.recurrenceDays, whenDate: h.createdAt.slice(0, 10) }, iso)
  const dueYesterday = habits.filter((h) => h.createdAt.slice(0, 10) <= yesterday && applies(h, yesterday) && !(h.cleared && h.cleared[yesterday]))
  if (dueYesterday.length >= 3 && dueYesterday.every((h) => h.completions[yesterday])) out.push({ id: 'habitsAll', key: 'habitsAll', params: {} })

  habits
    .map((h) => ({ h, n: doneStreak(h, today, applies) }))
    .filter((x) => x.n >= 7)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
    .forEach((x) => out.push({ id: `streak-${x.h.id}`, key: 'streak', params: { count: x.n, name: x.h.title } }))

  const quranMin = minutes(listenedSeconds[yesterday] || 0)
  if (quranMin >= 15) out.push({ id: 'quran', key: 'quran', params: { h: Math.floor(quranMin / 60), m: quranMin % 60 } })

  const onDay = (list) => list.filter((m) => m.createdAt && isoFromDate(new Date(m.createdAt)) === yesterday).length
  const insightCount = onDay(insights)
  if (insightCount >= 1) out.push({ id: 'insights', key: 'insights', params: { count: insightCount } })
  const diaryCount = onDay(diary)
  if (diaryCount >= 1) out.push({ id: 'diary', key: 'diary', params: { count: diaryCount } })

  const sameDay = (e) => e.date && isoFromDate(new Date(e.date)) === yesterday
  const lifted = Object.values(workoutLogs || {}).some((cat) => Object.values(cat || {}).some((arr) => (arr || []).some(sameDay)))
  const runs = (runningLogs || []).filter(sameDay)
  if (runs.length) {
    const km = Math.round(runs.reduce((s, r) => s + (Number(r.distanceKm) || 0), 0) * 10) / 10
    out.push({ id: 'run', key: km > 0 ? 'run' : 'workout', params: { km } })
  } else if (lifted) out.push({ id: 'workout', key: 'workout', params: {} })

  let week = 0
  for (let k = 1; k <= 7; k += 1) week += doneOn(addDays(today, -k))
  if (week >= 15) out.push({ id: 'week', key: 'week', params: { count: week } })

  return out
}
