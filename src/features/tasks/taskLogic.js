import { COLOR_PALETTE } from '../../constants/colorPalette'

// Pure date/classification helpers for the tasks feature — no React, no
// store access, so they're trivially testable and reusable from both the
// page and the modal.

// Projects created before color-coding was added won't have a `.color` —
// falls back to a color derived from a hash of its id, so it's stable
// across renders/lists (unlike a list-position index, which shifts with
// sorting/filtering) and never shows an uncolored/blank swatch.
export function getProjectColor(project) {
  if (project?.color) return project.color
  if (!project?.id) return COLOR_PALETTE[0]
  let hash = 0
  for (let i = 0; i < project.id.length; i++) hash = (hash * 31 + project.id.charCodeAt(i)) | 0
  return COLOR_PALETTE[Math.abs(hash) % COLOR_PALETTE.length]
}

export function isoFromDate(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayISO() {
  return isoFromDate(new Date())
}

export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + n)
  return isoFromDate(d)
}

export function addMonths(iso, n) {
  const d = new Date(`${iso}T00:00:00`)
  d.setMonth(d.getMonth() + n)
  return isoFromDate(d)
}

// Next date (strictly after `base`) whose day-of-week matches `dow` (0=Sun..6=Sat).
export function nextWeekdayDate(base, dow) {
  for (let i = 1; i <= 7; i++) {
    const candidate = addDays(base, i)
    if (new Date(`${candidate}T00:00:00`).getDay() === dow) return candidate
  }
  return base
}

// Next date (strictly after `base`) whose day-of-week is in `days` (0=Sun..6=Sat)
// — used by the 'custom' (selective weekdays) recurrence. Falls back to a
// week out if `days` is empty, ported from the task-manager prototype so a
// recurring task never silently stops advancing.
export function nextCustomDate(base, days) {
  if (!days || !days.length) return addDays(base, 7)
  for (let i = 1; i <= 7; i++) {
    const candidate = addDays(base, i)
    const dow = new Date(`${candidate}T00:00:00`).getDay()
    if (days.includes(dow)) return candidate
  }
  return addDays(base, 7)
}

// InsightsChat's "--" autoformat (per user request — typing two dashes in
// the composer turns into a task-line marker, Notion-style) and the bubble
// color that follows from it (see .insights-chat__bubble--task in index.css).
// Clicking the circle toggles a line between the two bullets (per user
// report — the circle used to be inert text, they need to actually check
// tasks off), which is why the done state lives in the bullet character
// itself rather than separate structured data — the store only ever
// persists message.text.
export const TASK_BULLET = '○ '
export const TASK_BULLET_DONE = '● '

export function isTaskLine(line) {
  return line.startsWith(TASK_BULLET) || line.startsWith(TASK_BULLET_DONE)
}

export function isTaskLineDone(line) {
  return line.startsWith(TASK_BULLET_DONE)
}

export function taskLineText(line) {
  return line.startsWith(TASK_BULLET_DONE) ? line.slice(TASK_BULLET_DONE.length)
    : line.startsWith(TASK_BULLET) ? line.slice(TASK_BULLET.length)
    : line
}

export function messageHasTask(text) {
  if (!text) return false
  return text.split('\n').some(isTaskLine)
}

// Daily reset for the Analysis checklist (see usePrinciplesStore.js) —
// clears every checked box back to open without touching item text or
// line order.
export function resetTaskLines(text) {
  return text
    .split('\n')
    .map((line) => (isTaskLineDone(line) ? TASK_BULLET + taskLineText(line) : line))
    .join('\n')
}

export function allTaskLinesDone(text) {
  const lines = text.split('\n').filter(isTaskLine)
  return lines.length === 0 || lines.every(isTaskLineDone)
}

