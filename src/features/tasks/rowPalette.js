// Per-row colours for the day-style task lists («Мой день», «Задачи»): cycles by
// row number, one fill + border + text triple per task so every row reads
// distinctly. `hue` is the bright colour the dark theme (styles/neon.css)
// draws the same row with.
export const ROW_PALETTE = [
  { bg: '#e6ebfd', border: '#4c5fd6', text: '#3547b8', hue: '#3d8bff' },
  { bg: '#e9f7ee', border: '#178a3f', text: '#12692f', hue: '#2bff88' },
  { bg: '#fdeee0', border: '#c96a12', text: '#a0560e', hue: '#ffb84a' },
  { bg: '#fde8ea', border: '#c92a2a', text: '#a12121', hue: '#ff4d5e' },
  { bg: '#f1e8fd', border: '#7c4dff', text: '#5e35c9', hue: '#9d7bff' },
  { bg: '#fde8f3', border: '#d4537e', text: '#ab3f63', hue: '#ff5fa8' },
  { bg: '#e3f6f6', border: '#0f6e7a', text: '#0b535c', hue: '#2be0d8' },
  { bg: '#fdf6e0', border: '#c9a812', text: '#9e850e', hue: '#ffe14a' },
]

// Row colouring: 'multi' = every row its own colour by number (as it always was); 'duo' = one colour
// for repeating tasks / habits and another for one-step tasks (palette indexes, chosen by the user).
export const ROW_COLOR_DEFAULTS = { mode: 'multi', repeating: 1, oneStep: 0 }

export function pickRowColor(rowColors, { recurring, number }) {
  const rc = { ...ROW_COLOR_DEFAULTS, ...(rowColors || {}) }
  if (rc.mode === 'duo') return ROW_PALETTE[(recurring ? rc.repeating : rc.oneStep) % ROW_PALETTE.length]
  return ROW_PALETTE[(number - 1) % ROW_PALETTE.length]
}
