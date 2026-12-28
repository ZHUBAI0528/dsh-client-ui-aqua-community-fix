/**
 * Package contract: the published surface must stay consistent with the built
 * artifact. These are the checks that would have caught "the profile still runs
 * last release's bundle" and "the engines range no longer admits the host".
 */
import { createHash } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p: string): string => readFileSync(join(root, p), 'utf8')
const manifest = JSON.parse(read('package.json')) as {
  name: string
  version: string
  engines: Record<string, string>
  peerDependencies: Record<string, string>
  files: string[]
}

describe('package contract', () => {
  it('declares a DSH range that admits the hosts we have verified', () => {
    // 0.2.x, 0.3.x and 0.4.x are verified (0.4.0-rc.1 desktop loads OK). The
    // upper bound was lifted on 2026-12-28 so later hosts are not blocked.
    expect(manifest.engines.dsh).toBe('>=0.2.1-0')
  })

  it('keeps the host peer ranges aligned with the engines range', () => {
    for (const [name, range] of Object.entries(manifest.peerDependencies)) {
      if (!name.startsWith('@deepseek-ai/')) continue
      if (name === '@deepseek-ai/cordis') continue
      expect(range.startsWith('>='), `${name} -> ${range}`).toBe(true)
      expect(range.includes('<'), `${name} -> ${range}`).toBe(false)
    }
  })

  it('ships every file the loader asks for', () => {
    for (const entry of manifest.files) {
      if (entry.includes('*')) continue
      expect(existsSync(join(root, entry)), entry).toBe(true)
    }
  })

  it('registers the client entry through the bundle patch', () => {
    const patch = read('cordis.patch.yml')
    expect(patch).toContain('insert:')
    expect(patch).toContain('id: ui-aqua')
    expect(patch).toContain(manifest.name)
  })

  it('keeps SHA256SUMS.txt in step with the built artifact', () => {
    const digest = createHash('sha256').update(readFileSync(join(root, 'lib/client.js'))).digest('hex')
    const recorded = read('SHA256SUMS.txt').trim().split(/\s+/)[0]
    expect(recorded).toBe(digest)
  })
})
