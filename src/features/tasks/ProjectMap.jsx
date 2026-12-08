import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useTasksStore } from '../../store/useTasksStore'
import { addDays, todayISO } from './taskLogic'
import DateCalendar from './DateCalendar'
import { currentPointIndex, dateTone, pointDone } from './mapProject'

// The map of a project in «Мой день»: a line of points and, under it,
// the tasks of the selected point. Every date — of a point or of a task — is the same pill and opens
// the same editor.

const PT_W = 150 // width of one point on the line
const ADD_W = 96

function useDateLabel() {
  const { t, i18n } = useTranslation()
  return (iso) => {
    if (!iso) return t('mapProject.noDate')
    if (iso === todayISO()) return t('mapProject.todayShort')
    const d = new Date(`${iso}T00:00:00`)
    const sameYear = d.getFullYear() === new Date().getFullYear()
    return d.toLocaleDateString(i18n.language || 'ru', sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })
  }
}

// The date editor: quick picks, the calendar, clear. Anchored under the pill it was opened from.
function DateEditor({ anchor, value, onPick, onClose }) {
  const { t } = useTranslation()
  const ref = useRef(null)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const today = todayISO()
  const monthLater = (() => { const d = new Date(`${today}T00:00:00`); d.setMonth(d.getMonth() + 1); return d.toLocaleDateString('sv') })()

  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect()
    const w = 276
    const h = ref.current ? ref.current.offsetHeight : 360
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2))
    const top = Math.max(8, Math.min(r.bottom + 6, window.innerHeight - h - 8))
    setPos({ top, left })
  }, [anchor])

  useEffect(() => {
    const down = (e) => { if (!ref.current?.contains(e.target) && !anchor.contains(e.target)) onClose() }
    const key = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [anchor, onClose])

  const quick = [
    [t('mapProject.today'), today],
    [t('mapProject.tomorrow'), addDays(today, 1)],
    [t('mapProject.nextWeek'), addDays(today, 7)],
    [t('mapProject.nextMonth'), monthLater],
  ]
  return createPortal(
    <div ref={ref} className="pmap-pop" style={{ top: pos.top, left: pos.left }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="pmap-pop__quick">
        {quick.map(([label, iso]) => (
          <button key={iso} type="button" onClick={() => onPick(iso)}>{label}</button>
        ))}
      </div>
      <DateCalendar value={value} onChange={onPick} />
      <button type="button" className="pmap-pop__clear" onClick={() => onPick(null)}>{t('mapProject.clearDate')}</button>
    </div>,
    document.body,
  )
}

// The one date pill used for points and for tasks.
function DatePill({ date, done, onChange }) {
  const label = useDateLabel()
  const [open, setOpen] = useState(false)
  const btn = useRef(null)
  const tone = dateTone(date, done, todayISO())
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={'dpill dpill--' + tone}
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }}
      >
        {label(date)}
      </button>
      {open && btn.current && (
        <DateEditor anchor={btn.current} value={date} onPick={(iso) => { onChange(iso); setOpen(false) }} onClose={() => setOpen(false)} />
      )}
    </>
  )
}

// A one-line field: Enter saves, Esc / blur-when-empty cancels.
function InlineInput({ initial = '', placeholder, onSubmit, onCancel, className }) {
  const [v, setV] = useState(initial)
  const done = useRef(false)
  const finish = (save) => {
    if (done.current) return
    done.current = true
    if (save && v.trim()) onSubmit(v.trim())
    else onCancel()
  }
  return (
    <input
      className={'pmap-input ' + (className || '')}
      value={v}
      autoFocus
      placeholder={placeholder}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); finish(true) } if (e.key === 'Escape') finish(false) }}
    />
  )
}

