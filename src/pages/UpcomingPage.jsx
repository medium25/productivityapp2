import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTasksStore } from '../store/useTasksStore'
import { useHabitsStore } from '../store/useHabitsStore'
import { Navigate, useParams } from 'react-router-dom'
import { useUiPreferencesStore } from '../store/useUiPreferencesStore'
import TaskFormModal from '../features/tasks/TaskFormModal'
import DueRequiredPrompt from '../features/tasks/DueRequiredPrompt'
import { useDragReorder } from '../features/tasks/useDragReorder'
import MyDayTimer from '../features/focus/MyDayTimer'
import { isoFromDate, todayISO, nextRecurringDate, recursOnDate } from '../features/tasks/taskLogic'
import { ROUTINE_TASKS } from '../features/tasks/dailyRoutineTasks'
import { syncHabitForTask, spawnHabitForTask, findLinkedHabit, isHabitTask } from '../features/tasks/habitTaskSync'
import { IconFocus, IconClock } from '../icons/Icons'
import { pickRowColor } from '../features/tasks/rowPalette'
import RowColorsButton from '../features/tasks/RowColorsButton'
import { useSettingsStore } from '../store/useSettingsStore'
import { CYCLE_ICON, CyclePicker } from '../features/tasks/CyclePicker'
import { buildTodayRows, orderKey } from '../features/tasks/todayRows'
import { projectRowColors, projectRole, projectLinks, groupProjectRows } from '../features/tasks/projectParent'
import MissedHabitBell, { lastMissedDay } from '../features/tasks/MissedHabitBell'
import OneStepBadge, { daysLeftUndone } from '../features/tasks/OneStepBadge'
import ProjectMap from '../features/tasks/ProjectMap'
import { TimeField, fmtTime } from '../features/tasks/TimeField'
import { currentPointIndex, pointDone } from '../features/tasks/mapProject'

// Replaced the old Projects/one-step-tasks 2-column board (per user
// request — "старое содержимое нужно убрать из раздела задач") with the
// 3 date-bucket board from the user's own reference export
// (tasks-section-export.md, section 6/8: Overdue/Today/Tomorrow). Project
// management (create/rename/pin/delete, nested tasks) still lives in full
// on the Data page's Vazifalar panel (see ReferenceInfoPage.jsx) — this
// page is now purely a due-date view across every active task regardless
// of project, plus the activity stats section below it.
const PSEUDO_TIMER_TASK_ID = '__pomodoro__'

// Each task takes its estimate (default 30 min); times flow one after
// another from the day's start with no gap between tasks (per user request —
// the automatic compensation gap was removed).
const DEFAULT_MINUTES = 30

const PX_PER_MIN = 1.4

// Schedule: a task with its own start time keeps exactly that time (it may overlap its
// neighbours — nothing is pushed or clamped); a task without one starts right when the
// previous one ends.
function computeSlots(rows, dayStart) {
  const slots = []
  let cursor = dayStart
  rows.forEach((task, i) => {
    const duration = task.estimateMinutes || DEFAULT_MINUTES
    const start = task.startMinute ?? (i === 0 ? dayStart : cursor)
    slots.push({ start, end: start + duration, duration })
    cursor = start + duration
  })
  return slots
}

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number)
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null
}

// Tiny inline field used by double-click editing (Enter/blur saves, Esc cancels).
function InlineField({ initial, onCommit, onCancel, onEnter, onBackspaceEmpty, onArrow, onMetaEnter, type = 'text', className, ...rest }) {
  const [value, setValue] = useState(initial)
  const doneRef = useRef(false)
  const finish = (commit) => {
    if (doneRef.current) return
    doneRef.current = true
    if (commit) onCommit(value)
    else onCancel()
  }
  return (
    <input
      type={type}
      className={'timed-inline ' + (className || '')}
      value={value}
      autoFocus
      onFocus={(e) => e.target.select?.()}
      onChange={(e) => setValue(e.target.value)}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && onMetaEnter) { e.preventDefault(); finish(true); onMetaEnter(); return }
        if (e.key === 'Enter') { e.preventDefault(); finish(true); if (onEnter) onEnter(value) }
        if (e.key === 'Escape') finish(false)
        if (e.key === 'Backspace' && value === '' && onBackspaceEmpty) { e.preventDefault(); finish(false); onBackspaceEmpty() }
        if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && onArrow) { e.preventDefault(); finish(true); onArrow(e.key === 'ArrowUp' ? -1 : 1) }
      }}
      {...rest}
    />
  )
}

// Drag-to-resize (per user pick, variant 1 + "в обоих временах нужно") —
// a small red handle appears on hover next to the start or end time; drag
// it up/down to move that edge. `onDrag(deltaMinutes)` fires live as the
// pointer moves, `onCommit(deltaMinutes)` once on release.
function useTimeDrag(onDrag, onCommit) {
  return (e) => {
    e.stopPropagation()
    e.preventDefault()
    const startY = e.clientY
    const onMove = (ev) => {
      const deltaMin = Math.round((ev.clientY - startY) / PX_PER_MIN / 5) * 5
      onDrag(deltaMin)
    }
    const onUp = (ev) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      const deltaMin = Math.round((ev.clientY - startY) / PX_PER_MIN / 5) * 5
      onCommit(deltaMin)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }
}

// Big figure + small unit for a task's minutes (per user pick, variant D):
// "30" over "МИН", "1:15" over "Ч".
function minutesFigure(min) {
  if (min < 60) return { n: String(min), u: 'мин' }
  const h = Math.floor(min / 60)
  const m = min % 60
  return { n: m ? `${h}:${String(m).padStart(2, '0')}` : String(h), u: 'ч' }
}

// New task titles: once the first word is finished (a space is typed) its
// first letter becomes a capital automatically (per user request).
const capitalizeAfterSpace = (v) => (/\s/.test(v) && v ? v.charAt(0).toUpperCase() + v.slice(1) : v)

const isRecurring = (task) => !!task.recurrence && task.recurrence !== 'none'

