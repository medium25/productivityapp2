import { create } from 'zustand'

// The header timer (see features/focus/HeaderTimer.jsx): a plain countdown the user starts from the
// top bar, separate from the Pomodoro. Kept per device in localStorage as an end time, so a reload or
// a restart does not lose it and it still fires when the app was closed for a while.
const KEY = 'arkad:quicktimer'

const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (v && typeof v === 'object') return { endsAt: v.endsAt ?? null, totalSec: v.totalSec ?? 0, finished: !!v.finished }
  } catch { /* storage unavailable */ }
  return { endsAt: null, totalSec: 0, finished: false }
}
const write = (s) => { try { localStorage.setItem(KEY, JSON.stringify({ endsAt: s.endsAt, totalSec: s.totalSec, finished: s.finished })) } catch { /* ignore */ } }

export const useQuickTimerStore = create((set, get) => ({
  ...read(),
  start: (minutes) => {
    const totalSec = Math.max(1, Math.round(minutes * 60))
    const next = { endsAt: Date.now() + totalSec * 1000, totalSec, finished: false }
    write(next)
    set(next)
  },
  // Adds time to a running (or just finished) timer.
  addMinutes: (minutes) => {
    const { endsAt, finished, totalSec } = get()
    const base = finished || !endsAt ? Date.now() : endsAt
    const next = { endsAt: base + minutes * 60000, totalSec: totalSec + minutes * 60, finished: false }
    write(next)
    set(next)
  },
  markFinished: () => {
    const next = { ...get(), finished: true }
    write(next)
    set({ finished: true })
  },
  // Stops it and clears the blinking.
  reset: () => {
    const next = { endsAt: null, totalSec: 0, finished: false }
    write(next)
    set(next)
  },
}))
