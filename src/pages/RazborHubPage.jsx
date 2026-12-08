import { useTranslation } from 'react-i18next'
import HubCards from '../features/tasks/HubCards'
import { useTasksStore } from '../store/useTasksStore'
import { useIdeasStore } from '../store/useIdeasStore'
import { IdeaBulb } from '../features/tasks/titleRows'
import { useSettingsStore } from '../store/useSettingsStore'
import { SECTIONS, getSectionTitle } from '../constants/sections'
import { SideIconTasks } from '../layout/sidebarIcons'

// «Разбор»: one sidebar button, two parts — the task list and the ideas list — as big cards
// (same look as the «Данные» hub). Each card opens its own page; this button stays lit on both.
export default function RazborHubPage() {
  const { t } = useTranslation()
  const overrides = useSettingsStore((s) => s.sectionNameOverrides)
  // The same rows as the «Задачи» page lists (open tasks made there or elsewhere, repeating ones excluded).
  const taskCount = useTasksStore((s) => s.tasks.filter((x) => (
    x.status === 'active' && x.createdIn !== 'myday' && !(x.recurrence && x.recurrence !== 'none' && x.stage !== 'tasks')
  )).length)
  const ideaCount = useIdeasStore((s) => s.ideas.length)
  const nameOf = (id) => getSectionTitle(SECTIONS.find((s) => s.id === id), overrides, t)
  const items = [
    { key: 'tasks', to: '/tasks', name: nameOf('tasksList'), meta: t('razbor.taskCount', { count: taskCount }), Icon: SideIconTasks, color: '#6aa8ff', colorLight: '#2f6fd6' },
    { key: 'ideas', to: '/ideas', name: t('tasksList.ideasTitle'), meta: t('razbor.ideaCount', { count: ideaCount }), Icon: (props) => <IdeaBulb size={props.size} />, color: '#ffd45a', colorLight: '#d49a00' },
  ]
  return (
    <div className="projects-page">
      <HubCards items={items} />
    </div>
  )
}