// Drives usePrinciplesStore's daily reset (see
// docs/superpowers/specs/2026-08-29-daily-principles-reset-design.md) — a
// pure function so it's testable without touching Zustand/Firestore.
// `messages` is the store's current message list, `lastReset` its
// persisted last-reset date, `today` the caller's todayISO(), `promptText`
// the fixed daily journal prompt. Returns null when today's reset already
// ran (nothing to do); otherwise the replacement { messages,
// lastPrinciplesReset } to write back into the store.
export function computeDailyPrinciplesReset(messages, lastReset, today, promptText) {
  if (lastReset === today) return null

  const isPrompt = (m) => m.type === 'text' && m.text === promptText
  const isChecklist = (m) => m.type === 'text' && messageHasTask(m.text)

  // Every checklist message (a note with «--» task lines) is carried over, each with its ticks cleared, in its own
  // order. Only the latest one used to survive: adding a second «--» note silently dropped the older one next morning.
  const checklists = messages.filter(isChecklist)
  const kept = messages.filter((m) => !isPrompt(m) && !isChecklist(m))

  const now = Date.now()
  // autoGenerated: true — this is a daily reset repost, not something the
  // user actually wrote today. Lets anything checking "did the user add a
  // message today" (see dailyRoutineTasks.js's "Дневник" routine task)
  // tell the two apart instead of reading every reset as fresh journal
  // activity.
  const freshMessage = (text, offsetMs) => ({
    id: crypto.randomUUID(),
    type: 'text',
    text,
    mediaUrl: null,
    durationSec: null,
    createdAt: new Date(now + offsetMs).toISOString(),
    editedAt: null,
    done: false,
    autoGenerated: true,
  })

  const fresh = [...kept, freshMessage(promptText, 0)]
  checklists.forEach((c, i) => {
    // Same message (id, creation time, edits) so nothing is lost or reordered; only the ticks go back to open.
    fresh.push({ ...c, text: resetTaskLines(c.text), done: false, createdAt: new Date(now + 1 + i).toISOString() })
  })

  return { messages: fresh, lastPrinciplesReset: today }
}

// Shift+Enter continuation for a task-bullet line (see InsightsChat.jsx's
// composer/edit textareas) — pressing Enter on a bullet line with text
// starts a fresh bullet on the next line; on an empty bullet line it strips
// the bullet instead (same "blank line ends the list" convention as
// Notes/Notion), rather than piling up empty bullets forever. Returns null
// when the current line isn't a task line at all, so callers fall through
// to the textarea's own default Enter behavior.
export function insertTaskContinuation(value, cursor) {
  const lineStart = value.lastIndexOf('\n', cursor - 1) + 1
  const currentLine = value.slice(lineStart, cursor)
  if (!isTaskLine(currentLine)) return null
  if (taskLineText(currentLine).trim() === '') {
    return { value: value.slice(0, lineStart) + value.slice(cursor), cursor: lineStart }
  }
  const insertion = '\n' + TASK_BULLET
  return { value: value.slice(0, cursor) + insertion + value.slice(cursor), cursor: cursor + insertion.length }
}

// Typing "--" turns the spot into a task-bullet line (the same trigger as the
// Insights composer; macOS' text replacement may already have turned the two
// hyphens into one "—", so that counts too). `cursor` is right after the typed
// trigger; returns the new { value, cursor }, or null when there is no trigger.
export function applyTaskBulletTrigger(value, cursor) {
  const triggerLen = (cursor >= 2 && value.slice(cursor - 2, cursor) === '--') ? 2
    : (cursor >= 1 && value[cursor - 1] === '—') ? 1
    : 0
  if (triggerLen === 0) return null
  const before = value.slice(0, cursor - triggerLen)
  const after = value.slice(cursor)
  const atLineStart = before.length === 0 || before.endsWith('\n')
  const insertion = (atLineStart ? '' : '\n') + TASK_BULLET
  return { value: before + insertion + after, cursor: before.length + insertion.length }
}

export function toggleTaskLineInText(text, lineIndex) {
  const lines = text.split('\n')
  const line = lines[lineIndex]
  if (line === undefined) return text
  if (line.startsWith(TASK_BULLET_DONE)) lines[lineIndex] = TASK_BULLET + line.slice(TASK_BULLET_DONE.length)
  else if (line.startsWith(TASK_BULLET)) lines[lineIndex] = TASK_BULLET_DONE + line.slice(TASK_BULLET.length)
  return lines.join('\n')
}

