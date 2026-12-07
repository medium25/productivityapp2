import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSettingsStore } from '../../store/useSettingsStore'
import { IconPalette } from '../../icons/Icons'
import { ROW_PALETTE, ROW_COLOR_DEFAULTS } from './rowPalette'

// Palette button in the header of «Мой день»: opens the choice of how task rows are coloured —
// «Разноцветный» (each row its own colour) or «Двуцветный» (one colour for repeating tasks / habits,
// another for one-step tasks).
function Swatches({ value, onPick, label }) {
  return (
    <div className="rowcolors__group">
      <span className="rowcolors__label">{label}</span>
      <div className="rowcolors__swatches" role="radiogroup" aria-label={label}>
        {ROW_PALETTE.map((c, i) => (
          <button
            key={c.hue}
            type="button"
            role="radio"
            aria-checked={value === i}
            className={'rowcolors__swatch' + (value === i ? ' rowcolors__swatch--on' : '')}
            style={{ '--sw': c.hue }}
            onClick={() => onPick(i)}
          />
        ))}
      </div>
    </div>
  )
}

export default function RowColorsButton() {
  const { t } = useTranslation()
  const stored = useSettingsStore((s) => s.rowColors)
  const setRowColors = useSettingsStore((s) => s.setRowColors)
  const rc = { ...ROW_COLOR_DEFAULTS, ...(stored || {}) }
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  return (
    <span ref={ref}>
      <button
        type="button"
        className={'tasks-select-btn rowcolors__btn' + (open ? ' tasks-select-btn--on' : '')}
        onClick={() => setOpen((v) => !v)}
        title={t('tasksActivity.rowColors')}
        aria-label={t('tasksActivity.rowColors')}
        aria-expanded={open}
      >
        <IconPalette size={18} />
      </button>
      {open && (
        <div className="rowcolors__pop" role="dialog" aria-label={t('tasksActivity.rowColors')}>
          <div className="rowcolors__modes" role="radiogroup">
            <button type="button" role="radio" aria-checked={rc.mode === 'multi'} className={rc.mode === 'multi' ? 'on' : ''} onClick={() => setRowColors({ mode: 'multi' })}>
              {t('tasksActivity.rowColorsMulti')}
            </button>
            <button type="button" role="radio" aria-checked={rc.mode === 'duo'} className={rc.mode === 'duo' ? 'on' : ''} onClick={() => setRowColors({ mode: 'duo' })}>
              {t('tasksActivity.rowColorsDuo')}
            </button>
          </div>
          {rc.mode === 'duo' && (
            <>
              <Swatches value={rc.repeating} onPick={(i) => setRowColors({ repeating: i })} label={t('tasksActivity.rowColorsRepeating')} />
              <Swatches value={rc.oneStep} onPick={(i) => setRowColors({ oneStep: i })} label={t('tasksActivity.rowColorsOneStep')} />
            </>
          )}
        </div>
      )}
    </span>
  )
}
