import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getSectionTitle } from '../constants/sections'
import { useSettingsStore } from '../store/useSettingsStore'
import { useCustomSectionsStore } from '../store/useCustomSectionsStore'
import { useDragReorder } from '../features/tasks/useDragReorder'
import { IconTasks } from '../icons/Icons'
import { SIDEBAR_ICONS, SideIconSettings, SideIconHome } from './sidebarIcons'
import { useNavSections, ALSO_ACTIVE, SECTION_HUE } from './useNavSections'


// The sidebar's rows, their order and the per-section colours live in
// useNavSections.js (the phone home screen lists the same sections).

// Per-item icon color per user request ("иконки сделать точно такими как
// на фото") — the reference keeps each nav icon its own fixed color
// (blue chevrons, green calendar, pink someday) rather than the flat
// currentColor every other icon in the app uses, so this is scoped to just
// these ids instead of a global icon-color change. Focus/Result &
// Statistics deliberately isn't in here anymore ("без звездочек" per user
// request) — it now sits with Settings using the same plain muted icon.
const SECTION_ICON_CLASS = {
  upcoming: 'sidebar__icon--scheduled',
  sometime: 'sidebar__icon--someday',
  // Habits keeps its icon a fixed color regardless of active/inactive state
  // (per user request) — every other nav icon goes gray when not the
  // current route; this one shouldn't. Orange to match the flame shape
  // (see IconFlame in sections.js) picked for it per later user request.
  habits: 'sidebar__icon--flame',
  // Per user request ("окрась иконки 2 нижних разделов в цвета") — same
  // fixed-color pattern as upcoming/sometime above.
  principles: 'sidebar__icon--principles',
  referenceInfo: 'sidebar__icon--reference',
  insights: 'sidebar__icon--insights',
  myFocus: 'sidebar__icon--myfocus',
}


// Any nav section — built-in (Focus/Action) or a user-created duplicate —
// renders through here so both get the same double-click-to-rename UX.
// `onDelete` is only passed for user-created duplicates; built-in sections
// have no delete affordance, only rename.
function RenamableNavLink({ to, Icon, iconClassName, hue, name, onRename, onDelete, renameHint, count, countAlert, countCornerNeutral, trailing, dropNewProject, dropSectionKey, dragHandleProps, dragging, alsoActive }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const alsoOn = !!alsoActive && alsoActive.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(name)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    if (editing) inputRef.current?.select()
  }, [editing])

  const startEditing = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setValue(name)
    setEditing(true)
  }

  const save = () => {
    onRename(value)
    setEditing(false)
  }

  if (editing) {
    return (
      <div className="sidebar__link sidebar__link--editing">
        <Icon className={'sidebar__icon' + (iconClassName ? ` ${iconClassName}` : '')} />
        <input
          ref={inputRef}
          type="text"
          className="sidebar__custom-input"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') save()
            if (e.key === 'Escape') setEditing(false)
          }}
          onBlur={save}
          maxLength={30}
          autoFocus
        />
      </div>
    )
  }

  return (
    <div
      className={'sidebar__custom-row' + (dragging ? ' task-card-reorder--dragging' : '')}
      {...dragHandleProps}
    >
      <NavLink
        to={to}
        className={({ isActive }) => 'sidebar__link' + (hue ? ' sidebar__link--hue' : '') + (isActive || alsoOn ? ' active' : '')}
        style={hue ? { '--h': hue } : undefined}
        onDoubleClick={startEditing}
        title={renameHint}
        {...(dropNewProject ? { 'data-drop-new-project': 'true' } : null)}
        {...(dropSectionKey ? { 'data-drop-section': dropSectionKey } : null)}
      >
        {hue
          ? <span className="sidebar__ic"><Icon className={'sidebar__icon' + (iconClassName ? ` ${iconClassName}` : '')} /></span>
          : <Icon className={'sidebar__icon' + (iconClassName ? ` ${iconClassName}` : '')} />}
        <span className="sidebar__label">{name}</span>
        {count > 0 && !countAlert && !countCornerNeutral && <span className="sidebar__count">{count}</span>}
        {/* Notification-style badge pinned to the row's own top-right corner
            (per user request) instead of an inline pill — only for the
            "alert" counts (Inbox/Insights/Projects/Habits/Tasks); everything
            else keeps the plain inline pill above. Anchors to
            .sidebar__custom-row (nearest positioned ancestor), not this
            link, so it sits at the far right regardless of where in the row
            it's declared. Always rendered (not just when count > 0) — an
            empty section turns it green with a checkmark instead of hiding
            it, per user request. */}
        {countAlert && (
          count > 0
            ? <span className="sidebar__count-badge">{count > 99 ? '99+' : count}</span>
            : <span className="sidebar__count-badge sidebar__count-badge--clear">✓</span>
        )}
        {/* Same corner spot, but plain grey and only shown when nonzero — no
            red/green swap (per user request — Wishes, unlike the alert
            ones, isn't "waiting on you"). */}
        {countCornerNeutral && count > 0 && (
          <span className="sidebar__count-badge sidebar__count-badge--neutral">{count > 99 ? '99+' : count}</span>
        )}
      </NavLink>
      {trailing}
      {onDelete && (
        confirmingDelete ? (
          <span className="sidebar__custom-confirm" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={onDelete}>{t('tasks.yes')}</button>
            <button type="button" onClick={() => setConfirmingDelete(false)}>{t('tasks.no')}</button>
          </span>
        ) : (
          <button
            type="button"
            className="sidebar__custom-remove"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setConfirmingDelete(true) }}
            aria-label={t('nav.removeSection')}
            title={t('nav.removeSection')}
          >
            ×
          </button>
        )
      )}
    </div>
  )
}

