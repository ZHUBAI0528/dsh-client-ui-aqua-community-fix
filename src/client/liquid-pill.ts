/**
 * Glass capsule selection (LeiBox GlassTabs style).
 *
 * At rest a selected item is a clear glass capsule — translucent, so the
 * surface behind stays visible, with a bright rim, inner highlight and a
 * light flowing around its border. On switching, the capsule itself slides
 * straight from the old item to the new one at a constant size (no swelling
 * or zooming) while its backdrop bends the labels it passes through via an
 * SVG displacement map. The persistent edge flow lives in CSS on the capsule.
 *
 * Shared by the settings category nav (React, on click) and the host left
 * sidebar (MutationObserver on aria-selected / aria-current + pointerdown
 * capture), because the plugin only decorates host-owned rows.
 */

/** Viewport geometry of a pill's start/end box. */
export interface LiquidRect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Live anchor for one end of the travel: the element to track each frame plus
 * the rect measured at click time. Tracking the element matters because
 * switching also scrolls the pane to the top — without it the fixed ghost
 * would settle at the pre-scroll position while the real row has moved.
 */
export interface LiquidAnchor {
  el: Element | null
  rect: LiquidRect
}

function liveRect(anchor: LiquidAnchor, fallback: LiquidRect): LiquidRect {
  const el = anchor.el
  if (el !== null && el.isConnected) {
    const r = paddingBoxRect(el)
    if (r.width > 0 && r.height > 0) {
      return r
    }
  }
  return fallback
}

/**
 * Box the capsule travels in: the element's padding box, not its border box.
 *
 * Host sidebar rows carry `border-inline: var(--dsh-sidebar-paint-inset) solid
 * transparent` (2.4px per side) and the static pill's edge-flow ring is an
 * absolutely positioned `::after` with `inset: 0` — so the ring lives in the
 * padding box while `getBoundingClientRect()` returns the border box. Measuring
 * the padding box keeps the travelling capsule on the same box as the static
 * ring (and as the clipped capsule fill), so the handoff does not jump.
 */
function paddingBoxRect(el: Element): LiquidRect {
  const r = el.getBoundingClientRect()
  const cs = getComputedStyle(el)
  const bl = parseFloat(cs.borderLeftWidth) || 0
  const br = parseFloat(cs.borderRightWidth) || 0
  const bt = parseFloat(cs.borderTopWidth) || 0
  const bb = parseFloat(cs.borderBottomWidth) || 0
  return { left: r.left + bl, top: r.top + bt, width: r.width - bl - br, height: r.height - bt - bb }
}

interface Spring {
  x: number
  v: number
}

/** LeiBox SPRINGS.slide (capsule travel) and SPRINGS.press (warp amount). */
const SLIDE = { omega: 14, zeta: 0.75 }
const PRESS = { omega: 16, zeta: 0.6 }

const TARGET_ATTR = 'data-dsh-aqua-liquid-target'
const FILTER_ID = 'dsh-aqua-lens-warp'