// Seven dots = how the last 7 occurrences of a recurring task went (per user
// request): filled = done, ring = missed, faint = no history yet. The live
// record carries the log (see cycleLog in useTasksStore); a task finished
// today counts its own result as the newest dot.
function cycleResults(task) {
  const log = [...(task.cycleLog || [])]
  if (task.status === 'done') log.push(task.failed ? 'missed' : 'done')
  const last = log.slice(-7)
  return [...Array(7 - last.length).fill('none'), ...last]
}

// The ✓ and ✕ in the done circle: drawn the same way (one box, one stroke width) so they match in size and weight.
const ResultIcon = ({ kind }) => (
  <svg viewBox="3 3 18 18" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === 'check' ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M6 6l12 12M18 6L6 18" />}
  </svg>
)

// Six-dot grip (per user pick, variant B): marks a card as draggable.
const DragGrip = () => (
  <span className="drag-grip" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
)

function TimedRow({ task, number, role, plinks, allTasks, onSetTimes, onClone, focusId, onFocusDone, onRowKey, linkPrev, linkNext, onToggleDone, onSetResult, onEdit, onSetCycle, onSetTitle, seriesFor, seenMiss, onDismissMiss, onMarkMissed, onSetDayMark, selecting, selected, onSelect, dragHandleProps, dragging }) {
  const [editing, setEditing] = useState(null)
  const [cycleOpen, setCycleOpen] = useState(false)
  const closeCycle = useCallback(() => setCycleOpen(false), [])
  const done = task.status === 'done'
  const stop = () => setEditing(null)
  const startEdit = (what) => (e) => { e.stopPropagation(); setEditing(what) }
  // Notes-style list: one click edits the title in place; Enter makes the next row, Backspace on an empty row removes it,
  // the arrows move between rows, ⌘Enter ticks the row.
  const notesStyle = useSettingsStore((s) => s.dayListStyle) === 'notes'
  useEffect(() => {
    if (focusId && focusId === task.id) { setEditing('title'); onFocusDone?.() }
  }, [focusId, task.id, onFocusDone])

  const rowColors = useSettingsStore((s) => s.rowColors)
  const color = role ? projectRowColors(role.project) : pickRowColor(rowColors, { recurring: isRecurring(task), project: !!task.mapProjectId })

  const results = isRecurring(task) ? cycleResults(task) : null
  const { t, i18n } = useTranslation()
  // A map project: this row carries a whole project (points and their tasks) through the days.
  const mapProject = useTasksStore((s) => (task.mapProjectId ? s.mapProjects.find((p) => p.id === task.mapProjectId) : null))
  const setMapProjectOpen = useTasksStore((s) => s.setMapProjectOpen)
  const mapOpen = !!mapProject && mapProject.open !== false && !done
  // A clone is marked «(2)», «(3)»… by the order the copies were made, so it reads as a duplicate.
  const dupNo = (() => {
    if (!task.cloneOf || !allTasks) return 0
    const group = allTasks
      .filter((x) => x.status !== 'trashed' && (x.id === task.cloneOf || x.cloneOf === task.cloneOf))
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    const i = group.findIndex((x) => x.id === task.id)
    return i > 0 ? i + 1 : 0
  })()

  return (
    <>
    <div
      className={'timed-row timed-row--lead' + (done ? ' timed-row--done' : '') + (done && task.failed ? ' timed-row--failed' : '') + (linkPrev ? ' timed-row--link-prev' : '') + (linkNext ? ' timed-row--link-next' : '') + (dragging ? ' timed-row--dragging' : '') + (selecting ? ' timed-row--selecting' : '') + (selected ? ' timed-row--selected' : '') + (plinks?.prev ? ' timed-row--plink-prev' : '') + (plinks?.next ? ' timed-row--plink-next' : '')}
      data-task-id={task.id}
      style={{ minHeight: 34, ...(role ? { '--proj-line': color.line } : null) }}
      onDoubleClick={selecting ? undefined : (e) => { if (!e.target.closest('button, input') && !mapProject) onEdit(task) }}
      onClick={selecting ? () => onSelect(task.id) : undefined}
      {...(selecting ? null : dragHandleProps)}
    >
      <span className="timed-row__actions">
        {role?.kind === 'parent' && role.locked ? (
          <button
            type="button"
            className="timed-row__done-btn timed-row__done-btn--lock"
            disabled
            title={t('tasksList.projectLocked', { done: role.done, total: role.total })}
            aria-label={t('tasksList.projectLocked', { done: role.done, total: role.total })}
          >
            {role.done}/{role.total}
          </button>
        ) : (
          <button
            type="button"
            className={'timed-row__done-btn' + (done ? (task.failed ? ' timed-row__done-btn--failed' : ' timed-row__done-btn--done') : '') + (role?.kind === 'parent' && !done ? ' timed-row__done-btn--ready' : '')}
            // Round and round: empty → green (success) → red (failed) → empty.
            onClick={() => { if (mapProject || !done || task.failed) onToggleDone(task.id); else onSetResult(task.id, 'failed') }}
            aria-label={done ? (task.failed ? 'Провал' : 'Выполнено') : 'Выполнить'}
            title={role?.kind === 'parent' && !done ? t('tasksList.projectReady') : undefined}
          >
            {done ? (task.failed ? <ResultIcon kind="x" /> : <ResultIcon kind="check" />) : null}
          </button>
        )}
      </span>
      <span className="timed-row__body" style={{ background: color.bg, color: color.text, '--h': color.hue, '--row-bg-light': color.bg }}>
        {selecting ? (
          <span className={'task-sel' + (selected ? ' task-sel--on' : '')} aria-hidden="true">
            {selected && <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
          </span>
        ) : <DragGrip />}
        <span className="timed-row__title">
          <span className="timed-row__num">{number}.</span>
          {editing === 'title' ? (
            <InlineField
              initial={task.title}
              className="timed-inline--title"
              onCancel={() => { stop(); if (!task.title) onRowKey?.(task, 'discard') }}
              onCommit={(v) => { const tt = v.trim(); if (tt && tt !== task.title) onSetTitle(task, tt); else if (!tt && !task.title) onRowKey?.(task, 'discard'); stop() }}
              {...(notesStyle && onRowKey ? {
                onEnter: (v) => onRowKey(task, 'enter', v),
                onBackspaceEmpty: task.title ? undefined : () => onRowKey(task, 'back'),
                onArrow: (dir) => onRowKey(task, 'arrow', dir),
                onMetaEnter: () => onRowKey(task, 'toggle'),
              } : null)}
            />
          ) : (
            <span className="timed-row__title-text" onClick={notesStyle && !selecting ? startEdit('title') : undefined} onDoubleClick={startEdit('title')}>{task.title}</span>
          )}
          {dupNo > 0 && editing !== 'title' && <span className="timed-row__dup">({dupNo})</span>}
          {isRecurring(task) && editing !== 'title' && (
            <span className="timed-row__repeat" title={t('tasksHub.cycleTitle')} aria-label={t('tasksHub.cycleTitle')}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></svg>
            </span>
          )}
          {editing !== 'title' && (
            <span className="timed-row__chips" onPointerDown={(e) => e.stopPropagation()}>
              {['start', 'end'].map((edge) => {
                const key = edge === 'start' ? 'startMinute' : 'endMinute'
                const value = task[key]
                const label = t(edge === 'start' ? 'tasksActivity.timeFrom' : 'tasksActivity.timeTo')
                return editing === edge ? (
                  <TimeField key={edge} initial={value != null ? fmtTime(value) : ''} className="timed-inline--time" onCancel={stop} onCommit={(m) => { onSetTimes(task, { [key]: m }); stop() }} />
                ) : (
                  <button key={edge} type="button" className={'tchip ' + (edge === 'start' ? 'tchip--s' : 'tchip--e') + (value == null ? ' tchip--empty' : '')} onClick={startEdit(edge)}>
                    <small>{label}</small>{value != null ? fmtTime(value) : '--:--'}
                  </button>
                )
              })}
              {onClone && (
                <span className="tclone">
                  <button type="button" className="tclone__btn" onClick={() => onClone(task)} title={t('tasksActivity.cloneTitle')} aria-label={t('tasksActivity.cloneTitle')}>+</button>
                </span>
              )}
            </span>
          )}
        </span>
        {role?.kind === 'parent' && <span className="proj-pill">{t('tasksList.projectPill')}</span>}
        {mapProject && (
          <>
            <span className="pmap-row-strip" aria-hidden="true">
              {mapProject.points.map((pt, i) => (
                <i key={pt.id} className={pointDone(pt) ? 'pmap-row-strip--d' : i === currentPointIndex(mapProject) ? 'pmap-row-strip--n' : ''} />
              ))}
            </span>
            <span className="proj-pill">{t('mapProject.pill')}</span>
          </>
        )}
        {results && seriesFor && (() => {
          const series = seriesFor(task)
          const applies = (h, iso) => recursOnDate({ recurrence: h.recurrence, recurrenceDays: h.recurrenceDays, whenDate: h.createdAt.slice(0, 10) }, iso)
          const missedIso = lastMissedDay(series, todayISO(), applies)
          return (
            <MissedHabitBell
              habit={series}
              missedIso={missedIso}
              unseen={!!missedIso && seenMiss?.[task.title] !== missedIso}
              today={todayISO()}
              applies={applies}
              t={t}
              locale={i18n.language || 'ru'}
              color={color.border}
              onMark={(iso) => onMarkMissed(task, series, iso)}
              onSetDayMark={(iso, mark) => onSetDayMark(task, series, iso, mark)}
              onDismiss={() => onDismissMiss(task.title, missedIso)}
            />
          )
        })()}
        {!isRecurring(task) && <OneStepBadge days={daysLeftUndone(task, todayISO())} t={t} />}
        {mapProject ? (
          <button
            type="button"
            className={'pmap-fold' + (mapOpen ? ' pmap-fold--open' : '')}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setMapProjectOpen(mapProject.id, mapProject.open === false)}
            title={t('mapProject.fold')}
            aria-label={t('mapProject.fold')}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </button>
        ) : (
          <button
            type="button"
            className={'cycle-sign' + (isRecurring(task) ? ' cycle-sign--on' : '')}
            data-cycle-trigger
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setCycleOpen((v) => !v)}
            title={t('tasksHub.cycleTitle')}
            aria-label={t('tasksHub.cycleTitle')}
          >
            {CYCLE_ICON}
          </button>
        )}
      </span>
    </div>
    {mapOpen && <div className="pmap-wrap" style={{ '--h': color.hue, '--pm': color.border }}><ProjectMap project={mapProject} color={color} /></div>}
    {cycleOpen && <CyclePicker task={task} t={t} onSet={(rec, d) => onSetCycle(task, rec, d)} onClose={closeCycle} />}
    </>
  )
}
// One date lane — Overdue / Today / Tomorrow: a dotted, Miro-style field
// holding a timed list of the day's tasks. `onAddTask` is omitted for
// Overdue (adding an already-overdue task makes no sense).
// Apple-Notes style date line of the list: «20 декабря 2026 г. в 11:13».
function notesDate(lang) {
  const d = new Date()
  const at = { ru: 'в', en: 'at', uz: 'soat' }[(lang || 'ru').slice(0, 2)] || '·'
  return `${d.toLocaleDateString(lang || 'ru', { day: 'numeric', month: 'long', year: 'numeric' })} ${at} ${d.toLocaleTimeString(lang || 'ru', { hour: '2-digit', minute: '2-digit', hour12: false })}`
}