// Shared by TaskFormModal's own recurrence picker and TaskCard's inline
// edit (see TaskCard.jsx) — one definition so both stay in sync.
export const RECURRENCE_OPTIONS = [
  { key: 'none', labelKey: 'recurrenceNone' },
  { key: 'daily', labelKey: 'recurrenceDaily' },
  { key: 'custom', labelKey: 'recurrenceCustom' },
  { key: 'weekly', labelKey: 'recurrenceWeekly' },
  { key: 'monthly', labelKey: 'recurrenceMonthly' },
]

// Fixed time-estimate presets for the form's "time" dropdown (screenshot-
// driven layout) — replaces the old free-text hh:mm input. `minutes: null`
// is the "none" entry, clearing estimateMinutes.
export const TIME_PRESETS = [
  { minutes: 5, labelKey: 'time5m' },
  { minutes: 10, labelKey: 'time10m' },
  { minutes: 15, labelKey: 'time15m' },
  { minutes: 30, labelKey: 'time30m' },
  { minutes: 45, labelKey: 'time45m' },
  { minutes: 60, labelKey: 'time1h' },
  { minutes: 120, labelKey: 'time2h' },
  { minutes: 180, labelKey: 'time3h' },
  { minutes: 240, labelKey: 'time4h' },
  { minutes: 360, labelKey: 'time6h' },
  { minutes: 480, labelKey: 'time8h' },
  { minutes: null, labelKey: 'timeNone' },
]

// Replaces the old 0-3 `priority` field per user request.
export const ENERGY_OPTIONS = [
  { key: 'none', labelKey: 'energyNone' },
  { key: 'low', labelKey: 'energyLow' },
  { key: 'med', labelKey: 'energyMed' },
  { key: 'high', labelKey: 'energyHigh' },
]

// The form's "State" dropdown — per user request trimmed down to just the 3
// buckets a task can actually be moved into from here (Tasks/Wishes/
// Projects); Inbox isn't one of them (a task lands there by default and
// only leaves it by picking one of these 3, never by picking "Inbox"
// itself — see deriveInitialState's fallback below) and Upcoming's old
// separate "Next"/"Scheduled" split collapsed into one "Tasks" option once
// Upcoming absorbed today's tasks too (see classifyActionColumn) — the
// precise date is fine-tuned via the separate Due dropdown, not this one.
// 'projects' isn't a stage/date patch at all: selecting it swaps the
// popover to the existing project-picker sub-panel instead of applying
// `patch`.
//
// 'tasks' deliberately has no `whenDate` in its patch (unlike 'sometime',
// which explicitly clears it to null) — per user request, moving into Tasks
// must not silently default to today. TaskFormModal's selectState reads
// that absence as "keep whatever due date is already set" and handleSave
// blocks the save entirely if there still isn't one, forcing the user to
// pick a real date instead.
export const STATE_OPTIONS = [
  { key: 'tasks', labelKey: 'stateTasks', patch: () => ({ stage: 'tasks' }) },
  { key: 'sometime', labelKey: 'stateSometime', patch: () => ({ stage: 'tasks', whenDate: null }) },
  { key: 'projects', labelKey: 'stateProjects', isProjectsOption: true },
]

// Shared by the weekday deadline picker and the recurrence "selective days"
// picker — one definition so both stay in sync.
export const WEEKDAYS = [
  { dow: 1, key: 'mon' },
  { dow: 2, key: 'tue' },
  { dow: 3, key: 'wed' },
  { dow: 4, key: 'thu' },
  { dow: 5, key: 'fri' },
  { dow: 6, key: 'sat' },
  { dow: 0, key: 'sun' },
]

