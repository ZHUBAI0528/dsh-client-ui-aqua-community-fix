/**
 * Panel layout is built out of a few CSS-module classes, and one of them is a
 * HORIZONTAL flex row: `css.fieldRow`. Anything that lands inside it — a group
 * title, a stack of setting rows — stops being a block and gets squeezed onto
 * one line next to the control.
 *
 * That is exactly what happened to the 字体颜色 tab: the `</div>` that should
 * have closed the palette picker's row was written a dozen lines too late, so
 * 「方案作用范围」 and its six channel toggles were nested inside the picker's
 * row and rendered crammed together. The JSX still compiled and the bundle
 * still loaded, so nothing complained — only the screenshot did.
 *
 * These checks are source-level on purpose: they need no DOM, no host stylesheet
 * and no rendering, and they fail loudly the moment the nesting slips again.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const source = readFileSync(
  fileURLToPath(new URL('../src/client/AquaPanelContent.tsx', import.meta.url)),
  'utf8',
)
const lines = source.split(/\r?\n/)

/** Classes that must never appear inside a `fieldRow` (they are block-level). */
const BLOCK_INSIDE_ROW = ['css.miniTitle', 'css.hintAfter']

interface RowBlock {
  /** 1-based line of the opening `<div className={css.fieldRow}>`. */
  start: number
  /** 1-based line of its matching `</div>`. */
  end: number
}

/**
 * Scan every `fieldRow` opening tag and balance `<div ...>` against `</div>`
 * until depth returns to zero. Self-closing `<div />` tags are ignored.
 */
function fieldRowBlocks(): RowBlock[] {
  const blocks: RowBlock[] = []
  for (let i = 0; i < lines.length; i += 1) {
    if (!/^\s*<div className=\{css\.fieldRow\}>/.test(lines[i])) continue
    let depth = 0
    let end = -1
    for (let j = i; j < lines.length; j += 1) {
      const line = lines[j]
      const opens = (line.match(/<div(?=[\s>])/g) ?? []).length
      const selfClosing = (line.match(/<div\b[^>]*\/>/g) ?? []).length
      const closes = (line.match(/<\/div>/g) ?? []).length
      depth += opens - selfClosing - closes
      if (depth === 0) {
        end = j
        break
      }
    }
    expect(end, `fieldRow opened on line ${i + 1} is never closed`).toBeGreaterThan(i)
    blocks.push({ start: i + 1, end: end + 1 })
  }
  return blocks
}

describe('panel JSX structure', () => {
  it('keeps every <div> balanced', () => {
    const opens = (source.match(/<div(?=[\s>])/g) ?? []).length
    const selfClosing = (source.match(/<div\b[^>]*\/>/g) ?? []).length
    const closes = (source.match(/<\/div>/g) ?? []).length

    expect(opens - selfClosing).toBe(closes)
  })

  it('finds the horizontal flex rows it is meant to guard', () => {
    // A no-op scan would make every assertion below vacuous.
    expect(fieldRowBlocks().length).toBeGreaterThan(10)
  })

  it('never nests a group title or a block hint inside a flex row', () => {
    const offenders: string[] = []
    for (const { start, end } of fieldRowBlocks()) {
      for (let j = start; j < end - 1; j += 1) {
        const line = lines[j]
        for (const cls of BLOCK_INSIDE_ROW) {
          if (line.includes(cls)) offenders.push(`line ${j + 1}: ${line.trim()} (row opened at ${start})`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('keeps the palette channel toggles out of the palette picker row', () => {
    // The exact regression from the screenshot: the toggles must be siblings of
    // the picker row, not descendants of it.
    const channelBlock = fieldRowBlocks().find(({ start, end }) =>
      lines.slice(start - 1, end - 1).some(line => line.includes('PALETTE_CHANNELS.map')),
    )
    expect(channelBlock, 'PALETTE_CHANNELS.map is nested inside a fieldRow').toBeUndefined()

    const channelLine = lines.findIndex(line => line.includes('PALETTE_CHANNELS.map')) + 1
    expect(channelLine).toBeGreaterThan(0)
    const enclosing = fieldRowBlocks().filter(({ start, end }) => channelLine > start && channelLine < end)
    expect(enclosing).toEqual([])
  })
})
