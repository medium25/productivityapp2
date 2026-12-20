import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createFirestoreStorage } from '../firebase/firestoreStorage'
import { COLOR_PALETTE } from '../constants/colorPalette'
import { addDays, nextOccurrenceDate, recursOnDate, seriesKey, todayISO } from '../features/tasks/taskLogic'
import { pointDone } from '../features/tasks/mapProject'

// Cmd/Ctrl+Z undo (see useUndoShortcut.js, mounted once in Layout) — kept
// outside the store's own state on purpose, same reasoning as the Pomodoro
// intervals in useFocusTimerStore: it's internal bookkeeping, not
// serializable app data, and must never round-trip through
// partialize/Firestore. Every mutating action snapshots {tasks, projects}
// here *before* applying its change; every array in this codebase is
// already replaced wholesale rather than mutated in place (map/filter/
// spread everywhere), so holding onto the old array references costs
// nothing extra and can't be invalidated by the change that follows.
const MAX_UNDO_STEPS = 50
let undoStack = []

// Called on sign-out (see rehydrateStores.js's resetAllStores) — an undo
// history from the previous account has no business surviving into the
// next one signed in on the same browser.
export function clearTasksUndoHistory() {
  undoStack = []
}

export const useTasksStore = create(
  persist(
    (set, get) => {
      const snapshotForUndo = () => {
        const { tasks, projects, mapProjects } = get()
        undoStack.push({ tasks, projects, mapProjects })
        if (undoStack.length > MAX_UNDO_STEPS) undoStack.shift()
      }

      return {
        tasks: [],
        projects: [],
        // «Проекты-карты» of «Мой день»: a project with points (milestones) and the tasks of each point.
        // {id, name, status:'active'|'done', trashed, open, points:[{id, name, date, tasks:[{id, title, date, done}]}]}.
        // In the day plan it is a real task row (task.mapProjectId) carrying the project through the days.
        mapProjects: [],
        // Set to a project id the instant its last remaining task gets
        // checked off — read by ProjectCompletionPrompt (mounted once in
        // Layout, see App.jsx) to ask "project done, or add another task?"
        // regardless of which page/card triggered the check. Not persisted
        // (absent from partialize below) — purely a same-session UI cue, a
        // reload shouldn't resurrect a stale prompt.
        pendingProjectPrompt: null,
        // A project just made from a task, waiting for its first task (see ProjectFirstTaskModal).
        pendingFirstTask: null,

        // Cmd/Ctrl+Z (see useUndoShortcut.js) — pops the last snapshot and
        // restores it wholesale. Deliberately doesn't push a "redo" entry;
        // the user only asked for undo, and a half-built undo/redo stack
        // that silently drops redo would be worse than not having it.
        undo: () => {
          const snapshot = undoStack.pop()
          if (!snapshot) return
          set({ tasks: snapshot.tasks, projects: snapshot.projects, mapProjects: snapshot.mapProjects || get().mapProjects })
        },

        addTask: (task) => {
          snapshotForUndo()
          const newId = crypto.randomUUID()
          set((state) => ({
            // New tasks go to the back, not the front — per user request, a
            // freshly added task should show up below whichever tasks
            // already exist in the list it lands in (oldest-first, newest
            // at the bottom), not jump above them.
            tasks: [
              ...state.tasks,
              {
                id: newId,
                title: '',
                description: '',
                projectId: null,
                energy: 'none',
                // GTD triage stage — new tasks always start in the inbox and
                // get routed to 'later'/'tasks' by the GTD wizard (or directly,
                // for the detailed add/edit form's own stage picker).
                stage: 'inbox',
                whenDate: null,
                deadline: null,
                estimateMinutes: null,
                tags: [],
                recurrence: 'none',
                recurrenceDays: null,
                status: 'active',
                completedAt: null,
                createdAt: new Date().toISOString(),
                // Where it was made: 'myday' | 'tasks' (the «Задачи» list) | 'other'. Only tasks made in
                // «Мой день» (or old ones with no marker) can count as habits — see habitTaskSync.
                createdIn: 'other',
                ...task,
              },
            ],
          }))
          return newId
        },

        // «+» next to a row's time: a copy of the same task with no time, put at the bottom of today.
        // Clones (cloneOf = the original, clonedOn = the day made) collapse the next day, see rollRecurringToToday.
        cloneTask: (id) => {
          const src = get().tasks.find((t) => t.id === id)
          if (!src) return null
          snapshotForUndo()
          const newId = crypto.randomUUID()
          const today = todayISO()
          const copy = {
            ...src,
            id: newId,
            status: 'active',
            completedAt: null,
            failed: false,
            createdAt: new Date().toISOString(),
            whenDate: today,
            estimateMinutes: null,
            startMinute: null,
            endMinute: null,
            timesDay: null,
            dayOrder: null,
            dayRank: null,
            nextTaskId: null,
            cycleLog: [],
            cloneOf: src.cloneOf || src.id,
            clonedOn: today,
          }
          set((state) => ({ tasks: [...state.tasks, copy] }))
          return newId
        },

        // A row made with Enter in the notes-style list that was left empty: removed for good (no Трэш, no undo step).
        discardEmptyTask: (id) => {
          set((state) => ({ tasks: state.tasks.filter((t) => !(t.id === id && !String(t.title || '').trim())) }))
        },

        updateTask: (id, patch) => {
          snapshotForUndo()
          set((state) => ({
            tasks: state.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
          }))
        },

        // Soft-delete — moves the task into Трэш (see TrashPage.jsx) instead
        // of removing it outright, so an accidental delete is recoverable.
        // Every existing call site already just wires this straight to a
        // card's delete button, so the swap from hard- to soft-delete needed
        // no changes anywhere else.
        deleteTask: (id) => {
          snapshotForUndo()
          set((state) => {
            const gone = state.tasks.find((t) => t.id === id)
            // Deleting the live row of a map project takes the whole project to Трэш with it.
            const dropProject = gone?.mapProjectId && gone.status === 'active'
              && !state.tasks.some((t) => t.id !== id && t.status === 'active' && t.mapProjectId === gone.mapProjectId)
            return {
              tasks: state.tasks.map((t) => (
                t.id === id ? { ...t, status: 'trashed', deletedAt: new Date().toISOString() } : t
              )),
              ...(dropProject ? { mapProjects: state.mapProjects.map((p) => (p.id === gone.mapProjectId ? { ...p, trashed: true } : p)) } : null),
            }
          })
        },

        // Always restores to 'active', regardless of whether the task was
        // done or still active at the moment it got trashed — matches how
        // most trash bins behave (Восстановить just un-deletes, it doesn't
        // try to remember the exact prior status).
        restoreTask: (id) => {
          snapshotForUndo()
          set((state) => {
            const back = state.tasks.find((t) => t.id === id)
            return {
              tasks: state.tasks.map((t) => (
                t.id === id ? { ...t, status: 'active', deletedAt: null } : t
              )),
              ...(back?.mapProjectId ? { mapProjects: state.mapProjects.map((p) => (p.id === back.mapProjectId ? { ...p, trashed: false } : p)) } : null),
            }
          })
        },

        permanentlyDeleteTask: (id) => {
          snapshotForUndo()
          set((state) => ({
            tasks: state.tasks.filter((t) => t.id !== id),
          }))
        },

        emptyTrash: () => {
          snapshotForUndo()
          set((state) => ({
            tasks: state.tasks.filter((t) => t.status !== 'trashed'),
          }))
        },

        // Completing a recurring task spawns the next occurrence immediately
        // (rather than waiting for some rollover pass) — same behavior as the
        // task-manager prototype this was ported from. Un-completing a task
        // never removes an already-spawned next occurrence; it's now its own
        // independent task, same as the prototype.
        //
        // A project task also drives the project-level completion check
        // (per user request: a project only counts as done once every one of
        // its tasks is checked off) — checking the last one sets
        // pendingProjectPrompt instead of silently marking the project done,
        // since the user still needs to say whether they're actually
        // finished or just want to add the next task. Un-checking a task
        // inside an already-completed project reopens it automatically (no
        // prompt needed that direction — it's obviously no longer "all done").
        // `result` is how finishing went: 'failed' closes the task as a miss (struck out like a
        // finished one, but counted as a missed day, not a done one); anything else is a success.
        toggleTaskDone: (id, result) => {
          const failed = result === 'failed'
          const target = get().tasks.find((t) => t.id === id)
          if (!target) return

          const nowDone = target.status !== 'done'

          // A map project's row closes the day for the project (see finishMapProjectDay).
          if (target.mapProjectId) { get().finishMapProjectDay(id); return }

          // The parent row of a project made from a task can only be checked once all its tasks are done.
          if (target.parentOfProject && nowDone) {
            const kids = get().tasks.filter((t) => t.projectId === target.parentOfProject && t.status !== 'trashed' && t.id !== id)
            if (kids.length === 0 || kids.some((t) => t.status !== 'done')) return
          }

          snapshotForUndo()
          set((state) => {
            let spawnedId = null
            const tasks = state.tasks.map((t) => (
              t.id === id
                ? { ...t, status: nowDone ? 'done' : 'active', completedAt: nowDone ? new Date().toISOString() : null, failed: nowDone && failed }
                : t
            ))

            // No new occurrence while another live record of the same series
            // exists (it carries the series on, one instance a day).
            const seriesAlive = tasks.some((t) => t.id !== id && t.status === 'active' && seriesKey(t) === seriesKey(target))
            if (nowDone && target.recurrence && target.recurrence !== 'none' && !seriesAlive) {
              const nextDate = nextOccurrenceDate(target)
              if (nextDate) {
                let nextDeadline = null
                if (target.deadline) {
                  const base = target.whenDate || todayISO()
                  const deltaDays = Math.round(
                    (new Date(`${nextDate}T00:00:00`) - new Date(`${base}T00:00:00`)) / 86400000
                  )
                  nextDeadline = addDays(target.deadline, deltaDays)
                }
                // Slotted in right after the completed copy (not pushed to
                // the end) so the next occurrence keeps the same place — and
                // therefore the same number — in the day's list.
                const spawned = {
                  ...target,
                  id: crypto.randomUUID(),
                  whenDate: nextDate,
                  deadline: nextDeadline,
                  status: 'active',
                  completedAt: null,
                  failed: false,
                  createdAt: new Date().toISOString(),
                  // Result history for the cycle dots (last 7 occurrences).
                  cycleLog: [...(target.cycleLog || []), failed ? 'missed' : 'done'].slice(-7),
                  // The next occurrence starts without a time: it is allocated anew that day.
                  estimateMinutes: null,
                  startMinute: null,
                }
                tasks.splice(tasks.findIndex((t) => t.id === id) + 1, 0, spawned)
                spawnedId = spawned.id
              }
            }

            // A project task shows on the date board only while it is on the project's map, so the
            // next occurrence of a repeating one joins the map right behind the finished one.
            if (spawnedId && target.projectId) {
              const projects = state.projects.map((p) => (
                p.id === target.projectId && (p.flow || []).includes(id) ? { ...p, flow: [...p.flow, spawnedId] } : p
              ))
              return { tasks, projects }
            }
            return { tasks }
          })

          // Checking the parent row completes its project; unchecking reopens it.
          if (target.parentOfProject) {
            if (nowDone) get().completeProject(target.parentOfProject)
            else get().reopenProject(target.parentOfProject)
            return
          }

          if (!target.projectId) return
          // A project made from a task is completed by checking its parent row, not by a prompt; a task
          // that is un-checked takes a finished parent back to active.
          const ownProject = get().projects.find((p) => p.id === target.projectId)
          if (ownProject?.parentTaskId) {
            if (!nowDone) {
              set((state) => ({
                tasks: state.tasks.map((t) => (t.id === ownProject.parentTaskId && t.status === 'done' ? { ...t, status: 'active', completedAt: null } : t)),
              }))
              if (ownProject.status === 'done') get().reopenProject(ownProject.id)
            }
            return
          }
          const siblings = get().tasks.filter((t) => t.projectId === target.projectId && t.status !== 'trashed')
          const allDone = siblings.length > 0 && siblings.every((t) => t.status === 'done')

          if (nowDone && allDone) {
            set({ pendingProjectPrompt: target.projectId })
          } else if (!nowDone) {
            const project = get().projects.find((p) => p.id === target.projectId)
            if (project?.status === 'done') get().reopenProject(project.id)
          }
        },

        // Midnight rollover for recurring tasks (per user request — a daily
        // task should show up in Today every day at 0:00 under the same
        // number). The live record of a series that wasn't finished is moved
        // forward to today if its pattern lands on today, instead of leaving
        // it overdue or creating a duplicate — same record, same list
        // position. Idempotent and silent (no undo step), so it's safe to run
        // on every change, on focus and from the midnight timer.
        rollRecurringToToday: () => {
          const today = todayISO()
          const due = (t) => t.status === 'active' && t.recurrence && t.recurrence !== 'none'
            && t.whenDate && t.whenDate < today && recursOnDate(t, today)
          // One-step tasks that were not finished simply stay in Today (the page
          // lists every unfinished one-step task dated before today, per user
          // request), so the rollover only drops a stale hand-set clock time.
          const dayOf = (t) => t.deadline || t.whenDate
          const stale = (t) => t.status === 'active' && dayOf(t) && dayOf(t) < today
          // A time set today (timesDay) is kept even on a row that is dated earlier (an unfinished one-step task or project).
          // Times are for one day: a time set on an earlier day (timesDay; for older records the task's own
          // date) is wiped, whatever the kind of task.
          const timeOld = (t) => (t.timesDay ? t.timesDay < today : !!dayOf(t) && dayOf(t) < today)
          const dropTime = (t) => t.status === 'active' && (t.startMinute != null || t.endMinute != null) && timeOld(t)
          // The same for the times of a project's own tasks (the list inside a project row).
          const mapTimeOld = (tk) => (tk.startMinute != null || tk.endMinute != null) && (tk.timesDay ? tk.timesDay < today : true)
          const clearMapTimes = (p) => ({ ...p, points: p.points.map((pt) => ({ ...pt, tasks: pt.tasks.map((tk) => (mapTimeOld(tk) ? { ...tk, startMinute: null, endMinute: null, timesDay: null } : tk)) })) })
          // One live record per recurring series (per user request: a repeating
          // task shows up once a day, done or not, never piling up). Of several
          // active records of one series the one dated today wins, then the one
          // with the longest result history, then the newest; the others are
          // trashed and the survivor inherits the longest history.
          // Clones made on an earlier day collapse: if the original is still live the clone goes to Трэш,
          // otherwise the clone becomes the one remaining row. Clones made today are left alone.
          const live = (id) => get().tasks.some((x) => x.id === id && x.status === 'active')
          const oldClone = (t) => t.status === 'active' && t.cloneOf && t.clonedOn && t.clonedOn < today
          const cloneTrash = new Set(get().tasks.filter((t) => oldClone(t) && live(t.cloneOf)).map((t) => t.id))
          const isRecurring = (t) => t.status === 'active' && t.recurrence && t.recurrence !== 'none' && !t.projectId
            && !cloneTrash.has(t.id) && !(t.cloneOf && t.clonedOn === today)
          const groups = new Map()
          get().tasks.filter(isRecurring).forEach((t) => {
            const k = seriesKey(t)
            groups.set(k, [...(groups.get(k) || []), t])
          })
          const dupTrash = new Set()
          const inheritLog = new Map()
          groups.forEach((list) => {
            if (list.length < 2) return
            const ranked = [...list].sort((a, b) => (
              (Number(b.whenDate === today) - Number(a.whenDate === today))
              || ((b.cycleLog || []).length - (a.cycleLog || []).length)
              || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
            ))
            const longest = ranked.reduce((best, t) => ((t.cycleLog || []).length > best.length ? t.cycleLog : best), [])
            inheritLog.set(ranked[0].id, longest)
            ranked.slice(1).forEach((t) => dupTrash.add(t.id))
          })
          const mapDirty = get().mapProjects.some((p) => p.points.some((pt) => pt.tasks.some(mapTimeOld)))
          if (!mapDirty && !get().tasks.some((t) => dupTrash.has(t.id) || cloneTrash.has(t.id) || oldClone(t) || due(t) || dropTime(t))) return
          const deletedAt = new Date().toISOString()
          set((state) => ({
            tasks: state.tasks.map((t) => {
              if (dupTrash.has(t.id) || cloneTrash.has(t.id)) return { ...t, status: 'trashed', deletedAt }
              if (oldClone(t)) t = { ...t, cloneOf: null, clonedOn: null } // the original is gone: this one stays
              if (inheritLog.has(t.id) && inheritLog.get(t.id).length > (t.cycleLog || []).length) t = { ...t, cycleLog: inheritLog.get(t.id) }
              if (dropTime(t)) t = { ...t, startMinute: null, endMinute: null, timesDay: null }
              if (!due(t)) return t
              let deadline = t.deadline
              if (deadline) {
                const delta = Math.round((new Date(`${today}T00:00:00`) - new Date(`${t.whenDate}T00:00:00`)) / 86400000)
                deadline = addDays(deadline, delta)
              }
              // Every occurrence that passed unfinished counts as a miss in
              // the cycle dots.
              let missed = 0
              for (let d = t.whenDate, n = 0; d < today && n < 400; d = addDays(d, 1), n += 1) {
                if (recursOnDate(t, d)) missed += 1
              }
              const cycleLog = [...(t.cycleLog || []), ...Array(missed).fill('missed')].slice(-7)
              // A repeating task gets its time (minutes, start) fresh every day
              // (per user request), so yesterday's allocation is cleared.
              return { ...t, whenDate: today, deadline, cycleLog, estimateMinutes: null, startMinute: null, endMinute: null, timesDay: null }
            }),
            ...(mapDirty ? { mapProjects: state.mapProjects.map(clearMapTimes) } : null),
          }))
        },

        // Drag-to-reorder (see useDragReorder.js) — `orderedIds` is the new
        // relative order for some *subset* of tasks (one project's list, one
        // date bucket, etc.), not the whole array. Reslots just that subset's
        // members back into the original positions they occupied, so tasks
        // outside the subset keep their place instead of getting shuffled.
        reorderTasks: (orderedIds) => {
          snapshotForUndo()
          set((state) => {
            const idSet = new Set(orderedIds)
            const positions = []
            state.tasks.forEach((t, i) => { if (idSet.has(t.id)) positions.push(i) })
            const byId = new Map(state.tasks.map((t) => [t.id, t]))
            const tasks = state.tasks.slice()
            // An explicit order wins over the «sent to the end of Мой день» rank (dayRank).
            positions.forEach((pos, i) => {
              const t = byId.get(orderedIds[i])
              tasks[pos] = t.dayRank != null ? { ...t, dayRank: null } : t
            })
            return { tasks }
          })
        },

        // Switches an already finished task between success and failure (the circle's second tap).
        // A repeating task's next occurrence already carries the finished one's cycle dot: it follows.
        setTaskResult: (id, result) => {
          const failed = result === 'failed'
          const target = get().tasks.find((t) => t.id === id)
          if (!target || target.status !== 'done') return
          snapshotForUndo()
          set((state) => {
            const key = seriesKey(target)
            const recurring = target.recurrence && target.recurrence !== 'none'
            let fixed = false
            const tasks = state.tasks.map((t) => {
              if (t.id === id) return { ...t, failed }
              if (recurring && !fixed && t.status === 'active' && seriesKey(t) === key && (t.cycleLog || []).length && String(t.createdAt || '') >= String(target.completedAt || '')) {
                fixed = true
                return { ...t, cycleLog: [...t.cycleLog.slice(0, -1), failed ? 'missed' : 'done'] }
              }
              return t
            })
            return { tasks }
          })
        },

        // Manual order of «Мой день»: every listed row gets its place in `dayOrder`,
        // whatever its kind — repeating and one-step tasks can sit in any order
        // (see buildTodayRows). Rows with no dayOrder yet follow the ordered ones.
        reorderDay: (orderedIds) => {
          snapshotForUndo()
          set((state) => {
            const rank = new Map(orderedIds.map((id, i) => [id, i]))
            return {
              tasks: state.tasks.map((t) => (rank.has(t.id) ? { ...t, dayOrder: rank.get(t.id), dayRank: null } : t)),
            }
          })
        },

        // Same reslot-a-subset behavior as reorderTasks above, not a
        // wholesale replace — ActionColumnBoard.jsx now drags project rows
        // too (per user request), and its own `orderedIds` there is just
        // the current column's bucket of projects, not every project in
        // the app. A naive `projects: orderedIds.map(...)` would silently
        // drop every project outside that bucket.
        reorderProjects: (orderedIds) => {
          snapshotForUndo()
          set((state) => {
            const idSet = new Set(orderedIds)
            const positions = []
            state.projects.forEach((p, i) => { if (idSet.has(p.id)) positions.push(i) })
            const byId = new Map(state.projects.map((p) => [p.id, p]))
            const projects = state.projects.slice()
            positions.forEach((pos, i) => { projects[pos] = byId.get(orderedIds[i]) })
            return { projects }
          })
        },

        // ── Map projects ────────────────────────────────────────────────────────────────────────
        // A new map project; the caller puts its row into the day (addTask with mapProjectId).
        addMapProject: (name) => {
          const trimmed = (name || '').trim()
          if (!trimmed) return null
          snapshotForUndo()
          const id = crypto.randomUUID()
          set((state) => ({ mapProjects: [...state.mapProjects, { id, name: trimmed, status: 'active', trashed: false, open: true, points: [], createdAt: new Date().toISOString() }] }))
          return id
        },
        renameMapProject: (id, name) => {
          const trimmed = (name || '').trim()
          if (!trimmed) return
          snapshotForUndo()
          set((state) => ({
            mapProjects: state.mapProjects.map((p) => (p.id === id ? { ...p, name: trimmed } : p)),
            tasks: state.tasks.map((t) => (t.mapProjectId === id && t.status === 'active' ? { ...t, title: trimmed } : t)),
          }))
        },
        // Folding the card is UI state only: not an undo step.
        setMapProjectOpen: (id, open) => set((state) => ({ mapProjects: state.mapProjects.map((p) => (p.id === id ? { ...p, open } : p)) })),
        // Which view the project shows: 'list' (default) or 'map'. UI state only, not an undo step.
        setMapProjectView: (id, view) => set((state) => ({ mapProjects: state.mapProjects.map((p) => (p.id === id ? { ...p, view } : p)) })),
        addMapPoint: (id, name) => {
          const trimmed = (name || '').trim()
          if (!trimmed) return null
          snapshotForUndo()
          const pid = crypto.randomUUID()
          set((state) => ({ mapProjects: state.mapProjects.map((p) => (p.id === id ? { ...p, points: [...p.points, { id: pid, name: trimmed, date: null, tasks: [] }] } : p)) }))
          return pid
        },
        updateMapPoint: (id, pointId, patch) => {
          snapshotForUndo()
          set((state) => ({ mapProjects: state.mapProjects.map((p) => (p.id === id ? { ...p, points: p.points.map((pt) => (pt.id === pointId ? { ...pt, ...patch } : pt)) } : p)) }))
        },
        removeMapPoint: (id, pointId) => {
          snapshotForUndo()
          set((state) => ({ mapProjects: state.mapProjects.map((p) => (p.id === id ? { ...p, points: p.points.filter((pt) => pt.id !== pointId) } : p)) }))
        },
        // Drag-and-drop: toIndex counts among the OTHER points (the dragged one is taken out first).
        reorderMapPoint: (id, pointId, toIndex) => {
          snapshotForUndo()
          set((state) => ({
            mapProjects: state.mapProjects.map((p) => {
              if (p.id !== id) return p
              const pt = p.points.find((x) => x.id === pointId)
              if (!pt) return p
              const rest = p.points.filter((x) => x.id !== pointId)
              rest.splice(Math.max(0, Math.min(toIndex, rest.length)), 0, pt)
              return { ...p, points: rest }
            }),
          }))
        },
        // Moves a task inside its point (toPointId === fromPointId, toIndex among the others) or to the end of another point.
        moveMapPointTask: (id, fromPointId, taskId, toPointId, toIndex) => {
          snapshotForUndo()
          set((state) => ({
            mapProjects: state.mapProjects.map((p) => {
              if (p.id !== id) return p
              const from = p.points.find((x) => x.id === fromPointId)
              const tk = from?.tasks.find((x) => x.id === taskId)
              if (!tk || !p.points.some((x) => x.id === toPointId)) return p
              return {
                ...p,
                points: p.points.map((pt) => {
                  const rest = pt.id === fromPointId ? pt.tasks.filter((x) => x.id !== taskId) : pt.tasks
                  if (pt.id !== toPointId) return pt.id === fromPointId ? { ...pt, tasks: rest } : pt
                  const at = toIndex == null ? rest.length : Math.max(0, Math.min(toIndex, rest.length))
                  const next = rest.slice()
                  next.splice(at, 0, tk)
                  return { ...pt, tasks: next }
                }),
              }
            }),
          }))
        },
        addMapPointTask: (id, pointId, title) => {
          const trimmed = (title || '').trim()
          if (!trimmed) return
          snapshotForUndo()
          set((state) => ({
            mapProjects: state.mapProjects.map((p) => (p.id === id
              ? { ...p, points: p.points.map((pt) => (pt.id === pointId ? { ...pt, tasks: [...pt.tasks, { id: crypto.randomUUID(), title: trimmed, date: null, done: false }] } : pt)) }
              : p)),
          }))
        },
        // patch: {title?, date?, done?} for one task of a point. A hand-set date forgets "moved to tomorrow".
        updateMapPointTask: (id, pointId, taskId, patch) => {
          snapshotForUndo()
          const extra = 'date' in patch ? { movedBy: null } : null
          set((state) => ({
            mapProjects: state.mapProjects.map((p) => (p.id === id
              ? { ...p, points: p.points.map((pt) => (pt.id === pointId ? { ...pt, tasks: pt.tasks.map((tk) => (tk.id === taskId ? { ...tk, ...patch, ...extra } : tk)) } : pt)) }
              : p)),
          }))
        },
        removeMapPointTask: (id, pointId, taskId) => {
          snapshotForUndo()
          set((state) => ({
            mapProjects: state.mapProjects.map((p) => (p.id === id
              ? { ...p, points: p.points.map((pt) => (pt.id === pointId ? { ...pt, tasks: pt.tasks.filter((tk) => tk.id !== taskId) } : pt)) }
              : p)),
          }))
        },
        // The check on a project's row = "done with this project for today". Tasks of the project that
        // were due today (or earlier) and are not done move to tomorrow. If something is left in the
        // project (a point not finished, or no points yet) a fresh row for tomorrow is made; if every
        // point is done the project is finished. Unchecking undoes all of it.
        finishMapProjectDay: (taskId) => {
          const target = get().tasks.find((t) => t.id === taskId)
          if (!target) return
          const nowDone = target.status !== 'done'
          snapshotForUndo()
          const today = todayISO()
          const tomorrow = addDays(today, 1)
          set((state) => {
            const project = state.mapProjects.find((p) => p.id === target.mapProjectId)
            let tasks = state.tasks.map((t) => (
              t.id === taskId ? { ...t, status: nowDone ? 'done' : 'active', completedAt: nowDone ? new Date().toISOString() : null, failed: false } : t
            ))
            if (!project) return { tasks }
            if (nowDone) {
              const points = project.points.map((pt) => ({
                ...pt,
                tasks: pt.tasks.map((tk) => (!tk.done && tk.date && tk.date <= today ? { ...tk, date: tomorrow, movedBy: taskId } : tk)),
              }))
              const rest = points.length === 0 || points.some((pt) => !pointDone(pt))
              let nextTaskId = null
              if (rest) {
                const next = {
                  ...target,
                  id: crypto.randomUUID(),
                  whenDate: tomorrow,
                  deadline: null,
                  status: 'active',
                  completedAt: null,
                  failed: false,
                  createdAt: new Date().toISOString(),
                  estimateMinutes: null,
                  startMinute: null,
                  dayOrder: null,
                  dayRank: null,
                  nextTaskId: null,
                }
                tasks = [...tasks]
                tasks.splice(tasks.findIndex((t) => t.id === taskId) + 1, 0, next)
                nextTaskId = next.id
              }
              tasks = tasks.map((t) => (t.id === taskId ? { ...t, nextTaskId } : t))
              return { tasks, mapProjects: state.mapProjects.map((p) => (p.id === project.id ? { ...p, points, status: rest ? 'active' : 'done' } : p)) }
            }
            // Reopened: drop tomorrow's row if it is still untouched and bring the moved tasks back.
            const spawned = state.tasks.find((t) => t.id === target.nextTaskId)
            if (spawned && spawned.status === 'active') tasks = tasks.filter((t) => t.id !== spawned.id)
            tasks = tasks.map((t) => (t.id === taskId ? { ...t, nextTaskId: null } : t))
            const points = project.points.map((pt) => ({
              ...pt,
              tasks: pt.tasks.map((tk) => (tk.movedBy === taskId ? { ...tk, date: today, movedBy: null } : tk)),
            }))
            return { tasks, mapProjects: state.mapProjects.map((p) => (p.id === project.id ? { ...p, points, status: 'active' } : p)) }
          })
        },

        addProject: (name, color) => {
          const trimmed = name.trim()
          if (!trimmed) return null
          let project
          snapshotForUndo()
          set((state) => {
            // Explicit color wins (the Projects tab's create form). Falls
            // back to cycling through the shared palette Focus's projects
            // use — kept for the inline "new project" quick-add inside
            // TaskFormModal, which has no room for a color picker.
            const resolvedColor = color || COLOR_PALETTE[state.projects.length % COLOR_PALETTE.length]
            project = { id: crypto.randomUUID(), name: trimmed, color: resolvedColor, status: 'active', completedAt: null, lastReviewedDate: null, deadline: null }
            return { projects: [...state.projects, project] }
          })
          return project
        },

        // «Превратить в проект»: the task's title becomes a new project's name and the task STAYS in
        // the list as the project's parent row (checkable only once every project task is done).
        // The first project task is then required (pendingFirstTask).
        convertToProject: (taskId) => {
          const task = get().tasks.find((t) => t.id === taskId)
          if (!task || task.parentOfProject) return null
          const project = get().addProject(task.title)
          if (!project) return null
          set((state) => ({
            projects: state.projects.map((p) => (p.id === project.id ? { ...p, parentTaskId: taskId } : p)),
            tasks: state.tasks.map((t) => (t.id === taskId ? { ...t, parentOfProject: project.id } : t)),
            pendingFirstTask: project.id,
          }))
          return project
        },

        // The required first task of a project made from a task: dated like its parent so the two
        // show up together, and placed on the project's map.
        addFirstProjectTask: (projectId, title) => {
          const trimmed = (title || '').trim()
          const project = get().projects.find((p) => p.id === projectId)
          if (!trimmed || !project) return null
          const parent = get().tasks.find((t) => t.id === project.parentTaskId)
          const id = get().addTask({
            title: trimmed,
            stage: 'tasks',
            projectId,
            createdIn: parent?.createdIn || 'other',
            whenDate: parent?.whenDate || null,
            deadline: parent?.deadline || null,
          })
          set((state) => ({
            projects: state.projects.map((p) => (p.id === projectId ? { ...p, flow: [...(p.flow || []), id] } : p)),
            pendingFirstTask: state.pendingFirstTask === projectId ? null : state.pendingFirstTask,
          }))
          return id
        },

        // «+» on a project's parent row: open the add-task window for that project (closable, unlike the first-task one).
        openProjectAddTask: (projectId) => set({ pendingFirstTask: projectId }),
        dismissFirstTask: () => set({ pendingFirstTask: null }),

        // A project's own due date — lets it slot into the Tasks board's
        // Today/Future columns the same way a task's deadline does (see
        // classifyProjectColumn in taskLogic.js); a project with none stays
        // in Wishes, per user request.
        setProjectDeadline: (id, deadline) => {
          snapshotForUndo()
          set((state) => ({
            projects: state.projects.map((p) => (p.id === id ? { ...p, deadline: deadline || null } : p)),
          }))
        },

        // The daily "reviewed" checkmark (see ProjectsPage.jsx) — per user
        // request, Projects' sidebar count can't mean "waiting task without
        // a deadline" the way Inbox/Insights' does, since a project task
        // sitting there with no date is normal, not something urgent. This
        // gives Projects its own daily ritual instead: check each project
        // off once you've looked it over today; the sidebar count becomes
        // "how many still need a look today" and naturally empties itself
        // every day just by comparing lastReviewedDate to today, no reset
        // job needed. Toggling lets an accidental tap be undone the same
        // day; the date rolling over is what actually "empties" it.
        toggleProjectReviewed: (id) => {
          const today = todayISO()
          set((state) => ({
            projects: state.projects.map((p) => (
              p.id === id ? { ...p, lastReviewedDate: p.lastReviewedDate === today ? null : today } : p
            )),
          }))
        },

        setProjectColor: (id, color) => {
          snapshotForUndo()
          set((state) => ({
            projects: state.projects.map((p) => (p.id === id ? { ...p, color } : p)),
          }))
        },

        renameProject: (id, name) => {
          const trimmed = name.trim()
          if (!trimmed) return
          snapshotForUndo()
          set((state) => ({
            projects: state.projects.map((p) => (p.id === id ? { ...p, name: trimmed } : p)),
          }))
        },

        // Pin a project to the top of the Vazifalar panel's project list
        // (per user request). Just a boolean on the project; the panel sorts
        // pinned ones first. Not undo-tracked — a display preference, not
        // task data.
        // Ordered task ids of a project's "completion map" (ProjectFlowPage.jsx)
        // — a display arrangement, not app data semantics, so no undo snapshot.
        setProjectFlow: (id, flow) => set((state) => ({
          projects: state.projects.map((p) => (p.id === id ? { ...p, flow } : p)),
        })),
        toggleProjectPinned: (id) => set((state) => ({
          projects: state.projects.map((p) => (p.id === id ? { ...p, pinned: !p.pinned } : p)),
        })),

        // The "да, проект выполнен" answer to pendingProjectPrompt — moves the
        // project into Завершённые (see CompletedPage.jsx), out of the
        // regular Projects list. Also directly callable to mark a project
        // done without going through the prompt (not currently exposed in
        // the UI that way, but kept general).
        completeProject: (id) => {
          snapshotForUndo()
          set((state) => ({
            projects: state.projects.map((p) => (
              p.id === id ? { ...p, status: 'done', completedAt: new Date().toISOString() } : p
            )),
            pendingProjectPrompt: state.pendingProjectPrompt === id ? null : state.pendingProjectPrompt,
          }))
        },

        // Restores a completed project back to the regular Projects list —
        // used by CompletedPage's "Восстановить" and automatically by
        // toggleTaskDone when one of its tasks gets un-checked.
        reopenProject: (id) => {
          snapshotForUndo()
          set((state) => ({
            projects: state.projects.map((p) => (
              p.id === id ? { ...p, status: 'active', completedAt: null } : p
            )),
          }))
        },

        // The "нет, добавлю ещё задачу" answer — the project was never
        // actually marked done, so this just clears the prompt. Not
        // undo-tracked — it changes no task/project data, only ephemeral UI.
        dismissProjectPrompt: () => set({ pendingProjectPrompt: null }),

        // Deleting a project doesn't delete its tasks — they fall back to
        // "Неразобранные" (no project) instead of keeping a dangling
        // projectId that would no longer resolve to anything.
        deleteProject: (id) => {
          snapshotForUndo()
          set((state) => ({
            projects: state.projects.filter((p) => p.id !== id),
            tasks: state.tasks.map((t) => (t.projectId === id ? { ...t, projectId: null } : t)),
          }))
        },

        // Project + everything in it, in one go (the Vazifalar panel's
        // project-card delete — per user request). Tasks are soft-deleted
        // to Трэш like deleteTask does, not wiped, so it's recoverable
        // (and the whole thing is one undo step via snapshotForUndo).
        deleteProjectAndTasks: (id) => {
          snapshotForUndo()
          const deletedAt = new Date().toISOString()
          set((state) => ({
            projects: state.projects.filter((p) => p.id !== id),
            tasks: state.tasks.map((t) => (
              t.projectId === id && t.status !== 'trashed'
                ? { ...t, status: 'trashed', deletedAt }
                : t
            )),
          }))
        },
      }
    },
    {
      name: 'productivity-hub-tasks',
      storage: createFirestoreStorage('productivity-hub-tasks'),
      skipHydration: true,
      partialize: (state) => ({ tasks: state.tasks, projects: state.projects, mapProjects: state.mapProjects }),
    }
  )
)
