import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

// The time, ticking every second — a button-sized plate in the home screen's header, next to the timer (wide screens).
export default function HomeClock() {
  const { i18n } = useTranslation()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer
    const tick = () => {
      const d = new Date()
      setNow(d)
      timer = setTimeout(tick, 1000 - d.getMilliseconds() + 5)
    }
    tick()
    return () => clearTimeout(timer)
  }, [])
  const time = now.toLocaleTimeString(i18n.language || 'ru', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  return <div className="hclock" aria-label={time}>{time}</div>
}