function BucketColumn({ icon: Icon, title, tone, rows: baseRows, language, taskProps, taskDrag, onAddTask, onAddClick, onInsertAfter, onMoveToToday, defaultOrder, ghost, onGhostSubmit, onGhostCancel, conflict, onConflictPush, onConflictAfter, onConflictCancel, onDeleteMany }) {
  const { t } = useTranslation()
  const notesStyle = useSettingsStore((s) => s.dayListStyle) === 'notes'
  const [adding, setAdding] = useState(false)
  const [value, setValue] = useState('')
  const inputRef = useRef(null)
  useEffect(() => { if (adding) inputRef.current?.focus() }, [adding])

  // Default order mode (pin button): drag the rows, «Готово» saves this order for every day.
  const [ordering, setOrdering] = useState(false)
  const orderStart = useRef([])
  const startOrdering = () => { orderStart.current = baseRows.map((r) => r.id); setOrdering(true) }
  const finishOrdering = (save) => {
    if (save) defaultOrder.onSave(taskDrag.displayOrder.length === baseRows.length ? taskDrag.displayOrder.map((id) => baseRows.find((r) => r.id === id)).filter(Boolean) : baseRows)
    else defaultOrder.onRevert(orderStart.current)
    setOrdering(false)
  }
  useEffect(() => {
    if (!ordering) return undefined
    const onKey = (e) => { if (e.key === 'Escape') finishOrdering(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  // Group mode: pick several tasks and delete them together (to Трэш, like a single delete).
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState(() => new Set())
  const [confirmDel, setConfirmDel] = useState(false)
  const exitSelect = () => { setSelecting(false); setSelected(new Set()); setConfirmDel(false) }
  const toggleSelected = (id) => {
    setConfirmDel(false)
    setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })
  }
  useEffect(() => {
    if (!selecting) return undefined
    const onKey = (e) => { if (e.key === 'Escape') exitSelect() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selecting])
  const submitAdd = () => {
    const trimmed = value.trim()
    if (trimmed) onAddTask(trimmed)
    setValue('')
    setAdding(false)
  }

  // Rows follow the live order while one is being dragged.
  const rows = taskDrag.displayOrder.length === baseRows.length
    ? taskDrag.displayOrder.map((id) => baseRows.find((r) => r.id === id)).filter(Boolean)
    : baseRows
  const plinksAll = projectLinks(rows, taskProps.projects || [])
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id))
  const deleteSelected = () => {
    onDeleteMany(rows.filter((r) => selected.has(r.id)).map((r) => r.id))
    exitSelect()
  }
  return (
    <div className={'tasks-column tasks-column--bucket' + (notesStyle ? ' tasks-column--notes' : '')}>
      <div className={'tasks-column__header tasks-column__header--' + tone}>
        {tone === 'today' && <RowColorsButton />}
        <span className="tasks-column__header-title tasks-column__header-title--center">{notesStyle && tone === 'today' ? notesDate(language) : <><Icon size={15} />{title}</>}</span>
        {defaultOrder && rows.length > 0 && (
          <button
            type="button"
            className={'tasks-select-btn dorder__btn' + (ordering ? ' tasks-select-btn--on' : '')}
            onClick={() => (ordering ? finishOrdering(true) : startOrdering())}
            title={t('tasksActivity.defaultOrder')}
            aria-label={t('tasksActivity.defaultOrder')}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v8" /></svg>
            {defaultOrder.saved && <i className="dorder__dot" />}
          </button>
        )}
        {onDeleteMany && rows.length > 0 && (
          <button type="button" className={'tasks-select-btn' + (selecting ? ' tasks-select-btn--on' : '')} onClick={() => (selecting ? exitSelect() : setSelecting(true))} title={selecting ? t('tasksList.selectDone') : t('tasksList.select')} aria-label={selecting ? t('tasksList.selectDone') : t('tasksList.select')}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
              <path d="M8 12.3l2.8 2.8L16.3 9.5" />
            </svg>
          </button>
        )}
      </div>
      {ordering && (
        <div className="dorder__bar">
          <div className="dorder__txt"><b>{t('tasksActivity.orderTitle')}</b><span>{t('tasksActivity.orderHint')}</span></div>
          <button type="button" onClick={() => finishOrdering(false)}>{t('tasks.cancel')}</button>
          <button type="button" className="dorder__ok" onClick={() => finishOrdering(true)}>{t('tasksActivity.orderDone')}</button>
        </div>
      )}
      {selecting && (
        <div className="tasks-select-bar">
          <span className="tasks-select-bar__count">{t('tasksList.selectedCount', { n: selected.size })}</span>
          <button type="button" onClick={() => { setConfirmDel(false); setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id))) }}>
            {allSelected ? t('tasksList.selectNone') : t('tasksList.selectAll')}
          </button>
          {confirmDel ? (
            <>
              <span className="tasks-select-bar__ask">{t('tasksList.deleteSelectedConfirm', { n: selected.size })}</span>
              <button type="button" className="tasks-select-bar__danger" onClick={deleteSelected}>{t('tasksList.deleteSelectedYes')}</button>
              <button type="button" onClick={() => setConfirmDel(false)}>{t('tasks.cancel')}</button>
            </>
          ) : (
            <button type="button" className="tasks-select-bar__danger" disabled={selected.size === 0} onClick={() => setConfirmDel(true)}>
              {t('tasksList.deleteSelected')}{selected.size ? ` (${selected.size})` : ''}
            </button>
          )}
        </div>
      )}
      {adding && (
        <div className="tasks-cards__addtask tasks-cards__addtask--lane">
          <input
            ref={inputRef}
            type="text"
            className="tasks-cards__addtask-input"
            placeholder={t('tasksTable.addTaskPlaceholder')}
            value={value}
            onChange={(e) => setValue(capitalizeAfterSpace(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); submitAdd() }
              if (e.key === 'Escape') { setValue(''); setAdding(false) }
            }}
            onBlur={() => { if (!value.trim()) setAdding(false) }}
          />
          <button type="button" className="tasks-cards__addtask-btn" onClick={submitAdd}>+</button>
        </div>
      )}
      {rows.length === 0 && !ghost && !(conflict && conflict.tone === tone) ? (
        onAddClick ? (
          <button type="button" className="timed-add-slot" data-drop-section="today-add" onClick={onAddClick}>
            {t('tasksActivity.addSlotHint')}
          </button>
        ) : (
          <p className="tasks-cards__empty">{t('tasksActivity.bucketEmpty')}</p>
        )
      ) : (
        <div className={'timed-list' + (ordering ? ' timed-list--ordering' : '')}>
          {rows.map((task, i) => (
            <div key={task.id}>
              {taskDrag.lineSlot === i && <div className="drop-line" aria-hidden="true" />}
              <TimedRow
                task={task}
                number={i + 1}
                role={projectRole(task, taskProps.allTasks || [], taskProps.projects || [])}
                plinks={plinksAll[i]}
                linkPrev={task.status === 'done' && i > 0 && rows[i - 1].status === 'done'}
                linkNext={task.status === 'done' && i < rows.length - 1 && rows[i + 1].status === 'done'}
                mode={tone}
                onMoveToToday={onMoveToToday}
                language={language}
                dragHandleProps={taskDrag.bindHandle(task.id, task.title)}
                dragging={taskDrag.draggingId === task.id}
                selecting={selecting}
                selected={selected.has(task.id)}
                onSelect={toggleSelected}
                {...taskProps}
              />
              {ghost && ghost.insertAfterId === task.id && !(conflict && conflict.tone === tone) ? (
                <GhostRow key="mid" ghost={ghost} onSubmit={onGhostSubmit} onCancel={onGhostCancel} />
              ) : (
                onInsertAfter && !selecting && i < rows.length - 1 && (
                  <button
                    type="button"
                    className="timed-insert"
                    onClick={() => onInsertAfter(task)}
                    aria-label={t('tasksActivity.insertHere')}
                    title={t('tasksActivity.insertHere')}
                  >
                    +
                  </button>
                )
              )}
            </div>
          ))}
          {taskDrag.lineSlot === rows.length && <div className="drop-line" aria-hidden="true" />}
          {ghost && !ghost.insertAfterId && !(conflict && conflict.tone === tone) ? (
            <GhostRow key={ghost.taskId || 'new'} ghost={ghost} onSubmit={onGhostSubmit} onCancel={onGhostCancel} />
          ) : (
            !conflict && !selecting && onAddClick && (
              <button type="button" className="timed-add-slot" data-drop-section="today-add" onClick={onAddClick}>
                {t('tasksActivity.addSlotHint')}
              </button>
            )
          )}
          {conflict && conflict.tone === tone && (
            <ConflictRow conflict={conflict} onPush={onConflictPush} onAfter={onConflictAfter} onCancel={onConflictCancel} />
          )}
        </div>
      )}
    </div>
  )
}