/** Current flow's cleanup; a new switch interrupts and releases the old one. */
let activeCleanup: (() => void) | null = null
let lensFilterReady: boolean | null = null

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/** Semi-implicit damped spring step; substeps keep large frames stable. */
function stepSpring(s: Spring, target: number, spring: { omega: number, zeta: number }, dt: number): void {
  const steps = Math.max(1, Math.ceil(dt / 0.004))
  const h = dt / steps
  const k = spring.omega * spring.omega
  const c = 2 * spring.zeta * spring.omega
  for (let i = 0; i < steps; i += 1) {
    const a = -k * (s.x - target) - c * s.v
    s.v += a * h
    s.x += s.v * h
  }
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

/**
 * Build (once) an SVG displacement map that bends the backdrop inward near
 * the lens rim and leaves the centre clear — a lightweight stand-in for
 * LeiBox's WebGL2 lens refraction. The filter is referenced by URL from
 * `backdrop-filter`, which Chromium applies to the backdrop behind the lens.
 * @returns whether the SVG filter is available.
 */
function ensureLensFilter(): boolean {
  if (lensFilterReady !== null) return lensFilterReady
  try {
    if (document.getElementById(FILTER_ID) !== null) {
      lensFilterReady = true
      return true
    }
    const size = 96
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (ctx === null) {
      lensFilterReady = false
      return false
    }
    const image = ctx.createImageData(size, size)
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const u = ((x + 0.5) / size) * 2 - 1
        const v = ((y + 0.5) / size) * 2 - 1
        const r = Math.min(1, Math.hypot(u, v))
        // Zero displacement in the centre, increasingly inward toward the rim.
        const bend = 0.42 * (r ** 1.7)
        const i = (y * size + x) * 4
        image.data[i] = Math.round(clamp(0.5 - u * bend * 0.5, 0, 1) * 255)
        image.data[i + 1] = Math.round(clamp(0.5 - v * bend * 0.5, 0, 1) * 255)
        image.data[i + 2] = 128
        image.data[i + 3] = 255
      }
    }
    ctx.putImageData(image, 0, 0)
    const href = canvas.toDataURL('image/png')
    const ns = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(ns, 'svg')
    svg.setAttribute('width', '0')
    svg.setAttribute('height', '0')
    svg.setAttribute('aria-hidden', 'true')
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none'
    const defs = document.createElementNS(ns, 'defs')
    const filter = document.createElementNS(ns, 'filter')
    filter.setAttribute('id', FILTER_ID)
    filter.setAttribute('x', '-5%')
    filter.setAttribute('y', '-8%')
    filter.setAttribute('width', '110%')
    filter.setAttribute('height', '116%')
    filter.setAttribute('color-interpolation-filters', 'sRGB')
    const feImage = document.createElementNS(ns, 'feImage')
    feImage.setAttribute('href', href)
    feImage.setAttribute('x', '0')
    feImage.setAttribute('y', '0')
    feImage.setAttribute('width', '100%')
    feImage.setAttribute('height', '100%')
    feImage.setAttribute('preserveAspectRatio', 'none')
    feImage.setAttribute('result', 'map')
    const feDisplace = document.createElementNS(ns, 'feDisplacementMap')
    feDisplace.setAttribute('in', 'SourceGraphic')
    feDisplace.setAttribute('in2', 'map')
    feDisplace.setAttribute('scale', '22')
    feDisplace.setAttribute('xChannelSelector', 'R')
    feDisplace.setAttribute('yChannelSelector', 'G')
    filter.append(feImage, feDisplace)
    defs.append(filter)
    svg.append(defs)
    document.body.appendChild(svg)
    lensFilterReady = true
    return true
  } catch {
    lensFilterReady = false
    return false
  }
}

/**
 * Slide the glass capsule from one anchor to another and settle on the target.
 * Both anchors are re-measured every frame when their element is connected, so
 * a smooth scroll during the switch cannot leave the capsule behind.
 * @param from - starting pill (source element or measured rect).
 * @param to - destination pill (tracked element or measured rect).
 * @param target - element whose static active pill stays hidden until the capsule settles.
 */
