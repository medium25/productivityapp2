import { create } from 'zustand'

// Split window (per user request): a button in the top-right corner splits the
// content area in two — the current page stays in the right half, the left half is an
// empty slot you drop a section into from the tray of section tiles below. Session-only, so
// a restart opens a single window.
export const useSplitViewStore = create((set) => ({
  open: false,
  toggle: () => set((s) => ({ open: !s.open, request: null, dragging: false })),
  close: () => set({ open: false, request: null, dragging: false }),
  // A section tile is being dragged (lights up the left half as the place to drop it).
  dragging: false,
  setDragging: (dragging) => set({ dragging }),
  // «Open this route in the left half»: a counter makes repeating the same route work too.
  request: null,
  openInLeft: (route) => set((s) => ({ request: { route, n: (s.request?.n || 0) + 1 } })),
}))
