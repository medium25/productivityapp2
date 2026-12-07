import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTasksStore } from '../../store/useTasksStore'
import { useHabitsStore } from '../../store/useHabitsStore'
import { useFocusHistoryStore } from '../../store/useFocusHistoryStore'
import { useQuranStore } from '../../store/useQuranStore'
import { useInsightsStore } from '../../store/useInsightsStore'
import { usePrinciplesStore } from '../../store/usePrinciplesStore'
import { useWorkoutStore } from '../../store/useWorkoutStore'
import { todayISO } from '../tasks/taskLogic'
import { greetingKey } from '../../mobile/greeting'
import { buildPraise } from './praise'

// The line in the home screen's header: the first time you open the app in a day it greets you,
// then it shows what you did well yesterday — one line at a time, each replaced by the next every
// 30 seconds with a fade (see praise.js for what counts as praiseworthy).
const GREETED_KEY = 'arkad:greetedDay'
const ROTATE_MS = 30000
const FADE_MS = 380

const readGreeted = () => { try { return localStorage.getItem(GREETED_KEY) } catch { return null } }
const writeGreeted = (day) => { try { localStorage.setItem(GREETED_KEY, day) } catch { /* ignore */ } }

export default function HomeBanner() {
  const { t } = useTranslation()
  const today = todayISO()
  const tasks = useTasksStore((s) => s.tasks)
  const habits = useHabitsStore((s) => s.habits)
  const focusSeconds = useFocusHistoryStore((s) => s.seconds)
  const listenedSeconds = useQuranStore((s) => s.listened)
  const insights = useInsightsStore((s) => s.messages)
  const diary = usePrinciplesStore((s) => s.messages)
  const workoutLogs = useWorkoutStore((s) => s.logs)
  const runningLogs = useWorkoutStore((s) => s.runningLogs)

  const items = useMemo(() => buildPraise({
    today, tasks, habits, focusSeconds, listenedSeconds, insights, diary, workoutLogs, runningLogs,
  }), [today, tasks, habits, focusSeconds, listenedSeconds, insights, diary, workoutLogs, runningLogs])

  // First visit of the day: greet first. The mark is written once the greeting has been shown.
  const greetFirst = useRef(readGreeted() !== today)
  useEffect(() => { if (greetFirst.current) writeGreeted(today) }, [today])

  const time = (p) => (p.h > 0 ? (p.m > 0 ? t('praise.hm', p) : t('praise.h', p)) : t('praise.m', p))
  const lines = useMemo(() => {
    const out = items.map((it) => {
      const params = { ...it.params }
      if ('h' in params) params.time = time(params)
      if (it.key === 'streak') params.days = t('praise.days', { count: params.count })
      return { id: it.id, text: t(`praise.${it.key}`, params) }
    })
    const hello = { id: 'hello', text: t(greetingKey(new Date().getHours())) }
    if (greetFirst.current || out.length === 0) out.unshift(hello)
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, t])

  const [index, setIndex] = useState(0)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (lines.length < 2) return undefined
    let swap
    const id = setInterval(() => {
      setLeaving(true)
      swap = setTimeout(() => { setIndex((i) => (i + 1) % lines.length); setLeaving(false) }, FADE_MS)
    }, ROTATE_MS)
    return () => { clearInterval(id); clearTimeout(swap) }
  }, [lines.length])

  const line = lines[index % lines.length]
  if (!line) return null
  return (
    <div className="hbanner" aria-live="polite">
      <span key={line.id} className={'hbanner__text' + (leaving ? ' hbanner__text--out' : '')}>{line.text}</span>
    </div>
  )
}
