/**
 * Closed-state invariant: `aqua.css` is the whole visual layer, and every rule
 * in it is gated on an attribute the plugin owns and removes on unmount —
 * `data-dsh-aqua` (the master switch) or `data-dsh-float` (the floating-pane
 * layout, written on mount and dropped in the teardown next to the master
 * attribute). A top-level rule that is not gated leaks into the stock UI when
 * the theme is switched off, which is the one promise the plugin makes.
 *
 * Nested preludes (inside @media / @supports / @container / @keyframes /
 * @font-face) are exempt: they only ever apply through a gated ancestor rule.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

const cssPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'client', 'aqua.css')
const css = readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** Top-level style-rule preludes (selectors), excluding at-rule blocks. */
function topLevelPreludes(source: string): string[] {
  const out: string[] = []
  let depth = 0
  let buffer = ''
  let atRuleDepth = -1
  for (const ch of source) {
    if (ch === '{') {
      const prelude = buffer.trim()
      if (prelude.startsWith('@')) {
        if (atRuleDepth === -1) atRuleDepth = depth
      } else if (depth === 0 || atRuleDepth === -1) {
        if (prelude !== '') out.push(prelude)
      }
      buffer = ''
      depth += 1
      continue
    }
    if (ch === '}') {
      depth -= 1
      if (atRuleDepth !== -1 && depth <= atRuleDepth) atRuleDepth = -1
      buffer = ''
      continue
    }
    if (ch === ';' && depth === 0) { buffer = ''; continue }
    buffer += ch
  }
  return out
}

describe('closed-state invariant', () => {
  const preludes = topLevelPreludes(css)

  it('has style rules to check', () => {
    expect(preludes.length).toBeGreaterThan(150)
  })

  it('gates every top-level rule on a plugin-owned attribute', () => {
    const gates = ['[data-dsh-aqua', '[data-dsh-float']
    const leaking = preludes.filter(selector => !gates.some(gate => selector.includes(gate)))
    expect(leaking).toEqual([])
  })
})
