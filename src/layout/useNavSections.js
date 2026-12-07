import { useMemo } from 'react'
import { SECTIONS } from '../constants/sections'
import { useSettingsStore } from '../store/useSettingsStore'

// The main navigation sections in the user's order — shared by the sidebar
// (Sidebar.jsx) and the phone home screen (mobile/MobileHome.jsx), so both
// list the same sections in the same order.

// Which built-in SECTIONS ids render in the sidebar — per user request,
// Inbox no longer has a row here at all (still reachable from the Tasks
// hub, and its /inbox route still works — just no sidebar link). "projects"
// isn't in here either — it's not a sidebar destination at all anymore (per
// earlier user request: only reachable from the Tasks hub's own Projects
// card now — see UpcomingPage.jsx).
const ACTIONS_IDS = ['razbor', 'myDay', 'habits', 'tokovinin']

// «Разбор» also counts as the current section on the two pages it opens.
export const ALSO_ACTIVE = { razbor: ['/tasks', '/ideas', '/reference-info'] }

// Which sections a task can be dragged onto to move it there (see
// useDragReorder.js's onCrossDropSection, taskLogic.js's
// patchForSectionMove) — per user request, any task should be draggable
// into any of these from anywhere in the app. Insights/Focus/Settings/etc.
// aren't task buckets, so they're not drop targets.
const DRAG_TARGET_SECTION_IDS = ['inbox', 'sometime']

// Each top-level section has its own colour for the round icon (per user
// pick, variant E) — the active row fills the circle with it.
export const SECTION_HUE = {
  myFocus: '#9ccc3c',
  referenceInfo: '#e0564a',
  tokovinin: '#9b6bdc',
  myDay: '#f0a23a',
  tasksList: '#3d8bff',
  razbor: '#3d8bff',
  insights: '#e56fa8',
  principles: '#e8a93a',
  habits: '#ee7b52',
  sport: '#3fbf86',
  finance: '#35b6c9',
  qaydlar: '#b08968',
  settings: '#8a96ab',
}

// Spare colours for user-made sections, so no two home tiles share a colour.
export const EXTRA_HUES = ['#e0564a', '#1f9d8f', '#3b4cca', '#c04fd8', '#d98a2b']

// Rows: [{ id, section, dropSectionKey? }], in the saved sidebarOrder.
export function useNavSections() {
  const enabledSections = useSettingsStore((s) => s.enabledSections)
  const myFocusSection = SECTIONS.find((s) => s.id === 'myFocus')
  const sportSection = SECTIONS.find((s) => s.id === 'sport')
  // Pulled back out of the Info hub into its own row per later user
  // request — no count badge, same as before it ever joined that hub.
  // Insights/Principles pulled back out of the shared "Info" hub into their
  // own direct rows per later user request — clicking either now opens that
  // page straight away instead of a card hub in between (InfoPage.jsx and
  // its /info route are gone entirely; see git history if that hub pattern
  // is ever wanted back).
  const insightsSection = SECTIONS.find((s) => s.id === 'insights')
  const principlesSection = SECTIONS.find((s) => s.id === 'principles')
  const qaydlarSection = SECTIONS.find((s) => s.id === 'qaydlar')
  const financeSection = SECTIONS.find((s) => s.id === 'finance')
  const actionSections = SECTIONS.filter((s) => ACTIONS_IDS.includes(s.id) && enabledSections[s.id] !== false)

  // The main nav list (everything between the top and the Focus/Settings/
  // Completed/Trash utility group below), unified into one array + one
  // drag-reorder instance instead of each row being its own hardcoded JSX
  // block — per user request ("дай возможность перестановки пунктов по
  // своему усмотрению"). Built in the same default order the old hardcoded
  // blocks rendered in (Analysis, Data, Tasks, Habits, My Focus, Sport,
  // Qaydlar, Insights), so an account that's never dragged anything sees
  // no change at all; sidebarOrder (see useSettingsStore.js) only kicks in
  // once the user actually reorders something. Custom duplicate sections
  // (see GtdBoardPage.jsx) stay a separate, always-trailing group — they're
  // user-created and already independently orderable by nothing more than
  // creation order, and mixing two different "kind of section" concepts
  // into one persisted order array isn't worth the complexity here.
  const orderableSections = useMemo(() => {
    const defs = []
    if (principlesSection && enabledSections.principles !== false) {
      defs.push({ id: principlesSection.id, section: principlesSection })
    }
    // The inbox (referenceInfo) is a card in the Tasks section now, not a sidebar row.
    // No count badges anywhere in this nav list anymore (per user request,
    // "убери все уведомления из всех" — first just Tasks/Habits, then
    // widened to every row). RenamableNavLink still supports count/
    // countAlert/countCornerNeutral (just nothing here passes them) if a
    // badge is ever wanted back on some row.
    actionSections.forEach((s) => {
      defs.push({
        id: s.id, section: s,
        dropSectionKey: DRAG_TARGET_SECTION_IDS.includes(s.id) ? s.id : undefined,
      })
    })
    if (myFocusSection && enabledSections.myFocus !== false) {
      defs.push({ id: myFocusSection.id, section: myFocusSection })
    }
    if (sportSection && enabledSections.sport !== false) {
      defs.push({ id: sportSection.id, section: sportSection })
    }
    if (qaydlarSection && enabledSections.qaydlar !== false) {
      defs.push({ id: qaydlarSection.id, section: qaydlarSection })
    }
    if (financeSection && enabledSections.finance !== false) {
      defs.push({ id: financeSection.id, section: financeSection })
    }
    if (insightsSection && enabledSections.insights !== false) {
      defs.push({ id: insightsSection.id, section: insightsSection })
    }
    return defs
  }, [principlesSection, actionSections, myFocusSection, sportSection, qaydlarSection, financeSection, insightsSection, enabledSections])

  const sidebarOrder = useSettingsStore((s) => s.sidebarOrder)

  // Applies the saved order on top of the default one above: every id the
  // user has actually dragged keeps its saved position, in the order
  // dragged; anything not in sidebarOrder yet (never touched, or a section
  // added since) falls in after, at its normal default spot.
  const orderedSections = useMemo(() => {
    const remaining = new Map(orderableSections.map((d) => [d.id, d]))
    const ordered = []
    sidebarOrder.forEach((id) => {
      const def = remaining.get(id)
      if (def) { ordered.push(def); remaining.delete(id) }
    })
    // A section added after the user saved their order (e.g. myDay) goes
    // right before the next default-order neighbour already placed, not at
    // the far end of the list.
    orderableSections.forEach((d, i) => {
      if (!remaining.has(d.id)) return
      const nextId = orderableSections.slice(i + 1).map((x) => x.id).find((id) => ordered.some((o) => o.id === id))
      const at = nextId ? ordered.findIndex((o) => o.id === nextId) : ordered.length
      ordered.splice(at, 0, d)
    })
    return ordered
  }, [orderableSections, sidebarOrder])
  return orderedSections
}