// Inline add row (user pick, "ghost row"): a dashed row at the end of Today —
// just a title and "Добавить" (no start time / minutes any more, per user
// request; minutes are set later from the row's own "+ время").
function GhostRow({ ghost, onSubmit, onCancel }) {
  const { t } = useTranslation()
  const [title, setTitle] = useState(ghost.title || '')
  const [kind, setKind] = useState('task') // 'task' | 'project'
  const valid = title.trim().length > 0
  const submit = () => { if (valid) onSubmit({ title: title.trim(), minutes: null, startMinute: null, kind }) }
  const onKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submit() }
    if (e.key === 'Escape') onCancel()
  }
  return (
    <div className="timed-row timed-ghost timed-ghost--simple">
      {ghost.isNew && (
        <span className="ghost-kind" role="group">
          <button type="button" className={kind === 'task' ? 'ghost-kind--on' : ''} onClick={() => setKind('task')}>{t('mapProject.kindTask')}</button>
          <button type="button" className={kind === 'project' ? 'ghost-kind--on' : ''} onClick={() => setKind('project')}>{t('mapProject.kindProject')}</button>
        </span>
      )}
      <span className="timed-row__title">
        {ghost.isNew ? (
          <input
            type="text"
            className="timed-ghost__title"
            value={title}
            autoFocus
            placeholder={kind === 'project' ? t('mapProject.projectPlaceholder') : t('tasks.gtd.inboxQuickAddPlaceholder')}
            onChange={(e) => setTitle(capitalizeAfterSpace(e.target.value))}
            onKeyDown={onKey}
          />
        ) : (
          <b>{ghost.title}</b>
        )}
      </span>
      <button type="button" className="timed-ghost__add timed-ghost__add--inline" disabled={!valid} onClick={submit}>{t('tasksActivity.addBtn')}</button>
      <button type="button" className="timed-ghost__cancel" onClick={onCancel} aria-label={t('tasks.cancel')} title={t('tasks.cancel')}>×</button>
    </div>
  )
}

