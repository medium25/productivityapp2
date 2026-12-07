import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuickTimerStore } from '../../store/useQuickTimerStore'
import { getAudioContext } from '../../audio/audioContext'

// A countdown timer in the top bar, just before the split-window button. Press it to pick minutes
// (presets or your own) and start; it counts down in the bar and, when the time is up, blinks and
// beeps until you press it. «+5» and «Сбросить» live in the same popover.
const PRESETS = [5, 10, 15, 25, 45, 60]

const fmt = (sec) => {
  const s = Math.max(0, Math.ceil(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

// Three short beeps; silent if the browser still blocks audio.
function beep() {
  try {
    const ctx = getAudioContext()
    const now = ctx.currentTime
    for (let i = 0; i < 3; i += 1) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = 880
      const t0 = now + i * 0.32
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + 0.26)
    }
  } catch { /* no audio available */ }
}

const BellIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0" />
  </svg>
)

const TimerIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="13.5" r="7.5" />
    <path d="M12 9.5v4l2.5 1.5M9.5 3h5M12 3v3" />
  </svg>
)

export default function HeaderTimer() {
  const { t } = useTranslation()
  const endsAt = useQuickTimerStore((s) => s.endsAt)
  const finished = useQuickTimerStore((s) => s.finished)
  const totalSec = useQuickTimerStore((s) => s.totalSec)
  const start = useQuickTimerStore((s) => s.start)
  const addMinutes = useQuickTimerStore((s) => s.addMinutes)
  const markFinished = useQuickTimerStore((s) => s.markFinished)
  const reset = useQuickTimerStore((s) => s.reset)
  const [now, setNow] = useState(() => Date.now())
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState('')
  const ref = useRef(null)
  const running = endsAt != null && !finished

  // Tick while counting down; the end time itself is the truth, so a throttled background tab catches up.
  useEffect(() => {
    if (!running) return undefined
    const tick = () => {
      const n = Date.now()
      setNow(n)
      if (n >= endsAt) markFinished()
    }
    tick()
    const id = setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [running, endsAt, markFinished])

  // The beeps: once when it finishes, then again every 6 seconds for a minute while it keeps blinking.
  useEffect(() => {
    if (!finished) return undefined
    beep()
    let n = 0
    const id = setInterval(() => { n += 1; if (n > 10) clearInterval(id); else beep() }, 6000)
    return () => clearInterval(id)
  }, [finished])

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const begin = useCallback((minutes) => {
    if (!(minutes > 0)) return
    start(Math.min(minutes, 24 * 60))
    setCustom('')
    setOpen(false)
  }, [start])

  const onMain = () => {
    if (finished) { reset(); return } // pressing a blinking timer silences it
    setOpen((v) => !v)
  }

  const remaining = running ? (endsAt - now) / 1000 : 0
  const label = finished ? t('headerTimer.done') : t('headerTimer.title')
  // The ring shows what is left: `--p` is the share already spent.
  const spent = finished ? 100 : totalSec > 0 ? Math.min(100, Math.max(0, (1 - remaining / totalSec) * 100)) : 0
  const active = running || finished

  return (
    <span className="htimer" ref={ref}>
      {/* Empty: a plain square button with the timer icon. Counting: a wide plate with the time and a thin
          strip along the bottom that shrinks as time passes. Finished: the plate flashes yellow ↔ red and
          says «Время!» until you press it. */}
      <button
        type="button"
        className={active ? 'htimer__btn htimer__btn--bar' + (finished ? ' htimer__btn--done' : ' htimer__btn--run') : 'htimer__btn'}
        onClick={onMain}
        title={label}
        aria-label={label}
        aria-expanded={open}
        style={active ? { '--p': spent } : undefined}
      >
        {finished ? <BellIcon /> : <TimerIcon />}
        {active && <span className="htimer__time">{finished ? t('headerTimer.timeUp') : fmt(remaining)}</span>}
        {running && <i className="htimer__strip" aria-hidden="true" />}
      </button>
      {open && (
        <div className="htimer__pop" role="dialog" aria-label={t('headerTimer.title')}>
          {running && (
            <div className="htimer__now">
              <b>{fmt(remaining)}</b>
              <span>
                <button type="button" onClick={() => addMinutes(5)}>{t('headerTimer.plus5')}</button>
                <button type="button" onClick={() => { reset(); setOpen(false) }}>{t('headerTimer.reset')}</button>
              </span>
            </div>
          )}
          <span className="htimer__label">{running ? t('headerTimer.restart') : t('headerTimer.pick')}</span>
          <div className="htimer__presets">
            {PRESETS.map((m) => (
              <button key={m} type="button" onClick={() => begin(m)}>{t('headerTimer.minShort', { n: m })}</button>
            ))}
          </div>
          <form
            className="htimer__custom"
            onSubmit={(e) => { e.preventDefault(); begin(Number(custom.replace(',', '.'))) }}
          >
            <input
              type="text"
              inputMode="decimal"
              value={custom}
              onChange={(e) => setCustom(e.target.value.replace(/[^0-9.,]/g, ''))}
              placeholder={t('headerTimer.custom')}
              aria-label={t('headerTimer.custom')}
            />
            <button type="submit" disabled={!(Number(custom.replace(',', '.')) > 0)}>{t('headerTimer.start')}</button>
          </form>
        </div>
      )}
    </span>
  )
}
