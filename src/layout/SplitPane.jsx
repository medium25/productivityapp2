import { Suspense, useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { Routes, parsePath, UNSAFE_NavigationContext as NavigationContext, UNSAFE_LocationContext as LocationContext, UNSAFE_RouteContext as RouteContext } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { SECTIONS, getSectionTitle } from '../constants/sections'
import { useSettingsStore } from '../store/useSettingsStore'
import { useCustomSectionsStore } from '../store/useCustomSectionsStore'
import { useSplitViewStore } from '../store/useSplitViewStore'
import { useNavSections, SECTION_HUE, EXTRA_HUES } from './useNavSections'
import { pageRoutes } from './pageRoutes'

// The left half of the split window. It renders the same pages as the main
// router, but under its own little history, so links and back buttons inside it
// move only this half and leave the right half where it is.

const ROOT_ROUTE_CONTEXT = { outlet: null, matches: [], isDataRoute: false }

let keySeed = 0
const makeLocation = (to, state) => {
  const parsed = typeof to === 'string' ? parsePath(to) : to
  return { pathname: parsed.pathname || '/', search: parsed.search || '', hash: parsed.hash || '', state: state ?? null, key: 'p' + (keySeed++) }
}

// entries: pages visited in the left half; empty = the section chooser is shown.
function historyReducer(h, action) {
  switch (action.type) {
    case 'push': {
      const entries = [...h.entries.slice(0, h.index + 1), action.location]
      return { entries, index: entries.length - 1 }
    }
    case 'replace': {
      if (!h.entries.length) return { entries: [action.location], index: 0 }
      const entries = h.entries.slice()
      entries[h.index] = action.location
      return { entries, index: h.index }
    }
    case 'go': {
      const index = Math.min(Math.max(h.index + action.delta, 0), h.entries.length - 1)
      return { ...h, index }
    }
    case 'reset':
      return { entries: [], index: 0 }
    default:
      return h
  }
}

// Page title for the bar above a half, from its path (longest matching route).
export function usePaneTitle(pathname) {
  const { t } = useTranslation()
  const overrides = useSettingsStore((s) => s.sectionNameOverrides)
  const extra = { '/ideas': t('tasksList.ideasTitle'), '/settings': t('nav.settings'), '/completed': t('nav.completedGroup'), '/trash': t('nav.trashGroup'), '/home': t('mobile.home') }
  if (extra[pathname]) return extra[pathname]
  const hit = SECTIONS
    .filter((sec) => pathname === sec.route || pathname.startsWith(sec.route + '/'))
    .sort((a, b) => b.route.length - a.route.length)[0]
  return hit ? getSectionTitle(hit, overrides, t) : ''
}

// The tray under the two halves: a tile per section. Drag one into the left half (or just click it).
const ROUTE_TYPE = 'text/arkad-route'
export function SplitTray() {
  const { t } = useTranslation()
  const overrides = useSettingsStore((s) => s.sectionNameOverrides)
  const rows = useNavSections()
  const customSections = useCustomSectionsStore((s) => s.sections)
  const openInLeft = useSplitViewStore((s) => s.openInLeft)
  const setDragging = useSplitViewStore((s) => s.setDragging)
  const tiles = [
    ...rows.map((r) => ({ key: r.id, route: r.section.route, name: getSectionTitle(r.section, overrides, t), hue: SECTION_HUE[r.id] || '#9aa3b5' })),
    ...customSections.map((c, i) => ({ key: c.id, route: `/custom/${c.id}`, name: c.name, hue: EXTRA_HUES[i % EXTRA_HUES.length] })),
    { key: 'settings', route: '/settings', name: t('nav.settings'), hue: SECTION_HUE.settings },
  ]
  return (
    <div className="split-tray" role="list">
      {tiles.map((x) => (
        <button
          key={x.key}
          type="button"
          role="listitem"
          className="split-tile"
          style={{ '--h': x.hue }}
          draggable
          onClick={() => openInLeft(x.route)}
          onDragStart={(e) => {
            e.dataTransfer.setData(ROUTE_TYPE, x.route)
            e.dataTransfer.setData('text/plain', x.route)
            e.dataTransfer.effectAllowed = 'copy'
            setDragging(true)
          }}
          onDragEnd={() => setDragging(false)}
        >
          <i aria-hidden="true" />
          <b>{x.name}</b>
        </button>
      ))}
    </div>
  )
}

export function SplitPaneBar({ title, onChoose, children }) {
  const { t } = useTranslation()
  return (
    <div className="split-bar">
      {onChoose && (
        <button type="button" className="page-back" onClick={onChoose}>{t('splitView.sections')}</button>
      )}
      <span className="split-bar__title">{title}</span>
      {children}
    </div>
  )
}

export default function SplitPane() {
  const { t } = useTranslation()
  const [history, dispatch] = useReducer(historyReducer, { entries: [], index: 0 })

  const navigator = useMemo(() => ({
    createHref: (to) => '#' + (typeof to === 'string' ? to : (to.pathname || '/') + (to.search || '') + (to.hash || '')),
    encodeLocation: (to) => {
      const p = typeof to === 'string' ? parsePath(to) : to
      return { pathname: p.pathname || '', search: p.search || '', hash: p.hash || '' }
    },
    push: (to, state) => dispatch({ type: 'push', location: makeLocation(to, state) }),
    replace: (to, state) => dispatch({ type: 'replace', location: makeLocation(to, state) }),
    go: (delta) => dispatch({ type: 'go', delta }),
  }), [])

  const navContext = useMemo(() => ({ basename: '/', navigator, static: false, future: {} }), [navigator])
  const location = history.entries[history.index]
  const locContext = useMemo(() => (location ? { location, navigationType: 'PUSH' } : null), [location])
  const choose = useCallback((route) => navigator.push(route), [navigator])
  const title = usePaneTitle(location ? location.pathname : '')

  // A tile picked or dropped in the tray opens its section here.
  const request = useSplitViewStore((s) => s.request)
  const dragging = useSplitViewStore((s) => s.dragging)
  const setDragging = useSplitViewStore((s) => s.setDragging)
  useEffect(() => { if (request) dispatch({ type: 'push', location: makeLocation(request.route) }) }, [request])
  const [over, setOver] = useState(false)
  const dropProps = {
    onDragOver: (e) => { if (dragging) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true) } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) },
    onDrop: (e) => {
      e.preventDefault()
      setOver(false)
      setDragging(false)
      const route = e.dataTransfer.getData(ROUTE_TYPE) || e.dataTransfer.getData('text/plain')
      if (route && route.startsWith('/')) choose(route)
    },
  }

  return (
    <div className={'split-half' + (dragging ? ' split-half--target' : '') + (over ? ' split-half--hot' : '')} {...dropProps}>
      <SplitPaneBar title={title} onChoose={location ? () => dispatch({ type: 'reset' }) : null} />
      <div className="page-content">
        {location ? (
          <NavigationContext.Provider value={navContext}>
            <LocationContext.Provider value={locContext}>
              <RouteContext.Provider value={ROOT_ROUTE_CONTEXT}>
                <Suspense fallback={null}><Routes>{pageRoutes}</Routes></Suspense>
              </RouteContext.Provider>
            </LocationContext.Provider>
          </NavigationContext.Provider>
        ) : (
          <div className="split-empty">
            <b>{over ? t('splitView.release') : t('splitView.dropHere')}</b>
            <span>{t('splitView.dropHint')}</span>
          </div>
        )}
      </div>
    </div>
  )
}
