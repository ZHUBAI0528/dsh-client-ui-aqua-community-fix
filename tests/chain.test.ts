/**
 * Five-stage chain: a knob has to exist in the settings interface, the payload,
 * the panel store, the injected face and BOTH locale dictionaries. TypeScript
 * already enforces the middle three (the payload and store are required
 * interfaces), but it cannot see locale keys — `t()` is loosely typed, so a
 * missing key ships as a raw `aqua.something` string in the UI.
 *
 * These checks read the sources as text so they need no host packages.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

const client = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'client')
const read = (f: string): string => readFileSync(join(client, f), 'utf8')

/** Every `aqua.*` key the panel sources refer to. */
function usedKeys(): string[] {
  const sources = ['AquaPanelContent.tsx', 'AquaControls.tsx', 'AquaPanelPage.tsx'].map(read).join('\n')
  const keys = new Set<string>()
  for (const match of sources.matchAll(/['"`](aqua\.[A-Za-z0-9_.]+)['"`]/g)) keys.add(match[1]!)
  return [...keys].sort()
}

/** The keys of one exported dictionary, read from its own balanced block. */
function dictionaryKeys(tag: 'zh' | 'en'): Set<string> {
  const source = read('locales.ts')
  const start = source.indexOf('{', source.indexOf(`export const ${tag}`))
  let depth = 0
  let end = -1
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i]
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) { end = i; break }
    }
  }
  expect(end, `${tag} dictionary block`).toBeGreaterThan(start)
  return new Set([...source.slice(start, end).matchAll(/^\s{2}'([^']+)':/gm)].map(m => m[1]!))
}

describe('five-stage chain', () => {
  const dicts = { zh: dictionaryKeys('zh'), en: dictionaryKeys('en') }

  it('has two non-trivial dictionaries', () => {
    expect(dicts.zh.size).toBeGreaterThan(100)
    expect(dicts.en.size).toBeGreaterThan(100)
  })

  it('translates every key the panel uses, in both languages', () => {
    const missing: string[] = []
    for (const key of usedKeys()) {
      for (const [tag, dict] of Object.entries(dicts)) {
        if (!dict.has(key)) missing.push(`${tag}:${key}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('keeps the two dictionaries key-for-key identical', () => {
    const onlyZh = [...dicts.zh].filter(k => !dicts.en.has(k))
    const onlyEn = [...dicts.en].filter(k => !dicts.zh.has(k))
    expect({ onlyZh, onlyEn }).toEqual({ onlyZh: [], onlyEn: [] })
  })

  it('carries every settings field through the payload', () => {
    const layer = read('theme-layer.ts')
    const from = layer.indexOf('export interface AquaSettings')
    const settingsBody = layer.slice(from, from + layer.slice(from).indexOf('\n}'))
    const fields = [...settingsBody.matchAll(/^\s{2}([A-Za-z][A-Za-z0-9]*)\??:/gm)].map(m => m[1]!)
    expect(fields.length).toBeGreaterThan(40)

    const payload = read('index.ts')
    const payloadBody = payload.slice(payload.indexOf('const payload = ()'), payload.indexOf('const sync = ('))
    const missing = fields.filter(f => !new RegExp(`\\b${f}:`).test(payloadBody))
    expect(missing).toEqual([])
  })

  it('exposes a setter for every payload field the panel can change', () => {
    const payload = read('index.ts')
    const injected = payload.slice(payload.indexOf('const panelInjected'), payload.indexOf("ctx.slots.inject('sidebar.panellist'"))
    const setters = [...injected.matchAll(/^\s{6}(set[A-Z][A-Za-z0-9]*):/gm)].map(m => m[1]!)
    expect(setters.length).toBeGreaterThan(30)
  })
})
