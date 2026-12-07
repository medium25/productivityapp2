import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTasksStore } from '../store/useTasksStore'
import { useIdeasStore } from '../store/useIdeasStore'
import { useDragReorder } from '../features/tasks/useDragReorder'
import { IdeaRow, IdeaBulb, AddRow } from '../features/tasks/titleRows'

// «Идеи»: things worth keeping that are not tasks yet — its own page in the «Разбор» hub.
// «Сделать задачей» moves an idea into the tasks list.
export default function IdeasPage() {
  const { t } = useTranslation()
  const ideas = useIdeasStore((s) => s.ideas)
  const addIdea = useIdeasStore((s) => s.addIdea)
  const updateIdea = useIdeasStore((s) => s.updateIdea)
  const deleteIdea = useIdeasStore((s) => s.deleteIdea)
  const reorderIdeas = useIdeasStore((s) => s.reorderIdeas)
  const addTask = useTasksStore((s) => s.addTask)

  const [adding, setAdding] = useState(false)
  const promoteIdea = (idea) => {
    addTask({ title: idea.title, stage: 'tasks', projectId: null, createdIn: 'tasks' })
    deleteIdea(idea.id)
  }
  const ideaIds = ideas.map((i) => i.id)
  const drag = useDragReorder(ideaIds, reorderIdeas)
  const ordered = drag.displayOrder.length === ideas.length
    ? drag.displayOrder.map((id) => ideas.find((i) => i.id === id)).filter(Boolean)
    : ideas

  return (
    <>
      <div className="tasks-page tasks-page--edge-to-edge">
        <div className="tasks-board tasks-board--fill tasks-board--stacked tasks-board--vstack">
          <div className="tasks-column tasks-column--bucket tasks-column--ideas">
            <div className="tasks-column__header tasks-column__header--today tasks-column__header--ideas">
              <span className="tasks-column__header-title tasks-column__header-title--center">
                <IdeaBulb />{t('tasksList.ideasTitle')}
              </span>
            </div>
            <div className="timed-list">
              {ordered.length === 0 && !adding && <p className="tasks-cards__empty">{t('tasksList.ideasEmpty')}</p>}
              {ordered.map((idea, i) => (
                <div key={idea.id} className={i < ordered.length - 1 ? 'task-row-gap' : undefined}>
                  <IdeaRow
                    idea={idea}
                    number={i + 1}
                    onSetTitle={updateIdea}
                    onDelete={deleteIdea}
                    onPromote={promoteIdea}
                    dragHandleProps={drag.bindHandle(idea.id, idea.title)}
                    dragging={drag.draggingId === idea.id}
                  />
                </div>
              ))}
              {adding ? (
                <AddRow
                  onAdd={addIdea}
                  onClose={() => setAdding(false)}
                  placeholder={t('tasks.gtd.inboxQuickAddPlaceholder')}
                  addLabel={t('tasksActivity.addBtn')}
                  cancelLabel={t('tasks.cancel')}
                />
              ) : (
                <button type="button" className="timed-add-slot" onClick={() => setAdding(true)}>
                  {t('tasksList.addIdea')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      {drag.dragGhost}
    </>
  )
}