// Next occurrence date for a recurring task, or null if it doesn't repeat.
// Bases off the task's own whenDate when that's still in the future (a
// habit completed early keeps its real cadence instead of jumping off
// today), but never off a *past* whenDate — an overdue habit stays parked
// in My day until it's checked off (see classifyActionColumn), so basing
// the next occurrence off its stale date could still land on today or
// even another past day, making the freshly spawned copy pop right back
// into My day instead of waiting for the next real day.
export function nextOccurrenceDate(task) {
  const today = todayISO()
  const base = (task.whenDate && task.whenDate > today) ? task.whenDate : today
  if (task.recurrence === 'daily') return addDays(base, 1)
  if (task.recurrence === 'custom') return nextCustomDate(base, task.recurrenceDays || [])
  if ((task.recurrence === 'weekly' || task.recurrence === 'monthly') && task.recurrenceDays?.length) return nextRecurringDate(task, addDays(base, 1))
  if (task.recurrence === 'weekly') return addDays(base, 7)
  if (task.recurrence === 'monthly') return addMonths(base, 1)
  return null
}

// Whether a recurring task's pattern lands on `iso` — daily always, weekly/
// monthly anchored on the task's own whenDate (its weekday / day-of-month),
// custom on its chosen weekdays.
// First date on or after `fromIso` the pattern lands on (null if none within ~2 years).
export function nextRecurringDate(task, fromIso) {
  let iso = fromIso
  for (let n = 0; n < 800; n += 1) {
    if (recursOnDate(task, iso)) return iso
    iso = addDays(iso, 1)
  }
  return null
}

export function recursOnDate(task, iso) {
  if (!task.recurrence || task.recurrence === 'none') return false
  if (task.recurrence === 'daily') return true
  const d = new Date(`${iso}T00:00:00`)
  if (task.recurrence === 'custom') return (task.recurrenceDays || []).includes(d.getDay())
  // Weekly / monthly with a chosen day: recurrenceDays = [weekday] / [day of month]
  // (a day past the month's end lands on its last day).
  if (task.recurrence === 'weekly' && task.recurrenceDays?.length) return task.recurrenceDays.includes(d.getDay())
  if (task.recurrence === 'monthly' && task.recurrenceDays?.length) {
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    return d.getDate() === Math.min(task.recurrenceDays[0], last)
  }
  if (!task.whenDate) return false
  const anchor = new Date(`${task.whenDate}T00:00:00`)
  if (task.recurrence === 'weekly') return anchor.getDay() === d.getDay()
  if (task.recurrence === 'monthly') return anchor.getDate() === d.getDate()
  return false
}

// GTD triage stage — 'inbox' (uncaptured/untriaged), 'later' (someday/
// maybe), or 'tasks' (actionable, has a deadline). Tasks created before the
// GTD board existed have no `.stage` — derived here instead of migrated in
// place, so it degrades safely regardless of when/if a row gets rewritten:
// a dated task is assumed already-triaged ('tasks'), an undated one hasn't
// been looked at yet ('inbox').
export function getTaskStage(task) {
  return task.stage || (task.whenDate ? 'tasks' : 'inbox')
}

// Classifies a task into one of five buckets used to group the tasks page.
// `done` tasks are filtered out by the caller before this even matters.
// No "без дедлайна"/someday bucket — a task with no date is 'unsorted'.
// 'future' (>7 days out) is a dynamic section on the page: rendered only
// while it actually has a card in it, gone otherwise — a task only ends up
// there by explicitly picking a distant date, never a default.
export function classifyTask(task, today = todayISO()) {
  if (task.status === 'done') return 'done'
  if (!task.whenDate) return 'unsorted'
  if (task.whenDate === today) return 'today'
  if (task.whenDate < today) return 'today' // overdue, still shown under today until rescheduled
  const tomorrow = addDays(today, 1)
  if (task.whenDate === tomorrow) return 'tomorrow'
  const weekAhead = addDays(today, 7)
  if (task.whenDate <= weekAhead) return 'week'
  return 'future'
}

