import { useRef, useState } from 'react'

export const fmtTime = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

// Time typed as plain digits: «1230», «930», «9» (= 09:00) become 12:30, 09:30, 09:00; the colon is put in
// while typing. Enter / click away saves, Esc cancels, an empty field clears the time.
const formatTimeDigits = (raw) => {
  const d = String(raw).replace(/\D/g, '').slice(0, 4)
  return d.length > 2 ? `${d.slice(0, -2)}:${d.slice(-2)}` : d
}
const parseTimeDigits = (raw) => {
  const d = String(raw).replace(/\D/g, '')
  if (!d) return { clear: true }
  const h = Number(d.length <= 2 ? d : d.slice(0, -2))
  const m = d.length <= 2 ? 0 : Number(d.slice(-2))
  return h < 24 && m < 60 ? { minutes: h * 60 + m } : null
}
export function TimeField({ initial, onCommit, onCancel, className }) {
  const [value, setValue] = useState(initial)
  const doneRef = useRef(false)
  const finish = (commit) => {
    if (doneRef.current) return
    doneRef.current = true
    const parsed = commit ? parseTimeDigits(value) : null
    if (parsed) onCommit(parsed.clear ? null : parsed.minutes)
    else onCancel()
  }
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="09:30"
      maxLength={5}
      className={'timed-inline ' + (className || '')}
      value={value}
      autoFocus
      onFocus={(e) => e.target.select?.()}
      onChange={(e) => setValue(formatTimeDigits(e.target.value))}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(true) }
        if (e.key === 'Escape') finish(false)
      }}
    />
  )
}

