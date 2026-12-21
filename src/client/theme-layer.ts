/**
 * Aqua theme layer: one toggleable visual skin over the whole Web surface.
 * Everything this layer owns is an effect — token overrides ride the theme
 * service's override stack, the CSS hooks ride a `data-dsh-aqua` attribute on
 * <html> (the stylesheet only applies under it), the ambient scene and page
 * fades are mounted/removed with the layer — so switching the flag off (or
 * unloading the plugin) restores the stock UI exactly: no residue, no reload.
 *
 * The enable flag persists in localStorage: a client-only visual preference
 * (like the selected-session key), written and read by this plugin alone.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ThemeTokenOverrides } from '@deepseek-ai/dsh-client-ui-theme/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { applyCritterConfig, ensureAmbientScene, removeAmbientScene, ensurePageFades, removePageFades } from './critters.ts'
import { decorInkValue } from './decor-ink.ts'
import { startEdgeMetrics, type EdgeMetricsHandle } from './edge-metrics.ts'
import { attachFluidShader, SITE_FLUID_PARAMS, type FluidParams, type FluidShaderHandle } from './fluid-shader.ts'
import { fluidToneColors, HUE_BASE } from './fluid-tones.ts'
import {
  deleteImageBlob,
  deleteVideoBlob,
  deleteVideoCover,
  deleteVideoHandle,
  loadImageBlob,
  loadVideoBlob,
  loadVideoHandle,
  saveImageBlob,
  saveVideoBlob,
  saveVideoCover,
} from './wallpaper-store.ts'
import { builtinWallpaperUrl, BUILTIN_WALLPAPERS } from './builtin-wallpapers.ts'
import { extractVideoCover } from './video-cover.ts'

/** How many user videos the backdrop list holds. */
const MAX_CUSTOM_VIDEOS = 3
/** Cover bitmap size for a video tile (16:9 so the crop reads as the video). */
const COVER_WIDTH = 480
const COVER_HEIGHT = 270
import { attachFluidInteractions } from './fluid-interactions.ts'
import { startSeamStamper } from './seam-stamper.ts'
import { mountWhale, type WhaleHandle } from './whale.ts'
import { mountMesh, type MeshHandle } from './mesh.ts'
import { startSpotlight, SPOTLIGHT_ATTRIBUTE } from './spotlight.ts'
import { chatColorValue, FONT_SIZE_SPECS, findPalette, hintColorValue, paletteTokens, schemeHint, type FontRole } from './typography.ts'

/** html attribute selecting the Aqua layer: CSS hooks and ambient effects. */
export const AQUA_ATTRIBUTE = 'data-dsh-aqua'

/**
 * The layer instance that currently owns the DOM gate attributes.
 *
 * A cold boot can compose this plugin more than once (the host re-composes its
 * fiber while the splash is still up). Each instance mounts, and the *older*
 * instance's cleanup may run after the newer one already mounted — and that
 * cleanup used to strip `data-dsh-aqua` / `data-dsh-float` wholesale. The
 * whole stylesheet is gated on those attributes, so the surviving layer kept
 * its settings (the panel still worked) while every rule it owns went inert:
 * the page roots painted their stock opaque fill (an all-white conversation
 * area) and the 会话区不透明度 knob did nothing. Only the owner may release
 * the DOM.
 */
let domOwner: AquaLayer | undefined

/** How many times a failed fluid-canvas attach is retried before giving up. */
const FLUID_RETRY_LIMIT = 8

/** localStorage key carrying the layer enable flag. */
export const AQUA_ENABLED_KEY = 'dsh.ui-aqua.enabled'

/** Default state when nothing is stored yet: on. */
export const DEFAULT_ENABLED = true

/** The layer's identity in the theme override stack (inspection-visible). */
const OVERRIDE_SOURCE = '@zhubai0528/dsh-client-ui-aqua-community-fix'

/** Layout regions whose weights are configurable independently. */
/* The stats dock lives INSIDE the composer bar, so a separate stats region only
   duplicated the composer controls; the right details panel is host-owned and is
   left completely untouched (its width is draggable there). */
const REGIONS = ['sidebar', 'header', 'chat', 'composer'] as const
/** One configurable layout region. */
type RegionKey = typeof REGIONS[number]

/**
 * DOM roots the explanatory-text pass walks, in the same order the CSS uses.
 * Shared by the full scan and the incremental one so both agree on what
 * "belongs to which region".
 */
const HINT_REGIONS: ReadonlyArray<readonly [string, string]> = [
  ['sidebar', '[class*="sidebarCol"]'],
  ['header', '[data-dsh-center] header, [class*="centerCol"] header'],
  ['chat', '[data-conversation-scroll]'],
  ['composer', '[data-composer-card], [data-dsh-inputbar]'],
  // LAST, and deliberately the whole column: it catches every route the four
  // regions above do not own — the 插件 / 定时任务 / 设置 pages above all. Their
  // small copy used to fall through to the global class-name rule, which the
  // host's own hashed rules outrank, so 说明文字字体 / 粗细 never reached them.
  ['page', '[data-dsh-center], [class*="centerCol"]'],
]

/**
 * A region's explanatory knob at 0 is the explicit "follow the global knob on
 * the 字体字号 page" state — the panel offers it as the first entry of its
 * select, right next to a real value.
 *
 * The region knobs used to win outright (`!important` + a literal 400 / 92),
 * which is exactly why 说明文字粗细 and 说明文字浓度 looked dead everywhere:
 * both landed on the region variables, and those were never the global ones.
 * The follow state then had to be DERIVED from the value ("it happens to equal
 * the shipped pair"), so dragging a region back to 400 / 92 silently turned a
 * custom region into a following one — the value the user had just set went on
 * moving with the global knob. It is written down explicitly now, and every
 * stored value that equalled the shipped pair was migrated to 0 on upgrade.
 */
const REGION_HINT_FOLLOW = 0

/**
 * Resolve one region's explanatory knob against the global one.
 *
 * @param own - the region's stored value (0 = follow the global knob).
 * @param global - the global knob on the 字体字号 page.
 * @returns the value to publish for that region.
 */
function resolveRegionHint(own: number, global: number): number {
  return own === REGION_HINT_FOLLOW ? global : own
}

/** Override-stack source for the explanatory-text colour (layered above the palette). */
const HINT_COLOR_SOURCE = '@zhubai0528/dsh-client-ui-aqua-community-fix/hint'

/** Override-stack source for the selected text-colour palette (its own layer). */
const PALETTE_SOURCE = '@zhubai0528/dsh-client-ui-aqua-community-fix/typography'

/**
 * Latin rides Space Grotesk (300–700 variable). CJK rides the bundled
 * `Aqua Sans SC` subset (100–900 variable) because every system CJK face on
 * Windows ships Regular and Bold only — a 500 or 600 request would be snapped
 * to 400/700, which is what made the six weight stops look like a bold switch.
 */
const FONT_STACK = "'Space Grotesk Variable', 'Aqua Sans SC', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', "
  + "'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Helvetica, Arial, sans-serif"

/** Scheme-invariant override value (applied to both palettes). */
const both = (value: string): { light: string; dark: string } => ({ light: value, dark: value })

/**
 * Alias-token override layer: the deep-sea palette. Every value is a
 * `{ light, dark }` pair so the layer stays legible when the user switches
 * the Appearance preference — dark is deep-sea navy, light is cool white-blue.
 */
export const AQUA_TOKEN_OVERRIDES: ThemeTokenOverrides = {
  // Typography: the USER's family when one is picked anywhere (设置 → 外观 →
  // 字体, or this panel's pickers), otherwise the Aqua Latin face.
  //
  // This must stay a var() reference, never a literal stack. The host applies
  // every token of this layer as an INLINE custom property on <body>, and its
  // own sheet computes `body{--dsw-font-family: var(--dsh-font-family-text,
  // …default…)}`. A literal here therefore outranked that formula and pinned
  // the whole app to Space Grotesk: every font family change, from this panel
  // or from 设置, was accepted, persisted, and then silently overridden while
  // the layer was on — and came back the moment the layer was switched off.
  // Referencing the host variable keeps the design default (the host only sets
  // it when the user picks something) and lets the picker win when they do.
  '--dsw-font-family': both(`var(--dsh-font-family-text, ${FONT_STACK})`),

  // Backgrounds.
  '--dsw-alias-bg-base': { light: '#F4F8FD', dark: '#0C121B' },
  '--dsw-alias-bg-layer-1': { light: '#FFFFFF', dark: '#111A27' },
  '--dsw-alias-bg-layer-2': { light: '#ECF2FA', dark: '#162130' },
  '--dsw-alias-bg-layer-3': { light: '#E2EBF7', dark: '#1C2A3D' },
  '--dsw-alias-bg-overlay': { light: '#DCE7F4', dark: '#22334A' },
  '--dsw-alias-bg-module-platform': { light: '#FFFFFF', dark: '#111A27' },
  '--dsw-alias-bg-multi-select': { light: '#FFFFFF', dark: '#162130' },
  '--dsw-alias-bg-skeleton': { light: 'rgba(19, 45, 83, 0.08)', dark: 'rgba(148, 180, 220, 0.12)' },
  '--dsw-alias-bg-mask-1': { light: 'rgba(19, 37, 62, 0.3)', dark: 'rgba(4, 8, 14, 0.55)' },
  '--dsw-alias-bg-mask-2': { light: 'rgba(19, 37, 62, 0.12)', dark: 'rgba(4, 8, 14, 0.25)' },
  '--dsw-alias-bg-mask-3': { light: 'rgba(19, 37, 62, 0.3)', dark: 'rgba(4, 8, 14, 0.5)' },
  '--dsw-alias-bg-mask-drop': { light: 'rgba(244, 248, 253, 0.72)', dark: 'rgba(12, 18, 27, 0.7)' },

  // Hairlines and strokes.
  '--dsw-alias-border-l1': { light: 'rgba(19, 45, 83, 0.08)', dark: 'rgba(148, 180, 220, 0.08)' },
  '--dsw-alias-border-l2': { light: 'rgba(19, 45, 83, 0.14)', dark: 'rgba(148, 180, 220, 0.15)' },
  '--dsw-alias-border-l2-darkmode-thin': { light: 'rgba(19, 45, 83, 0.1)', dark: 'rgba(148, 180, 220, 0.1)' },
  '--dsw-alias-border-l3': { light: 'rgba(19, 45, 83, 0.22)', dark: 'rgba(148, 180, 220, 0.24)' },
  '--dsw-alias-border-l4': { light: 'rgba(19, 45, 83, 0.32)', dark: 'rgba(148, 180, 220, 0.34)' },
  '--dsw-alias-border-inverted': { light: 'rgba(19, 45, 83, 0.06)', dark: 'rgba(148, 180, 220, 0.12)' },
  '--dsw-alias-border-inverted2': { light: 'rgba(19, 45, 83, 0.08)', dark: 'rgba(148, 180, 220, 0.08)' },

  // Text ink.
  //
  // BOTH RAMPS ARE NEUTRAL ON PURPOSE. The schemes' surfaces are cool
  // white-blue (light #F4F8FD base) and deep-sea navy (dark #0C121B), and the
  // ink used to be authored in the same family — #13243E / #40597A / #5D7696
  // on light, #EAF2FC / #AFC3DC / #8399B5 on dark. Read on their own those are
  // "navy" and "cool white", but every piece of copy on every surface
  // (sidebar, top bar, chat, 设置) was tinted the same way, so the default text
  // colour read as blue rather than black / white. Both ramps are now grey
  // stairs: the same five levels of contrast, and only a 3–8 point cool lean so
  // the ink does not look dirty against the blue-tinted glass.
  '--dsw-alias-label-primary': { light: '#151719', dark: '#EBECEE' },
  '--dsw-alias-label-secondary': { light: '#46484B', dark: '#B8BABC' },
  '--dsw-alias-label-tertiary': { light: '#64666A', dark: '#8E9093' },
  '--dsw-alias-label-caption': { light: '#84868A', dark: '#76787C' },
  '--dsw-alias-label-dimmed': { light: '#CBCCCE', dark: '#585B60' },
  // The one token that MEANS blue (brand / accent copy). Left as authored.
  '--dsw-alias-label-primary-bluish': { light: '#2E5EB8', dark: '#BFD6F6' },
  '--dsw-alias-label-primary-dimmed': { light: '#2D2F32', dark: '#D9DADD' },
  '--dsw-alias-label-primary-inverted': { light: '#FFFFFF', dark: '#17191B' },
  '--dsw-alias-label-primary-foreground': { light: '#FFFFFF', dark: '#FFFFFF' },

  // Brand (wordmark ink follows the scheme ink; accents go business blue).
  '--dsw-alias-brand-primary': { light: '#151719', dark: '#EBECEE' },
  '--dsw-alias-brand-text': { light: '#151719', dark: '#EBECEE' },
  '--dsw-alias-brand-primary-invert': { light: '#FFFFFF', dark: '#0C121B' },
  '--dsw-alias-brand-primary-new-colorprimary-new-color': { light: '#3F76D8', dark: '#6E9BE8' },

  // States.
  '--dsw-alias-state-business-primary': { light: '#3F76D8', dark: '#6E9BE8' },
  '--dsw-alias-state-business-tertiary': { light: '#DCE9FB', dark: '#1D2C44' },
  '--dsw-alias-state-success-tertiary': { light: '#DDF3E4', dark: '#12271C' },
  '--dsw-alias-state-warn-tertiary': { light: '#FCEED6', dark: '#2A2416' },

  // Buttons: the primary action becomes business blue with white ink.
  '--dsw-alias-button-primary-fill': { light: '#3F76D8', dark: '#4A7FD9' },
  '--dsw-alias-button-primary-hover': { light: '#5C8DE0', dark: '#5E8FE6' },
  '--dsw-alias-button-primary-dimmed': { light: '#DCE9FB', dark: '#162130' },
  '--dsw-alias-button-info-fill': { light: '#3F76D8', dark: '#6E9BE8' },
  '--dsw-alias-button-info-hover': { light: '#5C8DE0', dark: '#7FA8EF' },
  '--dsw-alias-button-elevated-fill': { light: '#FFFFFF', dark: '#162130' },
  '--dsw-alias-button-floating-fill': { light: '#FFFFFF', dark: '#162130' },
  '--dsw-alias-button-floating-hover': { light: '#F0F5FB', dark: '#1C2A3D' },
  '--dsw-alias-button-contrast-fill': { light: '#26364D', dark: '#EAF2FC' },
  '--dsw-alias-button-ghost-active-fill': { light: '#DCE7F4', dark: '#1C2A3D' },
  '--dsw-alias-button-ghost-active-hover': { light: '#E9F0F8', dark: '#162130' },
  '--dsw-alias-button-ghost-active-border': { light: '#8FA3BC', dark: '#6B829F' },

  // Interaction fills.
  '--dsw-alias-interactive-bg-hover': { light: 'rgba(63, 118, 216, 0.08)', dark: 'rgba(126, 164, 223, 0.1)' },
  '--dsw-alias-interactive-bg-hover-accent': { light: 'rgba(63, 118, 216, 0.14)', dark: 'rgba(126, 164, 223, 0.2)' },
  '--dsw-alias-interactive-bg-active': { light: 'rgba(63, 118, 216, 0.2)', dark: 'rgba(126, 164, 223, 0.26)' },
  '--dsw-alias-interactive-bg-hover-danger': { light: 'rgba(236, 19, 19, 0.05)', dark: 'rgba(242, 90, 90, 0.14)' },
  '--dsw-alias-interactive-bg-hover-solid': { light: '#F0F5FB', dark: '#1C2A3D' },

  // Markdown / code surfaces.
  '--dsw-alias-markdown-code-block': {
    light: 'color-mix(in srgb, var(--dsh-aqua-glass-base-light) calc(38% + var(--dsh-aqua-glass-lift, 0%)), transparent)',
    dark: 'color-mix(in srgb, var(--dsh-aqua-glass-base-dark) calc(48% + var(--dsh-aqua-glass-lift, 0%)), transparent)',
  },
  '--dsw-alias-markdown-code-block-banner': {
    light: 'color-mix(in srgb, var(--dsh-aqua-glass-base-light) calc(46% + var(--dsh-aqua-glass-lift, 0%)), transparent)',
    dark: 'color-mix(in srgb, var(--dsh-aqua-glass-base-dark) calc(56% + var(--dsh-aqua-glass-lift, 0%)), transparent)',
  },
  '--dsw-alias-markdown-inline-code': {
    light: 'color-mix(in srgb, var(--dsh-aqua-glass-base-light) calc(44% + var(--dsh-aqua-glass-lift, 0%)), transparent)',
    dark: 'color-mix(in srgb, var(--dsh-aqua-glass-base-dark) calc(54% + var(--dsh-aqua-glass-lift, 0%)), transparent)',
  },
  '--dsw-alias-markdown-citation': { light: '#EAF1F9', dark: '#1A2534' },
  '--dsw-alias-markdown-tag': { light: '#E4EDF8', dark: '#162130' },
  '--dsw-alias-markdown-placeholder': { light: '#EAF1F9', dark: '#131D2B' },
  '--dsw-alias-markdown-code-segment-selected': { light: '#FFFFFF', dark: '#1C2A3D' },
  '--dsw-alias-markdown-code-segment-unselected': { light: '#F0F5FB', dark: '#0F1723' },

  // Scrollbars.
  '--dsw-alias-scrollbar-bg-l1': { light: 'rgba(63, 118, 216, 0.28)', dark: 'rgba(126, 164, 223, 0.28)' },
  '--dsw-alias-scrollbar-bg-l2': { light: 'rgba(63, 118, 216, 0.4)', dark: 'rgba(126, 164, 223, 0.36)' },
  '--dsw-alias-scrollbar-hover-l1': { light: 'rgba(63, 118, 216, 0.5)', dark: 'rgba(126, 164, 223, 0.44)' },
  '--dsw-alias-scrollbar-hover-l2': { light: 'rgba(63, 118, 216, 0.6)', dark: 'rgba(126, 164, 223, 0.52)' },

  // Specific surfaces. The sidebar root fill goes transparent — the glass
  // panel styling lives on the column itself, so no double tint.
  '--dsw-specific-sidebar-fill': { light: 'transparent', dark: 'transparent' },
  '--dsw-specific-sidebar-nav-item-active': { light: '#DEE9F8', dark: '#1B283A' },
  '--dsw-specific-sidebar-nav-item-hover': { light: '#E9F0F8', dark: '#15202F' },
  '--dsw-specific-sidebar-nav-item-active-accent': { light: '#3F76D8', dark: '#6E9BE8' },
  '--dsw-specific-input-major': { light: '#FFFFFF', dark: '#101927' },
  '--dsw-specific-login-input': { light: '#F0F5FB', dark: '#0D141F' },
  '--dsw-specific-menu': { light: '#EAF1F9', dark: '#162130' },
  '--dsw-specific-selector': { light: '#EAF1F9', dark: '#1C2A3D' },
  '--dsw-specific-bubble': { light: '#F0F5FC', dark: '#121C2A' },
  '--dsw-specific-bubble-highlight': { light: '#DCE9FB', dark: '#1A283A' },
  '--dsw-specific-tip': { light: '#EAF1F9', dark: '#131D2B' },
  '--dsw-alias-toast-bg': { light: '#1B3256', dark: '#1C2A3D' },
  '--dsw-alias-tooltip-bg': { light: '#13243E', dark: '#162130' },

  // Menu plates and card fills. The host paints these as opaque slabs, which is
  // what made every popup and panel card read as a hole in the glass. Rewriting
  // the TOKEN (rather than chasing the selector) means surfaces this plugin has
  // never seen inherit the same recipe — the trade the driftglass lineage makes.
  '--dsw-menu-backdrop-filter': both('blur(14px) saturate(1.04)'),
  '--dsw-menu-surface-fill': { light: 'rgba(255, 255, 255, 0.62)', dark: 'rgba(16, 26, 40, 0.72)' },
  '--dsw-alias-card-fill': { light: 'rgba(255, 255, 255, 0.55)', dark: 'rgba(18, 28, 42, 0.62)' },
  '--dsw-alias-card-fill-hover': { light: 'rgba(255, 255, 255, 0.7)', dark: 'rgba(22, 34, 50, 0.72)' },
  '--dsw-alias-card-tile-fill': { light: 'rgba(255, 255, 255, 0.5)', dark: 'rgba(18, 28, 42, 0.58)' },
  '--dsw-alias-settings-card-fill': { light: 'rgba(255, 255, 255, 0.5)', dark: 'rgba(18, 28, 42, 0.58)' },
  '--dsw-alias-menu-group-header-fill': { light: 'rgba(255, 255, 255, 0.42)', dark: 'rgba(16, 26, 40, 0.5)' },
  '--dsw-alias-hovercard-bg': { light: 'rgba(255, 255, 255, 0.72)', dark: 'rgba(14, 23, 36, 0.82)' },
  '--dsw-alias-hovercard-label-primary': { light: '#1B2C42', dark: '#E6EEF8' },
  '--dsw-alias-hovercard-label-secondary': { light: '#4A5A70', dark: '#B4C4D6' },
  '--dsw-alias-hovercard-label-tertiary': { light: '#6B7B90', dark: '#8FA2B8' },
  '--dsw-alias-bg-document-selection': { light: 'rgba(96, 152, 224, 0.22)', dark: 'rgba(120, 172, 240, 0.24)' },

  // Diff plates. The red/green pair stays semantic — only its concentration
  // drops, so a change reads as a tint over glass instead of a solid block.
  '--dsw-alias-code-diff-added': { light: 'rgba(52, 168, 106, 0.16)', dark: 'rgba(74, 200, 140, 0.18)' },
  '--dsw-alias-code-diff-deleted': { light: 'rgba(214, 78, 78, 0.15)', dark: 'rgba(240, 120, 120, 0.17)' },
  '--dsw-alias-file-diff-added-bg': { light: 'rgba(52, 168, 106, 0.12)', dark: 'rgba(74, 200, 140, 0.14)' },
  '--dsw-alias-file-diff-added-gutter': { light: 'rgba(52, 168, 106, 0.2)', dark: 'rgba(74, 200, 140, 0.22)' },
  '--dsw-alias-file-diff-deleted-bg': { light: 'rgba(214, 78, 78, 0.11)', dark: 'rgba(240, 120, 120, 0.13)' },
  '--dsw-alias-file-diff-deleted-gutter': { light: 'rgba(214, 78, 78, 0.19)', dark: 'rgba(240, 120, 120, 0.21)' },

  // The label pairs that ride the tooltip and toast plates, so their copy keeps
  // contrast against the new fills.
  '--dsw-alias-tooltip-label': { light: '#EAF2FF', dark: '#E6EEF8' },
  '--dsw-alias-toast-action': both('#8FD6F0'),

  // Elevation shadows (blue-tinted depth).
  '--dsw-shadow-lv1': { light: '0 2px 4px rgba(19, 45, 83, 0.06)', dark: '0 2px 4px rgba(2, 6, 14, 0.5)' },
  '--dsw-shadow-lv1-blur': { light: '0 4px 12px rgba(19, 45, 83, 0.05)', dark: '0 4px 12px rgba(2, 6, 14, 0.4)' },
  '--dsw-shadow-lv2': {
    light: '0 4px 12px rgba(19, 45, 83, 0.05), 0 2px 8px rgba(19, 45, 83, 0.06)',
    dark: '0 4px 12px rgba(2, 6, 14, 0.4), 0 2px 8px rgba(2, 6, 14, 0.35)',
  },
  '--dsw-shadow-lv3': {
    light: '0 0 1px rgba(19, 45, 83, 0.08), 0 12px 32px rgba(19, 45, 83, 0.12)',
    dark: '0 0 1px rgba(2, 6, 14, 0.6), 0 12px 32px rgba(2, 6, 14, 0.55)',
  },
}


