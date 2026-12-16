/**
 * Guardrails for the two-column settings page (2026-12 redesign).
 *
 * The old layout was a horizontal TabBar plus Collapsible groups; the new one
 * is a sticky six-category nav plus uniform SettingRow blocks (title + hint on
 * the left, control column on the right). These checks are source-level on
 * purpose — they need no DOM, no host stylesheet and no rendering, and catch
 * the two regressions that matter: a half-migrated row missing its control,
 * and an upgrade from the old `panelTab` key landing nowhere.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const source = readFileSync(
  fileURLToPath(new URL('../src/client/AquaPanelContent.tsx', import.meta.url)),
  'utf8',
)
const lines = source.split(/\r?\n/)

describe('panel JSX structure (two-column settings page)', () => {
  it('keeps every <div> balanced', () => {
    const opens = (source.match(/<div(?=[\s>])/g) ?? []).length
    const selfClosing = (source.match(/<div\b[^>]*\/>/g) ?? []).length
    const closes = (source.match(/<\/div>/g) ?? []).length

    expect(opens - selfClosing).toBe(closes)
  })

  it('routes every setting through SettingRow instead of the old tabs/groups', () => {
    const rows = (source.match(/<SettingRow\b/g) ?? []).length
    const controls = (source.match(/\bcontrol=\{/g) ?? []).length
    // A row without a control would render an empty right column.
    expect(rows).toBeGreaterThan(40)
    expect(controls).toBe(rows)
    expect(source).not.toMatch(/\bTabBar\b/)
    expect(source).not.toMatch(/\bCollapsible\b/)
    expect(source).toMatch(/from '\.\/AquaPanelContent\.tsx'|from '\.\/AquaSettings\.module\.css'/)
  })

  it('scrolls to the same six categories the nav prints', () => {
    const order = source.match(/const SECTION_ORDER = \[([^\]]+)\]/)
    expect(order).not.toBeNull()
    const ids = order![1].split(',').map(part => part.trim().replace(/['"\s]/g, '')).filter(Boolean)
    expect(ids).toEqual(['appearance', 'glass', 'background', 'typography', 'regions', 'decor'])
    for (const id of ids) {
      expect(source).toContain(`data-section="${id}"`)
    }
  })

  it('migrates the old six-tab persistence into the new five-category key', () => {
    expect(source).toContain("'dsh.ui-aqua.panelSection'")
    expect(source).toContain("'dsh.ui-aqua.panelTab'")
    const map = source.match(/const LEGACY_TAB_MAP[^=]*=\s*\{([\s\S]*?)\}/)
    expect(map).not.toBeNull()
    for (const oldId of ['glass', 'background', 'fonts', 'colors', 'regions', 'decor']) {
      expect(map![1]).toMatch(new RegExp(`\\b${oldId}:\\s*'[a-z]+'`))
    }
  })

  it('keeps the palette channel toggles in their own stacked row', () => {
    const marker = "title={t('aqua.paletteChannels')}"
    const at = lines.findIndex(line => line.includes(marker))
    expect(at).toBeGreaterThan(-1)
    // The channel grid must sit below the palette picker's own SettingRow, not
    // nested inside its option list.
    const channelMapAt = lines.findIndex(line => line.includes('PALETTE_CHANNELS.map'))
    expect(channelMapAt).toBeGreaterThan(at)
  })
})