export default function Sidebar() {
  const { t } = useTranslation()
  const sectionNameOverrides = useSettingsStore((s) => s.sectionNameOverrides)
  const setSectionName = useSettingsStore((s) => s.setSectionName)
  const customSections = useCustomSectionsStore((s) => s.sections)
  const renameCustomSection = useCustomSectionsStore((s) => s.renameSection)
  const removeCustomSection = useCustomSectionsStore((s) => s.removeSection)
  const setSidebarOrder = useSettingsStore((s) => s.setSidebarOrder)
  // The rows in the saved order (shared with the phone home screen, see useNavSections.js).
  const orderedSections = useNavSections()

  const orderedIds = orderedSections.map((d) => d.id)
  const { displayOrder: navDisplayOrder, draggingId: draggingNavId, bindHandle: bindNavHandle, dragGhost: navDragGhost } =
    useDragReorder(orderedIds, setSidebarOrder)
  const navRows = navDisplayOrder
    .map((id) => orderedSections.find((d) => d.id === id))
    .filter(Boolean)

  const renameHint = t('nav.renameSectionHint')

  return (
    <aside className="sidebar">
      <nav className="sidebar__nav">
        {/* Back to the tile home screen (the app's start page). */}
        <div className="sidebar__custom-row">
          <NavLink to="/home" className={({ isActive }) => 'sidebar__link sidebar__link--hue' + (isActive ? ' active' : '')} style={{ '--h': '#58cc02' }}>
            <span className="sidebar__ic"><SideIconHome className="sidebar__icon" /></span>
            <span className="sidebar__label">{t('nav.home')}</span>
          </NavLink>
        </div>
        {/* No more group-label headers (per user request) and no Inbox row
            (per user request — its /inbox route still works, just nothing
            links to it from here anymore). Projects isn't a sidebar
            destination at all anymore either (per earlier user request) —
            it's a card on the Tasks hub instead (see UpcomingPage.jsx). */}
        {/* One row per orderableSections entry, in navRows' order (the
            saved sidebarOrder applied over the default order — see above).
            Drag any row (grab anywhere, same as a task card — see
            useDragReorder.jsx) to reorder; a plain click still navigates
            normally. */}
        {navRows.map((row) => (
          <RenamableNavLink
            key={row.id}
            to={row.section.route}
            Icon={SIDEBAR_ICONS[row.id] || row.section.Icon}
            iconClassName={SECTION_ICON_CLASS[row.id]}
            hue={SECTION_HUE[row.id]}
            name={getSectionTitle(row.section, sectionNameOverrides, t)}
            onRename={(name) => setSectionName(row.id, name)}
            renameHint={renameHint}
            count={row.count}
            countAlert={row.countAlert}
            countCornerNeutral={row.countCornerNeutral}
            dropSectionKey={row.dropSectionKey}
            alsoActive={ALSO_ACTIVE[row.id]}
            dragHandleProps={bindNavHandle(row.id, getSectionTitle(row.section, sectionNameOverrides, t))}
            dragging={draggingNavId === row.id}
          />
        ))}
        {customSections.map((section) => (
          <RenamableNavLink
            key={section.id}
            to={`/custom/${section.id}`}
            Icon={IconTasks}
            name={section.name}
            onRename={(name) => renameCustomSection(section.id, name)}
            onDelete={() => removeCustomSection(section.id)}
            renameHint={renameHint}
          />
        ))}
      </nav>
      {navDragGhost}
      <div className="sidebar__bottom-group">
        <div className="sidebar__divider" />
        {/* Result & Statistics/Completed/Trash moved inside Settings itself
            (per user request, "3 кнопки кроме settings надо убрать с
            главной и засунуть в settings") — Settings is the only row left
            down here; the other three are still real, full pages (routes
            unchanged), just linked from inside SettingsPage.jsx now
            instead of getting their own sidebar row each. */}
        <div className="sidebar__custom-row">
          <NavLink to="/settings" className={({ isActive }) => 'sidebar__link sidebar__link--hue' + (isActive ? ' active' : '')} style={{ '--h': SECTION_HUE.settings }}>
            <span className="sidebar__ic"><SideIconSettings className="sidebar__icon" /></span>
            <span className="sidebar__label">{t('nav.settings')}</span>
          </NavLink>
        </div>
      </div>
    </aside>
  )
}