export function playLiquidIndicator(from: LiquidAnchor, to: LiquidAnchor, target?: Element | null): void {
  if (prefersReducedMotion() || document.documentElement.getAttribute('data-dsh-aqua-liquid-motion') === 'off') {
    target?.removeAttribute(TARGET_ATTR)
    return
  }
  const fromRect = liveRect(from, from.rect)
  let toRect = liveRect(to, to.rect)
  if (fromRect.width <= 0 || fromRect.height <= 0 || toRect.width <= 0 || toRect.height <= 0) return
  activeCleanup?.()

  const ghost = document.createElement('div')
  ghost.className = 'dsh-aqua-liquid-ghost'
  ghost.setAttribute('aria-hidden', 'true')
  const rest = document.createElement('span')
  rest.className = 'dsh-aqua-liquid-rest'
  const clear = document.createElement('span')
  clear.className = 'dsh-aqua-liquid-clear'
  if (ensureLensFilter()) clear.setAttribute('data-warp', '1')
  ghost.append(rest, clear)

  const fromCx = fromRect.left + fromRect.width / 2
  const fromCy = fromRect.top + fromRect.height / 2
  let toCx = toRect.left + toRect.width / 2
  let toCy = toRect.top + toRect.height / 2

  Object.assign(ghost.style, {
    left: `${fromRect.left}px`,
    top: `${fromRect.top}px`,
    width: `${fromRect.width}px`,
    height: `${fromRect.height}px`,
    borderRadius: '999px',
  })
  document.body.appendChild(ghost)
  target?.setAttribute(TARGET_ATTR, '')

  const cx: Spring = { x: fromCx, v: 0 }
  const cy: Spring = { x: fromCy, v: 0 }
  const w: Spring = { x: fromRect.width, v: 0 }
  const h: Spring = { x: fromRect.height, v: 0 }
  const open: Spring = { x: 0, v: 0 }

  /** Re-read the destination each frame so scrolling content keeps the capsule glued to it. */
  const syncTarget = (): void => {
    toRect = liveRect(to, toRect)
    toCx = toRect.left + toRect.width / 2
    toCy = toRect.top + toRect.height / 2
  }

  let raf = 0
  let finished = false
  let settled = false
  let arrived = false
  let startedAt = 0
  let last = 0
  let endTimer = 0
  let hardStop = 0

  /** Paint one frame: constant-size capsule slides; the refraction layer fades in. */
  const paint = (): void => {
    const p = clamp(open.x, 0, 1)
    const W = w.x
    const Hh = h.x
    ghost.style.left = `${cx.x - W / 2}px`
    ghost.style.top = `${cy.x - Hh / 2}px`
    ghost.style.width = `${W}px`
    ghost.style.height = `${Hh}px`
    // The glass body stays fully drawn the whole way: only the rim glow and the
    // backdrop refraction layer ramp in while the capsule is moving.
    rest.style.opacity = '1'
    clear.style.opacity = String(clamp(p * 1.4 - 0.12, 0, 0.85))
  }

  const cleanup = (): void => {
    if (finished) return
    finished = true
    window.cancelAnimationFrame(raf)
    window.clearTimeout(endTimer)
    window.clearTimeout(hardStop)
    ghost.remove()
    target?.removeAttribute(TARGET_ATTR)
    if (activeCleanup === cleanup) activeCleanup = null
  }
  activeCleanup = cleanup

  /** Capsule has settled: snap to the target's current box and hand back to the static pill. */
  const finishTravel = (): void => {
    if (settled || finished) return
    settled = true
    window.cancelAnimationFrame(raf)
    toRect = liveRect(to, toRect)
    Object.assign(ghost.style, {
      left: `${toRect.left}px`,
      top: `${toRect.top}px`,
      width: `${toRect.width}px`,
      height: `${toRect.height}px`,
      borderRadius: '999px',
    })
    rest.style.opacity = '1'
    clear.style.opacity = '0'
    endTimer = window.setTimeout(cleanup, 80)
  }

  const tick = (now: number): void => {
    if (finished || settled) return
    if (startedAt === 0) {
      startedAt = now
      last = now
    }
    const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000))
    last = now

    syncTarget()
    const dist = Math.hypot(cx.x - toCx, cy.x - toCy)
    const threshold = Math.max(1.6, Math.min(toRect.width, toRect.height) * 0.06)
    if (!arrived && dist <= threshold) arrived = true
    const traveling = !arrived

    stepSpring(cx, toCx, SLIDE, dt)
    stepSpring(cy, toCy, SLIDE, dt)
    stepSpring(w, toRect.width, SLIDE, dt)
    stepSpring(h, toRect.height, SLIDE, dt)
    stepSpring(open, traveling ? 1 : 0, PRESS, dt)
    paint()

    const posCalm = Math.abs(cx.x - toCx) < 0.12 && Math.abs(cy.x - toCy) < 0.12
      && Math.abs(w.x - toRect.width) < 0.12 && Math.abs(h.x - toRect.height) < 0.12
    const velCalm = Math.abs(cx.v) + Math.abs(cy.v) + Math.abs(w.v) + Math.abs(h.v) < 0.6
    const pTarget = traveling ? 1 : 0
    const pCalm = Math.abs(open.x - pTarget) < 0.025 && Math.abs(open.v) < 0.35
    if ((arrived && posCalm && velCalm && pCalm) || now - startedAt > 1400) {
      finishTravel()
      return
    }
    raf = window.requestAnimationFrame(tick)
  }

  raf = window.requestAnimationFrame(tick)
  hardStop = window.setTimeout(() => {
    if (!finished) finishTravel()
  }, 1800)
  // If the tab is hidden (rAF frozen), never leave the target suppressed forever.
  window.setTimeout(() => { cleanup() }, 4200)
}