/** Read the persisted enable flag (absent storage means on). */
function readEnabled(): boolean {
  try {
    const raw = localStorage.getItem(AQUA_ENABLED_KEY)
    return raw === null ? DEFAULT_ENABLED : raw === 'true'
  } catch {
    return DEFAULT_ENABLED
  }
}

/** Persist the enable flag (storage failures keep the in-memory state). */
function writeEnabled(value: boolean): void {
  try {
    localStorage.setItem(AQUA_ENABLED_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Where the cursor-spotlight glow takes its colour from. */
export type SpotlightColorSource = 'fluid' | 'palette'

/** Tunable layer knobs, persisted independently of the enable flag. */
export interface AquaSettings {
  /** Glass backdrop blur radius, px. */
  blur: number
  /** Glass fill opacity, 0-100 (50 = the shipped look; drives the frost multiplier). */
  frost: number
  /** Fluid hue, degrees (0-360, continuous). */
  fluidHue: number
  /** Fluid depth, 0-100 (0 = deep saturated, 100 = pale light, continuous). */
  fluidDepth: number
  /** Glass brightness for the LIGHT appearance, -100..100 (0 = shipped look).
   *  Direction follows the scheme: right = brighter on light, dimmer on dark.
   *  Each appearance keeps its own value, so flipping 外观 re-reads the side the
   *  user is looking at instead of reinterpreting the other side's number. */
  glassBrightnessLight: number
  /** Glass brightness for the DARK appearance, -100..100 (0 = shipped look). */
  glassBrightnessDark: number
  /** Background brightness — one value per backdrop source AND appearance,
   *  -100..100 (0 = off, <0 dims, >0 brightens). The three backdrops are three
   *  different pictures, so a dim that reads well over the fluid board would
   *  flatten a photograph: fluid, image and video each keep their own. */
  bgBrightnessLight: number
  bgBrightnessDark: number
  bgBrightnessImageLight: number
  bgBrightnessImageDark: number
  bgBrightnessVideoLight: number
  bgBrightnessVideoDark: number
  /** Backdrop source: the living fluid board, an image, or a video. */
  background: BackgroundSource
  /** Image wallpaper marker: '' | 'builtin:<id>' | 'img:<id>'. */
  wallpaper: string
  /** Video wallpaper marker: '' | 'idb:<id>' | 'fsa:<name>'. */
  video: string
  /** User image markers in display order (bundled wallpapers are not listed). */
  customImages: string[]
  /** User video markers in display order (capped at three). */
  customVideos: string[]
  /** Particle whale in the chat area center (the harness hero fish). */
  whale: boolean
  /** Particle-whale size, 60-140 (%, 100 = shipped). */
  whaleSize: number
  /** Particle-whale opacity, 0-100 (%, 100 = shipped). */
  whaleOpacity: number
  /** Particle-whale ink preset id ('' = follow the resolved scheme). */
  whaleInk: string
  /** Ambient marine life (fish / bubbles / plankton). */
  critters: boolean
  /** Critter density, 0-100 (the three fish always stay; 100 = the full school). */
  crittersDensity: number
  /** Critter size, 60-140 (%, 100 = shipped). */
  crittersScale: number
  /** Critter ink preset id ('' = follow the host colour). */
  critterInk: string
  /** Wallpaper text halo: a whisper-thin shadow under the reading surfaces. */
  textHalo: boolean
  /** Interactive mesh (the site's dot-grid with pointer repel). */
  mesh: boolean
  /** Mesh grid density, 0-100 (higher = tighter pitch; the shipped look is 70). */
  meshDensity: number
  /** Mesh dot scale, 60-140 (%, 100 = shipped). */
  meshScale: number
  /** Mesh ink preset id from DECOR_INKS ('' = follow the resolved scheme). */
  meshInk: string
  /** Cursor spotlight glow that follows the pointer over the glass panes. */
  spotlight: boolean
  /** Cursor glow colour source: the fluid hue or the text palette accent. */
  spotlightSource: SpotlightColorSource
  /** Fluid board animation; off parks the shader on one static frame. */
  fluidMotion: boolean
  /** Ambient gradient breathing animation. */
  ambientBreathe: boolean
  /** Liquid glass capsule travel + backdrop refraction on selection changes. */
  liquidMotion: boolean
  /** Continuous edge-light flow on the selected pill/sidebar row. */
  edgeFlow: boolean
  /** Short UI transitions (category flow-in, jelly chips, dialog entrances). */
  uiMotion: boolean
  /** Submenu/popup surface opacity, 0-100 (0 = clear glass, 100 = solid). */
  menuOpacity: number
  /** Chat surface veil, 0-100 (0 = the backdrop shows untouched, 100 = an opaque chat slab). */
  chatAlpha: number
  /** Wallpaper blur radius, px. */
  wallpaperBlur: number
  /** Wallpaper frost veil, 0-100. */
  wallpaperFrost: number
  /** Video wallpaper blur radius, px (0 = crisp, 40 = heavy acrylic). */
  videoBlur: number
  /** Video wallpaper brightness, 0-100 (100 = fully lit, 0 = deepest dim). */
  videoBrightness: number
  /* ---------- Typography settings ---------- */
  /* Font families and sizes are MIRRORS of the host theme service (设置 → 外观).
     The panel writes through theme.setFontFamily / theme.setFontSize and re-reads
     the result, so the two surfaces can never disagree and 设置 里改的立刻在这显示. */
  /** Conversation font stack. Empty = the host's own stack. */
  fontText: string
  /** Code-block font stack. Empty = the host's own stack. */
  fontCode: string
  /** Terminal font stack ('' = follow the host's terminal family). */
  fontTerminal: string
  /** Code-block ink preset ('' = follow the text colour). */
  scopeCodeInk: string
  /** Code-block weight (0 = follow the host). */
  scopeCodeWeight: number
  /** Terminal ink preset ('' = follow the host). */
  scopeTerminalInk: string
  /** Terminal weight (0 = follow the host). */
  scopeTerminalWeight: number
  /** Conversation font size, px (host range 10-22). */
  fontSizeText: number
  /** Code-block font size, px (host range 10-16). */
  fontSizeCode: number
  /** Sidebar terminal font size, px (host range 10-20). */
  fontSizeTerminal: number
  /** Line-height multiplier layered over the host rhythm (1.0 = tightest). */
  lineHeight: number
  /** Body font weight (300-800). */
  weightBody: number
  /** Heading font weight (400-800). */
  weightHeading: number
  /** Text-colour palette id (see typography.ts). */
  palette: string
  /** Channels of the scheme the user switched OFF (comma list, '' = all on). */
  paletteOff: string
  /** Appearance preference — the SAME value as 设置 → 外观 (light / dark / system). */
  preference: 'light' | 'dark' | 'system'
  /* Per-region weights. 0 means "follow the global body/heading weight". */
  /** Body weight inside the left glass sidebar. */
  weightBodySidebar: number
  /** Heading weight inside the left glass sidebar. */
  weightHeadingSidebar: number
  /** Body weight inside the top glass header. */
  weightBodyHeader: number
  /** Heading weight inside the top glass header. */
  weightHeadingHeader: number
  /** Body weight inside the conversation column. */
  weightBodyChat: number
  /** Heading weight inside the conversation column. */
  weightHeadingChat: number
  /** Body weight inside the bottom composer. */
  weightBodyComposer: number
  /** Heading weight inside the bottom composer. */
  weightHeadingComposer: number
  /* Explanatory / small copy: its own weight, strength and family. */
  /** Weight for explanatory text (300-800). */
  hintWeight: number
  /** Strength of explanatory text, 40-100 (100 = as strong as body text). */
  hintOpacity: number
  /** Font stack for explanatory text; empty = follow the body font. */
  hintFont: string
  /** Explanatory-text colour preset id; empty = follow the colour scheme. */
  hintColor: string
  /* Conversation-area blur split: the transcript and sibling routes (settings /
     feature pages) are separate surfaces with different densities. */
  /** Blur radius for the conversation detail column, px. */
  blurChat: number
  /** Blur radius for menu pages / feature pages, px. */
  blurPages: number
  /** Submenu / popup glass blur radius, px (-1 = follow the global glass blur). */
  blurMenu: number
  /** Settings dialog glass blur radius, px (-1 = follow the global glass blur). */
  blurSettings: number
  /* Per-region explanatory text: weight / strength / colour, four regions. */
  hintWeightSidebar: number
  hintOpacitySidebar: number
  hintColorSidebar: string
  hintWeightHeader: number
  hintOpacityHeader: number
  hintColorHeader: string
  hintWeightChat: number
  hintOpacityChat: number
  hintColorChat: string
  hintWeightComposer: number
  hintOpacityComposer: number
  hintColorComposer: string
  /* Conversation-only ink (empty = follow the font colour scheme). */
  chatColor: string
}

/** Shipped defaults — what a first-time install sees (the tuned look). */
const SETTINGS_DEFAULTS: AquaSettings = {
  blur: 20,
  frost: 7,
  glassBrightnessLight: 0,
  glassBrightnessDark: 0,
  bgBrightnessLight: 0,
  bgBrightnessDark: 0,
  bgBrightnessImageLight: 0,
  bgBrightnessImageDark: 0,
  bgBrightnessVideoLight: 0,
  bgBrightnessVideoDark: 0,
  background: 'fluid',
  wallpaper: '',
  video: '',
  customImages: [],
  customVideos: [],
  whale: true,
  whaleSize: 100,
  whaleOpacity: 100,
  whaleInk: '',
  critters: true,
  crittersDensity: 60,
  crittersScale: 100,
  critterInk: '',
  textHalo: true,
  mesh: true,
  meshDensity: 70,
  meshScale: 100,
  meshInk: '',
  spotlight: true,
  spotlightSource: 'fluid',
  fluidMotion: true,
  ambientBreathe: true,
  liquidMotion: true,
  edgeFlow: true,
  uiMotion: true,
  menuOpacity: 60,
  chatAlpha: 25,
  fluidHue: 320,
  fluidDepth: 25,
  wallpaperBlur: 0,
  wallpaperFrost: 0,
  videoBlur: 6,
  videoBrightness: 45,
  /* Typography defaults: the four mirrored fields are re-read from the host on
     mount; only the three knobs the host does not own are persisted here. */
  fontText: '',
  fontCode: '',
  fontTerminal: '',
  scopeCodeInk: '',
  scopeCodeWeight: 0,
  scopeTerminalInk: '',
  scopeTerminalWeight: 0,
  fontSizeText: FONT_SIZE_SPECS.text.default,
  fontSizeCode: FONT_SIZE_SPECS.code.default,
  fontSizeTerminal: FONT_SIZE_SPECS.terminal.default,
  lineHeight: 1.5,
  weightBody: 400,
  weightHeading: 600,
  palette: 'ink',
  paletteOff: '',
  /* Mirrored from the host theme service on every mount, never persisted here:
     setting it in 设置 or in this panel writes the same host field. */
  preference: 'system',
  /* Region weights: 0 = follow the global knob, so a global change still lands. */
  weightBodySidebar: 0,
  weightHeadingSidebar: 0,
  weightBodyHeader: 0,
  weightHeadingHeader: 0,
  weightBodyChat: 0,
  weightHeadingChat: 0,
  weightBodyComposer: 0,
  weightHeadingComposer: 0,
  hintWeight: 400,
  hintOpacity: 80,
  hintFont: '',
  hintColor: '',
  blurChat: 14,
  blurPages: 14,
  blurMenu: -1,
  blurSettings: -1,
  hintWeightSidebar: 400,
  hintOpacitySidebar: 92,
  hintColorSidebar: '',
  hintWeightHeader: 400,
  hintOpacityHeader: 92,
  hintColorHeader: '',
  hintWeightChat: 400,
  hintOpacityChat: 92,
  hintColorChat: '',
  hintWeightComposer: 400,
  hintOpacityComposer: 92,
  hintColorComposer: '',
  chatColor: '',
}

/** Numeric knob keys and their localStorage names. */
const NUMERIC_KEYS = {
  blur: 'dsh.ui-aqua.blur',
  frost: 'dsh.ui-aqua.frost',
  glassBrightnessLight: 'dsh.ui-aqua.glassBrightnessLight',
  glassBrightnessDark: 'dsh.ui-aqua.glassBrightnessDark',
  fluidHue: 'dsh.ui-aqua.fluidHue',
  fluidDepth: 'dsh.ui-aqua.fluidDepth',
  bgBrightnessLight: 'dsh.ui-aqua.bgBrightnessLight',
  bgBrightnessDark: 'dsh.ui-aqua.bgBrightnessDark',
  bgBrightnessImageLight: 'dsh.ui-aqua.bgBrightnessImageLight',
  bgBrightnessImageDark: 'dsh.ui-aqua.bgBrightnessImageDark',
  bgBrightnessVideoLight: 'dsh.ui-aqua.bgBrightnessVideoLight',
  bgBrightnessVideoDark: 'dsh.ui-aqua.bgBrightnessVideoDark',
  chatAlpha: 'dsh.ui-aqua.chatAlpha',
  menuOpacity: 'dsh.ui-aqua.menuOpacity',
  wallpaperBlur: 'dsh.ui-aqua.wallpaperBlur',
  wallpaperFrost: 'dsh.ui-aqua.wallpaperFrost',
  videoBlur: 'dsh.ui-aqua.videoBlur',
  videoBrightness: 'dsh.ui-aqua.videoBrightness',
  meshDensity: 'dsh.ui-aqua.meshDensity',
  meshScale: 'dsh.ui-aqua.meshScale',
  scopeCodeWeight: 'dsh.ui-aqua.scopeCodeWeight',
  scopeTerminalWeight: 'dsh.ui-aqua.scopeTerminalWeight',
  whaleSize: 'dsh.ui-aqua.whaleSize',
  whaleOpacity: 'dsh.ui-aqua.whaleOpacity',
  crittersDensity: 'dsh.ui-aqua.crittersDensity',
  crittersScale: 'dsh.ui-aqua.crittersScale',
  /* Typography numeric keys (host sizes are NOT stored here — they live in 设置) */
  lineHeight: 'dsh.ui-aqua.lineHeight',
  weightBody: 'dsh.ui-aqua.weightBody',
  weightHeading: 'dsh.ui-aqua.weightHeading',
  weightBodySidebar: 'dsh.ui-aqua.wBodySidebar',
  weightHeadingSidebar: 'dsh.ui-aqua.wHeadingSidebar',
  weightBodyHeader: 'dsh.ui-aqua.wBodyHeader',
  weightHeadingHeader: 'dsh.ui-aqua.wHeadingHeader',
  weightBodyChat: 'dsh.ui-aqua.wBodyChat',
  weightHeadingChat: 'dsh.ui-aqua.wHeadingChat',
  weightBodyComposer: 'dsh.ui-aqua.wBodyComposer',
  weightHeadingComposer: 'dsh.ui-aqua.wHeadingComposer',
  hintWeight: 'dsh.ui-aqua.hintWeight',
  hintOpacity: 'dsh.ui-aqua.hintOpacity',
  blurChat: 'dsh.ui-aqua.blurChat',
  blurPages: 'dsh.ui-aqua.blurPages',
  blurMenu: 'dsh.ui-aqua.blurMenu',
  blurSettings: 'dsh.ui-aqua.blurSettings',
  hintWeightSidebar: 'dsh.ui-aqua.hintWSidebar',
  hintOpacitySidebar: 'dsh.ui-aqua.hintOSidebar',
  hintWeightHeader: 'dsh.ui-aqua.hintWHeader',
  hintOpacityHeader: 'dsh.ui-aqua.hintOHeader',
  hintWeightChat: 'dsh.ui-aqua.hintWChat',
  hintOpacityChat: 'dsh.ui-aqua.hintOChat',
  hintWeightComposer: 'dsh.ui-aqua.hintWComposer',
  hintOpacityComposer: 'dsh.ui-aqua.hintOComposer',
} as const
type NumericKey = keyof typeof NUMERIC_KEYS

/** Marker for the 0-100 → -100..100 background-brightness rescale (runs once). */
const BG_SCALE_MARKER = 'dsh.ui-aqua.bgBrightnessScale'

/** Marker for splitting the single glass-brightness value per appearance (runs once). */
const GLASS_SPLIT_MARKER = 'dsh.ui-aqua.glassBrightnessSplit'

/** Marker for splitting the background brightness per backdrop source (runs once). */
const BG_SOURCE_SPLIT_MARKER = 'dsh.ui-aqua.bgBrightnessSplit'

/** Marker for turning derived region-follow values into an explicit 0 (runs once). */
const REGION_FOLLOW_MARKER = 'dsh.ui-aqua.regionFollow'

/** Marker for lowering the old 96% menu fill default to the glassy 60% (runs once). */
const MENU_OPACITY_MIGRATION_MARKER = 'dsh.ui-aqua.menuOpacityGlass'

/** Field holding the background brightness for one backdrop source and appearance. */
const BG_BRIGHTNESS_FIELDS = {
  fluid: { light: 'bgBrightnessLight', dark: 'bgBrightnessDark' },
  image: { light: 'bgBrightnessImageLight', dark: 'bgBrightnessImageDark' },
  video: { light: 'bgBrightnessVideoLight', dark: 'bgBrightnessVideoDark' },
} as const satisfies Record<BackgroundSource, { light: NumericKey, dark: NumericKey }>

/** String knob keys (font family, colors). */
const STRING_KEYS = {
  palette: 'dsh.ui-aqua.palette',
  paletteOff: 'dsh.ui-aqua.paletteOff',
  hintFont: 'dsh.ui-aqua.hintFont',
  /* The panel's own copy of the pick, purely so the dropdown renders the right
     entry. The host stays the owner of what is IN FORCE: it is written through
     theme.setFontFamily and published on --dsh-font-family-{role}. (Reading it
     back to refresh this field is still not done — the host normalizes the
     list, and a normalized-vs-stored mismatch would show every pick as
     "custom".) */
  fontText: 'dsh.ui-aqua.fontText',
  fontCode: 'dsh.ui-aqua.fontCode',
  fontTerminal: 'dsh.ui-aqua.fontTerminal',
  meshInk: 'dsh.ui-aqua.meshInk',
  scopeCodeInk: 'dsh.ui-aqua.scopeCodeInk',
  scopeTerminalInk: 'dsh.ui-aqua.scopeTerminalInk',
  whaleInk: 'dsh.ui-aqua.whaleInk',
  critterInk: 'dsh.ui-aqua.critterInk',
  hintColor: 'dsh.ui-aqua.hintColor',
  hintColorSidebar: 'dsh.ui-aqua.hintCSidebar',
  hintColorHeader: 'dsh.ui-aqua.hintCHeader',
  hintColorChat: 'dsh.ui-aqua.hintCChat',
  hintColorComposer: 'dsh.ui-aqua.hintCComposer',
  // NEW KEY on purpose: the old one held a PALETTE id, and palette ids collide
  // with ink ids ("ink" is both) — reusing it would silently repaint transcripts
  // from a value the user never picked for this control.
  chatColor: 'dsh.ui-aqua.chatColor',
} as const
type StringKey = keyof typeof STRING_KEYS

const BACKGROUND_KEY = 'dsh.ui-aqua.background'
const WALLPAPER_KEY = 'dsh.ui-aqua.wallpaper'
/** Video wallpaper marker (split out of WALLPAPER_KEY so images and videos can
 *  keep separate lists and the background can name which one is in force). */
const VIDEO_KEY = 'dsh.ui-aqua.video'
/** User image markers in display order (bundled wallpapers are not listed). */
const CUSTOM_IMAGES_KEY = 'dsh.ui-aqua.customImages'
/** User video markers in display order (capped at three). */
const CUSTOM_VIDEOS_KEY = 'dsh.ui-aqua.customVideos'
/** Set once the v2 backdrop layout has been rewritten into the v3 shape. */
const MIGRATED_KEY = 'dsh.ui-aqua.migrated-v3'
const WHALE_KEY = 'dsh.ui-aqua.whale'
const CRITTERS_KEY = 'dsh.ui-aqua.critters'
const MESH_KEY = 'dsh.ui-aqua.mesh'
const FLUID_MOTION_KEY = 'dsh.ui-aqua.fluidMotion'
const AMBIENT_BREATHE_KEY = 'dsh.ui-aqua.ambientBreathe'
const LIQUID_MOTION_KEY = 'dsh.ui-aqua.liquidMotion'
const EDGE_FLOW_KEY = 'dsh.ui-aqua.edgeFlow'
const UI_MOTION_KEY = 'dsh.ui-aqua.uiMotion'

/** Wallpaper text halo flag. */
const TEXT_HALO_KEY = 'dsh.ui-aqua.textHalo'
const SPOTLIGHT_KEY = 'dsh.ui-aqua.spotlight'
const SPOTLIGHT_SOURCE_KEY = 'dsh.ui-aqua.spotlightSource'

/** Region → the two settings fields that carry its body / heading weight. */
const REGION_WEIGHT_FIELDS = {
  sidebar: { body: 'weightBodySidebar', heading: 'weightHeadingSidebar' },
  header: { body: 'weightBodyHeader', heading: 'weightHeadingHeader' },
  chat: { body: 'weightBodyChat', heading: 'weightHeadingChat' },
  composer: { body: 'weightBodyComposer', heading: 'weightHeadingComposer' },
} as const satisfies Record<RegionKey, { body: NumericKey, heading: NumericKey }>

/** Region → the three explanatory-text fields it owns. */
const REGION_HINT_FIELDS = {
  sidebar: { weight: 'hintWeightSidebar', opacity: 'hintOpacitySidebar', color: 'hintColorSidebar' },
  header: { weight: 'hintWeightHeader', opacity: 'hintOpacityHeader', color: 'hintColorHeader' },
  chat: { weight: 'hintWeightChat', opacity: 'hintOpacityChat', color: 'hintColorChat' },
  composer: { weight: 'hintWeightComposer', opacity: 'hintOpacityComposer', color: 'hintColorComposer' },
} as const satisfies Record<RegionKey, { weight: NumericKey, opacity: NumericKey, color: StringKey }>

/** Clamp a numeric knob into its sane range. */
function clampSetting(key: NumericKey, value: number): number {
  // Symmetric brightness knobs: 0 is the neutral middle, negatives dim and
  // positives brighten. Both the glass material and the background share the
  // same -100..100 scale, so the two sliders read identically.
  const symmetric = key.startsWith('glassBrightness') || key.startsWith('bgBrightness')
  const max = symmetric ? 100
    : key === 'blur' || key === 'blurMenu' || key === 'blurSettings' || key === 'wallpaperBlur' || key === 'videoBlur' ? 40
    : key === 'frost' || key === 'wallpaperFrost' || key === 'videoBrightness' || key === 'chatAlpha' || key === 'menuOpacity'
      || key === 'meshDensity' || key === 'whaleOpacity' || key === 'crittersDensity' ? 100
    : key === 'meshScale' || key === 'whaleSize' || key === 'crittersScale' ? 140
    : key === 'scopeCodeWeight' || key === 'scopeTerminalWeight' ? 800
    : key === 'lineHeight' ? 2.5
    : key === 'blurChat' || key === 'blurPages' ? 40
    : key === 'hintOpacity' || key.startsWith('hintOpacity') ? 100
    : key === 'weightBody' || key === 'weightHeading' || key === 'hintWeight' ? 800
    : key.startsWith('weightBody') || key.startsWith('weightHeading') || key.startsWith('hintWeight') ? 800
      : 360
  const min = symmetric ? -100
    : key === 'blurMenu' || key === 'blurSettings' ? -1
    : key === 'lineHeight' ? 1
    : key === 'meshScale' || key === 'whaleSize' || key === 'crittersScale' ? 60
    : key === 'hintOpacity' ? 40
    : key === 'weightBody' || key === 'weightHeading' || key === 'hintWeight' ? 300
    // Per-region knobs allow 0: that is the explicit "follow the global knob"
    // state, and a clamp to 300 / 40 would turn it into a silent override.
    : key.startsWith('weightBody') || key.startsWith('weightHeading') ? 0
    : key.startsWith('hintWeight') || key.startsWith('hintOpacity') ? 0
      : 0
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : SETTINGS_DEFAULTS[key]
}

/** Read one numeric knob from localStorage (absent/parse failure means the default). */
function readSetting(key: NumericKey): number {
  try {
    const raw = localStorage.getItem(NUMERIC_KEYS[key])
    return raw === null ? SETTINGS_DEFAULTS[key] : clampSetting(key, Number(raw))
  } catch {
    return SETTINGS_DEFAULTS[key]
  }
}

/** Persist one numeric knob (storage failures keep the in-memory state). */
function writeSetting(key: NumericKey, value: number): void {
  try {
    localStorage.setItem(NUMERIC_KEYS[key], String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Backdrop source: the living fluid board, an image, or a video. */
export type BackgroundSource = 'fluid' | 'image' | 'video'

/** Read the backdrop source ('fluid' when absent or written by an old build). */
function readBackground(): BackgroundSource {
  try {
    const raw = localStorage.getItem(BACKGROUND_KEY)
    return raw === 'image' || raw === 'video' ? raw : 'fluid'
  } catch {
    return 'fluid'
  }
}

/** Persist the backdrop source. */
function writeBackground(value: BackgroundSource): void {
  try {
    localStorage.setItem(BACKGROUND_KEY, value)
  } catch {
    /* in-memory state still applies */
  }
}

/** Read the image wallpaper marker ('' | 'builtin:<id>' | 'img:<id>'). */
function readWallpaper(): string {
  try {
    return localStorage.getItem(WALLPAPER_KEY) ?? ''
  } catch {
    return ''
  }
}

/** Persist the image wallpaper marker. */
function writeWallpaper(value: string): void {
  try {
    localStorage.setItem(WALLPAPER_KEY, value)
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the video wallpaper marker ('' | 'idb:<id>' | 'fsa:<name>'). */
function readVideo(): string {
  try {
    return localStorage.getItem(VIDEO_KEY) ?? ''
  } catch {
    return ''
  }
}

/** Persist the video wallpaper marker. */
function writeVideo(value: string): void {
  try {
    localStorage.setItem(VIDEO_KEY, value)
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read a marker list stored as a JSON array (absent/garbage means empty). */
function readMarkerList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string')
  } catch {
    return []
  }
}

/** Persist a marker list (id arrays are tiny, so quota is not a concern). */
function writeMarkerList(key: string, value: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read one string knob from localStorage (absent means default). */
function readStringSetting(key: StringKey): string {
  try {
    return localStorage.getItem(STRING_KEYS[key]) ?? SETTINGS_DEFAULTS[key]
  } catch {
    return SETTINGS_DEFAULTS[key]
  }
}

/** Persist one string knob. */
function writeStringSetting(key: StringKey, value: string): void {
  try {
    localStorage.setItem(STRING_KEYS[key], value)
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the wallpaper text-halo flag (absent means on). */
function readTextHalo(): boolean {
  try {
    const raw = localStorage.getItem(TEXT_HALO_KEY)
    return raw === null ? true : raw === 'true'
  } catch {
    return true
  }
}

/** Persist the wallpaper text-halo flag. */
function writeTextHalo(value: boolean): void {
  try {
    localStorage.setItem(TEXT_HALO_KEY, String(value))
  } catch {
    /* ignore */
  }
}

/** Read a boolean motion flag (absent means on, preserving shipped defaults). */
function readBoolFlag(key: string): boolean {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? true : raw === 'true'
  } catch {
    return true
  }
}

/** Persist a boolean motion flag. */
function writeBoolFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the particle-whale flag (absent means on). */
function readWhale(): boolean {
  try {
    const raw = localStorage.getItem(WHALE_KEY)
    return raw === null ? true : raw === 'true'
  } catch {
    return true
  }
}

/** Persist the particle-whale flag. */
function writeWhale(value: boolean): void {
  try {
    localStorage.setItem(WHALE_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the critters flag (absent means on). */
function readCritters(): boolean {
  try {
    const raw = localStorage.getItem(CRITTERS_KEY)
    return raw === null ? true : raw === 'true'
  } catch {
    return true
  }
}

/** Persist the critters flag. */
function writeCritters(value: boolean): void {
  try {
    localStorage.setItem(CRITTERS_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the interactive-mesh flag (absent means on). */
function readMesh(): boolean {
  try {
    const raw = localStorage.getItem(MESH_KEY)
    return raw === null ? true : raw === 'true'
  } catch {
    return true
  }
}

/** Persist the interactive-mesh flag. */
function writeMesh(value: boolean): void {
  try {
    localStorage.setItem(MESH_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the cursor-spotlight flag (absent means on). */
function readSpotlight(): boolean {
  try {
    const raw = localStorage.getItem(SPOTLIGHT_KEY)
    return raw === null ? true : raw === 'true'
  } catch {
    return true
  }
}

/** Persist the cursor-spotlight flag. */
function writeSpotlight(value: boolean): void {
  try {
    localStorage.setItem(SPOTLIGHT_KEY, String(value))
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Read the cursor glow colour source ('fluid' when absent or unknown). */
function readSpotlightSource(): SpotlightColorSource {
  try {
    return localStorage.getItem(SPOTLIGHT_SOURCE_KEY) === 'palette' ? 'palette' : 'fluid'
  } catch {
    return 'fluid'
  }
}

/** Persist the cursor glow colour source. */
function writeSpotlightSource(value: SpotlightColorSource): void {
  try {
    localStorage.setItem(SPOTLIGHT_SOURCE_KEY, value)
  } catch {
    /* in-memory state still applies for this tab */
  }
}

/** Current scheme from the presenter-owned body attribute. */
function activeScheme(): 'light' | 'dark' {
  return document.body.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light'
}

/**
 * Owns the Aqua layer lifecycle: reads the durable enable flag, and applies /
 * retracts every layer on change. Cross-tab flips arrive through the storage
 * event; every subscription and mounted effect are released when the plugin
 * fiber is disposed.
 */
export class AquaLayer {
  private enabled = false
  private settings: AquaSettings = { ...SETTINGS_DEFAULTS }
  /** Resolved palette scheme: dark = the brightness knob darkens, light = it brightens. */
  private dark = false
  private tokenDisposer: (() => void) | undefined
  /** Disposer of the text-colour palette override layer. */
  private paletteDisposer: (() => void) | undefined
  /** Palette id the current override layer was built from (guards churn). */
  private appliedPalette: string | undefined
  /** Disposer of the explanatory-text colour layer. */
  private hintColorDisposer: (() => void) | undefined
  /** Hint colour id the current layer was built from (re-entrancy guard). */
  private appliedHintColor: string | undefined
  /** Watches the DOM so newly rendered explanatory nodes get their weight mark. */
  private hintObserver: MutationObserver | undefined
  /** Throttle for the marking pass. */
  private hintStampTimer: number | undefined
  /** Set when the explanatory colour basis changed; consumed by the next pass. */
  private hintRebuild = false
  /** Palette + explanatory colour + scheme the current stamps were made for. */
  private hintKey = ''
  /** Nodes added since the last marking pass (the only real work per frame). */
  private hintPending = new Set<HTMLElement>()
  /** Per-region explanatory colour, re-probed only when the theme re-applies. */
  private hintTargets = new Map<string, { root: HTMLElement, color: string }>()
  /** Queued rAF pass for {@link scheduleApply}. */
  private applyFrame: number | undefined
  private mainFluid: FluidShaderHandle | undefined
  private interactionDisposer: (() => void) | undefined
  private themeListener: (() => void) | undefined
  private seamDisposer: (() => void) | undefined
  private attributeGuard: MutationObserver | undefined
  private schemeObserver: MutationObserver | undefined
  private fluidRetryTimer: number | undefined
  private fluidRetries = 0
  private lateApplyTimers: number[] = []
  private spotlightDisposer: (() => void) | undefined
  private edgeMetrics: EdgeMetricsHandle | undefined
  private whaleHandle: WhaleHandle | undefined
  private meshHandle: MeshHandle | undefined
  /** Object URL of the current large-video wallpaper (revoked on replace). */
  private videoObjectUrl: string | undefined
  /** IndexedDB id backing the current object URL (guards against reloads). */
  private videoBlobId: string | undefined
  /** Object URL of the current user-image wallpaper (revoked on replace). */
  private imageObjectUrl: string | undefined
  /** IndexedDB id backing {@link imageObjectUrl}. */
  private imageObjectId: string | undefined
  private readonly ctx: Context

  /**
   * @param ctx - owning client context.
   */
  constructor(ctx: Context) {
    this.ctx = ctx
    ctx.effect(() => {
      const onStorage = (event: StorageEvent): void => {
        if (event.key === AQUA_ENABLED_KEY) {
          this.enabled = readEnabled()
          this.sync()
        }
        const key = event.key
        if (key !== null && (key in NUMERIC_KEYS || key in STRING_KEYS || key === BACKGROUND_KEY || key === WALLPAPER_KEY || key === VIDEO_KEY || key === CUSTOM_IMAGES_KEY || key === CUSTOM_VIDEOS_KEY || key === WHALE_KEY || key === CRITTERS_KEY || key === MESH_KEY || key === SPOTLIGHT_KEY || key === TEXT_HALO_KEY)) {
          this.reloadSettings()
          if (this.enabled) { this.scheduleApply(); this.applyTokens(); this.applyFluidPalettes(); this.syncWhale() }
        }
      }
      window.addEventListener('storage', onStorage)
      // Follow the Appearance switch: the brightness knob's half-range and
      // the overlay direction flip with the resolved scheme (`system` follows
      // the OS). Runs even while disabled so the settings row stays correct.
      this.themeListener = this.ctx.on('theme/change', () => {
        this.dark = this.resolveScheme()
        // 设置 → 外观 may have moved; keep the panel's cubes in sync.
        this.settings.preference = this.readThemePreference()
        // 设置 → 外观 can move the sizes as well; without this the panel kept
        // showing the boot snapshot and the next drag overwrote the host value.
        this.refreshThemeTypography()
        this.whaleHandle?.setDark(this.dark)
        this.meshHandle?.setDark(this.dark)
        if (this.enabled) {
          this.scheduleApply()
          this.applyFluidPalettes()
        }
      })
      return () => {
        window.removeEventListener('storage', onStorage)
        this.themeListener?.()
        this.themeListener = undefined
        this.dispose()
        this.unmount()
      }
    }, 'ui-aqua: layer lifecycle')
    this.enabled = readEnabled()
    this.reloadSettings()
    this.migrateLegacyWallpaper()
    this.dark = this.resolveScheme()
    this.sync()
  }

  /**
   * One-shot upgrade from the pre-v3 backdrop layout.
   *
   * Old shape: `background: 'wallpaper'` plus one `wallpaper` value that was a
   * picture data URL OR a video marker. New shape: a three-way source
   * (`fluid`/`image`/`video`), separate picture and video markers, and user
   * pictures in IndexedDB instead of the 5MB localStorage quota.
   *
   * A data URL cannot be moved synchronously, so that branch swaps the marker
   * first and copies the bytes in the background — `applySettings` still paints
   * a `data:` value, so the picture never blinks out mid-migration. The marker
   * key makes the whole pass idempotent.
   */
  private migrateLegacyWallpaper(): void {
    let legacyBackground: string | null
    let legacyValue: string | null
    let done: string | null
    try {
      done = localStorage.getItem(MIGRATED_KEY)
      legacyBackground = localStorage.getItem(BACKGROUND_KEY)
      legacyValue = localStorage.getItem(WALLPAPER_KEY)
    } catch {
      return
    }
    if (done === '1' || legacyBackground !== 'wallpaper') return
    try {
      localStorage.setItem(MIGRATED_KEY, '1')
    } catch {
      /* marker is best-effort: a re-run converges on the same state anyway */
    }

    const value = legacyValue ?? ''
    const isVideo = value.startsWith('data:video/') || value.startsWith('idb:') || value.startsWith('fsa:')
    if (value !== '' && isVideo) {
      writeVideo(value)
      writeMarkerList(CUSTOM_VIDEOS_KEY, [value])
      writeWallpaper('')
      writeBackground('video')
      this.reloadSettings()
      if (this.enabled) this.scheduleApply()
      return
    }
    if (value.startsWith('data:image/')) {
      writeBackground('image')
      // Keep the data URL in place until the blob lands: the render path has a
      // `data:` fallback precisely so the backdrop never goes empty here.
      writeWallpaper(value)
      void (async () => {
        try {
          const blob = await (await fetch(value)).blob()
          const marker = await saveImageBlob(blob)
          if (marker === '') return
          writeWallpaper(marker)
          writeMarkerList(CUSTOM_IMAGES_KEY, [marker])
          this.reloadSettings()
          if (this.enabled) this.scheduleApply()
        } catch {
          /* keep the data URL; it still renders and still survives a restart */
        }
      })()
      return
    }
    // No picture at all (or an unknown shape): land on the image page with the
    // first bundled wallpaper selected, so the page is never a bare backdrop.
    const first = BUILTIN_WALLPAPERS[0]
    writeWallpaper(first === undefined ? '' : `builtin:${first.id}`)
    writeBackground('image')
    this.reloadSettings()
    if (this.enabled) this.scheduleApply()
  }

  /** Current enable state (the settings row mirrors this). */
  getEnabled(): boolean {
    return this.enabled
  }

  /** Current knob values (the settings row mirrors these). */
  getSettings(): AquaSettings {
    return { ...this.settings }
  }

  /** Whether the resolved palette is dark (the brightness knob darkens). */
  getDark(): boolean {
    return this.dark
  }

  /**
   * Whether the resolved palette is dark.
   *
   * The stylesheet splits every scheme-sensitive surface on
   * `body[data-ds-dark-theme]`, so that attribute — not the theme service — is
   * the authority here. Asking the service first used to be fine on a warm
   * page, but a cold boot can mount this layer before the service has resolved
   * the stored preference: it then answered "dark" while the document was
   * light, and applySettings wrote `--dsh-aqua-chat-white: 0` for a light
   * page. The light veil therefore resolved to transparent, exposing the
   * opaque page fill (an all-white conversation area) and making the
   * 会话区不透明度 knob inert — while dark mode, which reads the other
   * variable, kept working. The service is still consulted, but only as a
   * fallback when the document carries no signal at all.
   */
  private resolveScheme(): boolean {
    if (typeof document !== 'undefined') {
      const body = document.body
      if (body !== null && body.isConnected) {
        if (body.hasAttribute('data-ds-dark-theme')) return true
        // A host that marks the scheme with a class (or a differently named
        // attribute) would otherwise read as light here, and the brightness
        // overlay would paint a white veil over dark chrome.
        if (body.classList.contains('dark') || body.classList.contains('dark-theme')) return true
        // No explicit marker: trust the OS, but only while the host itself is
        // in `system` mode — an explicit light choice must stay light.
        if (this.readThemePreference() === 'system') {
          const query = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
            ? window.matchMedia('(prefers-color-scheme: dark)')
            : undefined
          if (query?.matches === true) return true
        }
        return false
      }
    }
    try {
      return this.ctx.theme.getTheme().active.colorScheme === 'dark'
    } catch {
      return activeScheme() === 'dark'
    }
  }

  /** Re-read every knob from localStorage into memory. */
  private reloadSettings(): void {
    try {
      // One-shot cleanup: knobs from reverted iterations never shipped.
      localStorage.removeItem('dsh.ui-aqua.tilt')
      localStorage.removeItem('dsh.ui-aqua.lens')
      localStorage.removeItem('dsh.ui-aqua.fluidTone')
      // The hover-press tilt shipped and was withdrawn: any stored flag is
      // obsolete (the effect re-rasterizes glass panes and blurs text).
      localStorage.removeItem('dsh.ui-aqua.press')
      localStorage.removeItem('dsh.ui-aqua.entrance')
      // The first typography pass wrote its own variables and colours; the
      // host theme service owns those values now, so the leftovers are dead.
      localStorage.removeItem('dsh.ui-aqua.fontFamily')
      localStorage.removeItem('dsh.ui-aqua.fontSizeBase')
      localStorage.removeItem('dsh.ui-aqua.fontWeightBody')
      localStorage.removeItem('dsh.ui-aqua.fontWeightHeading')
      localStorage.removeItem('dsh.ui-aqua.fontSmoothing')
      localStorage.removeItem('dsh.ui-aqua.fontColorPrimary')
      localStorage.removeItem('dsh.ui-aqua.fontColorSecondary')
      // The single brightness knob was split per appearance: move the old value
      // into the half it must have come from (the knob never offered the other
      // half), then drop the legacy key so this migration runs once.
      const legacyBrightness = localStorage.getItem('dsh.ui-aqua.bgBrightness')
      if (legacyBrightness !== null) {
        const legacy = Number(legacyBrightness)
        if (Number.isFinite(legacy)) {
          if (legacy > 50 && localStorage.getItem(NUMERIC_KEYS.bgBrightnessLight) === null) {
            localStorage.setItem(NUMERIC_KEYS.bgBrightnessLight, String(Math.min(100, legacy)))
          }
          if (legacy < 50 && localStorage.getItem(NUMERIC_KEYS.bgBrightnessDark) === null) {
            localStorage.setItem(NUMERIC_KEYS.bgBrightnessDark, String(Math.max(0, legacy)))
          }
        }
        localStorage.removeItem('dsh.ui-aqua.bgBrightness')
      }
      // 背景亮度 moved from 0-100 (middle 50, only the half that fitted the
      // resolved scheme was offered) to a symmetric -100..100 with 0 in the
      // middle, so both appearances can dim AND brighten. The mapping is exact
      // and lossless — 50 → 0, 100 → +100, 0 → -100 — and it runs BEFORE the
      // settings are read below, guarded by its own marker so it happens once.
      // Storage keys stay unchanged: the value keeps belonging to the
      // appearance it was set on, and no other reader has to learn a new name.
      if (localStorage.getItem(BG_SCALE_MARKER) === null) {
        for (const key of ['bgBrightnessLight', 'bgBrightnessDark'] as const) {
          const raw = localStorage.getItem(NUMERIC_KEYS[key])
          if (raw === null) continue
          const old = Number(raw)
          if (Number.isFinite(old)) {
            // Clamp on the way out too: a hand-edited or long-stale value must
            // not land outside the knob's range and then get silently re-clamped
            // into a different reading.
            localStorage.setItem(NUMERIC_KEYS[key], String(Math.min(100, Math.max(-100, Math.round((old - 50) * 2)))))
          }
        }
        localStorage.setItem(BG_SCALE_MARKER, '2')
      }
      // 玻璃亮度 used to be ONE shared number. Splitting it per appearance must
      // not change what is on screen today, so the old value is copied into both
      // halves (identical rendering either way) and the legacy key is dropped.
      if (localStorage.getItem(GLASS_SPLIT_MARKER) === null) {
        const legacyGlass = localStorage.getItem('dsh.ui-aqua.glassBrightness')
        if (legacyGlass !== null) {
          const value = Number(legacyGlass)
          if (Number.isFinite(value)) {
            const clamped = String(Math.min(100, Math.max(-100, Math.round(value))))
            if (localStorage.getItem(NUMERIC_KEYS.glassBrightnessLight) === null) {
              localStorage.setItem(NUMERIC_KEYS.glassBrightnessLight, clamped)
            }
            if (localStorage.getItem(NUMERIC_KEYS.glassBrightnessDark) === null) {
              localStorage.setItem(NUMERIC_KEYS.glassBrightnessDark, clamped)
            }
          }
          localStorage.removeItem('dsh.ui-aqua.glassBrightness')
        }
        localStorage.setItem(GLASS_SPLIT_MARKER, '1')
      }
      // 背景亮度 gained two more slots (image and video). Seed them from the
      // fluid pair so an existing install looks the same until it tunes them.
      if (localStorage.getItem(BG_SOURCE_SPLIT_MARKER) === null) {
        const pairs = [
          ['bgBrightnessLight', 'bgBrightnessImageLight', 'bgBrightnessVideoLight'],
          ['bgBrightnessDark', 'bgBrightnessImageDark', 'bgBrightnessVideoDark'],
        ] as const
        for (const [from, first, second] of pairs) {
          const raw = localStorage.getItem(NUMERIC_KEYS[from])
          if (raw === null) continue
          if (localStorage.getItem(NUMERIC_KEYS[first]) === null) localStorage.setItem(NUMERIC_KEYS[first], raw)
          if (localStorage.getItem(NUMERIC_KEYS[second]) === null) localStorage.setItem(NUMERIC_KEYS[second], raw)
        }
        localStorage.setItem(BG_SOURCE_SPLIT_MARKER, '1')
      }
      // Per-region explanatory knobs moved from "equal to the shipped pair means
      // follow" to an explicit 0. A stored 400 (weight) or 92 (strength) could
      // only have been following — the migration rewrites exactly those to 0, so
      // the rendering is unchanged and a later drag can no longer fall back into
      // following by accident.
      if (localStorage.getItem(REGION_FOLLOW_MARKER) === null) {
        const shipped = { weight: 400, opacity: 92 } as const
        for (const region of REGIONS) {
          const fields = REGION_HINT_FIELDS[region]
          for (const kind of ['weight', 'opacity'] as const) {
            const key = fields[kind]
            const raw = localStorage.getItem(NUMERIC_KEYS[key])
            if (raw === null) continue
            if (Number(raw) === shipped[kind]) localStorage.setItem(NUMERIC_KEYS[key], String(REGION_HINT_FOLLOW))
          }
        }
        localStorage.setItem(REGION_FOLLOW_MARKER, '1')
      }
      // 子菜单不透明度 shipped at 96%, which resolved to a 96% white slab and
      // hid the glass entirely. Map the old default to the new glassy 60%; a
      // value the user deliberately moved away from 96 is left untouched.
      if (localStorage.getItem(MENU_OPACITY_MIGRATION_MARKER) === null) {
        const raw = localStorage.getItem(NUMERIC_KEYS.menuOpacity)
        if (raw !== null && Number(raw) === 96) localStorage.setItem(NUMERIC_KEYS.menuOpacity, '60')
        localStorage.setItem(MENU_OPACITY_MIGRATION_MARKER, '1')
      }
    } catch {
      /* ignore */
    }
    this.settings = {
      blur: readSetting('blur'),
      frost: readSetting('frost'),
      glassBrightnessLight: readSetting('glassBrightnessLight'),
      glassBrightnessDark: readSetting('glassBrightnessDark'),
      fluidHue: readSetting('fluidHue'),
      fluidDepth: readSetting('fluidDepth'),
      bgBrightnessLight: readSetting('bgBrightnessLight'),
      bgBrightnessDark: readSetting('bgBrightnessDark'),
      bgBrightnessImageLight: readSetting('bgBrightnessImageLight'),
      bgBrightnessImageDark: readSetting('bgBrightnessImageDark'),
      bgBrightnessVideoLight: readSetting('bgBrightnessVideoLight'),
      bgBrightnessVideoDark: readSetting('bgBrightnessVideoDark'),
      meshDensity: readSetting('meshDensity'),
      meshScale: readSetting('meshScale'),
      scopeCodeWeight: readSetting('scopeCodeWeight'),
      scopeTerminalWeight: readSetting('scopeTerminalWeight'),
      whaleSize: readSetting('whaleSize'),
      whaleOpacity: readSetting('whaleOpacity'),
      crittersDensity: readSetting('crittersDensity'),
      crittersScale: readSetting('crittersScale'),
      chatAlpha: readSetting('chatAlpha'),
      background: readBackground(),
      wallpaper: readWallpaper(),
      video: readVideo(),
      customImages: readMarkerList(CUSTOM_IMAGES_KEY),
      customVideos: readMarkerList(CUSTOM_VIDEOS_KEY),
      whale: readWhale(),
  textHalo: readTextHalo(),
      critters: readCritters(),
      mesh: readMesh(),
      spotlight: readSpotlight(),
      spotlightSource: readSpotlightSource(),
      fluidMotion: readBoolFlag(FLUID_MOTION_KEY),
      ambientBreathe: readBoolFlag(AMBIENT_BREATHE_KEY),
      liquidMotion: readBoolFlag(LIQUID_MOTION_KEY),
      edgeFlow: readBoolFlag(EDGE_FLOW_KEY),
      uiMotion: readBoolFlag(UI_MOTION_KEY),
      menuOpacity: readSetting('menuOpacity'),
      wallpaperBlur: readSetting('wallpaperBlur'),
      wallpaperFrost: readSetting('wallpaperFrost'),
      videoBlur: readSetting('videoBlur'),
      videoBrightness: readSetting('videoBrightness'),
      ...this.readThemeTypography(),
      fontText: readStringSetting('fontText'),
      fontCode: readStringSetting('fontCode'),
      fontTerminal: readStringSetting('fontTerminal'),
      meshInk: readStringSetting('meshInk'),
      scopeCodeInk: readStringSetting('scopeCodeInk'),
      scopeTerminalInk: readStringSetting('scopeTerminalInk'),
      whaleInk: readStringSetting('whaleInk'),
      critterInk: readStringSetting('critterInk'),
      hintColor: readStringSetting('hintColor'),
      blurChat: readSetting('blurChat'),
      blurPages: readSetting('blurPages'),
      blurMenu: readSetting('blurMenu'),
      blurSettings: readSetting('blurSettings'),
      hintWeightSidebar: readSetting('hintWeightSidebar'),
      hintOpacitySidebar: readSetting('hintOpacitySidebar'),
      hintColorSidebar: readStringSetting('hintColorSidebar'),
      hintWeightHeader: readSetting('hintWeightHeader'),
      hintOpacityHeader: readSetting('hintOpacityHeader'),
      hintColorHeader: readStringSetting('hintColorHeader'),
      hintWeightChat: readSetting('hintWeightChat'),
      hintOpacityChat: readSetting('hintOpacityChat'),
      hintColorChat: readStringSetting('hintColorChat'),
      hintWeightComposer: readSetting('hintWeightComposer'),
      hintOpacityComposer: readSetting('hintOpacityComposer'),
      hintColorComposer: readStringSetting('hintColorComposer'),
      chatColor: readStringSetting('chatColor'),
      lineHeight: readSetting('lineHeight'),
      weightBody: readSetting('weightBody'),
      weightHeading: readSetting('weightHeading'),
      weightBodySidebar: readSetting('weightBodySidebar'),
      weightHeadingSidebar: readSetting('weightHeadingSidebar'),
      weightBodyHeader: readSetting('weightBodyHeader'),
      weightHeadingHeader: readSetting('weightHeadingHeader'),
      weightBodyChat: readSetting('weightBodyChat'),
      weightHeadingChat: readSetting('weightHeadingChat'),
      weightBodyComposer: readSetting('weightBodyComposer'),
      weightHeadingComposer: readSetting('weightHeadingComposer'),
      hintWeight: readSetting('hintWeight'),
      hintOpacity: readSetting('hintOpacity'),
      hintFont: readStringSetting('hintFont'),
      palette: readStringSetting('palette'),
      paletteOff: readStringSetting('paletteOff'),
      preference: this.readThemePreference(),
    }
  }

  /** Flip the layer: persist, then apply or retract every owned effect. */
  setEnabled(value: boolean): void {
    if (value === this.enabled) return
    this.enabled = value
    writeEnabled(value)
    this.sync()
  }

  /**
   * Restore every glass-theme setting to its shipped default: host fonts and
   * font sizes go back to the host's own, appearance returns to 跟随系统, and
   * every persisted knob is dropped (the enable flag and the user's wallpaper /
   * video catalogues are kept), then the layer rebuilds from the defaults.
   */
  resetAll(): void {
    for (const role of ['text', 'code', 'terminal'] as const) {
      try {
        this.ctx.theme.setFontFamily(role, '')
      } catch {
        /* host refused — the empty persisted value still lets the panel show default */
      }
      try {
        this.ctx.theme.setFontSize(role, FONT_SIZE_SPECS[role].default)
      } catch {
        /* host refused — refreshThemeTypography below keeps the reported value */
      }
    }
    try {
      this.ctx.theme.setTheme('system')
    } catch {
      /* host keeps its own preference; reloadSettings reads what is in force */
    }
    try {
      const keep = new Set<string>([
        AQUA_ENABLED_KEY,
        CUSTOM_IMAGES_KEY,
        CUSTOM_VIDEOS_KEY,
        MIGRATED_KEY,
        BG_SCALE_MARKER,
        GLASS_SPLIT_MARKER,
        BG_SOURCE_SPLIT_MARKER,
        REGION_FOLLOW_MARKER,
        MENU_OPACITY_MIGRATION_MARKER,
      ])
      const drop: string[] = []
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i)
        if (key !== null && key.startsWith('dsh.ui-aqua.') && !keep.has(key)) drop.push(key)
      }
      for (const key of drop) localStorage.removeItem(key)
    } catch {
      /* in-memory reset still applies for this tab */
    }
    this.reloadSettings()
    this.dark = this.resolveScheme()
    if (this.enabled) {
      this.scheduleApply()
      this.refreshThemeTypography()
    }
  }

  /** Set the glass blur radius (px). */
  setBlur(value: number): void {
    const next = clampSetting('blur', value)
    if (next === this.settings.blur) return
    this.settings.blur = next
    writeSetting('blur', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the glass frost amount (0-100). */
  setFrost(value: number): void {
    const next = clampSetting('frost', value)
    if (next === this.settings.frost) return
    this.settings.frost = next
    writeSetting('frost', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the glass brightness (-100..100, 0 = off). Right brightens on light
   *  and dims on dark — see applySettings for the mapping. Each appearance keeps
   *  its own value. */
  setGlassBrightness(value: number): void {
    const key = this.dark ? 'glassBrightnessDark' : 'glassBrightnessLight'
    const next = clampSetting(key, value)
    if (next === this.settings[key]) return
    this.settings[key] = next
    writeSetting(key, next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the fluid hue (degrees, continuous). */
  setFluidHue(value: number): void {
    const next = clampSetting('fluidHue', value)
    if (next === this.settings.fluidHue) return
    this.settings.fluidHue = next
    writeSetting('fluidHue', next)
    if (this.enabled) {
      this.scheduleApply()
      this.applyFluidPalettes()
    }
  }

  /** Set the fluid depth (0-100, continuous: deep ↔ pale). */
  setFluidDepth(value: number): void {
    const next = clampSetting('fluidDepth', value)
    if (next === this.settings.fluidDepth) return
    this.settings.fluidDepth = next
    writeSetting('fluidDepth', next)
    if (this.enabled) this.applyFluidPalettes()
  }

  /** Set the background brightness (-100..100: 0 = off, <0 dims, >0 brightens). */
  setBgBrightness(value: number): void {
    // Each backdrop source AND each appearance keeps its OWN value: the same
    // slider serves all of them, and one shared field would silently throw the
    // other slots away whenever 外观 or the backdrop source changed.
    const key = BG_BRIGHTNESS_FIELDS[this.settings.background][this.dark ? 'dark' : 'light']
    const next = clampSetting(key, value)
    if (next === this.settings[key]) return
    this.settings[key] = next
    writeSetting(key, next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the backdrop source (fluid board or custom wallpaper). */
  setBackground(value: BackgroundSource): void {
    if (value === this.settings.background) return
    this.settings.background = value
    writeBackground(value)
    // Switching to the picture page with nothing chosen would show a bare
    // backdrop with no explanation; open on the first bundled wallpaper instead.
    if (value === 'image' && this.settings.wallpaper === '') {
      const first = BUILTIN_WALLPAPERS[0]
      if (first !== undefined) {
        this.settings.wallpaper = `builtin:${first.id}`
        writeWallpaper(this.settings.wallpaper)
        this.releaseImageObjectUrl()
      }
    }
    if (this.enabled) this.scheduleApply()
  }

  /** Point the image backdrop at a marker ('' clears it).
   *
   *  Switching images never touches stored blobs: a user image may still be in
   *  the list, and deleting a blob the list still points at would leave a card
   *  that renders as a blank square. Deletion happens only in
   *  {@link removeCustomImages}. */
  setWallpaper(value: string): void {
    if (value === this.settings.wallpaper) return
    this.settings.wallpaper = value
    writeWallpaper(value)
    this.releaseImageObjectUrl()
    if (this.enabled) this.scheduleApply()
  }

  /** Point the video backdrop at a marker ('' clears it). Same rule as
   *  {@link setWallpaper}: switching never deletes the blob behind it. */
  setVideo(value: string): void {
    if (value === this.settings.video) return
    this.settings.video = value
    writeVideo(value)
    if (this.videoBlobId !== undefined && !value.startsWith('idb:')) {
      // The <video> is about to unmount; drop the object URL with it so a long
      // session does not leak one blob URL per switch.
      if (this.videoObjectUrl !== undefined) URL.revokeObjectURL(this.videoObjectUrl)
      this.videoObjectUrl = undefined
      this.videoBlobId = undefined
    }
    if (this.enabled) this.scheduleApply()
  }

  /* ---------------------------------------------------- user wallpaper CRUD */

  /**
   * Import one picture into the user's wallpaper list and make it current.
   *
   * The picture arrives as a data URL because the picker already downscales it;
   * it is immediately turned back into a Blob so the bytes land in IndexedDB
   * and never in the 5MB localStorage quota.
   */
  async addCustomImage(dataUrl: string): Promise<boolean> {
    let blob: Blob
    try {
      blob = await (await fetch(dataUrl)).blob()
    } catch {
      return false
    }
    const marker = await saveImageBlob(blob)
    if (marker === '') return false
    this.settings.customImages = [...this.settings.customImages, marker]
    writeMarkerList(CUSTOM_IMAGES_KEY, this.settings.customImages)
    this.setWallpaper(marker)
    return true
  }

  /** Delete the given user images (bundled ones are constants and never listed). */
  removeCustomImages(markers: string[]): void {
    const drop = new Set(markers)
    if (drop.size === 0) return
    for (const marker of drop) {
      if (marker.startsWith('img:')) void deleteImageBlob(marker.slice(4))
    }
    this.settings.customImages = this.settings.customImages.filter(item => !drop.has(item))
    writeMarkerList(CUSTOM_IMAGES_KEY, this.settings.customImages)
    if (drop.has(this.settings.wallpaper)) {
      // Fall back to the first bundled wallpaper so the backdrop never ends up
      // empty just because the active picture was the one deleted.
      this.setWallpaper(BUILTIN_WALLPAPERS[0]?.id !== undefined ? `builtin:${BUILTIN_WALLPAPERS[0].id}` : '')
    }
  }

  /**
   * Import one video, capture its first frame as a cover, list it and make it
   * current. Capped at three: each clip is tens of megabytes in IndexedDB and
   * the grid is three columns wide.
   */
  async addCustomVideo(file: Blob): Promise<'ok' | 'full' | 'failed'> {
    if (this.settings.customVideos.length >= MAX_CUSTOM_VIDEOS) return 'full'
    const marker = await saveVideoBlob(file)
    if (marker === '') return 'failed'
    const cover = await extractVideoCover(file, COVER_WIDTH, COVER_HEIGHT)
    if (cover !== null) void saveVideoCover(marker.slice(4), cover)
    this.settings.customVideos = [...this.settings.customVideos, marker]
    writeMarkerList(CUSTOM_VIDEOS_KEY, this.settings.customVideos)
    this.setVideo(marker)
    return 'ok'
  }

  /** Delete the given user videos together with their cover frames. */
  removeCustomVideos(markers: string[]): void {
    const drop = new Set(markers)
    if (drop.size === 0) return
    for (const marker of drop) {
      if (marker.startsWith('idb:')) {
        const id = marker.slice(4)
        void deleteVideoBlob(id)
        void deleteVideoCover(id)
      }
      if (marker.startsWith('fsa:')) void deleteVideoHandle()
    }
    this.settings.customVideos = this.settings.customVideos.filter(item => !drop.has(item))
    writeMarkerList(CUSTOM_VIDEOS_KEY, this.settings.customVideos)
    if (drop.has(this.settings.video)) this.setVideo('')
  }

  /** Drop the object URL backing the current user image (safe when absent). */
  private releaseImageObjectUrl(): void {
    if (this.imageObjectUrl !== undefined) URL.revokeObjectURL(this.imageObjectUrl)
    this.imageObjectUrl = undefined
    this.imageObjectId = undefined
  }

  /** Set the particle-whale flag (chat-area center decoration). */
  setWhale(value: boolean): void {
    if (value === this.settings.whale) return
    this.settings.whale = value
    writeWhale(value)
    if (this.enabled) this.syncWhale()
  }

  /** Set the ambient marine-life flag (fish / bubbles / plankton). */
  setCritters(value: boolean): void {
    if (value === this.settings.critters) return
    this.settings.critters = value
    writeCritters(value)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the interactive-mesh flag (dot-grid decoration). */
  setMesh(value: boolean): void {
    if (value === this.settings.mesh) return
    this.settings.mesh = value
    writeMesh(value)
    if (this.enabled) this.syncMesh()
  }

  /** Set the mesh grid density (0-100; higher = tighter pitch). */
  setMeshDensity(value: number): void {
    const next = clampSetting('meshDensity', value)
    if (next === this.settings.meshDensity) return
    this.settings.meshDensity = next
    writeSetting('meshDensity', next)
    if (this.enabled) this.syncDecorConfig()
  }

  /** Set the mesh dot scale (60-140%, 100 = shipped). */
  setMeshScale(value: number): void {
    const next = clampSetting('meshScale', value)
    if (next === this.settings.meshScale) return
    this.settings.meshScale = next
    writeSetting('meshScale', next)
    if (this.enabled) this.syncDecorConfig()
  }

  /** Set the mesh ink preset ('' = follow the resolved scheme). */
  setMeshInk(id: string): void {
    if (id === this.settings.meshInk) return
    this.settings.meshInk = id
    writeStringSetting('meshInk', id)
    if (this.enabled) this.syncDecorConfig()
  }

  /** Set the particle-whale size (60-140%, 100 = shipped). */
  setWhaleSize(value: number): void {
    const next = clampSetting('whaleSize', value)
    if (next === this.settings.whaleSize) return
    this.settings.whaleSize = next
    writeSetting('whaleSize', next)
    if (this.enabled) this.syncDecorConfig()
  }

  /** Set the particle-whale opacity (0-100%, 100 = shipped). */
  setWhaleOpacity(value: number): void {
    const next = clampSetting('whaleOpacity', value)
    if (next === this.settings.whaleOpacity) return
    this.settings.whaleOpacity = next
    writeSetting('whaleOpacity', next)
    if (this.enabled) this.syncDecorConfig()
  }

  /** Set the particle-whale ink preset ('' = follow the resolved scheme). */
  setWhaleInk(id: string): void {
    if (id === this.settings.whaleInk) return
    this.settings.whaleInk = id
    writeStringSetting('whaleInk', id)
    if (this.enabled) this.syncDecorConfig()
  }

  /** Set the critter density (0-100; the three fish always stay). */
  setCrittersDensity(value: number): void {
    const next = clampSetting('crittersDensity', value)
    if (next === this.settings.crittersDensity) return
    this.settings.crittersDensity = next
    writeSetting('crittersDensity', next)
    if (this.enabled) this.syncDecorConfig()
  }

  /** Set the critter size (60-140%, 100 = shipped). */
  setCrittersScale(value: number): void {
    const next = clampSetting('crittersScale', value)
    if (next === this.settings.crittersScale) return
    this.settings.crittersScale = next
    writeSetting('crittersScale', next)
    if (this.enabled) this.syncDecorConfig()
  }

  /** Set the critter ink preset ('' = follow the host colour). */
  setCritterInk(id: string): void {
    if (id === this.settings.critterInk) return
    this.settings.critterInk = id
    writeStringSetting('critterInk', id)
    if (this.enabled) this.syncDecorConfig()
  }

  /** Set the code-block ink preset ('' = follow the text colour). */
  setScopeCodeInk(id: string): void {
    if (id === this.settings.scopeCodeInk) return
    this.settings.scopeCodeInk = id
    writeStringSetting('scopeCodeInk', id)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the code-block weight (0 = follow the host). */
  setScopeCodeWeight(value: number): void {
    const next = clampSetting('scopeCodeWeight', value)
    if (next === this.settings.scopeCodeWeight) return
    this.settings.scopeCodeWeight = next
    writeSetting('scopeCodeWeight', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the terminal ink preset ('' = follow the host). */
  setScopeTerminalInk(id: string): void {
    if (id === this.settings.scopeTerminalInk) return
    this.settings.scopeTerminalInk = id
    writeStringSetting('scopeTerminalInk', id)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the terminal weight (0 = follow the host). */
  setScopeTerminalWeight(value: number): void {
    const next = clampSetting('scopeTerminalWeight', value)
    if (next === this.settings.scopeTerminalWeight) return
    this.settings.scopeTerminalWeight = next
    writeSetting('scopeTerminalWeight', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the wallpaper text halo (readability aid, wallpaper states only). */
  setTextHalo(value: boolean): void {
    if (value === this.settings.textHalo) return
    this.settings.textHalo = value
    writeTextHalo(value)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the cursor-spotlight flag (pointer-tracking glass glow). */
  setSpotlight(value: boolean): void {
    if (value === this.settings.spotlight) return
    this.settings.spotlight = value
    writeSpotlight(value)
    if (this.enabled) this.scheduleApply()
  }

  /** Pick where the cursor glow's colour comes from (fluid hue / palette accent). */
  setSpotlightSource(value: SpotlightColorSource): void {
    if (value === this.settings.spotlightSource) return
    this.settings.spotlightSource = value
    writeSpotlightSource(value)
    if (this.enabled) this.scheduleApply()
  }

  /** Fluid board animation (off → static frame, no shader loop). */
  setFluidMotion(value: boolean): void {
    if (value === this.settings.fluidMotion) return
    this.settings.fluidMotion = value
    writeBoolFlag(FLUID_MOTION_KEY, value)
    if (this.enabled) this.scheduleApply()
  }

  /** Ambient gradient breathing animation. */
  setAmbientBreathe(value: boolean): void {
    if (value === this.settings.ambientBreathe) return
    this.settings.ambientBreathe = value
    writeBoolFlag(AMBIENT_BREATHE_KEY, value)
    if (this.enabled) this.scheduleApply()
  }

  /** Liquid capsule travel and refraction on selection changes. */
  setLiquidMotion(value: boolean): void {
    if (value === this.settings.liquidMotion) return
    this.settings.liquidMotion = value
    writeBoolFlag(LIQUID_MOTION_KEY, value)
    if (this.enabled) this.scheduleApply()
  }

  /** Continuous edge-light flow on selected pills / sidebar rows. */
  setEdgeFlow(value: boolean): void {
    if (value === this.settings.edgeFlow) return
    this.settings.edgeFlow = value
    writeBoolFlag(EDGE_FLOW_KEY, value)
    if (this.enabled) this.scheduleApply()
  }

  /** Short UI transitions (category flow-in, jelly chips, dialog entrance). */
  setUiMotion(value: boolean): void {
    if (value === this.settings.uiMotion) return
    this.settings.uiMotion = value
    writeBoolFlag(UI_MOTION_KEY, value)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the submenu surface opacity (0-100). */
  setMenuOpacity(value: number): void {
    const next = clampSetting('menuOpacity', value)
    if (next === this.settings.menuOpacity) return
    this.settings.menuOpacity = next
    writeSetting('menuOpacity', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the chat surface veil (0-100: 0 = backdrop untouched, 100 = opaque chat slab). */
  setChatAlpha(value: number): void {
    const next = clampSetting('chatAlpha', value)
    if (next === this.settings.chatAlpha) return
    this.settings.chatAlpha = next
    writeSetting('chatAlpha', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the wallpaper blur radius (px). */
  setWallpaperBlur(value: number): void {
    const next = clampSetting('wallpaperBlur', value)
    if (next === this.settings.wallpaperBlur) return
    this.settings.wallpaperBlur = next
    writeSetting('wallpaperBlur', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the wallpaper frost veil (0-100). */
  setWallpaperFrost(value: number): void {
    const next = clampSetting('wallpaperFrost', value)
    if (next === this.settings.wallpaperFrost) return
    this.settings.wallpaperFrost = next
    writeSetting('wallpaperFrost', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the video wallpaper blur radius (px). */
  setVideoBlur(value: number): void {
    const next = clampSetting('videoBlur', value)
    if (next === this.settings.videoBlur) return
    this.settings.videoBlur = next
    writeSetting('videoBlur', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the video wallpaper brightness (0-100, 100 = fully lit). */
  setVideoBrightness(value: number): void {
    const next = clampSetting('videoBrightness', value)
    if (next === this.settings.videoBrightness) return
    this.settings.videoBrightness = next
    writeSetting('videoBrightness', next)
    if (this.enabled) this.scheduleApply()
  }

  /* ---------- Typography ---------- */

  /**
   * Read the host's current font sizes and families — the single source of
   * truth for everything the panel shows in the font group.
   * @returns the mirrored typography fields.
   */
  private readThemeTypography(): Pick<AquaSettings, 'fontSizeText' | 'fontSizeCode' | 'fontSizeTerminal'> {
    const defaults = {
      fontSizeText: FONT_SIZE_SPECS.text.default,
      fontSizeCode: FONT_SIZE_SPECS.code.default,
      fontSizeTerminal: FONT_SIZE_SPECS.terminal.default,
    }
    try {
      const theme = this.ctx.theme.getTheme()
      return {
        fontSizeText: theme.fontSizes?.text ?? FONT_SIZE_SPECS.text.default,
        fontSizeCode: theme.fontSizes?.code ?? FONT_SIZE_SPECS.code.default,
        fontSizeTerminal: theme.fontSizes?.terminal ?? FONT_SIZE_SPECS.terminal.default,
      }
    } catch {
      return defaults
    }
  }

  /** Re-read the host typography after 设置 changed it (or after our own write). */
  refreshThemeTypography(): void {
    let sizes: { text?: number, code?: number, terminal?: number } | undefined
    try {
      sizes = this.ctx.theme.getTheme()?.fontSizes
    } catch {
      sizes = undefined
    }
    // A role the host does not report keeps the value in force. Falling back to
    // the shipped default here reset the user's size on every apply.
    const next = {
      fontSizeText: sizes?.text ?? this.settings.fontSizeText,
      fontSizeCode: sizes?.code ?? this.settings.fontSizeCode,
      fontSizeTerminal: sizes?.terminal ?? this.settings.fontSizeTerminal,
    }
    const same = next.fontSizeText === this.settings.fontSizeText
      && next.fontSizeCode === this.settings.fontSizeCode
      && next.fontSizeTerminal === this.settings.fontSizeTerminal
    if (same) return
    this.settings = { ...this.settings, ...next }
    if (this.enabled) this.scheduleApply()
  }

  /**
   * Read the host's appearance preference (the value 设置 → 外观 shows).
   * @returns light, dark, or system when the host reports something unusable.
   */
  private readThemePreference(): 'light' | 'dark' | 'system' {
    try {
      const preference = this.ctx.theme.getTheme()?.preference
      return preference === 'light' || preference === 'dark' ? preference : 'system'
    } catch {
      return 'system'
    }
  }

  /**
   * Switch the appearance through the host theme service — byte-for-byte the
   * same effect as changing it in 设置 → 外观 (one field, one publish).
   * @param id - light, dark, or system.
   */
  setThemePreference(id: 'light' | 'dark' | 'system'): void {
    try {
      this.ctx.theme.setTheme(id)
    } catch {
      /* host refused the id — the panel keeps whatever the host reports */
    }
    this.settings.preference = this.readThemePreference()
    this.dark = this.resolveScheme()
    if (this.enabled) this.scheduleApply()
  }

  /**
   * Write one role's font stack through the host theme service.
   * @param role - font role.
   * @param stack - CSS font-family stack; empty restores the host stack.
   */
  private writeFontRole(role: FontRole, stack: string): void {
    const key = role === 'text' ? 'fontText' : role === 'code' ? 'fontCode' : role === 'terminal' ? 'fontTerminal' : undefined
    if (key !== undefined) {
      this.settings[key] = stack
      writeStringSetting(key, stack)
    }
    // The host is the write path: setFontFamily persists the list and
    // republishes --dsh-font-family-{role} on <body>, which is exactly the
    // variable the token sheet expands into every consumer (and the one the
    // override layer above defers to). 设置 → 字体 shows the same value.
    try {
      this.ctx.theme.setFontFamily(role, stack)
    } catch (error) {
      // The host refused (unknown role / unreadable list). The saved copy still
      // drives this panel's dropdown, so the refusal must not pass silently.
      console.warn('[aqua] the host refused a font-family write', role, stack, error)
    }
    if (this.enabled) this.scheduleApply()
  }

  /** Pick the conversation font (a theme-service write, identical to 设置). */
  setFontText(stack: string): void {
    this.writeFontRole('text', stack)
  }

  /** Pick the conversation-only ink (empty = follow the font colour scheme). */
  setChatColor(id: string): void {
    if (id === this.settings.chatColor) return
    this.settings.chatColor = id
    writeStringSetting('chatColor', id)
    if (this.enabled) this.scheduleApply()
  }

  /** Pick the code-block font. */
  setFontCode(stack: string): void {
    this.writeFontRole('code', stack)
  }

  /** Pick the terminal font (the third role the host publishes). */
  setFontTerminal(stack: string): void {
    this.writeFontRole('terminal', stack)
  }

  /**
   * Set one role's font size through the host theme service (range enforced there).
   * @param role - font role.
   * @param px - requested size; clamped to the role's host range and rounded.
   */
  setFontSizeRole(role: FontRole, px: number): void {
    const spec = FONT_SIZE_SPECS[role]
    const next = Math.round(Math.min(spec.max, Math.max(spec.min, px)))
    const field = role === 'text' ? 'fontSizeText' : role === 'code' ? 'fontSizeCode' : 'fontSizeTerminal'
    // A slider drag fires once per pixel; the host write plus read-back is not
    // free, and an unchanged value is a guaranteed no-op.
    if (next === this.settings[field]) return
    try {
      this.ctx.theme.setFontSize(role, next)
    } catch (error) {
      // The host refused (role unknown / range rejected). The read-back below
      // leaves the knob on the value actually in force — the only honest answer
      // — but the refusal itself must not vanish silently.
      console.warn('[aqua] the host refused a font-size write', role, next, error)
    }
    this.refreshThemeTypography()
  }

  /**
   * Set one region's weight. 0 means "follow the global body/heading knob", so
   * moving the global slider still lands on regions the user never overrode.
   * @param region - layout region key.
   * @param kind - body text or heading text.
   * @param value - 0 (follow) or 300-800.
   */
  setRegionWeight(region: RegionKey, kind: 'body' | 'heading', value: number): void {
    const field = REGION_WEIGHT_FIELDS[region][kind]
    const next = clampSetting(field, value)
    if (next === this.settings[field]) return
    this.settings[field] = next
    writeSetting(field, next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the conversation-detail blur radius (px). */
  setBlurChat(value: number): void {
    const next = clampSetting('blurChat', value)
    if (next === this.settings.blurChat) return
    this.settings.blurChat = next
    writeSetting('blurChat', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the menu-page / feature-page blur radius (px). */
  setBlurPages(value: number): void {
    const next = clampSetting('blurPages', value)
    if (next === this.settings.blurPages) return
    this.settings.blurPages = next
    writeSetting('blurPages', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the submenu/popup glass blur radius (px); -1 follows the global blur. */
  setBlurMenu(value: number): void {
    const next = clampSetting('blurMenu', value)
    if (next === this.settings.blurMenu) return
    this.settings.blurMenu = next
    writeSetting('blurMenu', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the settings-dialog glass blur radius (px); -1 follows the global blur. */
  setBlurSettings(value: number): void {
    const next = clampSetting('blurSettings', value)
    if (next === this.settings.blurSettings) return
    this.settings.blurSettings = next
    writeSetting('blurSettings', next)
    if (this.enabled) this.scheduleApply()
  }

  /**
   * Set one region's explanatory-text weight or strength.
   * @param region - layout region key.
   * @param kind - weight or opacity.
   * @param value - 300-800 for weight, 40-100 for opacity.
   */
  setRegionHintNumber(region: RegionKey, kind: 'weight' | 'opacity', value: number): void {
    const field = REGION_HINT_FIELDS[region][kind]
    const next = clampSetting(field, value)
    if (next === this.settings[field]) return
    this.settings[field] = next
    writeSetting(field, next)
    if (this.enabled) this.scheduleApply()
  }

  /**
   * Set one region's explanatory-text colour preset.
   * @param region - layout region key.
   * @param id - preset id (empty = follow the global explanatory colour).
   */
  setRegionHintColor(region: RegionKey, id: string): void {
    const field = REGION_HINT_FIELDS[region].color
    if (id === this.settings[field]) return
    this.settings[field] = id
    writeStringSetting(field, id)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the explanatory-text weight (300-800). */
  setHintWeight(value: number): void {
    const next = clampSetting('hintWeight', value)
    if (next === this.settings.hintWeight) return
    this.settings.hintWeight = next
    writeSetting('hintWeight', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the explanatory-text strength (40-100: 100 = as strong as body text). */
  setHintOpacity(value: number): void {
    const next = clampSetting('hintOpacity', value)
    if (next === this.settings.hintOpacity) return
    this.settings.hintOpacity = next
    writeSetting('hintOpacity', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the explanatory-text font stack (empty = follow the body font). */
  setHintFont(stack: string): void {
    if (stack === this.settings.hintFont) return
    this.settings.hintFont = stack
    writeStringSetting('hintFont', stack)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the explanatory-text colour preset (empty = follow the scheme). */
  setHintColor(id: string): void {
    if (id === this.settings.hintColor) return
    this.settings.hintColor = id
    writeStringSetting('hintColor', id)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the line-height multiplier (1.0-2.5, 1.5 = the host rhythm). */
  setLineHeight(value: number): void {
    const next = clampSetting('lineHeight', value)
    if (next === this.settings.lineHeight) return
    this.settings.lineHeight = next
    writeSetting('lineHeight', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the body font weight (300-800). */
  setWeightBody(value: number): void {
    const next = clampSetting('weightBody', value)
    if (next === this.settings.weightBody) return
    this.settings.weightBody = next
    writeSetting('weightBody', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Set the heading font weight (400-800). */
  setWeightHeading(value: number): void {
    const next = clampSetting('weightHeading', value)
    if (next === this.settings.weightHeading) return
    this.settings.weightHeading = next
    writeSetting('weightHeading', next)
    if (this.enabled) this.scheduleApply()
  }

  /** Switch one palette channel on or off (off = hand its tokens back). */
  setPaletteChannel(id: string, enabled: boolean): void {
    const off = this.settings.paletteOff === '' ? [] : this.settings.paletteOff.split(',')
    const next = off.filter(entry => entry !== id)
    if (!enabled) next.push(id)
    const value = next.filter(entry => entry !== '').join(',')
    if (value === this.settings.paletteOff) return
    this.settings.paletteOff = value
    writeStringSetting('paletteOff', value)
    if (this.enabled) this.applyPaletteTokens()
  }

  /** Pick a text-colour palette (each palette carries its own light/dark pair). */
  setPalette(id: string): void {
    if (id === this.settings.palette) return
    this.settings.palette = id
    writeStringSetting('palette', id)
    if (this.enabled) this.scheduleApply()
  }

  /* ---------- Typography resets (back to the host defaults) ---------- */

  /** Restore the conversation font to the host stack. */
  resetFontText(): void {
    this.writeFontRole('text', '')
  }

  /** Restore the code font to the host stack. */
  resetFontCode(): void {
    this.writeFontRole('code', '')
  }

  /**
   * Restore one role's size to the host default.
   * @param role - font role.
   */
  resetFontSizeRole(role: FontRole): void {
    this.setFontSizeRole(role, FONT_SIZE_SPECS[role].default)
  }

  /** Restore every region to "follow the global weight". */
  resetRegionWeights(): void {
    for (const region of REGIONS) {
      for (const kind of ['body', 'heading'] as const) this.setRegionWeight(region, kind, 0)
    }
  }

  /**
   * Restore ONE region to defaults: weights back to "follow global" and the
   * explanatory trio back to the shipped values. The per-region reset button
   * used to reset every region at once, which read as "nothing happened".
   * @param region - layout region key.
   */
  resetRegion(region: RegionKey): void {
    this.setRegionWeight(region, 'body', 0)
    this.setRegionWeight(region, 'heading', 0)
    this.setRegionHintNumber(region, 'weight', REGION_HINT_FOLLOW)
    this.setRegionHintNumber(region, 'opacity', REGION_HINT_FOLLOW)
    this.setRegionHintColor(region, '')
  }

  /** Restore every region's explanatory-text knobs. */
  resetRegionHints(): void {
    for (const region of REGIONS) {
      this.setRegionHintNumber(region, 'weight', REGION_HINT_FOLLOW)
      this.setRegionHintNumber(region, 'opacity', REGION_HINT_FOLLOW)
      this.setRegionHintColor(region, '')
    }
  }

  /** Restore the explanatory-text knobs to their shipped values. */
  resetHint(): void {
    this.setHintWeight(SETTINGS_DEFAULTS.hintWeight)
    this.setHintOpacity(SETTINGS_DEFAULTS.hintOpacity)
    this.setHintFont(SETTINGS_DEFAULTS.hintFont)
    this.setHintColor(SETTINGS_DEFAULTS.hintColor)
  }

  /** Restore the line-height multiplier. */
  resetLineHeight(): void {
    this.setLineHeight(SETTINGS_DEFAULTS.lineHeight)
  }

  /** Restore both font weights. */
  resetWeights(): void {
    this.setWeightBody(SETTINGS_DEFAULTS.weightBody)
    this.setWeightHeading(SETTINGS_DEFAULTS.weightHeading)
  }

  /** Drop the colour override and follow the theme tokens again. */
  resetPalette(): void {
    this.setPalette('theme')
  }

  /**
   * Push the selected palette onto the theme override stack. Every palette
   * carries a light AND a dark value, so flipping 外观 re-resolves it with no
   * listener of our own. Following the theme drops the layer entirely.
   */
  private applyPaletteTokens(): void {
    // RE-ENTRANCY: theme.overrideTokens() publishes SYNCHRONOUSLY (the service
    // does `emit('theme/change')` inside publish()), and our own theme/change
    // listener calls applySettings() again from inside that emit. The palette id
    // is therefore recorded BEFORE the call so the nested run bails out here —
    // keying the guard on paletteDisposer instead deadlocks the boot: that field
    // is only assigned after overrideTokens() returns, i.e. never during emit.
    const paletteKey = `${this.settings.palette}|${this.settings.paletteOff}`
    // The channel set is part of the identity: toggling one has to rebuild the
    // layer, exactly like picking another scheme.
    if (this.appliedPalette === paletteKey) return
    const tokens = paletteTokens(findPalette(this.settings.palette), this.settings.paletteOff === '' ? [] : this.settings.paletteOff.split(','))
    this.appliedPalette = paletteKey
    this.paletteDisposer?.()
    this.paletteDisposer = undefined
    if (Object.keys(tokens).length === 0) return
    this.paletteDisposer = this.ctx.theme.overrideTokens(PALETTE_SOURCE, tokens)
  }

  /**
   * Push the explanatory-text colour onto the theme override stack.
   *
   * The class-based CSS route did nothing in the real UI — the small copy does
   * not carry any of the class names we guessed and its colour comes from the
   * `label-tertiary` / `label-caption` tokens. Overriding those two tokens is
   * the only route that actually reaches every explanatory surface (hints,
   * timestamps, tool summaries, panel notes).
   */
  private applyHintColorTokens(): void {
    // Re-entrancy: overrideTokens publishes synchronously; record the id first.
    if (this.appliedHintColor === this.settings.hintColor) return
    this.appliedHintColor = this.settings.hintColor
    const light = hintColorValue(this.settings.hintColor, false)
    const dark = hintColorValue(this.settings.hintColor, true)
    this.hintColorDisposer?.()
    this.hintColorDisposer = undefined
    if (light === '' || dark === '') return
    this.hintColorDisposer = this.ctx.theme.overrideTokens(HINT_COLOR_SOURCE, {
      '--dsw-alias-label-tertiary': { light, dark },
      '--dsw-alias-label-caption': { light, dark },
    })
  }

  /**
   * Mark explanatory-text nodes with `data-dsh-aqua-hint="<region>"`.
   *
   * Colour and strength reach these nodes through the label tokens, so they
   * cover whatever the host paints with them. Font-weight has no token, so the
   * only way to reach the SAME set is to find the nodes that render in the
   * explanatory colour and tag them; CSS then applies the weight by attribute.
   *
   * The previous version re-ran `querySelectorAll("*")` over every region on
   * every mutation and called `getComputedStyle()` on each element — on a long
   * transcript that is thousands of forced style resolutions every 400 ms. Now
   * the first pass scans once, the observer only queues the nodes it added, and
   * region colours are probed once per apply instead of once per pass.
   */
  private stampHintNodes(): void {
    if (this.hintStampTimer !== undefined) return
    this.hintStampTimer = window.setTimeout(() => {
      this.hintStampTimer = undefined
      // A colour / scheme change re-defines which nodes ARE explanatory, so the
      // whole set has to be re-evaluated — the incremental queue only ever
      // looks at newly added nodes.
      if (this.hintRebuild) {
        this.hintRebuild = false
        this.hintFullPass(true)
      }
      this.flushHintNodes()
    }, 300)
  }

  /** Tag one leaf when it renders in the explanatory colour. */
  private markHintLeaf(el: HTMLElement, region: string, target: string): void {
    if (el.hasAttribute('data-dsh-aqua-hint')) return
    if (el.childElementCount > 0) return
    // Code and editable text carry their own family; recolouring them as
    // explanatory copy is fine, but restyling them (monospace / IME) is not.
    if (el.closest('code, pre, kbd, samp, textarea, input') !== null) return
    if (getComputedStyle(el).color === target) el.setAttribute('data-dsh-aqua-hint', region)
  }

  /** Resolve (and cache) the explanatory colour inside one region. */
  private hintTarget(region: string, root: HTMLElement): string {
    const cached = this.hintTargets.get(region)
    if (cached !== undefined && cached.root === root) return cached.color
    const probe = document.createElement('span')
    probe.style.cssText = 'position:absolute;left:-9999px;color:var(--dsw-alias-label-tertiary)'
    root.appendChild(probe)
    const color = getComputedStyle(probe).color
    probe.remove()
    this.hintTargets.set(region, { root, color })
    return color
  }

  /** Region a node belongs to (first match wins, same order as the scan). */
  private hintRegionOf(el: Element): readonly [string, HTMLElement] | null {
    for (const [region, selector] of HINT_REGIONS) {
      const root = el.closest<HTMLElement>(selector)
      if (root !== null) return [region, root]
    }
    return null
  }

  /** One full scan, used when the layer mounts. */
  private hintFullPass(rebuild = false): void {
    if (rebuild) {
      for (const el of document.querySelectorAll('[data-dsh-aqua-hint]')) el.removeAttribute('data-dsh-aqua-hint')
      this.hintTargets.clear()
    }
    for (const [region, selector] of HINT_REGIONS) {
      const root = document.querySelector<HTMLElement>(selector)
      if (root === null) continue
      const target = this.hintTarget(region, root)
      for (const el of root.querySelectorAll<HTMLElement>('*')) this.markHintLeaf(el, region, target)
    }
  }

  /** Handle only the nodes added since the previous pass. */
  private flushHintNodes(): void {
    if (this.hintPending.size === 0) return
    const pending = [...this.hintPending]
    this.hintPending.clear()
    for (const node of pending) {
      if (!node.isConnected) continue
      if (node.hasAttribute('data-dsh-aqua-hint')) continue
      const hit = this.hintRegionOf(node)
      if (hit === null) continue
      const [region, root] = hit
      const target = this.hintTarget(region, root)
      if (node.childElementCount === 0) {
        this.markHintLeaf(node, region, target)
        continue
      }
      for (const el of node.querySelectorAll<HTMLElement>('*')) this.markHintLeaf(el, region, target)
    }
  }

  /** Start watching for explanatory nodes (idempotent). */
  private startHintStamping(): void {
    this.hintFullPass()
    if (this.hintObserver !== undefined) return
    this.hintObserver = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) this.hintPending.add(node as HTMLElement)
        }
      }
      this.stampHintNodes()
    })
    this.hintObserver.observe(document.body, { childList: true, subtree: true })
  }

  /** Stop watching and drop the pending pass. */
  private stopHintStamping(): void {
    this.hintObserver?.disconnect()
    this.hintObserver = undefined
    this.hintPending.clear()
    this.hintTargets.clear()
    if (this.hintStampTimer !== undefined) {
      window.clearTimeout(this.hintStampTimer)
      this.hintStampTimer = undefined
    }
  }

  /** After the user re-grants file access (选择视频 click on an fsa: video),
   *  drop the mount guard and re-apply so the file is re-read and played. */
  authorizeVideo(): void {
    if (this.videoObjectUrl !== undefined) {
      URL.revokeObjectURL(this.videoObjectUrl)
      this.videoObjectUrl = undefined
    }
    this.videoBlobId = undefined
    if (this.enabled) this.scheduleApply()
  }

  private sync(): void {
    if (this.enabled) this.mount()
    else this.unmount()
  }

  /**
   * Coalesce knob writes into one frame.
   *
   * A slider drag fires dozens of `input` events per second, and every setter
   * used to run the full ~40-variable write plus the token composers
   * synchronously. The store mirror (`sync()`) still updates immediately, so the
   * control stays glued to the thumb while the stylesheet catches up a frame
   * later — and only once per frame no matter how many knobs moved.
   */
  private scheduleApply(): void {
    if (this.applyFrame !== undefined) return
    this.applyFrame = window.requestAnimationFrame(() => {
      this.applyFrame = undefined
      this.applySettings()
    })
  }

  /** Drop a queued pass (unmount / disable). */
  private cancelScheduledApply(): void {
    if (this.applyFrame === undefined) return
    window.cancelAnimationFrame(this.applyFrame)
    this.applyFrame = undefined
  }


  /** Write the knob-driven CSS variables and mode attributes onto <html>. */
  private applySettings(): void {
    // The document is the authority on the scheme — re-read it at the top of
    // every pass instead of trusting the cached flag. An Appearance flip can
    // land while `this.dark` still holds the previous side (the host may not
    // fire `theme/change`, and the observer callback is not guaranteed to run
    // first), which left the WebGL fluid painting the old palette while every
    // CSS-derived value caught up on its own.
    this.dark = this.resolveScheme()
    const style = document.documentElement.style
    style.setProperty('--dsh-aqua-blur', `${this.settings.blur}px`)
    // The column sheet is a SINGLE backdrop layer for the whole reading area:
    // a backdrop-filter ancestor swallows every child's own filter, so the
    // header / composer / bubble blur can never add to it (measured: their
    // computed blur changes nothing while the sheet exists). The material knob
    // therefore scales the sheet itself, anchored at its 20px default so the
    // shipped look is unchanged: 0 = no glass blur anywhere, 40 = twice the
    // route's base.
    style.setProperty('--dsh-aqua-glass-scale', String(this.settings.blur / 20))
    // Frost 0-100 → a 0-1.4 alpha multiplier (50 = 1x). Capped so max frost
    // stays translucent frosted glass instead of collapsing to a solid
    // opaque slab (the dark card would otherwise hit 100% and read as solid
    // navy).
    style.setProperty('--dsh-aqua-frost', String(Math.min(this.settings.frost / 50, 1.4)))
    // The new-session button's frost rides the same knob, +20 points.
    style.setProperty('--dsh-aqua-surface-frost', String(Math.min((this.settings.frost + 20) / 50, 1.4)))
    // Cursor glow colour, two selectable sources:
    // - 'fluid' (default): same hue as the fluid bloom stops, so 色调 320 glows
    //   the same cyan-blue as the water;
    // - 'palette': the active font colour scheme's accent (light/dark half
    //   picked by the current appearance), so switching 配色方案 repaints it.
    //   The "follow theme" scheme ships blank accents; its glow falls back to
    //   the host accent token instead of a hard-coded colour.
    if (this.settings.spotlightSource === 'palette') {
      const scheme = findPalette(this.settings.palette)
      const accent = (this.dark ? scheme.dark : scheme.light).accent
      const pct = this.dark ? 17 : 16
      style.setProperty('--dsh-aqua-spot-color', accent !== ''
        ? `color-mix(in srgb, ${accent} ${pct}%, transparent)`
        : `color-mix(in srgb, var(--dsw-alias-label-primary-bluish, #6fb1ff) ${pct}%, transparent)`)
    } else {
      const glowHue = ((this.settings.fluidHue + HUE_BASE) % 360 + 360) % 360
      style.setProperty('--dsh-aqua-spot-color', this.dark
        ? `hsla(${glowHue}, 90%, 62%, 0.17)`
        : `hsla(${glowHue}, 90%, 45%, 0.16)`)
    }
    style.setProperty('--dsh-aqua-wallpaper-blur', `${this.settings.wallpaperBlur}px`)
    style.setProperty('--dsh-aqua-wallpaper-frost', String(this.settings.wallpaperFrost / 100))
    // Video wallpaper: blur rides the video's own filter; brightness drives
    // the scrim veil's alpha (100 = fully lit / no veil, 0 = deepest dim,
    // capped at 0.65 so the film never goes fully black).
    style.setProperty('--dsh-aqua-video-blur', `${this.settings.videoBlur}px`)
    style.setProperty('--dsh-aqua-video-dim', String(((100 - this.settings.videoBrightness) / 100) * 0.65))
    // 玻璃亮度: 0 = the shipped look. One direction everywhere: right (positive)
    // brightens, left (negative) dims — no longer inverting with the scheme.
    // Each appearance still keeps its own signed value.
    const glassBrightness = this.dark ? this.settings.glassBrightnessDark : this.settings.glassBrightnessLight
    const glassDim = Math.max(0, -glassBrightness)
    const glassLift = Math.max(0, glassBrightness)
    style.setProperty('--dsh-aqua-glass-dim', `${(glassDim / 100) * 45}%`)
    style.setProperty('--dsh-aqua-glass-lift', `${(glassLift / 100) * 30}%`)
    // 背景亮度: same unified direction — right brightens, left dims, in both
    // appearances. The value is still picked by backdrop source first and by
    // appearance second.
    const brightnessField = BG_BRIGHTNESS_FIELDS[this.settings.background][this.dark ? 'dark' : 'light']
    const brightness = this.settings[brightnessField]
    const toBlack = Math.max(0, -brightness)
    const toWhite = Math.max(0, brightness)
    style.setProperty('--dsh-aqua-brightness-black', String(toBlack / 100))
    style.setProperty('--dsh-aqua-brightness-white', String(toWhite / 100))
    // Chat surface veil: one knob, scheme-split the same way — light mode
    // lays a white glass sheet over the conversation column, dark mode a
    // neutral dark one. 0 = the backdrop shows untouched.
    // Both variables carry the SAME alpha on purpose: the stylesheet already
    // picks white vs dark fill by scheme, so the value must not be zeroed by
    // our own scheme belief — a disagreement between this layer and the
    // document would silently kill the veil in one of the two modes.
    const chatVeil = String(this.settings.chatAlpha / 100)
    style.setProperty('--dsh-aqua-chat-black', chatVeil)
    style.setProperty('--dsh-aqua-chat-white', chatVeil)
    // Centre-sheet fill strength follows the active route's blur knob: 0 px =
    // fully clear sheet, 14 px (shipped default) = the original chatAlpha,
    // higher = denser frost (capped at 1.6×). The sheet's backdrop blur uses
    // the same knob via --dsh-aqua-sheet-blur in aqua.css, so one slider now
    // visibly controls both the blur and the milky layer of that glass.
    const veilBase = this.settings.chatAlpha / 100
    const chatFade = Math.min(1.6, Math.max(0, this.settings.blurChat / 14))
    const pagesFade = Math.min(1.6, Math.max(0, this.settings.blurPages / 14))
    style.setProperty('--dsh-aqua-chat-veil', String(veilBase * chatFade))
    style.setProperty('--dsh-aqua-pages-veil', String(veilBase * pagesFade))
    // Popup surfaces have their own opacity knob: they float over dense text,
    // so they must be able to go near-solid independently of the card frost.
    style.setProperty('--dsh-aqua-menu-opacity', String(this.settings.menuOpacity))

    // Typography: font family and size are NOT ours to write — the host theme
    // service owns them (设置 → 外观), so both surfaces stay identical. What we
    // do own: the line-height multiplier (riding the host's own rhythm), the
    // two weights, and the text-colour palette (its own override layer).
    style.setProperty('--dsh-aqua-line-scale', String(this.settings.lineHeight / 1.5))
    style.setProperty('--dsh-aqua-weight-body', String(this.settings.weightBody))
    style.setProperty('--dsh-aqua-weight-heading', String(this.settings.weightHeading))

    // Per-region weights: an unset region (0) resolves to the global knob, so a
    // global change keeps flowing into every region the user did not override.
    const regionWeight = (region: RegionKey, kind: 'body' | 'heading'): number => {
      const own = this.settings[REGION_WEIGHT_FIELDS[region][kind]]
      if (own > 0) return own
      return kind === 'body' ? this.settings.weightBody : this.settings.weightHeading
    }
    for (const region of REGIONS) {
      style.setProperty(`--dsh-aqua-wb-${region}`, String(regionWeight(region, 'body')))
      style.setProperty(`--dsh-aqua-wh-${region}`, String(regionWeight(region, 'heading')))
    }

    // Explanatory copy gets its own weight / strength / family / colour.
    style.setProperty('--dsh-aqua-hint-weight', String(this.settings.hintWeight))
    style.setProperty('--dsh-aqua-hint-opacity', String(this.settings.hintOpacity / 100))
    if (this.settings.hintFont) style.setProperty('--dsh-aqua-hint-family', this.settings.hintFont)
    else style.removeProperty('--dsh-aqua-hint-family')
    // Conversation-only ink: ONE colour (字体颜色 → 会话字体颜色). It is written
    // as plain variables on <html> and consumed only while the attribute is
    // present, so "follow the scheme" stays a no-op rather than a second,
    // competing colour source. All three ink hooks take the same value: a solid
    // scheme has no second tone, and inventing one is what made the old
    // palette-based picker unclear.
    const chatInk = chatColorValue(this.settings.chatColor, this.dark)
    if (chatInk !== '') {
      style.setProperty('--dsh-aqua-chat-ink-primary', chatInk)
      style.setProperty('--dsh-aqua-chat-ink-secondary', chatInk)
      style.setProperty('--dsh-aqua-chat-ink-accent', chatInk)
      document.documentElement.setAttribute('data-dsh-aqua-chat-ink', '')
    } else {
      style.removeProperty('--dsh-aqua-chat-ink-primary')
      style.removeProperty('--dsh-aqua-chat-ink-secondary')
      style.removeProperty('--dsh-aqua-chat-ink-accent')
      document.documentElement.removeAttribute('data-dsh-aqua-chat-ink')
    }

    // Explanatory-text BASE colour. The region rules build their token as
    // color-mix(<region colour> <strength>, transparent), falling back to this
    // value. It has to be a concrete colour: defaulting it to
    // var(--dsw-alias-label-tertiary) made the variable reference the very token
    // the region rule rewrites, so the declaration was dropped and neither the
    // colour nor the strength ever applied.
    const schemePalette = findPalette(this.settings.palette)
    // The scheme's explanatory tone is DERIVED from its two colours, so a scheme
    // change tints the small copy too instead of leaving it grey.
    const schemeInkHint = schemeHint(schemePalette, this.dark)
    // The per-region "follow" value means "follow the GLOBAL explanatory
    // colour" (字体颜色 → 说明性文字颜色), not "follow the colour scheme".
    // Order: explicit global explanatory colour → that scheme's hint → neutral.
    const globalHint = hintColorValue(this.settings.hintColor, this.dark)
    const baseHint = globalHint !== ''
      ? globalHint
      : schemeInkHint !== ''
        ? schemeInkHint
        // "Follow the theme" has no palette hint of ours — use a neutral that
        // matches the host's explanatory tone closely enough for the fallback.
        : (this.dark ? '#A9B8C9' : '#5A6472')
    style.setProperty('--dsh-aqua-hint-c-base', baseHint)
    style.setProperty('--dsh-aqua-hint-cc-base', baseHint)

    // Conversation-area blur split + per-region explanatory text.
    style.setProperty('--dsh-aqua-blur-chat', `${this.settings.blurChat}px`)
    style.setProperty('--dsh-aqua-blur-pages', `${this.settings.blurPages}px`)
    // Popups follow the global glass blur by default; a negative setting means
    // "follow" and resolves to the live blur value, so moving 玻璃模糊度 still
    // carries every menu along until the user picks a custom radius.
    style.setProperty(
      '--dsh-aqua-blur-menu',
      `${this.settings.blurMenu < 0 ? this.settings.blur : this.settings.blurMenu}px`,
    )
    // Settings dialog glass blur: same follow-or-custom contract as popups.
    style.setProperty(
      '--dsh-aqua-blur-settings',
      `${this.settings.blurSettings < 0 ? this.settings.blur : this.settings.blurSettings}px`,
    )
    for (const region of REGIONS) {
      const fields = REGION_HINT_FIELDS[region]
      // An untouched region follows the global knobs (see resolveRegionHint);
      // only a value the user moved becomes a local override.
      const weight = resolveRegionHint(this.settings[fields.weight], this.settings.hintWeight)
      const opacity = resolveRegionHint(this.settings[fields.opacity], this.settings.hintOpacity)
      style.setProperty(`--dsh-aqua-hint-w-${region}`, String(weight))
      style.setProperty(`--dsh-aqua-hint-o-${region}`, String(opacity / 100))
      const regionColor = hintColorValue(this.settings[fields.color], this.dark)
      if (regionColor) style.setProperty(`--dsh-aqua-hint-c-${region}`, regionColor)
      else style.removeProperty(`--dsh-aqua-hint-c-${region}`)
    }

    // Region colours feed the hint-marking pass. Drop its cached probes here so
    // the next pass re-reads them — a palette / appearance / explanatory-colour
    // change all land through this method. (The old `--dsh-aqua-hint-color`
    // variable was written here but never read by any rule; the colour reaches
    // the UI through the token override below, so the variable is gone.)
    this.hintTargets.clear()
    // When the colour BASIS moves, nodes that used to paint in the explanatory
    // colour no longer do (and vice versa), so the stamps have to be rebuilt
    // rather than merely extended. Weight / family / strength changes do NOT
    // need this: they ride the variables those stamps already point at.
    const hintKey = `${this.settings.palette}|${this.settings.hintColor}|${this.dark ? 'd' : 'l'}`
    if (hintKey !== this.hintKey) {
      this.hintKey = hintKey
      this.hintRebuild = true
      this.stampHintNodes()
    }

    // FONT FAMILY: no override here, on purpose.
    // The host publishes the user's family as --dsh-font-family-{role} on
    // <body> and its own sheet expands it into --dsw-font-family /
    // --ds-font-family-code, so `theme.setFontFamily` (see writeFontRole) is
    // the whole write path and both the panel's pickers and 设置 → 字体 land on
    // the same variable. Stamping a family on <html> here used to add nothing
    // (body's inline tokens out-rank an inherited value) and, worse, it hid a
    // host-side "clear the font" behind a stale copy of our own setting. The
    // one thing that needed fixing lives in AQUA_TOKEN_OVERRIDES above.

    this.applyPaletteTokens()
    // Layered AFTER the palette on purpose: the theme service composes override
    // layers in registration order, so this one wins on the shared tertiary /
    // caption tokens.
    this.applyHintColorTokens()

    // The float layout is the only rendering mode: every layout rule in the
    // stylesheet keys off data-dsh-float, so it is always present.
    document.documentElement.setAttribute('data-dsh-float', '')

    document.documentElement.toggleAttribute(SPOTLIGHT_ATTRIBUTE, this.settings.spotlight)

    // Independent motion switches. Off writes an `off` gate attribute the CSS
    // and the JS controllers read; on removes it so the default CSS applies.
    const motionGate = (name: string, on: boolean): void => {
      if (on) document.documentElement.removeAttribute(name)
      else document.documentElement.setAttribute(name, 'off')
    }
    motionGate('data-dsh-aqua-fluid-motion', this.settings.fluidMotion)
    motionGate('data-dsh-aqua-liquid-motion', this.settings.liquidMotion)
    motionGate('data-dsh-aqua-edge-flow', this.settings.edgeFlow)
    motionGate('data-dsh-aqua-ui-motion', this.settings.uiMotion)
    // Breathing only exists on the fluid backdrop: a picture or film backdrop
    // forces the gate off, matching the CSS allow-list in aqua.css.
    motionGate(
      'data-dsh-aqua-breathe',
      this.settings.ambientBreathe && this.settings.background === 'fluid',
    )

    // Backdrop source: flip the ambient container between fluid and wallpaper.
    const ambient = document.querySelector<HTMLElement>('[data-dsh-aqua-ambient]')
    if (ambient !== null) ambient.dataset.background = this.settings.background
    if (ambient !== null) ambient.dataset.critters = this.settings.critters ? 'on' : 'off'
    applyCritterConfig(this.critterConfig())
    // Three backdrop sources now, each with its own marker namespace:
    //   image → 'builtin:<id>' (bundled, data URL inside the bundle)
    //           'img:<id>'     (user picture, blob in IndexedDB)
    //   video → 'idb:<id>'     (blob in IndexedDB, cover stored beside it)
    //           'fsa:<name>'   (File System Access handle, re-reads the file)
    const source = this.settings.background
    const imageMarker = this.settings.wallpaper
    const videoMarker = this.settings.video
    const isVideo = source === 'video' && videoMarker !== ''
    const isImage = source === 'image' && imageMarker !== ''
    const wallpaperLayer = document.querySelector<HTMLElement>('[data-dsh-aqua-wallpaper-layer]')
    if (wallpaperLayer !== null) {
      wallpaperLayer.dataset.background = source
      wallpaperLayer.dataset.media = isVideo ? 'video' : 'image'
    }
    // Mirror the wallpaper state onto <html> so the stylesheet can scope
    // video-mode readability rules (bubble plates) without touching the app.
    const wallpaperOn = isImage || isVideo
    // The grid is drawn at a whisper over the fluid board; on a picture or a
    // film it competes with real imagery, so it takes a small gain there.
    this.meshHandle?.setBackdrop(wallpaperOn)
    document.documentElement.toggleAttribute('data-dsh-aqua-wallpaper', wallpaperOn)
    if (wallpaperOn) {
      document.documentElement.setAttribute('data-dsh-aqua-media', isVideo ? 'video' : 'image')
    } else {
      document.documentElement.removeAttribute('data-dsh-aqua-media')
    }
    // 壁纸文字描边: a photograph eats thin strokes, so the wallpaper states lay
    // a whisper-thin halo under the reading surfaces. Removed entirely on the
    // fluid board (there is nothing to read against) and when the knob is off.
    if (this.settings.textHalo && wallpaperOn) {
      style.setProperty('--dsh-aqua-text-halo', this.dark
        ? '0 1px 2px rgba(0, 0, 0, 0.45), 0 0 10px rgba(0, 0, 0, 0.28)'
        : '0 1px 2px rgba(255, 255, 255, 0.6), 0 0 10px rgba(255, 255, 255, 0.35)')
    } else {
      style.removeProperty('--dsh-aqua-text-halo')
    }
    // 作用域: code blocks and the terminal pane get their own ink and weight.
    // Both hooks are the host's own (`data-code-wrap`, `.xterm`); the ink can
    // only reach the DEFAULT foreground — shiki's inline colours and xterm's
    // ANSI classes keep their own paints.
    const scopeCodeInk = hintColorValue(this.settings.scopeCodeInk, this.dark)
    if (scopeCodeInk) style.setProperty('--dsh-aqua-scope-code-ink', scopeCodeInk)
    else style.removeProperty('--dsh-aqua-scope-code-ink')
    const scopeTerminalInk = hintColorValue(this.settings.scopeTerminalInk, this.dark)
    if (scopeTerminalInk) style.setProperty('--dsh-aqua-scope-terminal-ink', scopeTerminalInk)
    else style.removeProperty('--dsh-aqua-scope-terminal-ink')
    if (this.settings.scopeCodeWeight === 0) style.removeProperty('--dsh-aqua-scope-code-weight')
    else style.setProperty('--dsh-aqua-scope-code-weight', String(this.settings.scopeCodeWeight))
    if (this.settings.scopeTerminalWeight === 0) style.removeProperty('--dsh-aqua-scope-terminal-weight')
    else style.setProperty('--dsh-aqua-scope-terminal-weight', String(this.settings.scopeTerminalWeight))
    const img = document.querySelector<HTMLImageElement>('[data-dsh-aqua-wallpaper-img]')
    if (img !== null) {
      if (isImage) {
        const bundled = builtinWallpaperUrl(imageMarker)
        if (bundled !== '') {
          // Bundled: the data URL is already in memory, paint it synchronously.
          this.releaseImageObjectUrl()
          if (img.getAttribute('src') !== bundled) img.src = bundled
        } else if (imageMarker.startsWith('img:')) {
          const id = imageMarker.slice(4)
          if (this.imageObjectId === id && this.imageObjectUrl !== undefined) {
            if (img.getAttribute('src') !== this.imageObjectUrl) img.src = this.imageObjectUrl
          } else {
            void loadImageBlob(id).then((blob) => {
              if (blob === null) return
              if (this.settings.wallpaper !== imageMarker) return // stale load
              // Page switched while the blob was being read: don't paint a
              // picture over the fluid board or the film.
              if (this.settings.background !== 'image') return
              const url = URL.createObjectURL(blob)
              this.releaseImageObjectUrl()
              this.imageObjectUrl = url
              this.imageObjectId = id
              img.src = url
            })
          }
        } else if (imageMarker.startsWith('data:')) {
          // A pre-v3 data URL that the migration could not move (quota/IDB off).
          if (img.getAttribute('src') !== imageMarker) img.src = imageMarker
        } else {
          img.removeAttribute('src')
        }
      } else {
        img.removeAttribute('src')
      }
    }
    const video = document.querySelector<HTMLVideoElement>('[data-dsh-aqua-wallpaper-video]')
    if (video !== null) {
      if (source === 'video' && isVideo) {
        if (videoMarker.startsWith('idb:')) {
          const id = videoMarker.slice(4)
          // "Mounted" means the element still HOLDS our blob URL. Leaving the
          // video page clears `src`, so trusting the cached id alone would skip
          // re-attaching and the film would never come back.
          if (this.videoBlobId === id && this.videoObjectUrl !== undefined
            && video.getAttribute('src') === this.videoObjectUrl) {
            // Already mounted — never reload/revoke on repeated applySettings
            // runs (knob tweaks would otherwise restart the video).
          } else {
            void loadVideoBlob(id).then((blob) => {
              if (blob === null) return
              if (this.settings.video !== videoMarker) return // stale load
              // The user may have switched pages while the blob was decoding.
              if (this.settings.background !== 'video') return
              const url = URL.createObjectURL(blob)
              if (this.videoObjectUrl !== undefined) URL.revokeObjectURL(this.videoObjectUrl)
              this.videoObjectUrl = url
              this.videoBlobId = id
              video.setAttribute('src', url)
              this.configureWallpaperVideo(video)
            })
          }
        } else if (videoMarker.startsWith('fsa:')) {
          if (this.videoBlobId === videoMarker && this.videoObjectUrl !== undefined
            && video.getAttribute('src') === this.videoObjectUrl) {
            // Already mounted — knob tweaks must not reload the file.
          } else {
            void loadVideoHandle().then(async (handle) => {
              if (handle === null) return
              if (this.settings.video !== videoMarker) return // stale load
              if (this.settings.background !== 'video') return // page switched mid-read
              try {
                // The browser remembers the file authorization; only a live
                // grant lets us re-read the original file automatically.
                const permission = await handle.queryPermission({ mode: 'read' })
                if (permission !== 'granted') return // re-authorize on 选择视频 click
                const file = await handle.getFile()
                const url = URL.createObjectURL(file)
                if (this.videoObjectUrl !== undefined) URL.revokeObjectURL(this.videoObjectUrl)
                this.videoObjectUrl = url
                this.videoBlobId = videoMarker
                video.setAttribute('src', url)
                this.configureWallpaperVideo(video)
              } catch {
                /* file moved/deleted or access revoked — stays empty until re-picked */
              }
            })
          }
        } else if (video.getAttribute('src') !== videoMarker) {
          // Legacy `data:video/…` value that the migration left in place.
          video.setAttribute('src', videoMarker)
          this.configureWallpaperVideo(video)
        }
      } else {
        video.pause()
        video.removeAttribute('src')
        video.load()
        // Detach the blob URL together with the element. Holding it pinned tens
        // of megabytes per switched-away clip AND left `videoBlobId` set, which
        // is what made a return to the video page hit the "already mounted"
        // branch with an empty `src`.
        if (this.videoObjectUrl !== undefined) {
          URL.revokeObjectURL(this.videoObjectUrl)
          this.videoObjectUrl = undefined
          this.videoBlobId = undefined
        }
      }
    }

    // Keep the WebGL board on the same side as the chrome. This pass already
    // runs for every settings change (and for every observer / theme event via
    // scheduleApply), so a missed Appearance notification is corrected on the
    // very next pass instead of waiting for a knob drag to force a palette
    // refresh. Idempotent: setParams only swaps the parameter object.
    this.syncFluidPower()
    this.applyFluidPalettes()
  }

  /** Power the fluid loop only while it is both enabled and on screen. */
  private syncFluidPower(): void {
    if (this.mainFluid === undefined) return
    this.mainFluid.setAnimated(this.settings.fluidMotion)
    this.mainFluid.setVisible(this.settings.background === 'fluid')
  }

  /** The wallpaper plays as a plain <video> element (the browser's own
   *  decoder, no player chrome at all): looping on, cover fill via CSS, and
   *  autoplay with a muted fallback where policy requires it. A direct
   *  element (not an iframe) keeps backdrop-filter working over it, so the
   *  glass panels stay frosted above the video. */
  private configureWallpaperVideo(video: HTMLVideoElement): void {
    video.loop = true
    if (!video.paused) return
    void video.play().catch(() => {
      // Autoplay policy blocked unmuted playback — mute and retry.
      video.muted = true
      void video.play().catch(() => { /* ignore */ })
    })
  }

  /** Apply the deep-sea token layer. */
  private applyTokens(): void {
    this.tokenDisposer?.()
    this.tokenDisposer = this.ctx.theme.overrideTokens(OVERRIDE_SOURCE, AQUA_TOKEN_OVERRIDES)
  }

  private mount(): void {
    this.startHintStamping()
    domOwner = this
    document.documentElement.setAttribute(AQUA_ATTRIBUTE, '')
    this.guardGateAttributes()
    this.watchScheme()
    this.scheduleLateApply()
    ensureAmbientScene()
    ensurePageFades()
    this.applySettings()
    this.applyTokens()
    this.mountFluid()
    this.startSeamStamper()
    this.startEdgeMetrics()
    this.startSpotlightFeed()
    this.syncWhale()
    this.syncMesh()
  }

  /**
   * Keep the stylesheet's gate attributes present while enabled.
   *
   * Everything the theme draws hangs off `data-dsh-aqua` (and the float layout
   * off `data-dsh-float`), so a single stray removal — a re-composition, a
   * third-party script rewriting <html>, an older fiber's cleanup — silently
   * turns the whole layer into dead CSS while the settings panel still works.
   * Re-asserting on mutation makes that state impossible to hold.
   */
  private guardGateAttributes(): void {
    this.attributeGuard?.disconnect()
    const html = document.documentElement
    const assert = (): void => {
      if (!this.enabled || domOwner !== this) return
      if (!html.hasAttribute(AQUA_ATTRIBUTE)) html.setAttribute(AQUA_ATTRIBUTE, '')
      if (!html.hasAttribute('data-dsh-float')) html.setAttribute('data-dsh-float', '')
    }
    assert()
    const observer = new MutationObserver(assert)
    observer.observe(html, { attributes: true, attributeFilter: [AQUA_ATTRIBUTE, 'data-dsh-float'] })
    this.attributeGuard = observer
  }

  /**
   * Follow the resolved scheme by watching the attribute the stylesheet uses.
   *
   * `theme/change` is the host's event, but it is not a reliable trigger for
   * this layer: it can fire before `body[data-ds-dark-theme]` is written, or
   * not fire at all for an Appearance flip. When that happens `this.dark` keeps
   * its previous value, and everything derived from it — the fluid palette, the
   * cursor-glow tone, the background-brightness overlay's direction — stays in
   * the old scheme while the rest of the UI turns dark. The backdrop then reads
   * as a washed-out light sheet under dark chrome, which is why switching to
   * dark looked like it "didn't follow" until some knob was touched. Observing
   * the attribute makes the layer track the DOM, which is also what
   * `resolveScheme()` trusts.
   */
  private watchScheme(): void {
    this.schemeObserver?.disconnect()
    const body = document.body
    if (body === null) return
    const observer = new MutationObserver(() => {
      const next = this.resolveScheme()
      if (next === this.dark) return
      this.dark = next
      this.whaleHandle?.setDark(next)
      this.meshHandle?.setDark(next)
      this.syncDecorConfig()
      if (!this.enabled || domOwner !== this) return
      this.scheduleApply()
      this.applyFluidPalettes()
    })
    observer.observe(body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
    this.schemeObserver = observer
  }

  /**
   * Re-apply once more shortly after mount. On a cold boot the theme presenter
   * may still be installing tokens when this layer first writes its variables;
   * a second pass after the frame has settled guarantees the knobs' variables
   * survive that ordering instead of depending on who ran last.
   */
  private scheduleLateApply(): void {
    for (const id of this.lateApplyTimers) window.clearTimeout(id)
    this.lateApplyTimers = [300, 1200, 3000].map((delay) => window.setTimeout(() => {
      // The host can apply body[data-ds-dark-theme] AFTER this layer mounts,
      // so re-read the scheme on every late pass: scheme-sensitive variables
      // (the brightness overlay's direction) must not stay on a stale belief.
      this.dark = this.resolveScheme()
      if (this.enabled && domOwner === this) this.scheduleApply()
    }, delay))
  }

  /** Mesh knobs for the ambient grid, resolved for the current scheme. */
  private meshConfig(): { spacing: number, dotScale: number, ink: string } {
    return {
      // Density rides the grid pitch: 100 = the tightest 60px, 0 = a sparse 160px.
      spacing: 160 - this.settings.meshDensity,
      dotScale: this.settings.meshScale / 100,
      ink: decorInkValue(this.settings.meshInk, this.dark),
    }
  }

  /** Whale knobs, resolved for the current scheme. */
  private whaleConfig(): { size: number, opacity: number, ink: string } {
    return {
      size: this.settings.whaleSize / 100,
      opacity: this.settings.whaleOpacity / 100,
      ink: decorInkValue(this.settings.whaleInk, this.dark),
    }
  }

  /** Critter knobs, resolved for the current scheme. */
  private critterConfig(): { density: number, scale: number, ink: string } {
    return {
      density: this.settings.crittersDensity,
      scale: this.settings.crittersScale / 100,
      ink: decorInkValue(this.settings.critterInk, this.dark),
    }
  }

  /** Push the decor knobs into the mounted decorations. */
  private syncDecorConfig(): void {
    this.meshHandle?.setConfig(this.meshConfig())
    this.whaleHandle?.setConfig(this.whaleConfig())
    applyCritterConfig(this.critterConfig())
  }

  /** Mount or drop the particle whale to match enabled + the whale flag. */
  private syncWhale(): void {
    if (this.enabled && this.settings.whale) {
      if (this.whaleHandle !== undefined) return
      const ambient = document.querySelector<HTMLElement>('[data-dsh-aqua-ambient]')
      if (ambient === null) return
      this.whaleHandle = mountWhale(ambient, this.dark, this.whaleConfig())
    } else {
      this.whaleHandle?.dispose()
      this.whaleHandle = undefined
    }
  }

  /** Mount or drop the interactive mesh to match enabled + the mesh flag. */
  private syncMesh(): void {
    if (this.enabled && this.settings.mesh) {
      if (this.meshHandle !== undefined) return
      const ambient = document.querySelector<HTMLElement>('[data-dsh-aqua-ambient]')
      if (ambient === null) return
      this.meshHandle = mountMesh(ambient, this.dark, this.meshConfig())
    } else {
      this.meshHandle?.dispose()
      this.meshHandle = undefined
    }
  }

  private unmount(): void {
    this.stopHintStamping()
    this.cancelScheduledApply()
    this.attributeGuard?.disconnect()
    this.attributeGuard = undefined
    this.schemeObserver?.disconnect()
    this.schemeObserver = undefined
    for (const id of this.lateApplyTimers) window.clearTimeout(id)
    this.lateApplyTimers = []
    if (this.fluidRetryTimer !== undefined) window.clearTimeout(this.fluidRetryTimer)
    this.fluidRetryTimer = undefined
    // A stale instance must not tear down a newer layer's DOM (see domOwner).
    if (domOwner !== undefined && domOwner !== this) return
    domOwner = undefined
    document.documentElement.removeAttribute(AQUA_ATTRIBUTE)
    document.documentElement.removeAttribute('data-dsh-float')
    document.documentElement.removeAttribute('data-dsh-aqua-wallpaper')
    document.documentElement.removeAttribute('data-dsh-aqua-media')
    for (const gate of [
      'data-dsh-aqua-fluid-motion',
      'data-dsh-aqua-liquid-motion',
      'data-dsh-aqua-edge-flow',
      'data-dsh-aqua-ui-motion',
      'data-dsh-aqua-breathe',
    ]) document.documentElement.removeAttribute(gate)
    document.documentElement.removeAttribute(SPOTLIGHT_ATTRIBUTE)
    this.spotlightDisposer?.()
    this.spotlightDisposer = undefined
    this.whaleHandle?.dispose()
    this.whaleHandle = undefined
    this.meshHandle?.dispose()
    this.meshHandle = undefined
    this.paletteDisposer?.()
    this.paletteDisposer = undefined
    this.appliedPalette = undefined
    this.hintColorDisposer?.()
    this.hintColorDisposer = undefined
    this.appliedHintColor = undefined
    this.tokenDisposer?.()
    this.tokenDisposer = undefined
    if (this.videoObjectUrl !== undefined) {
      URL.revokeObjectURL(this.videoObjectUrl)
      this.videoObjectUrl = undefined
      this.videoBlobId = undefined
    }
    this.teardownFluid()
    removeAmbientScene()
    removePageFades()
    this.edgeMetrics?.dispose()
    this.edgeMetrics = undefined
    this.releaseImageObjectUrl()
    this.seamDisposer?.()
    this.seamDisposer = undefined
  }

  /** Attach the fluid shader and the interaction feeds. */
  private mountFluid(): void {
    if (this.mainFluid !== undefined) return
    const mainCanvas = document.querySelector<HTMLCanvasElement>('[data-dsh-aqua-fluid-canvas]')
    if (mainCanvas === null) {
      // The ambient scene is injected by this plugin, but it lives in the app
      // shell: on a cold boot the mount can run before the shell's node lands.
      this.scheduleFluidRetry()
      return
    }
    try {
      this.mainFluid = attachFluidShader(mainCanvas, this.fluidParams())
      this.fluidRetries = 0
      // Palette follows the Appearance switch via the layer-lifecycle
      // `theme/change` listener (which also refreshes the brightness overlay).
      this.applyFluidPalettes()
      if (this.mainFluid !== undefined) {
        this.interactionDisposer = attachFluidInteractions({
          main: this.mainFluid,
          mainCanvas,
        })
        this.syncFluidPower()
      }
    } catch {
      // A GPU / driver failure must never take the glass theme down with it:
      // the ambient CSS wash still paints, only the WebGL water is skipped.
      // It is usually TRANSIENT though — a cold start can reach this line while
      // the GPU process is still warming up — and giving up permanently left
      // the backdrop as the flat CSS wash for the whole session. In light mode
      // that wash over a white base reads as an all-white page (and makes the
      // white 会话区不透明度 veil look inert), while dark mode keeps its
      // contrast and looks normal. Retry with backoff instead of surrendering.
      this.mainFluid = undefined
      this.scheduleFluidRetry()
    }
  }

  /** Retry a failed/skipped fluid attach with backoff (bounded). */
  private scheduleFluidRetry(): void {
    if (this.fluidRetryTimer !== undefined || this.fluidRetries >= FLUID_RETRY_LIMIT) return
    this.fluidRetries += 1
    const delay = Math.min(2000, 250 * 2 ** (this.fluidRetries - 1))
    this.fluidRetryTimer = window.setTimeout(() => {
      this.fluidRetryTimer = undefined
      if (!this.enabled || domOwner !== this) return
      this.mountFluid()
    }, delay)
  }

  private teardownFluid(): void {
    this.interactionDisposer?.()
    this.interactionDisposer = undefined
    this.mainFluid?.dispose()
    this.mainFluid = undefined
  }

  private fluidParams(): FluidParams {
    // Continuous hue + depth drive the palette through HSL interpolation —
    // the depth lives in the colors, so the canvas needs no global filter.
    return { ...SITE_FLUID_PARAMS, ...fluidToneColors(this.dark, this.settings.fluidHue, this.settings.fluidDepth) }
  }

  private applyFluidPalettes(): void {
    // Every caller (theme/change, the DOM observer, storage sync) may arrive
    // BEFORE the cached flag catches up, so resolve from the document again
    // rather than trusting `this.dark`. Measured: the shader itself repaints
    // correctly the moment `setParams` runs — the stale flag was the whole bug.
    this.dark = this.resolveScheme()
    this.mainFluid?.setParams(this.fluidParams())
  }

  /** Stamp the data-* seams the stylesheet keys off (self-contained mode). */
  private startSeamStamper(): void {
    if (this.seamDisposer !== undefined) return
    this.seamDisposer = startSeamStamper()
  }

  /**
   * Measure the two chrome/transcript seams (header card top, composer glass
   * bottom) and feed the results to the stylesheet. Idempotent per mount: the
   * previous handle is released first so a re-mount cannot leave a second
   * measurement loop and a second veil behind.
   */
  private startEdgeMetrics(): void {
    this.edgeMetrics?.dispose()
    this.edgeMetrics = startEdgeMetrics()
  }

  /** Release every interaction shim. Called on plugin disposal; the visual
   *  flip (setEnabled -> unmount) releases them too, so this is the
   *  belt-and-braces path that must stay idempotent. */
  dispose(): void {
    /* Every owned loop/observer is released by the enabler's teardown. */
  }

  /** Attach the cursor-spotlight pointer feeds (idempotent per mount). */
  private startSpotlightFeed(): void {
    if (this.spotlightDisposer !== undefined) return
    this.spotlightDisposer = startSpotlight()
  }
}