export default function ProjectMap({ project }) {
  const { t } = useTranslation()
  const addPoint = useTasksStore((s) => s.addMapPoint)
  const updatePoint = useTasksStore((s) => s.updateMapPoint)
  const removePoint = useTasksStore((s) => s.removeMapPoint)
  const addTask = useTasksStore((s) => s.addMapPointTask)
  const updateTask = useTasksStore((s) => s.updateMapPointTask)
  const removeTask = useTasksStore((s) => s.removeMapPointTask)
  const reorderPoint = useTasksStore((s) => s.reorderMapPoint)
  const moveTask = useTasksStore((s) => s.moveMapPointTask)

  const { points } = project
  const cur = currentPointIndex(project)
  const [selId, setSelId] = useState(null)
  const [adding, setAdding] = useState(null) // 'point' | 'task'
  const [editing, setEditing] = useState(null) // 'point:<id>' | 'task:<id>'

  // Follow the project: the selected point is the current one until the user picks another.
  const fallback = points[cur >= 0 ? cur : points.length - 1]
  const sel = points.find((p) => p.id === selId) || fallback
  const centre = (i) => i * PT_W + PT_W / 2

  // Drag and drop: points along the line (by the dot or the name), tasks by the grip (inside the point,
  // or onto another point of the line). Pointer-based, so it works with mouse and touch.
  const [drag, setDrag] = useState(null) // { kind, id }
  const [drop, setDrop] = useState(null) // { key, side } | { toPoint }
  const els = useRef({})
  const skipClick = useRef(false)
  const reg = (key) => (el) => { if (el) els.current[key] = el; else delete els.current[key] }
  const findDrop = (kind, id, ev) => {
    if (kind === 'task') {
      const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-pt-id]')
      if (hit && hit.dataset.ptId !== sel.id) return { toPoint: hit.dataset.ptId }
    }
    const others = (kind === 'point' ? points : sel.tasks).filter((x) => x.id !== id)
    const pre = kind === 'point' ? 'p:' : 't:'
    const mid = (x) => {
      const r = els.current[pre + x.id]?.getBoundingClientRect()
      if (!r) return null
      return kind === 'point' ? r.left + r.width / 2 : r.top + r.height / 2
    }
    const pos = kind === 'point' ? ev.clientX : ev.clientY
    const to = others.filter((x) => { const m = mid(x); return m != null && m < pos }).length
    if (!others.length) return null
    return to < others.length ? { to, key: pre + others[to].id, side: 'before' } : { to, key: pre + others[others.length - 1].id, side: 'after' }
  }
  const startDrag = (e, kind, id) => {
    if (e.button !== 0) return
    const x0 = e.clientX
    const y0 = e.clientY
    const pre = kind === 'point' ? 'p:' : 't:'
    const info = { on: false, drop: null }
    const move = (ev) => {
      if (!info.on) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return
        info.on = true
        setDrag({ kind, id })
        document.body.classList.add('is-dragging')
        window.getSelection?.()?.removeAllRanges()
      }
      const node = els.current[pre + id]
      if (node) node.style.transform = kind === 'point' ? `translateX(${ev.clientX - x0}px)` : `translate(${ev.clientX - x0}px, ${ev.clientY - y0}px)`
      info.drop = findDrop(kind, id, ev)
      setDrop(info.drop)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      const node = els.current[pre + id]
      if (node) node.style.transform = ''
      document.body.classList.remove('is-dragging')
      if (info.on) {
        skipClick.current = true
        window.setTimeout(() => { skipClick.current = false }, 60)
        const d = info.drop
        if (d) {
          if (kind === 'point') reorderPoint(project.id, id, d.to)
          else if (d.toPoint) { moveTask(project.id, sel.id, id, d.toPoint, null); setSelId(d.toPoint) }
          else moveTask(project.id, sel.id, id, sel.id, d.to)
        }
      }
      setDrag(null)
      setDrop(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  const insCls = (key) => (drop && drop.key === key ? ` pmap--ins-${drop.side}` : '')
  const dragCls = (kind, id) => (drag && drag.kind === kind && drag.id === id ? ' pmap--lifted' : '')
  const lastDone = points.reduce((k, p, i) => (pointDone(p) ? i : k), -1)
  const trackFrom = centre(0)
  const trackTo = centre(Math.max(points.length - 1, 0))
  const greenTo = lastDone < 0 ? trackFrom : centre(lastDone)
  const orangeTo = cur < 0 ? greenTo : centre(cur)

  return (
    <div className="pmap">
      {points.length > 0 && (
        <div className="pmap__scroll">
          <div className="pmap__line" style={{ width: points.length * PT_W + ADD_W }}>
            <div className="pmap__track" style={{ left: trackFrom, width: Math.max(trackTo - trackFrom, 0) }}>
              <i style={{ left: 0, width: greenTo - trackFrom, background: 'var(--pm-done)' }} />
              <i style={{ left: greenTo - trackFrom, width: Math.max(orangeTo - greenTo, 0), background: 'var(--pm-now)' }} />
            </div>
            {points.map((p, i) => {
              const state = pointDone(p) ? 'done' : i === cur ? 'now' : ''
              return (
                <div key={p.id} ref={reg(`p:${p.id}`)} data-pt-id={p.id} className={'pmap__pt' + (state ? ` pmap__pt--${state}` : '') + (p === sel ? ' pmap__pt--sel' : '') + insCls(`p:${p.id}`) + dragCls('point', p.id) + (drop?.toPoint === p.id ? ' pmap__pt--drop' : '')} style={{ width: PT_W }}>
                  <button type="button" className="pmap__dot" onPointerDown={(e) => startDrag(e, 'point', p.id)} onClick={() => { if (!skipClick.current) setSelId(p.id) }} aria-label={p.name}>{pointDone(p) ? '✓' : ''}</button>
                  <button type="button" className="pmap__pt-x" onClick={() => { removePoint(project.id, p.id); if (selId === p.id) setSelId(null) }} title={t('mapProject.remove')} aria-label={t('mapProject.remove')}>×</button>
                  {editing === `point:${p.id}` ? (
                    <InlineInput initial={p.name} onSubmit={(v) => { updatePoint(project.id, p.id, { name: v }); setEditing(null) }} onCancel={() => setEditing(null)} />
                  ) : (
                    <b className="pmap__name" onPointerDown={(e) => startDrag(e, 'point', p.id)} onClick={() => { if (!skipClick.current) setSelId(p.id) }} onDoubleClick={() => setEditing(`point:${p.id}`)}>{p.name}</b>
                  )}
                  <DatePill date={p.date} done={pointDone(p)} onChange={(iso) => updatePoint(project.id, p.id, { date: iso })} />
                </div>
              )
            })}
            <div className="pmap__pt pmap__pt--add" style={{ width: ADD_W }}>
              {adding === 'point' ? (
                <InlineInput placeholder={t('mapProject.pointPlaceholder')} onSubmit={(v) => { const id = addPoint(project.id, v); setAdding(null); if (id) setSelId(id) }} onCancel={() => setAdding(null)} />
              ) : (
                <>
                  <button type="button" className="pmap__dot" onClick={() => setAdding('point')} aria-label={t('mapProject.addPoint')}>+</button>
                  <b className="pmap__name pmap__name--add" onClick={() => setAdding('point')}>{t('mapProject.addPoint')}</b>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {points.length === 0 && (
        <div className="pmap__empty">
          <span>{t('mapProject.noPoints')}</span>
          {adding === 'point' ? (
            <InlineInput placeholder={t('mapProject.pointPlaceholder')} onSubmit={(v) => { const id = addPoint(project.id, v); setAdding(null); if (id) setSelId(id) }} onCancel={() => setAdding(null)} />
          ) : (
            <button type="button" className="pmap__btn" onClick={() => setAdding('point')}>+ {t('mapProject.addPoint')}</button>
          )}
        </div>
      )}

      {sel && (
        <div className={'pmap__card' + (pointDone(sel) ? ' pmap__card--done' : '')}>
          <div className="pmap__card-h">
            <h4>{sel.name}</h4>
            <span className="pmap__sp" />
            <DatePill date={sel.date} done={pointDone(sel)} onChange={(iso) => updatePoint(project.id, sel.id, { date: iso })} />
            <button type="button" className="pmap__x" onClick={() => { removePoint(project.id, sel.id); setSelId(null) }} title={t('mapProject.remove')} aria-label={t('mapProject.remove')}>×</button>
          </div>
          <div className="pmap__sub">
            {sel.tasks.length ? t('mapProject.tasksCount', { done: sel.tasks.filter((x) => x.done).length, total: sel.tasks.length }) : t('mapProject.noTasks')}
          </div>
          {sel.tasks.map((tk) => (
            <div key={tk.id} ref={reg(`t:${tk.id}`)} className={'pmap__task' + (tk.done ? ' pmap__task--done' : '') + insCls(`t:${tk.id}`) + dragCls('task', tk.id)}>
              <span className="pmap__grip" onPointerDown={(e) => startDrag(e, 'task', tk.id)} aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
              <button
                type="button"
                className={'pmap__ring' + (tk.done ? ' pmap__ring--on' : '')}
                onClick={() => updateTask(project.id, sel.id, tk.id, { done: !tk.done })}
                aria-pressed={tk.done}
              />
              {editing === `task:${tk.id}` ? (
                <InlineInput initial={tk.title} onSubmit={(v) => { updateTask(project.id, sel.id, tk.id, { title: v }); setEditing(null) }} onCancel={() => setEditing(null)} />
              ) : (
                <span className="pmap__task-t" onDoubleClick={() => setEditing(`task:${tk.id}`)}>{tk.title}</span>
              )}
              <span className="pmap__sp" />
              <DatePill date={tk.date} done={tk.done} onChange={(iso) => updateTask(project.id, sel.id, tk.id, { date: iso })} />
              <button type="button" className="pmap__x" onClick={() => removeTask(project.id, sel.id, tk.id)} title={t('mapProject.remove')} aria-label={t('mapProject.remove')}>×</button>
            </div>
          ))}
          {adding === 'task' ? (
            <InlineInput key={sel.tasks.length} placeholder={t('mapProject.taskPlaceholder')} onSubmit={(v) => { addTask(project.id, sel.id, v); setAdding('task') }} onCancel={() => setAdding(null)} />
          ) : (
            <button type="button" className="pmap__add" onClick={() => setAdding('task')}>{t('mapProject.addTask')}</button>
          )}
        </div>
      )}
    </div>
  )
}