// Inverse of classifyTask for the 4 sections a task can be dropped/moved
// into (drag-and-drop between sections, and the modal's "Перевести" jump) —
// 'week' just needs any date more than a day out, +2 is an arbitrary pick
// within that range. Shared so both call sites can't drift apart.
export function whenDateForSection(sectionKey, today = todayISO()) {
  if (sectionKey === 'today') return today
  if (sectionKey === 'tomorrow') return addDays(today, 1)
  if (sectionKey === 'week') return addDays(today, 2)
  return null // 'unsorted'
}

// Classifies a task into one of the 3 date-only buckets that back the My
// day / Upcoming / Sometime sections (see ActionColumnBoard.jsx). Projects
// have no date at all, so they always live in "sometime" by construction,
// never classified through this function. A task due today stays in
// "myday" through that whole day, but once the deadline day has passed
// without it being done, the next day it automatically drops out of My day
// into "sometime" (per user request) rather than lingering there
// indefinitely — it still has a (past) whenDate, so it still shows in the
// Inbox section's flat Tasks list too, same as any other dated task (see
// InboxPage.jsx). A task with no whenDate at all lands in "sometime" the
// same way, but per user request does NOT also show in Inbox — that list
// excludes undated tasks specifically so they aren't duplicated there.
//
// An overdue task (recurring or not) stays classified as 'myday' rather
// than sliding into Sometime — per user request, a stale task should keep
// accumulating where it's visible (Upcoming's "Overdue" group, see
// ActionColumnBoard.jsx's dateGroups) instead of quietly dropping out of
// the actionable view into Sometime. Recurring vs one-off only matters for
// *where inside* Upcoming it lands: a recurring habit collapses into
// today's group (completing it is what advances it — toggleTaskDone spawns
// the next occurrence and marks this one done, not the calendar rolling
// over underneath it), while a one-off task piles up in the Overdue group
// until it's actually done or rescheduled.
export function classifyActionColumn(task, today = todayISO()) {
  if (!task.whenDate) return 'sometime'
  if (task.whenDate === today) return 'myday'
  if (task.whenDate < today) return 'myday'
  return 'upcoming'
}

// Inverse of classifyActionColumn, for drag-and-drop and quick-add between
// the 3 buckets. "upcoming" needs *some* concrete date to drop a task on —
// tomorrow is the nearest one that's unambiguously "not today".
export function whenDateForActionColumn(columnKey, today = todayISO()) {
  if (columnKey === 'myday') return today
  if (columnKey === 'upcoming') return addDays(today, 1)
  return null // 'sometime'
}

// The field patch that lands a task in a given top-level section when it's
// dragged onto that section's sidebar link (see Sidebar.jsx's
// data-drop-section, useDragReorder.js's onCrossDropSection) — per user
// request, any task should be draggable into any section from anywhere,
// not just reordered within whichever list it started in. Inbox's own flat
// list structurally excludes project-assigned tasks (see InboxPage.jsx) and
// (per its own stricter filter) only ever shows genuinely undated
// stage:'inbox' captures — so that's the one target that also clears
// projectId/whenDate/deadline outright, filing the task back to a fresh
// capture rather than leaving it invisible there with a stale date.
//
// 'upcoming' deliberately has no `whenDate` here (unlike the 'inbox'/
// 'sometime' branches, which explicitly set/clear it) — per user request,
// dropping an undated task onto Tasks must not silently default to
// tomorrow. Every onCrossDropSection call site routes through
// useSectionDropDateGate.js instead of calling this directly: an
// already-dated task's whenDate survives untouched (this patch just leaves
// it out, so updateTask's spread-merge doesn't overwrite it), while an
// undated one gets asked via DueRequiredPrompt.jsx before the move
// actually happens.
export function patchForSectionMove(sectionKey) {
  if (sectionKey === 'inbox') return { whenDate: null, deadline: null, projectId: null, stage: 'inbox' }
  if (sectionKey === 'upcoming') return { stage: 'tasks' }
  // 'now' — the Inbox page's own "drag to Now" drop zone (see
  // TasksInboxPage.jsx). Unlike 'upcoming' (any future date, ambiguous
  // enough to need DueRequiredPrompt asking which one) "now" means today
  // specifically, so it's fine to apply straight away with no prompt.
  if (sectionKey === 'now') return { stage: 'tasks', whenDate: todayISO() }
  if (sectionKey === 'sometime') return { whenDate: null, stage: 'tasks' }
  // 'wishes' — the Inbox page's own "drag to Wishes" drop zone (see
  // TasksInboxPage.jsx) and the Tasks hub's own Wishes card
  // (TasksWishesPage.jsx). Reuses the 'later' stage GtdBoardPage.jsx's
  // Someday/Maybe column already writes — distinct from plain undated
  // Inbox tasks (stage 'tasks', no whenDate): this is for something
  // deliberately deferred, not just not-yet-dated.
  if (sectionKey === 'wishes') return { whenDate: null, stage: 'later' }
  return {}
}

