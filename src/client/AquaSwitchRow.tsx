/**
 * The master switch for 设置 → 通用 (the host's own additive list slot, the same
 * one its language and appearance rows register into).
 *
 * The row borrows the host list's shape — full width, label left, control right —
 * so it reads as one of the neighbouring items instead of a panel widget: see
 * AquaGeneralRow.module.css. It reads the same panel store as the sidebar page and
 * writes through the same injected setter, so both surfaces share one state.
 */
import { IconCheckOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AquaPanelPageComponentProps } from './AquaPanelPage.tsx'
import css from './AquaGeneralRow.module.css'

/**
 * Render the master switch row.
 * @param props - composed slot props (locale seat, store selector, injected face).
 * @returns the settings row.
 */
export function AquaSwitchRow({ t, useStore, setEnabled }: AquaPanelPageComponentProps) {
  const enabled = useStore(state => state.enabled)
  return (
    <div className={css.row}>
      <span className={css.label}>{t('aqua.generalRow')}</span>
      <button
        type="button"
        className={enabled ? css.toggleOn : css.toggle}
        aria-pressed={enabled}
        onClick={() => { setEnabled(!enabled) }}
      >
        <span className={css.check}>{enabled && <IconCheckOutlineRegular />}</span>
        {enabled ? t('aqua.enable') : t('aqua.disable')}
      </button>
    </div>
  )
}