/** Selectors that paint the active sidebar pill (conversations + panel entries). */
const SIDEBAR_ACTIVE_SELECTOR = [
  "[class*='sidebarCol'] [aria-current='page']",
  "[class*='sidebarCol'] [role='treeitem'][aria-selected='true']",
  "[role='treeitem'][aria-selected='true']",
].join(', ')

/**
 * Watch the host sidebar's selection attributes and slide the lens between
 * rows. Host-owned DOM, so this is the only hook available.
 * @returns disposer that disconnects the observer.
 */
export function startSidebarLiquidIndicator(): () => void {
  const readRect = (el: Element): LiquidRect => {
    return paddingBoxRect(el)
  }
  const visible = (el: Element): boolean => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
  }
  const current = (): Element[] => Array.from(document.querySelectorAll(SIDEBAR_ACTIVE_SELECTOR)).filter(visible)

  const activeSet = new Set<Element>()
  let lastRect: LiquidRect | null = null
  let frame = 0

  for (const el of current()) {
    activeSet.add(el)
    lastRect = readRect(el)
  }

  const check = (): void => {
    frame = 0
    if (!document.documentElement.hasAttribute('data-dsh-aqua')) return
    const now = current()
    const nowSet = new Set(now)
    const fresh = now.filter(el => !activeSet.has(el))
    const removed = Array.from(activeSet).filter(el => !nowSet.has(el))
    for (const el of removed) activeSet.delete(el)
    for (const el of now) activeSet.add(el)
    if (fresh.length === 0) return

    const target = fresh[fresh.length - 1]
    if (target === undefined) return
    const removedEl = removed.find(el => el.isConnected)
    const fromRect = removedEl !== undefined ? readRect(removedEl) : lastRect
    const toRect = readRect(target)
    if (fromRect !== null) {
      playLiquidIndicator(
        { el: removedEl ?? null, rect: fromRect },
        { el: target, rect: toRect },
        target,
      )
    }
    lastRect = toRect
  }

  const schedule = (): void => {
    if (frame !== 0) return
    frame = window.requestAnimationFrame(check)
  }

  // Capture the outgoing rect on pointerdown, before the host flips attributes.
  const onPointerDown = (event: Event): void => {
    const target = event.target
    if (!(target instanceof Element)) return
    if (target.closest("[class*='sidebarCol']") === null && target.closest("[role='treeitem']") === null) return
    const rows = current()
    const active = rows[rows.length - 1]
    if (active !== undefined) lastRect = readRect(active)
  }
  document.addEventListener('pointerdown', onPointerDown, true)

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes' && (record.attributeName === 'aria-selected' || record.attributeName === 'aria-current')) {
        schedule()
        return
      }
    }
  })
  observer.observe(document.documentElement, {
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-selected', 'aria-current'],
  })

  return () => {
    observer.disconnect()
    document.removeEventListener('pointerdown', onPointerDown, true)
    if (frame !== 0) window.cancelAnimationFrame(frame)
    activeCleanup?.()
  }
}
