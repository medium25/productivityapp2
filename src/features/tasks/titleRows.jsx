import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import ChecklistEditor from './ChecklistEditor'
import { isTaskLine, isTaskLineDone, taskLineText, toggleTaskLineInText } from './taskLogic'
import { pickRowColor } from './rowPalette'
import { useSettingsStore } from '../../store/useSettingsStore'

// Pieces shared by the «Задачи» and «Идеи» pages: a title with «--» checklist lines, the drag grip,
// the idea row and the quick-add row.

// A title ready to save: empty checklist lines dropped, outer blank space trimmed.
export const cleanTitle = (v) => v.split('\n').filter((l) => !(isTaskLine(l) && taskLineText(l).trim() === '')).join('\n').trim()

// Checklist lines in a title («--» makes a «○ » line, like Apple Notes): a ring
// that ticks the item off and strikes it through. The state lives in the title
// text itself («○ » open, «● » done), so it saves with the title.
export function renderTitle(title, onToggleLine) {
  if (!title.split('\n').some(isTaskLine)) return title
  return title.split('\n').map((line, i) => {
    if (!isTaskLine(line)) return <div key={i}>{line === '' ? <br /> : line}</div>
    const done = isTaskLineDone(line)
    return (
      <div key={i} className="title-check">
        <button
          type="button"
          className={'title-check__ring' + (done ? ' title-check__ring--done' : '')}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onToggleLine(i) }}
          aria-pressed={done}
        >
          {done && <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
        </button>
        <span className={'title-check__text' + (done ? ' title-check__text--done' : '')}>{taskLineText(line)}</span>
      </div>
    )
  })
}

export const DragGrip = () => (
  <span className="drag-grip" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
)

// One idea: same row look as a task, but no project / «Мой день» / done circle —
// only «Сделать задачей» (moves it up into the tasks list). Double-click edits the
// title; while editing, × deletes the idea.
export function IdeaRow({ idea, number, onSetTitle, onDelete, onPromote, dragHandleProps, dragging }) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(idea.title)
  const rowColors = useSettingsStore((s) => s.rowColors)
  const color = pickRowColor(rowColors, { recurring: false, number })
  const stop = (e) => e.stopPropagation()

  const commit = () => {
    const title = cleanTitle(value)
    if (title && title !== idea.title) onSetTitle(idea.id, title)
    setEditing(false)
  }

  return (
    <div className={'timed-row timed-row--notime' + (dragging ? ' timed-row--dragging' : '')} {...(editing ? null : dragHandleProps)}>
      <span className="timed-row__body" style={{ background: color.bg, color: color.text, '--h': color.hue, '--row-bg-light': color.bg }}>
        <DragGrip />
        <span className={'timed-row__title' + (editing ? ' timed-row__title--editing' : '') + (!editing && idea.title.split('\n').some(isTaskLine) ? ' timed-row__title--block' : '')}>
          <span className="timed-row__num">{number}.</span>
          {editing ? (
            <>
              <ChecklistEditor
                className="timed-inline"
                value={value}
                onChange={setValue}
                autoFocus
                onConfirm={commit}
                onBlurOut={commit}
                onCancel={() => { setValue(idea.title); setEditing(false) }}
              />
              <button
                type="button"
                className="task-row__delete"
                onPointerDown={stop}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onDelete(idea.id)}
                aria-label={t('tasksList.ideaDelete')}
                title={t('tasksList.ideaDelete')}
              >
                ×
              </button>
            </>
          ) : (
            <span className="timed-row__title-text" onDoubleClick={() => { setValue(idea.title); setEditing(true) }}>{renderTitle(idea.title, (i) => onSetTitle(idea.id, toggleTaskLineInText(idea.title, i)))}</span>
          )}
        </span>
        <button
          type="button"
          className="plus-btn"
          onPointerDown={stop}
          onClick={() => onPromote(idea)}
          title={t('tasksList.ideaToTask')}
          aria-label={t('tasksList.ideaToTask')}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
        </button>
      </span>
    </div>
  )
}

export const IdeaBulb = ({ size = 15 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
  </svg>
)

// The quick-add row under a list. It keeps its own text, so a key typed here
// re-renders only this row — not the whole page with every task and idea, which
// made typing lag badly on a phone. Enter adds and keeps the field open for the next one.
export function AddRow({ onAdd, onClose, placeholder, addLabel, cancelLabel }) {
  const [draft, setDraft] = useState('')
  const ref = useRef(null)
  useEffect(() => { ref.current?.focus() }, [])
  const submit = () => {
    const title = cleanTitle(draft)
    if (!title) return
    onAdd(title)
    setDraft('')
    ref.current?.focus()
  }
  return (
    <div className="timed-row timed-ghost timed-ghost--simple">
      <span className="timed-row__title">
        <ChecklistEditor
          ref={ref}
          className="timed-ghost__title"
          value={draft}
          onChange={setDraft}
          placeholder={placeholder}
          onConfirm={submit}
          onCancel={onClose}
        />
      </span>
      <button type="button" className="timed-ghost__add timed-ghost__add--inline" disabled={!cleanTitle(draft)} onClick={submit}>
        {addLabel}
      </button>
      <button type="button" className="timed-ghost__cancel" onClick={onClose} aria-label={cancelLabel} title={cancelLabel}>×</button>
    </div>
  )
}