// Time already taken — named right in the list, with the way out.
function ConflictRow({ conflict, onPush, onAfter, onCancel }) {
  const { t } = useTranslation()
  return (
    <div className="timed-row timed-ghost timed-ghost--conflict">
      <span className="timed-ghost__msg">
        {t('tasksActivity.conflictBody', { start: fmtTime(conflict.blockerSlot.start), end: fmtTime(conflict.blockerSlot.end), title: conflict.blocker.title })}
      </span>
      <div className="timed-ghost__line">
        {!conflict.blockerIsRoutine && <button type="button" className="timed-ghost__queue" onClick={onPush}>{t('tasksActivity.conflictPush')}</button>}
        <button type="button" className={conflict.blockerIsRoutine ? 'timed-ghost__queue' : 'timed-ghost__set'} onClick={onAfter}>{t('tasksActivity.conflictAfter')}</button>
        <button type="button" className="timed-ghost__set" onClick={onCancel}>{t('tasks.cancel')}</button>
      </div>
    </div>
  )
}

export default function UpcomingPage() {
  const { t, i18n } = useTranslation()
  const tasks = useTasksStore((s) => s.tasks)
  const projects = useTasksStore((s) => s.projects)
  const addTask = useTasksStore((s) => s.addTask)
  const updateTask = useTasksStore((s) => s.updateTask)
  const deleteTask = useTasksStore((s) => s.deleteTask)
  const toggleTaskDone = useTasksStore((s) => s.toggleTaskDone)
  const addProject = useTasksStore((s) => s.addProject)
  const habits = useHabitsStore((s) => s.habits)
  const addHabit = useHabitsStore((s) => s.addHabit)
  const setHabitCompletion = useHabitsStore((s) => s.setCompletion)
  const toggleHabitCompletion = useHabitsStore((s) => s.toggleCompletion)
  const setHabitDayMark = useHabitsStore((s) => s.setDayMark)
  const setTaskResult = useTasksStore((s) => s.setTaskResult)
  const addMapProject = useTasksStore((s) => s.addMapProject)
  const renameMapProject = useTasksStore((s) => s.renameMapProject)
  const convertTaskToProject = useTasksStore((s) => s.convertToProject)
  const reorderDay = useTasksStore((s) => s.reorderDay)
  const discardEmptyTask = useTasksStore((s) => s.discardEmptyTask)
  // Re-read at local midnight / on refocus so an unfinished Today task falls
  // into "Надо сделать" even when the page was left open overnight.
  const [today, setToday] = useState(todayISO)
  useEffect(() => {
    let timer
    const sync = () => setToday(todayISO())
    const schedule = () => {
      const now = new Date()
      timer = setTimeout(() => { sync(); schedule() }, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 3) - now)
    }
    schedule()
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => { clearTimeout(timer); window.removeEventListener('focus', sync); document.removeEventListener('visibilitychange', sync) }
  }, [])

  const [modalOpen, setModalOpen] = useState(false)
  const [editingTask, setEditingTask] = useState(null)
  const openEdit = (task) => {
    setEditingTask(task)
    setModalOpen(true)
  }
  const handleSave = (fields) => {
    if (editingTask) updateTask(editingTask.id, fields)
    setModalOpen(false)
  }

  const [timerOpen, setTimerOpen] = useState(false)

  const [pendingDateTask, setPendingDateTask] = useState(null)
  const [schedulePrompt, setSchedulePrompt] = useState(null)
  const [focusId, setFocusId] = useState(null)
  const clearFocus = useCallback(() => setFocusId(null), [])
  const [conflict, setConflict] = useState(null)
  const dayStart = useUiPreferencesStore((s) => s.dayStartMinutes)
  // «Понял» on a missed-habit card hides its bell until the next miss (kept per device, by title).
  const [seenMiss, setSeenMiss] = useState(() => {
    try { return JSON.parse(localStorage.getItem('arkad:missedSeen') || '{}') } catch { return {} }
  })
  const dismissMiss = (title, iso) => {
    setSeenMiss((prev) => {
      const next = { ...prev, [title]: iso }
      try { localStorage.setItem('arkad:missedSeen', JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
  }
  // The history of a repeating task's series: every finished copy (each completion is its own record),
  // plus the linked habit's days when it is a habit — this feeds the activity map.
  const seriesFor = (task) => {
    const habit = isHabitTask(task) ? findLinkedHabit(habits, task.title) : null
    const completions = { ...(habit?.completions || {}) }
    const failures = { ...(habit?.failures || {}) }
    const cleared = { ...(habit?.cleared || {}) }
    let created = (habit?.createdAt || task.createdAt || `${todayISO()}T00:00:00`).slice(0, 10)
    tasks.forEach((x) => {
      if (x.title !== task.title || !x.recurrence || x.recurrence === 'none' || x.status === 'trashed') return
      const c = (x.createdAt || '').slice(0, 10)
      if (c && c < created) created = c
      if (x.status === 'done' && x.completedAt) {
        const day = isoFromDate(new Date(x.completedAt))
        if (x.cleared) cleared[day] = true
        else if (x.failed) failures[day] = true
        else completions[day] = true
      }
    })
    return { id: habit?.id || task.id, title: task.title, createdAt: `${created}T00:00:00`, completions, failures, cleared, recurrence: task.recurrence, recurrenceDays: task.recurrenceDays }
  }
  // Marks a missed day done: on the linked habit when there is one, otherwise as a finished copy of the task.
  const markMissed = (task, series, iso) => {
    const habit = isHabitTask(task) ? findLinkedHabit(habits, task.title) : null
    if (habit) { toggleHabitCompletion(habit.id, iso); return }
    addTask({
      title: task.title, stage: 'tasks', projectId: task.projectId, createdIn: task.createdIn,
      recurrence: task.recurrence, recurrenceDays: task.recurrenceDays,
      whenDate: iso, status: 'done', completedAt: `${iso}T12:00:00`,
    })
  }
  // Sets one day on the activity map by hand — green (done), red (failed), empty — on the linked habit, and for a
  // plain repeating task on its own history: a finished copy of the task per day. Existing records are changed in
  // place, never sent to the trash: today's record is the row shown in «Мой день», it must stay there.
  const setDayMark = (task, series, iso, mark) => {
    const habit = isHabitTask(task) ? findLinkedHabit(habits, task.title) : null
    if (habit) setHabitDayMark(habit.id, iso, mark)
    const sameSeries = (x) => x.title === task.title && x.recurrence && x.recurrence !== 'none'
    const copies = tasks.filter((x) => sameSeries(x) && x.status === 'done' && x.completedAt && isoFromDate(new Date(x.completedAt)) === iso)
    const [copy, ...extra] = copies
    extra.forEach((x) => deleteTask(x.id))
    const isToday = iso === todayISO()
    const live = isToday ? tasks.find((x) => sameSeries(x) && x.status === 'active' && (x.deadline || x.whenDate) === iso) : null
    const newCopy = (fields) => addTask({
      title: task.title, stage: 'tasks', projectId: task.projectId, createdIn: task.createdIn,
      recurrence: task.recurrence, recurrenceDays: task.recurrenceDays,
      whenDate: iso, status: 'done', completedAt: `${iso}T12:00:00`, ...fields,
    })
    if (mark === 'done' || mark === 'failed') {
      const failed = mark === 'failed'
      if (copy) {
        if (isToday) setTaskResult(copy.id, failed ? 'failed' : 'success')
        else updateTask(copy.id, { failed, cleared: false })
        if (isToday && copy.cleared) updateTask(copy.id, { cleared: false })
      } else if (live) toggleTaskDone(live.id, failed ? 'failed' : undefined)
      else newCopy({ failed, cleared: false })
      return
    }
    // The day is empty (cleared, or no mark at all).
    if (copy) {
      if (isToday) toggleTaskDone(copy.id) // today's row is reopened, it stays in the list
      else if (mark === 'cleared') updateTask(copy.id, { failed: false, cleared: true })
      else deleteTask(copy.id)
    } else if (mark === 'cleared' && !isToday) newCopy({ failed: false, cleared: true })
  }
  const taskProps = {
    projects,
    allTasks: tasks,
    seriesFor,
    seenMiss,
    onDismissMiss: dismissMiss,
    onMarkMissed: markMissed,
    onSetDayMark: setDayMark,
    onToggleDone: (id) => {
      const task = tasks.find((t) => t.id === id)
      toggleTaskDone(id)
      if (!task) return
      const habit = isHabitTask(task) ? findLinkedHabit(habits, task.title) : null
      if (task.status === 'done' && task.failed) {
        // Back to empty from red: the habit's red mark goes too.
        if (habit) setHabitDayMark(habit.id, todayISO(), null)
      } else {
        syncHabitForTask(task, task.status !== 'done', { habits, setCompletion: setHabitCompletion })
      }
    },
    // Green → red: the task stays finished but counts as a miss; its habit's day turns red too.
    onSetResult: (id, result) => {
      const task = tasks.find((t) => t.id === id)
      setTaskResult(id, result)
      const habit = task && isHabitTask(task) ? findLinkedHabit(habits, task.title) : null
      if (habit && result === 'failed') setHabitDayMark(habit.id, todayISO(), 'failed')
    },
    onEdit: openEdit,
    onEditDeadline: setPendingDateTask,
    onDelete: deleteTask,
    // Times are fully manual: whatever is typed stays; nothing is calculated or moved.
    onSetTimes: (task, patch) => {
      const next = { ...task, ...patch }
      const upd = { ...patch, timesDay: todayISO() }
      if (next.startMinute != null && next.endMinute != null && next.endMinute > next.startMinute) upd.estimateMinutes = next.endMinute - next.startMinute
      updateTask(task.id, upd)
    },
    focusId,
    onFocusDone: clearFocus,
    onRowKey: (task, action, arg) => {
      const ids = todayRows.map((r) => r.id)
      const idx = ids.indexOf(task.id)
      if (action === 'enter') {
        if (!String(arg || '').trim()) { if (!task.title) discardEmptyTask(task.id); return }
        const id = addTask({ title: '', stage: 'tasks', createdIn: 'myday', whenDate: todayISO(), deadline: null })
        ids.splice(idx + 1, 0, id)
        reorderDay(ids)
        setFocusId(id)
      } else if (action === 'back') {
        discardEmptyTask(task.id)
        const prev = ids[idx - 1]
        if (prev) setFocusId(prev)
      } else if (action === 'discard') {
        discardEmptyTask(task.id)
      } else if (action === 'arrow') {
        const next = ids[idx + arg]
        if (next) setFocusId(next)
      } else if (action === 'toggle') {
        toggleTaskDone(task.id)
      }
    },
    onClone: (task) => {
      const id = useTasksStore.getState().cloneTask(task.id)
      if (!id) return
      reorderDay([...todayRows.map((r) => r.id), id])
      // The clone sits at the bottom of the day, maybe off screen: scroll to it and flash it.
      setTimeout(() => {
        const el = document.querySelector(`[data-task-id="${id}"]`)
        if (!el) return
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.classList.add('timed-row--flash')
        setTimeout(() => el.classList.remove('timed-row--flash'), 1600)
      }, 150)
    },
    onSetTitle: (task, title) => (task.mapProjectId ? renameMapProject(task.mapProjectId, title) : updateTask(task.id, { title })),
    onSetCycle: (task, recurrence, recurrenceDays) => {
      const patch = { recurrence, recurrenceDays }
      // Weekly / monthly with a chosen day: the task shows up on the next such day.
      if ((recurrence === 'weekly' || recurrence === 'monthly') && recurrenceDays?.length) {
        const next = nextRecurringDate({ ...task, ...patch }, todayISO())
        if (next) { patch.whenDate = next; patch.deadline = null }
      }
      updateTask(task.id, patch)
      spawnHabitForTask({ ...task, recurrence, recurrenceDays }, { habits, addHabit })
    },
    onSetDeadline: (task, iso) => updateTask(task.id, { whenDate: iso, deadline: null }),
    onSetMinutes: (task, minutes) => updateTask(task.id, { estimateMinutes: Math.max(5, Math.min(480, minutes)) }),
  }

  // Every active task with a deadline, sorted into 2 lanes (per user
  // request — "2 раздела: надо сделать вместо просроченных и будущего, а
  // второй это сегодня") regardless of which project (if any) it belongs
  // to — projects themselves aren't shown here any more (see Vazifalar
  // panel on the Data page instead). "Надо сделать" is everything NOT due
  // today — overdue and every future date alike, oldest-first then
  // soonest-first, since a plain date sort already puts overdue dates
  // (< today) ahead of future ones (> today) in the right order.
  const todayRows = useMemo(() => buildTodayRows(tasks, projects, today), [tasks, projects, today])

  // A repeating task of «Мой день» IS a habit: if one of today's has no habit record yet, make it
  // (this used to happen on the Привычки page, which is gone).
  useEffect(() => {
    if (habits.length === 0) return // the store may not be loaded yet — never create from an empty list
    const seen = new Set(habits.map((h) => h.title))
    todayRows.forEach((task) => {
      if (!isHabitTask(task) || seen.has(task.title)) return
      seen.add(task.title)
      addHabit(task.title, task.recurrence, task.recurrenceDays || [], undefined, null, 'myday')
    })
  }, [habits, todayRows, addHabit])

  // Next free time in Today, offered as the default when a task is pulled in.
  const suggestedStart = useMemo(() => {
    const slots = computeSlots(todayRows, dayStart)
    return slots.length ? slots[slots.length - 1].end : dayStart
  }, [todayRows, dayStart])

  // Put a task into a column at a time (or at the end of the queue when
  // startMinute is null). If the time is taken, ask before pushing whoever
  // is there. Order in the store decides the sequence, so "pushing" means
  // slotting the task in before the blocker and letting the rest flow on.
  const placeInColumn = ({ taskId, title, minutes, startMinute, rows, dateFields, tone, extra }) => {
    const others = rows.filter((r) => r.id !== taskId)
    const slotsO = computeSlots(others, dayStart)
    const apply = (index, startMin) => {
      const fields = { ...(dateFields || {}), ...(minutes != null ? { estimateMinutes: minutes } : null), startMinute: startMin }
      let id = taskId
      if (id) updateTask(id, fields)
      else id = addTask({ title, stage: 'tasks', createdIn: 'myday', ...fields, ...extra })
      const order = others.map((r) => r.id)
      order.splice(index, 0, id)
      reorderDay(order)
    }
    if (startMinute == null) { apply(others.length, null); return }
    const end = startMinute + minutes
    const j = slotsO.findIndex((sl) => startMinute < sl.end && sl.start < end)
    if (j === -1) {
      const at = slotsO.findIndex((sl) => sl.start >= end)
      apply(at === -1 ? others.length : at, startMinute)
      return
    }
    const blocker = others[j]
    setConflict({
      tone,
      blocker,
      blockerSlot: slotsO[j],
      blockerIsRoutine: !!ROUTINE_TASKS[blocker.title],
      push: () => apply(j, startMinute),
      after: () => apply(j + 1, slotsO[j].end),
    })
  }
  // Default order (pin button): the list is put in the saved order once every new day.
  const dayOrderKeys = useSettingsStore((s) => s.dayOrderKeys)
  const dayOrderAppliedOn = useSettingsStore((s) => s.dayOrderAppliedOn)
  const setDayOrder = useSettingsStore((s) => s.setDayOrder)
  const markDayOrderApplied = useSettingsStore((s) => s.markDayOrderApplied)
  useEffect(() => {
    if (!dayOrderKeys.length || dayOrderAppliedOn === today || todayRows.length === 0) return
    const rank = new Map(dayOrderKeys.map((k, i) => [k, i]))
    const sorted = todayRows.map((r, i) => ({ r, i })).sort((a, b) => ((rank.get(orderKey(a.r)) ?? 1e6) - (rank.get(orderKey(b.r)) ?? 1e6)) || (a.i - b.i)).map((x) => x.r.id)
    const place = new Map(sorted.map((id, i) => [id, i]))
    useTasksStore.setState((state) => ({ tasks: state.tasks.map((tk) => (place.has(tk.id) ? { ...tk, dayOrder: place.get(tk.id), dayRank: null } : tk)) }))
    markDayOrderApplied(today)
  }, [dayOrderKeys, dayOrderAppliedOn, today, todayRows, markDayOrderApplied])
  const defaultOrder = {
    saved: dayOrderKeys.length > 0,
    onSave: (rows) => setDayOrder(rows.map(orderKey), today),
    onRevert: (ids) => reorderDay(ids),
  }

  const todayIds = todayRows.map((tsk) => tsk.id)
  const dayNotesStyle = useSettingsStore((s) => s.dayListStyle) === 'notes'
  const todayDrag = useDragReorder(todayIds, reorderDay, { staticLine: dayNotesStyle })

  const todayNode = (
    <BucketColumn
          icon={IconClock}
          tone="today"
          title={t('tasksActivity.bucketToday')}
          rows={todayRows}
          defaultOrder={defaultOrder}
          language={i18n.language}
          taskProps={taskProps}
          taskDrag={todayDrag}
          ghost={schedulePrompt}
          onGhostCancel={() => setSchedulePrompt(null)}
          onGhostSubmit={({ title, minutes, startMinute, kind }) => {
            const p = schedulePrompt
            setSchedulePrompt(null)
            // «Проект»: a map project is made first, its row goes into the day like a task.
            let extra = null
            if (kind === 'project' && p.isNew) {
              const mapProjectId = addMapProject(title)
              if (!mapProjectId) return
              extra = { mapProjectId }
            }
            // Inserted via the "+" between two rows — its place in the list
            // is already known, so it goes in right there instead of going
            // through the time-conflict search (per user request, "легко
            // добавлять задачу между задачами").
            if (p.insertAfterId) {
              const id = addTask({ title, stage: 'tasks', createdIn: 'myday', whenDate: today, deadline: null, ...extra })
              const order = todayRows.map((r) => r.id)
              const idx = order.indexOf(p.insertAfterId)
              order.splice(idx + 1, 0, id)
              reorderDay(order)
              return
            }
            placeInColumn({ taskId: p.taskId, title: title || p.title, minutes, startMinute, rows: todayRows, dateFields: { whenDate: today, deadline: null }, tone: 'today', extra })
          }}
          conflict={conflict}
          onConflictPush={() => { conflict.push(); setConflict(null) }}
          onConflictAfter={() => { conflict.after(); setConflict(null) }}
          onConflictCancel={() => setConflict(null)}
          onDeleteMany={(ids) => ids.forEach((id) => deleteTask(id))}
          onAddClick={() => setSchedulePrompt({ isNew: true, title: '', minutes: DEFAULT_MINUTES })}
          onInsertAfter={(afterTask) => setSchedulePrompt({ isNew: true, title: '', minutes: DEFAULT_MINUTES, insertAfterId: afterTask.id })}
        />
  )

  const { view } = useParams()
  // «Мой день» is its own sidebar button now; the old Tasks hub (cards for
  // Inbox/Projects/Today) is gone, so any other /upcoming path lands here.
  let body
  if (view !== 'today') {
    body = <Navigate to="/upcoming/today" replace />
  } else {
    body = (
      <div className="tasks-page tasks-page--edge-to-edge">
        <div className="tasks-board tasks-board--fill tasks-board--stacked">{todayNode}</div>
      </div>
    )
  }

  return (
    <>
      {body}
      {todayDrag.dragGhost}
      <button
        type="button"
        className="tasks-table__pomodoro-btn tasks-table__pomodoro-btn--floating"
        onClick={() => setTimerOpen(true)}
        aria-label={t('tasksTable.startPomodoro')}
        title={t('tasksTable.startPomodoro')}
      >
        <IconFocus size={18} />
      </button>
      <DueRequiredPrompt
        task={pendingDateTask}
        onConfirm={(iso, estimateMinutes) => {
          updateTask(pendingDateTask.id, { whenDate: iso, estimateMinutes })
          setPendingDateTask(null)
        }}
        onCancel={() => setPendingDateTask(null)}
      />
      {modalOpen && editingTask && (
        <TaskFormModal
          task={editingTask}
          projects={projects}
          onSave={handleSave}
          onClose={() => setModalOpen(false)}
          onCreateProject={addProject}
          onDelete={(id) => { deleteTask(id); setModalOpen(false) }}
        />
      )}
      {timerOpen && (
        <div className="task-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setTimerOpen(false) }}>
          <MyDayTimer task={{ id: PSEUDO_TIMER_TASK_ID, title: t('tasksTable.pomodoroSessionTitle') }} onClose={() => setTimerOpen(false)} />
        </div>
      )}
    </>
  )
}
