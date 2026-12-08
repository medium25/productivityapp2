// Map projects («Мой день»): a project is a chain of points (milestones), each with its own tasks.
// A point is finished once it has tasks and all of them are done; the current point is the first
// one that is not finished.

export const pointDone = (point) => point.tasks.length > 0 && point.tasks.every((t) => t.done)

export const currentPointIndex = (project) => project.points.findIndex((pt) => !pointDone(pt))

// Tone of a date pill: the same for a point and for a task.
export function dateTone(iso, done, today) {
  if (!iso) return 'none'
  if (done) return 'done'
  if (iso === today) return 'today'
  if (iso < today) return 'late'
  return 'plain'
}
