import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

// Today's date and the time, ticking every second — the line in the home screen's header (wide screens).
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
  const lang = i18n.language || 'ru'
  const date = now.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' })
  const time = now.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  return (
    <div className="hclock" aria-label={`${date}, ${time}`}>
      <span className="hclock__date">{date}</span>
      <b className="hclock__time">{time}</b>
    </div>
  )
}
