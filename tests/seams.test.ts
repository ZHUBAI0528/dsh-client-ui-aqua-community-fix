// @vitest-environment jsdom
/**
 * Seam stamper: the stylesheet keys off `data-dsh-*` hooks the plugin writes at
 * runtime, so a selector that stops matching fails SILENTLY — the rule simply
 * never applies and nobody sees an error. Two of ours already went stale that
 * way (see the second describe block).
 *
 * The DOM below mirrors the 0.3.0-rc.2 host shape: hashed class names, the
 * composer's dock band carrying `data-composer-dock`, and the right workbench
 * column exposed as `[data-rightbar-col]` rather than a `detailsCol` class.
 */
import { describe, expect, it } from 'vitest'
import { startSeamStamper } from '../src/client/seam-stamper.ts'

function hostDom(): void {
  document.body.innerHTML = [
    '<div id="frame">',
    '  <div class="a_sidebarCol">',
    '    <div class="b_root">',
    '      <button class="c_newSession">new</button>',
    '      <span class="d_brand">Aqua</span>',
    '    </div>',
    '  </div>',
    '  <div class="e_centerCol">',
    '    <header class="f_pageHead">head</header>',
    '    <div class="g_chat">',
    '      <div data-conversation-composer-overlay>trajectory</div>',
    '      <div class="h_inputbar"><div data-composer-card><button class="i_add">+</button></div></div>',
    '      <div data-composer-dock><div data-slot="conversation.composer.dock"><span class="j_root">stats</span></div></div>',
    '    </div>',
    '  </div>',
    '  <div data-rightbar-col><div class="k_card">workbench</div></div>',
    '</div>',
  ].join('\n')
}

/** Attribute presence on the first element matching `selector`. */
function stamped(selector: string, attribute: string): boolean {
  const el = document.querySelector(selector)
  return el !== null && el.hasAttribute(attribute)
}

describe('seam stamper', () => {
  it('stamps the hooks the stylesheet needs', () => {
    hostDom()
    startSeamStamper()

    expect(stamped('#frame', 'data-dsh-frame')).toBe(true)
    expect(stamped('[class*="centerCol"]', 'data-dsh-center')).toBe(true)
    expect(stamped('[class*="sidebarCol"] [class*="root"]', 'data-dsh-sidebar-root')).toBe(true)
    expect(stamped('button[class*="newSession"]', 'data-dsh-surface')).toBe(true)
    expect(stamped('[data-conversation-composer-overlay]', 'data-dsh-trajectory')).toBe(true)
    expect(stamped('.h_inputbar', 'data-dsh-inputbar')).toBe(true)
    expect(stamped('[data-composer-card] [class*="add"]', 'data-dsh-add')).toBe(true)
    expect(stamped('[class*="sidebarCol"] [class*="brand"]', 'data-dsh-wordmark')).toBe(true)

    // The cursor-glow panes.
    for (const selector of ['header', '[class*="sidebarCol"]', '.h_inputbar', '[data-conversation-composer-overlay]', 'button[class*="newSession"]', '[data-rightbar-col]']) {
      expect(stamped(selector, 'data-dsh-aqua-spot'), selector).toBe(true)
    }
  })

  it('stamps the two hooks that had gone stale', () => {
    // Both were rewritten to match what the host actually renders:
    //   - `data-dsh-details`: matched a `detailsCol` class stock DSH never had;
    //     the column is `[data-rightbar-col]`.
    //   - `data-dsh-stats`: matched a `root` class inside the dock slot, which
    //     0.2.3 replaced with a pill row; the band is `[data-composer-dock]`.
    hostDom()
    startSeamStamper()

    expect(stamped('[data-rightbar-col]', 'data-dsh-details')).toBe(true)
    expect(stamped('[data-composer-dock]', 'data-dsh-stats')).toBe(true)
  })
})
