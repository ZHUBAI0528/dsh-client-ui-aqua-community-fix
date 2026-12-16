/**
 * The one-line master switch for 设置 → 通用 → 外观.
 *
 * The plugin's own page lives in the left sidebar, which means the switch used to
 * be reachable only by first finding that icon. The host exposes a legacy
 * additive list slot (`settings.general.item` — the same one its own language and
 * appearance rows use) so the toggle can sit next to them.
 *
 * It reads the same panel store as the page and writes through the same injected
 * setter, so both surfaces are one state.
 */
import { IconCheckOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AquaPanelPageComponentProps } from './AquaPanelPage.tsx'
import css from './AquaAppearanceRow.module.css'

/**
 * Render the master switch row.
 * @param props - composed slot props (locale seat, store selector, injected face).
 * @returns the settings row.
 */
export function AquaSwitchRow({ t, useStore, setEnabled }: AquaPanelPageComponentProps) {
  const enabled = useStore(state => state.enabled)
  return (
    <div className={css.row}>
      <span className={css.rowLabel}>{t('aqua.generalRow')}</span>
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