export function isOverdue(task, today = todayISO()) {
  return !!task.deadline && task.status === 'active' && task.deadline < today
}

// Same 3-way split as classifyActionColumn, but for a project's own
// `deadline` field (see useTasksStore's setProjectDeadline) instead of a
// task's whenDate — lets a project slot into the Tasks board's Today/Future
// columns once it has a due date; with none it stays in Wishes, per user
// request.
export function classifyProjectColumn(project, today = todayISO()) {
  if (!project.deadline) return 'sometime'
  if (project.deadline <= today) return 'myday'
  return 'upcoming'
}

// "чч:мм" -> minutes, or null if the field is empty. Returns undefined for
// an unparsable non-empty string so callers can distinguish "no input" from
// "bad input" and show a validation message only for the latter.
export function parseEstimateInput(str) {
  const trimmed = (str || '').trim()
  if (!trimmed) return null
  const m = trimmed.match(/^(\d{1,3}):([0-5]\d)$/)
  if (!m) return undefined
  const minutes = parseInt(m[1], 10) * 60 + parseInt(m[2], 10)
  return minutes || null
}

export function formatEstimateInput(minutes) {
  if (!minutes) return ''
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

// Short badge label, e.g. "1ч 30м" / "45м".
export function formatEstimateLabel(minutes) {
  if (!minutes) return null
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m}м`
  if (m === 0) return `${h}ч`
  return `${h}ч ${m}м`
}

// Short human date label used on badges — delegates the "today"/"tomorrow"
// wording to the caller via `t` so it stays translated in all 3 languages;
// falls back to `Intl.DateTimeFormat` (driven by the active i18n language)
// for any other date, so month abbreviations follow the current locale too.
export function formatDateBadge(iso, t, language, today = todayISO()) {
  if (!iso) return ''
  if (iso === today) return t('tasks.today')
  if (iso === addDays(today, 1)) return t('tasks.tomorrow')
  if (iso === addDays(today, -1)) return t('tasks.yesterday')
  const d = new Date(`${iso}T00:00:00`)
  try {
    return new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' }).format(d)
  } catch {
    return new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' }).format(d)
  }
}

// Same hash-into-COLOR_PALETTE pattern as getProjectColor, keyed on the tag
// string itself so a given tag always renders the same color everywhere
// (sidebar, card badges, tag page) without needing to persist a color.
export function getTagColor(tag) {
  let hash = 0
  for (let i = 0; i < tag.length; i++) hash = (hash * 31 + tag.charCodeAt(i)) | 0
  return COLOR_PALETTE[Math.abs(hash) % COLOR_PALETTE.length]
}

// Identity of a recurring task's series — title, cycle and chosen weekdays. The
// app keeps exactly one live record per series (see rollRecurringToToday), so
// copies, re-created routines and stale records never pile up in Today.
export function seriesKey(task) {
  return [
    (task.title || '').trim().toLowerCase(),
    task.recurrence,
    (task.recurrenceDays || []).slice().sort().join(','),
  ].join('|')
}
