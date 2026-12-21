/**
 * Aqua glass-theme control body — two-column settings page (2026-12 redesign).
 *
 * Left: a sticky category nav (5 task groups, scroll-spy) that replaces the
 * old six-tab horizontal bar. Right: cards of uniform setting rows — title +
 * one-line hint on the left, control column on the right (slider + value +
 * reset, segmented, select, dots, switch, font picker, or a full-width block).
 *
 * Every write still goes straight through to the layer, so the skin moves live.
 * The reusable control visuals (slider gradient / glow / thumb, jelly chips,
 * wallpaper grid, palette cards) are inherited from AquaControls, not
 * reimplemented here.
 */
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { IconCheckOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  ColorDots, fileToDataUrl, FontPicker, Knob, PalettePicker, PreviewBubble, ResetButton, Segmented, Switch, ValueSelect, WeightSelect,
  type FontPickerOption,
} from './AquaControls.tsx'
import { CHAT_COLORS, CODE_FONT_PRESETS, findPalette, HINT_COLORS, PALETTE_CHANNELS, paletteName, TEXT_FONT_PRESETS, TEXT_PALETTES, type FontRole } from './typography.ts'
import { DECOR_INKS } from './decor-ink.ts'
import { deleteImportedFont, ensureImportedFontFaces, FontImportError, releaseImportedFont, saveImportedFont, verifyImportedFont, type ImportedFont } from './font-store.ts'
import { loadImageBlob, loadVideoCover } from './wallpaper-store.ts'
import { BUILTIN_WALLPAPERS } from './builtin-wallpapers.ts'
import type { AquaRowState } from './settings-store.ts'
import { isChineseLocale, type AquaLocaleKey } from './locales.ts'
import css from './AquaAppearanceRow.module.css'
import s from './AquaSettings.module.css'
import { playLiquidIndicator } from './liquid-pill.ts'

/** Font-weight stops: these sliders move in 100s, there is nothing in between. */
const WEIGHT_TICKS = [300, 400, 500, 600, 700, 800] as const

/** Selectable explanatory-text strengths (5% steps; 0 = follow the global knob). */
const HINT_OPACITY_STEPS = [40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100] as const

/** How many user videos the backdrop list holds (mirrors the layer's cap). */
const MAX_CUSTOM_VIDEOS = 3

/* ------------------------------------------------------------------ 设置页分类 */

/** The five setting sections, in scroll order. */
const SECTION_ORDER = ['appearance', 'glass', 'background', 'typography', 'regions', 'decor'] as const

/** One section id. */
type PanelSection = typeof SECTION_ORDER[number]

/** localStorage key holding the section to reopen on (new key, old Tab key migrated). */
const PANEL_SECTION_KEY = 'dsh.ui-aqua.panelSection'
/** Key the old six-tab bar used — still read once so upgrades never land nowhere. */
const LEGACY_PANEL_TAB_KEY = 'dsh.ui-aqua.panelTab'

/** Old six-tab ids → the new category that owns their content. */
const LEGACY_TAB_MAP: Record<string, PanelSection> = {
  glass: 'glass',
  background: 'background',
  fonts: 'typography',
  colors: 'appearance',
  regions: 'regions',
  decor: 'decor',
}

/** One section's nav/title/description metadata. */
interface SectionMeta {
  id: PanelSection
  label: string
  title: string
  desc: string
  icon: ReactNode
}

/**
 * The section the panel was last left on. Prefers the new key, then maps an old
 * `panelTab` value into its new home (fonts/colors/regions all became 文字).
 * @returns the section to open with (defaults to 玻璃材质).
 */
function readPanelSection(): PanelSection {
  try {
    const raw = localStorage.getItem(PANEL_SECTION_KEY)
    if (raw !== null && (SECTION_ORDER as readonly string[]).includes(raw)) return raw as PanelSection
    const legacy = localStorage.getItem(LEGACY_PANEL_TAB_KEY)
    if (legacy !== null && LEGACY_TAB_MAP[legacy] !== undefined) {
      const mapped = LEGACY_TAB_MAP[legacy]
      localStorage.setItem(PANEL_SECTION_KEY, mapped)
      return mapped
    }
  } catch {
    /* storage-less profile still works for this session */
  }
  return 'glass'
}

/** Persist the active section so the next open lands on it. */
function writePanelSection(section: PanelSection): void {
  try {
    localStorage.setItem(PANEL_SECTION_KEY, section)
  } catch {
    /* a storage-less profile still works */
  }
}

/* ------------------------------------------------------------------ 导航图标 */

function IconSun() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" />
    </svg>
  )
}

function IconGlass() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M12 3l7 4v10l-7 4-7-4V7l7-4z" />
      <path d="M12 12l7-4M12 12v9M12 12L5 8" />
    </svg>
  )
}

function IconImage() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="M21 15l-5-5L5 20" />
    </svg>
  )
}

function IconType() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M5 6V4h14v2M12 4v16M9 20h6" />
    </svg>
  )
}

function IconSparkle() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
      <path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z" />
    </svg>
  )
}

function IconLayout() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M3 9h18M9 9v11" />
    </svg>
  )
}

/* ------------------------------------------------------------------ 设置行壳 */

interface SettingRowProps {
  /** Row title (localized). */
  title: string
  /** One-line explanation; omitted for self-evident rows. */
  hint?: string
  /** Control(s) for the right column. */
  control: ReactNode
  /** Optional reset affordance shown after the control (or beside the title when stacked). */
  reset?: ReactNode
  /** Stacked variant: title+hint on top, control full width below (palette grid / channels). */
  stacked?: boolean
  /** Hover preview bubble (rendered as a direct child so the control stylesheet can show it). */
  preview?: ReactNode
}

/**
 * One uniform setting row. The hover-preview bubble anchors to `.fieldRow`, so
 * the row root keeps that class from the shared control stylesheet.
 */
function SettingRow({ title, hint, control, reset, stacked = false, preview }: SettingRowProps) {
  if (stacked) {
    return (
      <div className={`${css.fieldRow} ${s.row} ${s.rowStacked}`}>
        <div className={s.rowTop}>
          <div className={s.rowText}>
            <div className={s.rowTitle}>{title}</div>
            {hint !== undefined && hint !== '' && <div className={s.rowHint}>{hint}</div>}
          </div>
          {reset !== undefined && <div className={s.rowCtl}>{reset}</div>}
        </div>
        <div className={s.rowWide}>{control}</div>
        {preview}
      </div>
    )
  }
  return (
    <div className={`${css.fieldRow} ${s.row}`}>
      <div className={s.rowText}>
        <div className={s.rowTitle}>{title}</div>
        {hint !== undefined && hint !== '' && <div className={s.rowHint}>{hint}</div>}
      </div>
      <div className={s.rowCtl}>
        {control}
        {reset}
      </div>
      {preview}
    </div>
  )
}

/** Reset affordance that stays dim until the row deviates from its default. */
function RowReset({ dirty, onClick, label, title }: {
  dirty: boolean
  onClick: () => void
  label: string
  title: string
}) {
  const button = <ResetButton label={label} title={title} onClick={onClick} />
  return dirty ? button : <span className={s.resetIdle}>{button}</span>
}

/* ------------------------------------------------------------------ 壁纸网格 */

/** One tile: a bundled wallpaper, a user image, or a user video's cover. */
interface WallpaperTile {
  /** Setting marker: 'builtin:<id>' | 'img:<id>' | 'idb:<id>'. */
  marker: string
  /** Preview bitmap — data URL for bundled, object URL for user content. */
  url: string
  /** Bundled tiles cannot be deleted and carry the 预置 badge. */
  builtin: boolean
}

/** Copy resolved before render so the grid itself needs no locale seat. */
interface WallpaperGridCopy {
  label: string
  selectAll: string
  remove: string
  cancel: string
  /** Carries `{0}` — replaced with the number of picked tiles. */
  confirm: string
  add: string
  badge: string
  empty?: string
  /** Note shown right of the section title (same type as a knob hint). */
  hint?: string
}

/**
 * Wallpaper list: three equal squares per row (two on a narrow panel), bundled
 * tiles first, user tiles after them, and an "add" tile that matches their size
 * and roundness exactly.
 *
 * Delete is a MODE, not an instant action: it turns each user tile into a
 * checkbox (bundled tiles stay inert), greys the button until something is
 * picked, and only the native confirm() actually removes bytes.
 */
function WallpaperGrid({ tiles, active, copy, onPick, onAdd, onDelete, addDisabled }: {
  tiles: WallpaperTile[]
  active: string
  copy: WallpaperGridCopy
  onPick: (marker: string) => void
  onAdd: () => void
  onDelete: (markers: string[]) => void
  addDisabled?: boolean
}) {
  const [deleting, setDeleting] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const removable = tiles.filter(tile => !tile.builtin).map(tile => tile.marker)
  const allPicked = removable.length > 0 && picked.length === removable.length

  const exitDelete = (): void => { setDeleting(false); setPicked([]) }
  const toggle = (marker: string): void => {
    setPicked(prev => prev.includes(marker) ? prev.filter(item => item !== marker) : [...prev, marker])
  }
  const confirmDelete = (): void => {
    if (picked.length === 0) return
    if (!window.confirm(copy.confirm.replace('{0}', String(picked.length)))) return
    onDelete(picked)
    exitDelete()
  }

  return (
    <div className={css.wallpaperSection}>
      <div className={css.wallpaperBar}>
        <span className={css.rowLabel}>{copy.label}</span>
        {copy.hint !== undefined && copy.hint !== '' && (
          <span className={css.wallpaperBarHint} title={copy.hint}>{copy.hint}</span>
        )}
        {deleting && (
          <button
            type="button"
            className={css.wallpaperTool}
            onClick={() => { setPicked(allPicked ? [] : [...removable]) }}
          >
            {copy.selectAll}
          </button>
        )}
        <button
          type="button"
          className={css.wallpaperTool}
          data-danger={!deleting || picked.length > 0 ? '' : undefined}
          data-off={(deleting ? picked.length === 0 : removable.length === 0) ? '' : undefined}
          disabled={deleting ? picked.length === 0 : removable.length === 0}
          onClick={deleting ? confirmDelete : () => { setDeleting(true) }}
        >
          {copy.remove}
        </button>
        {deleting && (
          <button type="button" className={css.wallpaperTool} onClick={exitDelete}>{copy.cancel}</button>
        )}
      </div>

      <div className={css.wallpaperGrid}>
        {tiles.map(tile => (
          <button
            key={tile.marker}
            type="button"
            className={css.wallpaperCard}
            data-active={tile.marker === active ? '' : undefined}
            onClick={() => {
              if (!deleting) { onPick(tile.marker); return }
              if (!tile.builtin) toggle(tile.marker)
            }}
          >
            {tile.url === ''
              ? <span className={css.wallpaperBlank} />
              : <img src={tile.url} alt="" loading="lazy" draggable={false} />}
            {tile.builtin && <span className={css.wallpaperBadge}>{copy.badge}</span>}
            {deleting && !tile.builtin && (
              <span className={css.wallpaperCheck} data-on={picked.includes(tile.marker) ? '' : undefined}>✓</span>
            )}
          </button>
        ))}
        <button
          type="button"
          className={`${css.wallpaperCard} ${css.wallpaperAdd}`}
          disabled={addDisabled === true}
          onClick={onAdd}
        >
          <span className={css.wallpaperPlus}>＋</span>
          <span className={css.wallpaperAddText}>{copy.add}</span>
        </button>
      </div>
      {copy.empty !== undefined && tiles.length === 0 && (
        <div className={css.knobHint}>{copy.empty}</div>
      )}
    </div>
  )
}

/**
 * Object URLs for `img:<id>` markers.
 *
 * Local pictures live in IndexedDB, so a thumbnail cannot be a synchronous
 * `src`. The hook owns the lifecycle: one object URL per marker, all revoked
 * when the marker set changes or the panel unmounts.
 */
function useMarkerUrls(markers: string[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const key = markers.join('|')
  useEffect(() => {
    let live = true
    const created: string[] = []
    void Promise.all(markers.map(async (marker) => {
      if (!marker.startsWith('img:')) return null
      const blob = await loadImageBlob(marker.slice(4))
      if (blob === null) return null
      const url = URL.createObjectURL(blob)
      created.push(url)
      return [marker, url] as const
    })).then((pairs) => {
      if (!live) return
      const next: Record<string, string> = {}
      for (const pair of pairs) if (pair !== null) next[pair[0]] = pair[1]
      setUrls(next)
    })
    return () => {
      live = false
      for (const url of created) URL.revokeObjectURL(url)
    }
  }, [key])
  return urls
}

/** Object URLs for the stored first-frame covers of `idb:<id>` videos. */
function useVideoCovers(markers: string[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const key = markers.join('|')
  useEffect(() => {
    let live = true
    const created: string[] = []
    void Promise.all(markers.map(async (marker) => {
      if (!marker.startsWith('idb:')) return null
      const blob = await loadVideoCover(marker.slice(4))
      if (blob === null) return null
      const url = URL.createObjectURL(blob)
      created.push(url)
      return [marker, url] as const
    })).then((pairs) => {
      if (!live) return
      const next: Record<string, string> = {}
      for (const pair of pairs) if (pair !== null) next[pair[0]] = pair[1]
      setUrls(next)
    })
    return () => {
      live = false
      for (const url of created) URL.revokeObjectURL(url)
    }
  }, [key])
  return urls
}

/* ------------------------------------------------------------------ 注入面 */

/** Injected business face: every knob write except the master switch. */
export interface AquaPanelContentInjected {
  setBlur: (value: number) => void
  setFrost: (value: number) => void
  setGlassBrightness: (value: number) => void
  setFluidHue: (value: number) => void
  setFluidDepth: (value: number) => void
  setBgBrightness: (value: number) => void
  setBackground: (value: 'fluid' | 'image' | 'video') => void
  setWallpaper: (value: string) => void
  setVideo: (value: string) => void
  addCustomImage: (dataUrl: string) => Promise<boolean>
  removeCustomImages: (markers: string[]) => void
  addCustomVideo: (file: Blob) => Promise<'ok' | 'full' | 'failed'>
  removeCustomVideos: (markers: string[]) => void
  setWhale: (value: boolean) => void
  setCritters: (value: boolean) => void
  setMesh: (value: boolean) => void
  /** Set the mesh grid density (0-100). */
  setMeshDensity: (value: number) => void
  /** Set the mesh dot scale (60-140%). */
  setMeshScale: (value: number) => void
  /** Set the mesh ink preset ('' = follow the scheme). */
  setMeshInk: (value: string) => void
  /** Set the particle-whale size (60-140%). */
  setWhaleSize: (value: number) => void
  /** Set the particle-whale opacity (0-100%). */
  setWhaleOpacity: (value: number) => void
  /** Set the particle-whale ink preset ('' = follow the scheme). */
  setWhaleInk: (value: string) => void
  /** Set the critter density (0-100). */
  setCrittersDensity: (value: number) => void
  /** Set the critter size (60-140%). */
  setCrittersScale: (value: number) => void
  /** Set the critter ink preset ('' = follow the host colour). */
  setCritterInk: (value: string) => void
  /** Set the wallpaper text halo. */
  setTextHalo: (value: boolean) => void
  setSpotlight: (value: boolean) => void
  /** Pick the spotlight glow colour source (fluid hue / palette accent). */
  setSpotlightSource: (value: 'fluid' | 'palette') => void
  /** Fluid board animation (off = static frame). */
  setFluidMotion: (value: boolean) => void
  /** Ambient gradient breathing animation. */
  setAmbientBreathe: (value: boolean) => void
  /** Liquid capsule travel + refraction on selection. */
  setLiquidMotion: (value: boolean) => void
  /** Continuous edge-light flow on the selected pill. */
  setEdgeFlow: (value: boolean) => void
  /** Short interface transitions (flow-in, jelly, dialog). */
  setUiMotion: (value: boolean) => void
  setMenuOpacity: (value: number) => void
  setChatAlpha: (value: number) => void
  setWallpaperBlur: (value: number) => void
  setWallpaperFrost: (value: number) => void
  setVideoBlur: (value: number) => void
  setVideoBrightness: (value: number) => void
  /* ---------- Typography ---------- */
  setFontText: (stack: string) => void
  setFontCode: (stack: string) => void
  /** Pick the terminal font. */
  setFontTerminal: (stack: string) => void
  /** Code-block ink preset ('' = follow). */
  setScopeCodeInk: (id: string) => void
  /** Code-block weight (0 = follow). */
  setScopeCodeWeight: (value: number) => void
  /** Terminal ink preset ('' = follow). */
  setScopeTerminalInk: (id: string) => void
  /** Terminal weight (0 = follow). */
  setScopeTerminalWeight: (value: number) => void
  setFontSizeRole: (role: FontRole, px: number) => void
  setLineHeight: (value: number) => void
  setWeightBody: (value: number) => void
  setWeightHeading: (value: number) => void
  setPalette: (id: string) => void
  /** Switch one palette channel on or off. */
  setPaletteChannel: (id: string, enabled: boolean) => void
  resetFontText: () => void
  resetFontCode: () => void
  resetFontSizeRole: (role: FontRole) => void
  resetLineHeight: () => void
  resetWeights: () => void
  resetPalette: () => void
  /** Restore every glass-theme setting to its shipped default. */
  resetAll: () => void
  /* ---------- Appearance ---------- */
  /** Light / dark / system — the same switch as 设置 → 外观. */
  setThemePreference: (id: 'light' | 'dark' | 'system') => void
  /* ---------- Region weights ---------- */
  /** Set one region's body/heading weight; 0 = follow the global knob. */
  setRegionWeight: (region: 'sidebar' | 'header' | 'chat' | 'composer', kind: 'body' | 'heading', value: number) => void
  /** Explanatory-text weight. */
  setHintWeight: (value: number) => void
  /** Explanatory-text strength. */
  setHintOpacity: (value: number) => void
  /** Explanatory-text font stack (empty = follow the body font). */
  setHintFont: (stack: string) => void
  /** Explanatory-text colour preset (empty = follow the scheme). */
  setHintColor: (id: string) => void
  /** Restore every region to "follow the global weight". */
  resetRegionWeights: () => void
  /** Restore the explanatory-text knobs. */
  resetHint: () => void
  /** Conversation-detail blur radius. */
  setBlurChat: (value: number) => void
  /** Menu-page / feature-page blur radius. */
  setBlurPages: (value: number) => void
  /** Submenu / popup glass blur radius (-1 = follow the global glass blur). */
  setBlurMenu: (value: number) => void
  /** Settings dialog glass blur radius (-1 = follow the global glass blur). */
  setBlurSettings: (value: number) => void
  /** One region's explanatory-text weight or strength. */
  setRegionHintNumber: (region: 'sidebar' | 'header' | 'chat' | 'composer', kind: 'weight' | 'opacity', value: number) => void
  /** One region's explanatory-text colour preset. */
  setRegionHintColor: (region: 'sidebar' | 'header' | 'chat' | 'composer', id: string) => void
  /** Restore every region's explanatory-text knobs. */
  resetRegionHints: () => void
  /** Restore one region (weights + explanatory trio). */
  resetRegion: (region: 'sidebar' | 'header' | 'chat' | 'composer') => void
  /** Conversation-only ink preset (empty = follow the font colour scheme). */
  setChatColor: (id: string) => void
  /** Re-request permission for a remembered video file. */
  authorizeVideo: () => void
}

/** The locale seat the slot renderer provides for a registration with `locale`. */
export type AquaLocaleSeat = (key: AquaLocaleKey) => string

/** The selector hook the slot renderer provides when a `store` is declared. */
export type AquaUseStore = <T>(selector: (snapshot: AquaRowState) => T) => T

/** Full component props: store share + locale seat + injected face. */
export type AquaPanelContentComponentProps =
  AquaPanelContentInjected & {
    /** Localized copy seat for the `settings.aqua` namespace. */
    t: AquaLocaleSeat
    /** Selector hook over the panel store snapshot. */
    useStore: AquaUseStore
  }

/**
 * Render the Aqua settings body.
 * @param props - composed slot props.
 * @returns the two-column settings page.
 */
export function AquaPanelContent(props: AquaPanelContentComponentProps) {
  const { t, useStore } = props
  const {
    setBlur, setFrost, setGlassBrightness, setFluidHue, setFluidDepth, setBgBrightness,
    setBackground, setWallpaper, setVideo, addCustomImage, removeCustomImages, addCustomVideo, removeCustomVideos, setWhale, setCritters, setMesh, setMeshDensity, setMeshScale, setMeshInk, setWhaleSize, setWhaleOpacity, setWhaleInk, setCrittersDensity, setCrittersScale, setCritterInk, setTextHalo, setSpotlight, setSpotlightSource, setFluidMotion, setAmbientBreathe, setLiquidMotion, setEdgeFlow, setUiMotion, setMenuOpacity,
    setWallpaperBlur, setWallpaperFrost, setVideoBlur, setVideoBrightness,
    setFontText, setFontCode, setFontTerminal, setScopeCodeInk, setScopeCodeWeight, setScopeTerminalInk, setScopeTerminalWeight, setFontSizeRole, setLineHeight, setWeightBody, setWeightHeading, setPalette, setPaletteChannel,
    resetFontText, resetFontCode, resetFontSizeRole, resetLineHeight, resetWeights, resetPalette, resetAll,
    setThemePreference,
    setRegionWeight, setHintWeight, setHintOpacity, setHintFont, setHintColor, resetRegionWeights,
    setBlurChat, setBlurPages, setBlurMenu, setBlurSettings, setRegionHintNumber, setRegionHintColor, resetRegionHints, resetRegion, setChatColor,
  } = props

  const blur = useStore(state => state.blur)
  const frost = useStore(state => state.frost)
  const glassBrightnessLight = useStore(state => state.glassBrightnessLight)
  const glassBrightnessDark = useStore(state => state.glassBrightnessDark)
  const fluidHue = useStore(state => state.fluidHue)
  const fluidDepth = useStore(state => state.fluidDepth)
  const bgBrightnessLight = useStore(state => state.bgBrightnessLight)
  const bgBrightnessDark = useStore(state => state.bgBrightnessDark)
  const bgBrightnessImageLight = useStore(state => state.bgBrightnessImageLight)
  const bgBrightnessImageDark = useStore(state => state.bgBrightnessImageDark)
  const bgBrightnessVideoLight = useStore(state => state.bgBrightnessVideoLight)
  const bgBrightnessVideoDark = useStore(state => state.bgBrightnessVideoDark)
  const dark = useStore(state => state.dark)
  const background = useStore(state => state.background)
  const video = useStore(state => state.video)
  const customImages = useStore(state => state.customImages)
  const customVideos = useStore(state => state.customVideos)
  const imageUrls = useMarkerUrls(customImages)
  const videoCovers = useVideoCovers(customVideos)
  const whale = useStore(state => state.whale)
  const critters = useStore(state => state.critters)
  const mesh = useStore(state => state.mesh)
  const meshDensity = useStore(state => state.meshDensity)
  const meshScale = useStore(state => state.meshScale)
  const meshInk = useStore(state => state.meshInk)
  const whaleSize = useStore(state => state.whaleSize)
  const whaleOpacity = useStore(state => state.whaleOpacity)
  const whaleInk = useStore(state => state.whaleInk)
  const crittersDensity = useStore(state => state.crittersDensity)
  const crittersScale = useStore(state => state.crittersScale)
  const critterInk = useStore(state => state.critterInk)
  const textHalo = useStore(state => state.textHalo)
  const spotlight = useStore(state => state.spotlight)
  const spotlightSource = useStore(state => state.spotlightSource)
  const fluidMotion = useStore(state => state.fluidMotion)
  const ambientBreathe = useStore(state => state.ambientBreathe)
  const liquidMotion = useStore(state => state.liquidMotion)
  const edgeFlow = useStore(state => state.edgeFlow)
  const uiMotion = useStore(state => state.uiMotion)
  const menuOpacity = useStore(state => state.menuOpacity)
  const wallpaper = useStore(state => state.wallpaper)
  const wallpaperBlur = useStore(state => state.wallpaperBlur)
  const wallpaperFrost = useStore(state => state.wallpaperFrost)
  const videoBlur = useStore(state => state.videoBlur)
  const videoBrightness = useStore(state => state.videoBrightness)
  const fontText = useStore(state => state.fontText)
  const fontCode = useStore(state => state.fontCode)
  const fontTerminal = useStore(state => state.fontTerminal)
  const scopeCodeInk = useStore(state => state.scopeCodeInk)
  const scopeCodeWeight = useStore(state => state.scopeCodeWeight)
  const scopeTerminalInk = useStore(state => state.scopeTerminalInk)
  const scopeTerminalWeight = useStore(state => state.scopeTerminalWeight)
  const fontSizeText = useStore(state => state.fontSizeText)
  const fontSizeCode = useStore(state => state.fontSizeCode)
  const fontSizeTerminal = useStore(state => state.fontSizeTerminal)
  const lineHeight = useStore(state => state.lineHeight)
  const weightBody = useStore(state => state.weightBody)
  const weightHeading = useStore(state => state.weightHeading)
  const palette = useStore(state => state.palette)
  const paletteOff = useStore(state => state.paletteOff)
  const paletteChannelsOff = paletteOff === '' ? [] : paletteOff.split(',')
  const preference = useStore(state => state.preference)
  const weightBodySidebar = useStore(state => state.weightBodySidebar)
  const weightHeadingSidebar = useStore(state => state.weightHeadingSidebar)
  const weightBodyHeader = useStore(state => state.weightBodyHeader)
  const weightHeadingHeader = useStore(state => state.weightHeadingHeader)
  const weightBodyChat = useStore(state => state.weightBodyChat)
  const weightHeadingChat = useStore(state => state.weightHeadingChat)
  const weightBodyComposer = useStore(state => state.weightBodyComposer)
  const weightHeadingComposer = useStore(state => state.weightHeadingComposer)
  const hintWeight = useStore(state => state.hintWeight)
  const hintOpacity = useStore(state => state.hintOpacity)
  const hintFont = useStore(state => state.hintFont)
  const hintColor = useStore(state => state.hintColor)
  const blurChat = useStore(state => state.blurChat)
  const blurPages = useStore(state => state.blurPages)
  const blurMenu = useStore(state => state.blurMenu)
  const blurSettings = useStore(state => state.blurSettings)
  const hintWeightSidebar = useStore(state => state.hintWeightSidebar)
  const hintOpacitySidebar = useStore(state => state.hintOpacitySidebar)
  const hintColorSidebar = useStore(state => state.hintColorSidebar)
  const hintWeightHeader = useStore(state => state.hintWeightHeader)
  const hintOpacityHeader = useStore(state => state.hintOpacityHeader)
  const hintColorHeader = useStore(state => state.hintColorHeader)
  const hintWeightChat = useStore(state => state.hintWeightChat)
  const hintOpacityChat = useStore(state => state.hintOpacityChat)
  const hintColorChat = useStore(state => state.hintColorChat)
  const hintWeightComposer = useStore(state => state.hintWeightComposer)
  const hintOpacityComposer = useStore(state => state.hintOpacityComposer)
  const hintColorComposer = useStore(state => state.hintColorComposer)
  const chatColor = useStore(state => state.chatColor)
  const locale = useStore(state => state.locale)

  /** Read a picked image, store it as a user wallpaper, and make it current. */
  const applyImage = (file: File): void => {
    void fileToDataUrl(file)
      .then(async (dataUrl) => {
        const ok = await addCustomImage(dataUrl)
        if (ok) setBackground('image')
        else window.alert(t('aqua.wallpaperFailed'))
      })
      .catch(() => { window.alert(t('aqua.wallpaperFailed')) })
  }

  /** Read a picked video, capture its cover, list it, and switch the backdrop. */
  const applyVideo = (file: File): void => {
    void addCustomVideo(file).then((result) => {
      if (result === 'full') window.alert(t('aqua.videoFull'))
      else if (result === 'failed') window.alert(t('aqua.videoSaveFailed'))
      else setBackground('video')
    })
  }

  const fileRef = useRef<HTMLInputElement | null>(null)
  const videoRef = useRef<HTMLInputElement | null>(null)
  const fontFileRef = useRef<HTMLInputElement | null>(null)
  const [importedFonts, setImportedFonts] = useState<ImportedFont[]>([])
  const [openRegionMap, setOpenRegionMap] = useState<Record<string, boolean>>({})

  /* ---------- 两栏导航：一次只展示一个分类，点击切换并回到顶部 ---------- */
  const [section, setSection] = useState<PanelSection>(readPanelSection)
  const settingsRef = useRef<HTMLDivElement | null>(null)
  const navButtonRefs = useRef<Record<PanelSection, HTMLButtonElement | null>>({
    appearance: null,
    glass: null,
    background: null,
    typography: null,
    regions: null,
    decor: null,
  })
  const mainRef = useRef<HTMLDivElement | null>(null)

  /** Switch to one category (never auto-advances on scroll) and bring the detail pane to the top. */
  const jumpTo = (id: PanelSection): void => {
    setSection(id)
    writePanelSection(id)
    window.requestAnimationFrame(() => {
      mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    })
  }

  /* ---------- 外观 / 排版 helpers ---------- */
  const glassBrightness = dark ? glassBrightnessDark : glassBrightnessLight
  const bgBrightness = background === 'image'
    ? (dark ? bgBrightnessImageDark : bgBrightnessImageLight)
    : background === 'video'
      ? (dark ? bgBrightnessVideoDark : bgBrightnessVideoLight)
      : (dark ? bgBrightnessDark : bgBrightnessLight)
  const chinese = isChineseLocale(locale)

  useEffect(() => {
    let cancelled = false
    void ensureImportedFontFaces()
      .then((fonts) => { if (!cancelled) setImportedFonts(fonts) })
      .catch(() => { /* no IndexedDB — the import entry simply stays inert */ })
    return () => { cancelled = true }
  }, [])

  const optionLabel = (preset: { zh: string, en: string }): string => (chinese ? preset.zh : preset.en)

  const toImportedOptions = (): Array<{
    id: string
    zh: string
    en: string
    stack: string
    source: 'imported'
    badge: string
    onDelete: () => void
  }> => importedFonts.map(font => ({
    id: `imported:${font.id}`,
    zh: font.family,
    en: font.family,
    stack: `"${font.family}"`,
    source: 'imported' as const,
    badge: t('aqua.fontImportedBadge'),
    onDelete: () => { onDeleteFont(font) },
  }))

  const textFontOptions = [...TEXT_FONT_PRESETS, ...toImportedOptions()]
  const codeFontOptions = [...CODE_FONT_PRESETS, ...toImportedOptions()]

  const stackOf = (list: typeof textFontOptions, id: string): string => list.find(option => option.id === id)?.stack ?? ''
  const idOf = (list: typeof textFontOptions, stack: string): string => list.find(option => option.stack === stack)?.id ?? 'theme'

  const pickerOptions = (list: typeof textFontOptions): FontPickerOption[] => list.map((option) => {
    const imported = 'badge' in option && typeof option.badge === 'string'
    const removable = 'onDelete' in option && typeof option.onDelete === 'function'
    return {
      id: option.id,
      label: optionLabel(option),
      badge: imported ? option.badge as string : undefined,
      onDelete: removable ? option.onDelete as () => void : undefined,
    }
  })

  const importFailureText = (error: unknown): string => {
    if (error instanceof FontImportError) {
      if (error.reason === 'empty') return t('aqua.fontImportEmpty')
      if (error.reason === 'too-large') return t('aqua.fontImportTooLarge')
      if (error.reason === 'not-a-font') return t('aqua.fontImportNotAFont')
      if (error.reason === 'collection') return t('aqua.fontImportCollection')
    }
    return t('aqua.fontImportFailed')
  }

  const onFontFileChosen = (file: File | undefined): void => {
    if (file === undefined) return
    void (async () => {
      try {
        const saved = await saveImportedFont(file)
        setImportedFonts(await ensureImportedFontFaces())
        if (!await verifyImportedFont(saved.family)) {
          window.alert(t('aqua.fontImportBroken'))
          return
        }
        setFontText(`"${saved.family}"`)
        window.alert(`${t('aqua.importOkTitle')}：${saved.family}\n\n${t('aqua.importOkBody')}`)
      } catch (error) {
        window.alert(importFailureText(error))
      }
    })()
  }

  const onDeleteFont = (font: ImportedFont): void => {
    if (!window.confirm(t('aqua.deleteFontConfirm'))) return
    const stack = `"${font.family}"`
    void (async () => {
      await deleteImportedFont(font.id)
      releaseImportedFont(font.id)
      if (fontText === stack) resetFontText()
      if (fontCode === stack) resetFontCode()
      if (hintFont === stack) setHintFont('')
      setImportedFonts(await ensureImportedFontFaces())
    })()
  }

  /** The four glass regions, in reading order, with their live values. */
  const regionRows = [
    { key: 'sidebar' as const, label: t('aqua.regionSidebar'), body: weightBodySidebar, heading: weightHeadingSidebar, hintW: hintWeightSidebar, hintO: hintOpacitySidebar, hintC: hintColorSidebar },
    { key: 'header' as const, label: t('aqua.regionHeader'), body: weightBodyHeader, heading: weightHeadingHeader, hintW: hintWeightHeader, hintO: hintOpacityHeader, hintC: hintColorHeader },
    { key: 'chat' as const, label: t('aqua.regionChat'), body: weightBodyChat, heading: weightHeadingChat, hintW: hintWeightChat, hintO: hintOpacityChat, hintC: hintColorChat },
    { key: 'composer' as const, label: t('aqua.regionComposer'), body: weightBodyComposer, heading: weightHeadingComposer, hintW: hintWeightComposer, hintO: hintOpacityComposer, hintC: hintColorComposer },
  ]

  /** Explanatory-text families: "follow body" first, then every text preset. */
  const hintFontOptions: FontPickerOption[] = [
    { id: 'follow', label: t('aqua.hintFontFollow') },
    ...pickerOptions(textFontOptions).slice(1),
  ]

  /** Visible sections + their copy. */
  const sections: SectionMeta[] = [
    { id: 'appearance', label: t('aqua.navAppearance'), title: t('aqua.navAppearance'), desc: t('aqua.appearanceSectionDesc'), icon: <IconSun /> },
    { id: 'glass', label: t('aqua.navGlass'), title: t('aqua.navGlass'), desc: t('aqua.glassSectionDesc'), icon: <IconGlass /> },
    { id: 'background', label: t('aqua.navBackground'), title: t('aqua.navBackground'), desc: t('aqua.backgroundSectionDesc'), icon: <IconImage /> },
    { id: 'typography', label: t('aqua.navTypography'), title: t('aqua.navTypography'), desc: t('aqua.typographySectionDesc'), icon: <IconType /> },
    { id: 'regions', label: t('aqua.navRegions'), title: t('aqua.navRegions'), desc: t('aqua.regionsSectionDesc'), icon: <IconLayout /> },
    { id: 'decor', label: t('aqua.navDecor'), title: t('aqua.navDecor'), desc: t('aqua.decorSectionDesc'), icon: <IconSparkle /> },
  ]
  const activeSection = sections.find(item => item.id === section) ?? sections[0]

  /* ---------- 修改计数（导航底部提示 + 分类小蓝点） ---------- */
  const dirtyAppearance = [
    palette !== 'ink' && palette !== 'theme',
    paletteOff !== '',
    preference !== 'system',
    chatColor !== '',
    hintColor !== '',
    scopeCodeInk !== '',
    scopeTerminalInk !== '',
  ].filter(Boolean).length
  const dirtyGlass = [
    blur !== 20,
    frost !== 7,
    glassBrightnessLight !== 0,
    glassBrightnessDark !== 0,
    blurChat !== 14,
    blurPages !== 14,
    menuOpacity !== 60,
    blurMenu >= 0,
    blurSettings >= 0,
  ].filter(Boolean).length
  const dirtyBackground = [
    background !== 'fluid',
    wallpaper !== '',
    video !== '',
    fluidHue !== 320,
    fluidDepth !== 25,
    bgBrightnessLight !== 0,
    bgBrightnessDark !== 0,
    bgBrightnessImageLight !== 0,
    bgBrightnessImageDark !== 0,
    bgBrightnessVideoLight !== 0,
    bgBrightnessVideoDark !== 0,
    wallpaperBlur !== 0,
    wallpaperFrost !== 0,
    videoBlur !== 6,
    videoBrightness !== 45,
    textHalo !== true,
    fluidMotion !== true,
  ].filter(Boolean).length
  const dirtyRegions = [
    weightBodySidebar !== 0,
    weightHeadingSidebar !== 0,
    weightBodyHeader !== 0,
    weightHeadingHeader !== 0,
    weightBodyChat !== 0,
    weightHeadingChat !== 0,
    weightBodyComposer !== 0,
    weightHeadingComposer !== 0,
    hintWeightSidebar !== 400,
    hintOpacitySidebar !== 92,
    hintColorSidebar !== '',
    hintWeightHeader !== 400,
    hintOpacityHeader !== 92,
    hintColorHeader !== '',
    hintWeightChat !== 400,
    hintOpacityChat !== 92,
    hintColorChat !== '',
    hintWeightComposer !== 400,
    hintOpacityComposer !== 92,
    hintColorComposer !== '',
  ].filter(Boolean).length
  const dirtyTypography = [
    fontText !== '',
    fontCode !== '',
    fontTerminal !== '',
    scopeCodeWeight !== 0,
    scopeTerminalWeight !== 0,
    fontSizeText !== 14,
    fontSizeCode !== 11,
    fontSizeTerminal !== 13,
    lineHeight !== 1.5,
    weightBody !== 400,
    weightHeading !== 600,
    hintWeight !== 400,
    hintOpacity !== 80,
    hintFont !== '',
  ].filter(Boolean).length
  const dirtyDecor = [
    whale !== true,
    whaleSize !== 100,
    whaleOpacity !== 100,
    whaleInk !== '',
    critters !== true,
    crittersDensity !== 60,
    crittersScale !== 100,
    critterInk !== '',
    mesh !== true,
    meshDensity !== 70,
    meshScale !== 100,
    meshInk !== '',
    ambientBreathe !== true,
    liquidMotion !== true,
    edgeFlow !== true,
    uiMotion !== true,
    spotlight !== true,
    spotlightSource !== 'fluid',
  ].filter(Boolean).length
  const dirtyBySection: Record<PanelSection, boolean> = {
    appearance: dirtyAppearance > 0,
    glass: dirtyGlass > 0,
    background: dirtyBackground > 0,
    typography: dirtyTypography > 0,
    regions: dirtyRegions > 0,
    decor: dirtyDecor > 0,
  }
  const modifiedCount = dirtyAppearance + dirtyGlass + dirtyBackground + dirtyTypography + dirtyRegions + dirtyDecor

  /* ---------- 方案作用范围卡片：沿用上方配色方案卡片的同款选中配色 ---------- */
  const activePalette = findPalette(palette)
  const activeScheme = dark ? activePalette.dark : activePalette.light
  // Mirror PalettePicker exactly: the "follow theme" entry carries no inline
  // custom properties, so its active card rides the neutral fallback rule.
  // Channel cards get the identical style object so their selected ring and
  // tint compute to the same values as the selected scheme card.
  const channelCardStyle = activeScheme.primary === ''
    ? undefined
    : ({ '--palette-ink': activeScheme.primary, '--palette-accent': activeScheme.accent } as CSSProperties)

  const resetLabel = t('aqua.fontReset')
  const resetTitle = t('aqua.fontResetTitle')

  return (
    <div className={s.settings} ref={settingsRef}>
      {/* ---------------- Left: sticky category nav ---------------- */}
      <aside className={s.nav} aria-label={t('aqua.navLabel')}>
        <div className={s.navTitle}>{t('aqua.title')}</div>
        <div className={s.navSub}>{t('aqua.navSub')}</div>
        <div className={s.navLabel}>{t('aqua.navLabel')}</div>
        <div className={s.navList}>
          {sections.map(item => (
            <button
              key={item.id}
              type="button"
              ref={(el) => { navButtonRefs.current[item.id] = el }}
              className={item.id === section ? `${s.navItem} ${s.navItemActive}` : s.navItem}
              aria-current={item.id === section ? 'true' : undefined}
              onClick={() => {
                if (item.id !== section) {
                  const fromEl = navButtonRefs.current[section]
                  const toEl = navButtonRefs.current[item.id]
                  if (fromEl !== null && toEl !== null) {
                    const box = (el: HTMLElement) => {
                      const r = el.getBoundingClientRect()
                      const cs = getComputedStyle(el)
                      const l = parseFloat(cs.borderLeftWidth) || 0
                      const rr = parseFloat(cs.borderRightWidth) || 0
                      const t = parseFloat(cs.borderTopWidth) || 0
                      const b = parseFloat(cs.borderBottomWidth) || 0
                      return { left: r.left + l, top: r.top + t, width: r.width - l - rr, height: r.height - t - b }
                    }
                    playLiquidIndicator(
                      { el: fromEl, rect: box(fromEl) },
                      { el: toEl, rect: box(toEl) },
                      toEl,
                    )
                  }
                }
                jumpTo(item.id)
              }}
            >
              {item.icon}
              <span>{item.label}</span>
              {dirtyBySection[item.id] && <span className={s.navDot} aria-hidden="true" />}
            </button>
          ))}
        </div>
        <div className={s.navFoot}>
          {modifiedCount > 0 && (
            <div className={s.navTip}>
              <b>{t('aqua.modifiedHint').replace('{0}', String(modifiedCount))}</b>
            </div>
          )}
          <button
            type="button"
            className={s.navReset}
            title={t('aqua.resetAllSettingsTitle')}
            onClick={() => { resetAll() }}
          >
            <span className={s.navResetIcon} aria-hidden="true">↺</span>
            <span>{t('aqua.resetAllSettings')}</span>
          </button>
        </div>
      </aside>

      {/* ---------------- Right: section content (only this pane scrolls) ---------------- */}
      <div className={s.main} ref={mainRef}>
        <div className={`${s.paneHead} ${s.flowIn}`} key={section}>
          <div>
            <div className={s.crumb}>{t('aqua.title')}<i>/</i>{activeSection.label}</div>
            <div className={s.paneTitle}>{activeSection.title}</div>
            <div className={s.paneDesc}>{activeSection.desc}</div>
          </div>
          <div className={s.paneBadge}>{t('aqua.previewBadge')}</div>
        </div>

        {/* ===================== 01 外观 ===================== */}
        {section === 'appearance' && (
          <section className={`${s.section} ${s.flowIn}`} data-section="appearance">
          <div className={s.card}>
            <SettingRow
              title={t('aqua.appearanceMode')}
              hint={t('aqua.appearanceHint')}
              control={(
                <Segmented
                  variant="chips"
                  label={t('aqua.appearanceMode')}
                  value={preference}
                  options={[
                    { id: 'light' as const, label: t('aqua.appearanceLight'), icon: '☀' },
                    { id: 'dark' as const, label: t('aqua.appearanceDark'), icon: '☾' },
                    { id: 'system' as const, label: t('aqua.appearanceSystem'), icon: '◐' },
                  ]}
                  onSelect={setThemePreference}
                />
              )}
            />
          </div>

          <div className={s.card}>
            <SettingRow
              stacked
              title={t('aqua.textColorScheme')}
              hint={t('aqua.textColorHint')}
              reset={(
                <RowReset
                  dirty={palette !== 'ink' && palette !== 'theme'}
                  label={resetLabel}
                  title={resetTitle}
                  onClick={resetPalette}
                />
              )}
              control={(
                <PalettePicker
                  bare
                  label={t('aqua.textColorScheme')}
                  value={palette}
                  themeLabel={optionLabel(TEXT_PALETTES[0])}
                  sample={t('aqua.paletteTipSample')}
                  accentSample={t('aqua.paletteTipAccent')}
                  hintSample={t('aqua.paletteTipHint')}
                  modeLabel={dark ? t('aqua.palettePreviewDark') : t('aqua.palettePreviewLight')}
                  options={TEXT_PALETTES.map(item => ({
                    id: item.id,
                    label: paletteName(item, chinese, dark),
                    light: item.light,
                    dark: item.dark,
                    darkMode: dark,
                  }))}
                  onChange={setPalette}
                />
              )}
            />
            <SettingRow
              stacked
              title={t('aqua.paletteChannels')}
              hint={t('aqua.paletteChannelsHint')}
              control={(
                <div className={s.channelGridWrap}>
                  <div className={css.paletteBlock}>
                    <div className={css.channelGrid} role="group" aria-label={t('aqua.paletteChannels')}>
                      {PALETTE_CHANNELS.map(channel => {
                        const on = !paletteChannelsOff.includes(channel.id)
                        return (
                          <button
                            key={channel.id}
                            type="button"
                            role="switch"
                            aria-checked={on}
                            className={on ? `${css.paletteCard} ${css.paletteCardActive}` : `${css.paletteCard} ${css.channelCardOff}`}
                            style={channelCardStyle}
                            onClick={() => { setPaletteChannel(channel.id, !on) }}
                          >
                            <span className={css.paletteTop}>
                              <span className={css.channelMark} aria-hidden="true">{on && <IconCheckOutlineRegular />}</span>
                            </span>
                            <span className={css.channelName}>{optionLabel(channel)}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}
            />
          </div>

          <div className={s.card}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{t('aqua.colorGroup')}</div>
            </div>
            <SettingRow
              title={t('aqua.colorChat')}
              hint={t('aqua.colorChatHint')}
              control={(
                <ColorDots
                  bare
                  label={t('aqua.colorChat')}
                  value={chatColor}
                  options={CHAT_COLORS.map(item => ({ id: item.id, label: optionLabel(item), color: item.id === '' ? '' : (dark ? item.dark : item.light) }))}
                  onChange={setChatColor}
                />
              )}
              reset={<RowReset dirty={chatColor !== ''} label={resetLabel} title={resetTitle} onClick={() => { setChatColor('') }} />}
            />
            <SettingRow
              title={t('aqua.hintColorGlobal')}
              hint={t('aqua.hintColorHint')}
              control={(
                <ColorDots
                  bare
                  label={t('aqua.hintColorGlobal')}
                  value={hintColor}
                  options={HINT_COLORS.map(item => ({ id: item.id, label: optionLabel(item), color: item.id === '' ? '' : (dark ? item.dark : item.light) }))}
                  onChange={setHintColor}
                />
              )}
              reset={<RowReset dirty={hintColor !== ''} label={resetLabel} title={resetTitle} onClick={() => { setHintColor('') }} />}
            />

            <SettingRow
              title={t('aqua.scopeCodeInk')}
              control={(
                <ColorDots
                  bare
                  label={t('aqua.scopeCodeInk')}
                  value={scopeCodeInk}
                  options={HINT_COLORS.map(item => ({ id: item.id, label: optionLabel(item), color: item.id === '' ? '' : (dark ? item.dark : item.light) }))}
                  onChange={setScopeCodeInk}
                />
              )}
              reset={<RowReset dirty={scopeCodeInk !== ''} label={resetLabel} title={resetTitle} onClick={() => { setScopeCodeInk('') }} />}
            />
            <SettingRow
              title={t('aqua.scopeTerminalInk')}
              control={(
                <ColorDots
                  bare
                  label={t('aqua.scopeTerminalInk')}
                  value={scopeTerminalInk}
                  options={HINT_COLORS.map(item => ({ id: item.id, label: optionLabel(item), color: item.id === '' ? '' : (dark ? item.dark : item.light) }))}
                  onChange={setScopeTerminalInk}
                />
              )}
              reset={<RowReset dirty={scopeTerminalInk !== ''} label={resetLabel} title={resetTitle} onClick={() => { setScopeTerminalInk('') }} />}
            />
            <div className={s.cardHint}>{t('aqua.scopeInkHint')}</div>
          </div>
          </section>
        )}

        {/* ===================== 02 玻璃材质 ===================== */}
        {section === 'glass' && (
          <section className={`${s.section} ${s.flowIn}`} data-section="glass">
          {/* Live glass preview: reacts to blur / frost / brightness / menu opacity. */}
          <div className={s.preview}>
            <div className={s.previewGlass}>
              <span className={s.previewBubble}>{t('aqua.previewSample')}</span>
              <span className={s.previewSample}>{t('aqua.previewBodySample')}</span>
              <span className={s.previewHint}>{t('aqua.previewHintSample')}</span>
            </div>
            <div className={s.previewMeta}>
              <div className={s.previewTitle}>{t('aqua.previewTitle')}</div>
              <div className={s.previewKpis}>
                <span className={s.kpi}>{t('aqua.blur')} <b>{blur}px</b></span>
                <span className={s.kpi}>{t('aqua.frost')} <b>{frost}%</b></span>
                <span className={s.kpi}>{t('aqua.glassBrightness')} <b>{glassBrightness > 0 ? '+' : ''}{glassBrightness}%</b></span>
                <span className={s.kpi}>{t('aqua.menuOpacity')} <b>{menuOpacity}%</b></span>
              </div>
            </div>
          </div>

          <div className={s.card}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{t('aqua.coreGroup')}</div>
              <div className={s.cardNote}>{t('aqua.materialGroup')}</div>
            </div>
            <SettingRow
              title={t('aqua.blur')}
              control={<Knob bare label={t('aqua.blur')} value={blur} min={0} max={40} step={0.5} unit="px" onChange={setBlur} />}
              reset={<RowReset dirty={blur !== 20} label={resetLabel} title={resetTitle} onClick={() => { setBlur(20) }} />}
            />
            <SettingRow
              title={t('aqua.frost')}
              hint={t('aqua.frostHint')}
              control={<Knob bare label={t('aqua.frost')} value={frost} min={0} max={100} step={1} unit="%" onChange={setFrost} />}
              reset={<RowReset dirty={frost !== 7} label={resetLabel} title={resetTitle} onClick={() => { setFrost(7) }} />}
            />
            <SettingRow
              title={t('aqua.glassBrightness')}
              hint={t('aqua.glassBrightnessHint')}
              control={<Knob bare label={t('aqua.glassBrightness')} value={glassBrightness} min={-100} max={100} step={1} unit="%" onChange={setGlassBrightness} />}
              reset={<RowReset dirty={glassBrightness !== 0} label={resetLabel} title={resetTitle} onClick={() => { setGlassBrightness(0) }} />}
            />
          </div>

          <div className={s.card}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{t('aqua.pagesPopupsGroup')}</div>
            </div>
            <SettingRow
              title={t('aqua.blurChat')}
              hint={t('aqua.blurChatHint')}
              control={<Knob bare label={t('aqua.blurChat')} value={blurChat} min={0} max={40} step={0.5} unit="px" onChange={setBlurChat} />}
              reset={<RowReset dirty={blurChat !== 14} label={resetLabel} title={resetTitle} onClick={() => { setBlurChat(14) }} />}
            />
            <SettingRow
              title={t('aqua.blurPages')}
              hint={t('aqua.blurPagesHint')}
              control={<Knob bare label={t('aqua.blurPages')} value={blurPages} min={0} max={40} step={0.5} unit="px" onChange={setBlurPages} />}
              reset={<RowReset dirty={blurPages !== 14} label={resetLabel} title={resetTitle} onClick={() => { setBlurPages(14) }} />}
            />
            <SettingRow
              title={t('aqua.menuOpacity')}
              hint={t('aqua.menuOpacityHint')}
              control={<Knob bare label={t('aqua.menuOpacity')} value={menuOpacity} min={0} max={100} step={1} unit="%" onChange={setMenuOpacity} />}
              reset={<RowReset dirty={menuOpacity !== 60} label={resetLabel} title={resetTitle} onClick={() => { setMenuOpacity(60) }} />}
            />
            <SettingRow
              stacked
              title={t('aqua.blurMenu')}
              hint={t('aqua.blurMenuHint')}
              control={(
                <div className={s.menuBlurCtl}>
                  <Segmented
                    label={t('aqua.blurMenu')}
                    value={blurMenu < 0 ? 'follow' : 'custom'}
                    options={[
                      { id: 'follow' as const, label: t('aqua.blurMenuFollow') },
                      { id: 'custom' as const, label: t('aqua.blurMenuCustom') },
                    ]}
                    onSelect={(id) => {
                      if (id === 'follow') setBlurMenu(-1)
                      else if (blurMenu < 0) setBlurMenu(blur)
                    }}
                  />
                  {blurMenu >= 0 && (
                    <span className={s.menuBlurKnob}>
                      <Knob bare label={t('aqua.blurMenu')} value={blurMenu} min={0} max={40} step={0.5} unit="px" onChange={setBlurMenu} />
                    </span>
                  )}
                </div>
              )}
              reset={<RowReset dirty={blurMenu >= 0} label={resetLabel} title={resetTitle} onClick={() => { setBlurMenu(-1) }} />}
            />
            <SettingRow
              stacked
              title={t('aqua.blurSettings')}
              hint={t('aqua.blurSettingsHint')}
              control={(
                <div className={s.menuBlurCtl}>
                  <Segmented
                    label={t('aqua.blurSettings')}
                    value={blurSettings < 0 ? 'follow' : 'custom'}
                    options={[
                      { id: 'follow' as const, label: t('aqua.blurSettingsFollow') },
                      { id: 'custom' as const, label: t('aqua.blurSettingsCustom') },
                    ]}
                    onSelect={(id) => {
                      if (id === 'follow') setBlurSettings(-1)
                      else if (blurSettings < 0) setBlurSettings(blur)
                    }}
                  />
                  {blurSettings >= 0 && (
                    <span className={s.menuBlurKnob}>
                      <Knob bare label={t('aqua.blurSettings')} value={blurSettings} min={0} max={40} step={0.5} unit="px" onChange={setBlurSettings} />
                    </span>
                  )}
                </div>
              )}
              reset={<RowReset dirty={blurSettings >= 0} label={resetLabel} title={resetTitle} onClick={() => { setBlurSettings(-1) }} />}
            />
          </div>
          </section>
        )}

        {/* ===================== 03 背景 ===================== */}
        {section === 'background' && (
          <section className={`${s.section} ${s.flowIn}`} data-section="background">
          <div className={s.card}>
            <SettingRow
              title={t('aqua.backgroundSource')}
              hint={t('aqua.backgroundSourceHint')}
              control={(
                <Segmented
                  label={t('aqua.background')}
                  value={background}
                  options={[
                    { id: 'fluid' as const, label: t('aqua.backgroundFluid') },
                    { id: 'image' as const, label: t('aqua.backgroundImage') },
                    { id: 'video' as const, label: t('aqua.backgroundVideo') },
                  ]}
                  onSelect={setBackground}
                />
              )}
            />

            {background === 'fluid' && (
              <>
                <SettingRow
                  title={t('aqua.fluidHue')}
                  control={<Knob bare label={t('aqua.fluidHue')} value={fluidHue} min={0} max={360} step={1} unit="°" onChange={setFluidHue} />}
                  reset={<RowReset dirty={fluidHue !== 320} label={resetLabel} title={resetTitle} onClick={() => { setFluidHue(320) }} />}
                />
                <SettingRow
                  title={t('aqua.fluidDepth')}
                  control={<Knob bare label={t('aqua.fluidDepth')} value={fluidDepth} min={0} max={100} step={1} unit="%" onChange={setFluidDepth} />}
                  reset={<RowReset dirty={fluidDepth !== 25} label={resetLabel} title={resetTitle} onClick={() => { setFluidDepth(25) }} />}
                />
                <SettingRow
                  title={t('aqua.fluidMotion')}
                  hint={t('aqua.fluidMotionHint')}
                  control={<Switch checked={fluidMotion} label={t('aqua.fluidMotion')} onChange={setFluidMotion} />}
                />
              </>
            )}

            {background === 'image' && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className={css.fileInput}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file !== undefined) applyImage(file)
                    e.target.value = ''
                  }}
                />
                <div className={s.wideBlock}>
                  <WallpaperGrid
                    tiles={[
                      ...BUILTIN_WALLPAPERS.map(item => ({
                        marker: `builtin:${item.id}`,
                        url: item.dataUrl,
                        builtin: true,
                      })),
                      ...customImages.map(marker => ({
                        marker,
                        url: imageUrls[marker] ?? '',
                        builtin: false,
                      })),
                    ]}
                    active={wallpaper}
                    copy={{
                      label: t('aqua.wallpaperList'),
                      selectAll: t('aqua.selectAll'),
                      remove: t('aqua.deletePicked'),
                      cancel: t('aqua.cancel'),
                      confirm: t('aqua.deleteWallpaperConfirm'),
                      add: t('aqua.customWallpaper'),
                      badge: t('aqua.builtinBadge'),
                      hint: t('aqua.wallpaperHint'),
                    }}
                    onPick={setWallpaper}
                    onAdd={() => { fileRef.current?.click() }}
                    onDelete={removeCustomImages}
                  />
                </div>
                <SettingRow
                  title={t('aqua.wallpaperBlur')}
                  control={<Knob bare label={t('aqua.wallpaperBlur')} value={wallpaperBlur} min={0} max={40} step={0.5} unit="px" onChange={setWallpaperBlur} />}
                  reset={<RowReset dirty={wallpaperBlur !== 0} label={resetLabel} title={resetTitle} onClick={() => { setWallpaperBlur(0) }} />}
                />
                <SettingRow
                  title={t('aqua.wallpaperFrost')}
                  control={<Knob bare label={t('aqua.wallpaperFrost')} value={wallpaperFrost} min={0} max={100} step={1} unit="%" onChange={setWallpaperFrost} />}
                  reset={<RowReset dirty={wallpaperFrost !== 0} label={resetLabel} title={resetTitle} onClick={() => { setWallpaperFrost(0) }} />}
                />
              </>
            )}

            {background === 'video' && (
              <>
                <input
                  ref={videoRef}
                  type="file"
                  accept="video/mp4,video/webm,video/ogg,video/quicktime"
                  className={css.fileInput}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file !== undefined) applyVideo(file)
                    e.target.value = ''
                  }}
                />
                <div className={s.wideBlock}>
                  <WallpaperGrid
                    tiles={customVideos.map(marker => ({
                      marker,
                      url: videoCovers[marker] ?? '',
                      builtin: false,
                    }))}
                    active={video}
                    copy={{
                      label: t('aqua.videoList'),
                      selectAll: t('aqua.selectAll'),
                      remove: t('aqua.deletePicked'),
                      cancel: t('aqua.cancel'),
                      confirm: t('aqua.deleteWallpaperConfirm'),
                      add: t('aqua.customVideo'),
                      badge: t('aqua.builtinBadge'),
                      empty: t('aqua.videoEmptyHint'),
                    }}
                    onPick={setVideo}
                    onAdd={() => { videoRef.current?.click() }}
                    onDelete={removeCustomVideos}
                    addDisabled={customVideos.length >= MAX_CUSTOM_VIDEOS}
                  />
                </div>
                <SettingRow
                  title={t('aqua.videoBlur')}
                  control={<Knob bare label={t('aqua.videoBlur')} value={videoBlur} min={0} max={40} step={0.5} unit="px" onChange={setVideoBlur} />}
                  reset={<RowReset dirty={videoBlur !== 6} label={resetLabel} title={resetTitle} onClick={() => { setVideoBlur(6) }} />}
                />
                <SettingRow
                  title={t('aqua.videoBrightness')}
                  control={<Knob bare label={t('aqua.videoBrightness')} value={videoBrightness} min={0} max={100} step={1} unit="%" onChange={setVideoBrightness} />}
                  reset={<RowReset dirty={videoBrightness !== 45} label={resetLabel} title={resetTitle} onClick={() => { setVideoBrightness(45) }} />}
                />
                <div className={s.cardHint}>{t('aqua.videoHint')}</div>
              </>
            )}

            <SettingRow
              title={t('aqua.bgBrightness')}
              hint={t('aqua.bgBrightnessHint')}
              control={<Knob bare label={t('aqua.bgBrightness')} value={bgBrightness} min={-100} max={100} step={1} unit="%" onChange={setBgBrightness} />}
              reset={<RowReset dirty={bgBrightness !== 0} label={resetLabel} title={resetTitle} onClick={() => { setBgBrightness(0) }} />}
            />
            <SettingRow
              title={t('aqua.textHalo')}
              hint={t('aqua.textHaloHint')}
              control={<Switch checked={textHalo} label={t('aqua.textHalo')} onChange={setTextHalo} />}
            />
          </div>
          </section>
        )}

        {/* ===================== 04 文字 ===================== */}
        {section === 'typography' && (
          <section className={`${s.section} ${s.flowIn}`} data-section="typography">
          <div className={s.card}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{t('aqua.fontsGroup')}</div>
              <div className={s.cardNote}>{t('aqua.importFontHint')}</div>
            </div>
            <SettingRow
              title={t('aqua.fontText')}
              hint={t('aqua.fontTextHint')}
              control={(
                <>
                  <FontPicker
                    bare
                    label={t('aqua.fontText')}
                    value={idOf(textFontOptions, fontText)}
                    options={pickerOptions(textFontOptions)}
                    onChange={(id) => { setFontText(stackOf(textFontOptions, id)) }}
                    onRestore={resetFontText}
                    restoreLabel={t('aqua.fontRestoreAll')}
                    deleteLabel={t('aqua.deleteFont')}
                  />
                  <button type="button" className={css.importBtn} onClick={() => { fontFileRef.current?.click() }}>
                    {t('aqua.importFont')}
                  </button>
                  <input
                    ref={fontFileRef}
                    type="file"
                    accept=".ttf,.otf,.woff,.woff2"
                    className={css.fileInput}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      onFontFileChosen(file)
                    }}
                  />
                </>
              )}
              reset={<RowReset dirty={fontText !== ''} label={resetLabel} title={resetTitle} onClick={resetFontText} />}
            />
            <SettingRow
              title={t('aqua.fontCode')}
              hint={t('aqua.fontCodeHint')}
              control={(
                <FontPicker
                  bare
                  label={t('aqua.fontCode')}
                  value={idOf(codeFontOptions, fontCode)}
                  options={pickerOptions(codeFontOptions)}
                  onChange={(id) => { setFontCode(stackOf(codeFontOptions, id)) }}
                  onRestore={resetFontCode}
                  restoreLabel={t('aqua.fontRestoreAll')}
                  deleteLabel={t('aqua.deleteFont')}
                />
              )}
              reset={<RowReset dirty={fontCode !== ''} label={resetLabel} title={resetTitle} onClick={resetFontCode} />}
            />
            <SettingRow
              title={t('aqua.fontTerminal')}
              hint={t('aqua.fontTerminalHint')}
              control={(
                <FontPicker
                  bare
                  label={t('aqua.fontTerminal')}
                  value={idOf(codeFontOptions, fontTerminal)}
                  options={pickerOptions(codeFontOptions)}
                  onChange={(id) => { setFontTerminal(stackOf(codeFontOptions, id)) }}
                  onRestore={() => { setFontTerminal('') }}
                  restoreLabel={t('aqua.fontRestoreAll')}
                  deleteLabel={t('aqua.deleteFont')}
                />
              )}
              reset={<RowReset dirty={fontTerminal !== ''} label={resetLabel} title={resetTitle} onClick={() => { setFontTerminal('') }} />}
            />
          </div>

          <div className={s.card}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{t('aqua.scopeGroup')}</div>
              <div className={s.cardNote}>{t('aqua.scopeWeightHint')}</div>
            </div>
            <SettingRow
              title={t('aqua.scopeCodeWeight')}
              control={<WeightSelect label={t('aqua.scopeCodeWeight')} value={scopeCodeWeight} followLabel={t('aqua.weightFollow')} onChange={setScopeCodeWeight} />}
              reset={<RowReset dirty={scopeCodeWeight !== 0} label={resetLabel} title={resetTitle} onClick={() => { setScopeCodeWeight(0) }} />}
            />
            <SettingRow
              title={t('aqua.scopeTerminalWeight')}
              control={<WeightSelect label={t('aqua.scopeTerminalWeight')} value={scopeTerminalWeight} followLabel={t('aqua.weightFollow')} onChange={setScopeTerminalWeight} />}
              reset={<RowReset dirty={scopeTerminalWeight !== 0} label={resetLabel} title={resetTitle} onClick={() => { setScopeTerminalWeight(0) }} />}
            />
          </div>

          <div className={s.card}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{t('aqua.sizeGroup')}</div>
              <div className={s.cardNote}>{t('aqua.fontSizeHint')}</div>
            </div>
            <SettingRow
              title={t('aqua.fontSizeText')}
              control={<Knob bare label={t('aqua.fontSizeText')} value={fontSizeText} min={10} max={22} step={1} unit="px" onChange={(value) => { setFontSizeRole('text', value) }} />}
              reset={<RowReset dirty={fontSizeText !== 14} label={resetLabel} title={resetTitle} onClick={() => { resetFontSizeRole('text') }} />}
            />
            <SettingRow
              title={t('aqua.fontSizeCode')}
              control={<Knob bare label={t('aqua.fontSizeCode')} value={fontSizeCode} min={10} max={16} step={1} unit="px" onChange={(value) => { setFontSizeRole('code', value) }} />}
              reset={<RowReset dirty={fontSizeCode !== 11} label={resetLabel} title={resetTitle} onClick={() => { resetFontSizeRole('code') }} />}
            />
            <SettingRow
              title={t('aqua.fontSizeTerminal')}
              control={<Knob bare label={t('aqua.fontSizeTerminal')} value={fontSizeTerminal} min={10} max={20} step={1} unit="px" onChange={(value) => { setFontSizeRole('terminal', value) }} />}
              reset={<RowReset dirty={fontSizeTerminal !== 13} label={resetLabel} title={resetTitle} onClick={() => { resetFontSizeRole('terminal') }} />}
            />
            <SettingRow
              title={t('aqua.lineHeight')}
              hint={t('aqua.lineHeightHint')}
              control={<Knob bare label={t('aqua.lineHeight')} value={lineHeight} min={1} max={2.5} step={0.05} unit="" onChange={setLineHeight} />}
              reset={<RowReset dirty={lineHeight !== 1.5} label={resetLabel} title={resetTitle} onClick={resetLineHeight} />}
              preview={<PreviewBubble text={t('aqua.previewLineHeight')} style={{ lineHeight }} />}
            />
          </div>

          <div className={s.card}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{t('aqua.weightGroup')}</div>
              <div className={s.cardNote}>{t('aqua.weightHint')}</div>
            </div>
            <SettingRow
              title={t('aqua.weightBody')}
              control={<Knob bare label={t('aqua.weightBody')} value={weightBody} min={300} max={800} step={100} unit="" ticks={WEIGHT_TICKS} onChange={setWeightBody} />}
              reset={<RowReset dirty={weightBody !== 400} label={resetLabel} title={resetTitle} onClick={() => { setWeightBody(400) }} />}
              preview={<PreviewBubble text={t('aqua.previewBodyWeight')} style={{ fontWeight: weightBody }} />}
            />
            <SettingRow
              title={t('aqua.weightHeading')}
              control={<Knob bare label={t('aqua.weightHeading')} value={weightHeading} min={400} max={800} step={100} unit="" ticks={WEIGHT_TICKS} onChange={setWeightHeading} />}
              reset={<RowReset dirty={weightHeading !== 600} label={resetLabel} title={resetTitle} onClick={() => { setWeightHeading(600) }} />}
              preview={<PreviewBubble text={t('aqua.previewHeadingWeight')} style={{ fontWeight: weightHeading, fontSize: 15 }} />}
            />
          </div>

          <div className={s.card}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{t('aqua.hintGroup')}</div>
              <div className={s.cardNote}>{t('aqua.hintGroupHint')}</div>
            </div>
            <SettingRow
              title={t('aqua.hintFont')}
              hint={t('aqua.hintFontHint')}
              control={(
                <FontPicker
                  bare
                  label={t('aqua.hintFont')}
                  value={hintFont === '' ? 'follow' : (idOf(textFontOptions, hintFont) === 'theme' ? 'follow' : idOf(textFontOptions, hintFont))}
                  options={hintFontOptions}
                  onChange={(id) => { setHintFont(id === 'follow' ? '' : stackOf(textFontOptions, id)) }}
                  restoreLabel={t('aqua.fontRestoreAll')}
                  deleteLabel={t('aqua.deleteFont')}
                />
              )}
              reset={<RowReset dirty={hintFont !== ''} label={resetLabel} title={resetTitle} onClick={() => { setHintFont('') }} />}
            />
            <SettingRow
              title={t('aqua.hintWeight')}
              control={<Knob bare label={t('aqua.hintWeight')} value={hintWeight} min={300} max={800} step={100} unit="" ticks={WEIGHT_TICKS} onChange={setHintWeight} />}
              reset={<RowReset dirty={hintWeight !== 400} label={resetLabel} title={resetTitle} onClick={() => { setHintWeight(400) }} />}
            />
            <SettingRow
              title={t('aqua.hintOpacity')}
              control={<Knob bare label={t('aqua.hintOpacity')} value={hintOpacity} min={40} max={100} step={5} unit="%" onChange={setHintOpacity} />}
              reset={<RowReset dirty={hintOpacity !== 80} label={resetLabel} title={resetTitle} onClick={() => { setHintOpacity(80) }} />}
            />
          </div>


          </section>
        )}

        {/* ===================== 05 分区调整 ===================== */}
        {section === 'regions' && (
          <section className={`${s.section} ${s.flowIn}`} data-section="regions">
          <div className={s.card}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{t('aqua.regionsCard')}</div>
              <div className={s.cardNote}>{t('aqua.regionWeights')}</div>
            </div>
            {regionRows.map(region => {
              const open = openRegionMap[region.key] === true
              const label = (value: number) => (value === 0 ? t('aqua.weightFollow') : String(value))
              const regionDirty = region.body !== 0 || region.heading !== 0
                || region.hintW !== 400 || region.hintO !== 92 || region.hintC !== ''
              return (
                <div key={region.key} className={s.accordion}>
                  <button
                    type="button"
                    className={s.accordionHead}
                    aria-expanded={open}
                    onClick={() => { setOpenRegionMap(prev => ({ ...prev, [region.key]: !open })) }}
                  >
                    <span className={s.accChevron} data-open={open}>▸</span>
                    <span>{region.label}</span>
                    {regionDirty && <span className={s.navDot} aria-hidden="true" />}
                    <span className={s.accSummary}>{label(region.body) + ' / ' + label(region.heading)}</span>
                  </button>
                  {open && (
                    <div className={s.accBody}>
                      <SettingRow
                        title={t('aqua.weightColumn')}
                        control={<WeightSelect label={region.label + ' ' + t('aqua.weightColumn')} value={region.body} followLabel={t('aqua.weightFollow')} onChange={(value) => { setRegionWeight(region.key, 'body', value) }} />}
                        reset={<RowReset dirty={region.body !== 0} label={resetLabel} title={resetTitle} onClick={() => { setRegionWeight(region.key, 'body', 0) }} />}
                      />
                      <SettingRow
                        title={t('aqua.weightHeadingColumn')}
                        control={<WeightSelect label={region.label + ' ' + t('aqua.weightHeadingColumn')} value={region.heading} followLabel={t('aqua.weightFollow')} onChange={(value) => { setRegionWeight(region.key, 'heading', value) }} />}
                        reset={<RowReset dirty={region.heading !== 0} label={resetLabel} title={resetTitle} onClick={() => { setRegionWeight(region.key, 'heading', 0) }} />}
                      />
                      <div className={s.subHead}>{t('aqua.regionHintGroup')}</div>
                      <SettingRow
                        title={t('aqua.hintWeight')}
                        control={<WeightSelect label={region.label + ' ' + t('aqua.hintWeight')} value={region.hintW} followLabel={t('aqua.weightFollow')} onChange={(value) => { setRegionHintNumber(region.key, 'weight', value) }} />}
                        reset={<RowReset dirty={region.hintW !== 400} label={resetLabel} title={resetTitle} onClick={() => { setRegionHintNumber(region.key, 'weight', 0) }} />}
                      />
                      <SettingRow
                        title={t('aqua.hintOpacity')}
                        control={(
                          <ValueSelect
                            label={region.label + ' ' + t('aqua.hintOpacity')}
                            value={region.hintO}
                            followLabel={t('aqua.weightFollow')}
                            options={HINT_OPACITY_STEPS}
                            render={(value) => `${value}%`}
                            onChange={(value) => { setRegionHintNumber(region.key, 'opacity', value) }}
                          />
                        )}
                        reset={<RowReset dirty={region.hintO !== 92} label={resetLabel} title={resetTitle} onClick={() => { setRegionHintNumber(region.key, 'opacity', 0) }} />}
                      />
                      <SettingRow
                        title={t('aqua.hintColor')}
                        control={(
                          <ColorDots
                            bare
                            label={t('aqua.hintColor')}
                            value={region.hintC}
                            options={HINT_COLORS.map(item => ({ id: item.id, label: optionLabel(item), color: item.id === '' ? '' : (dark ? item.dark : item.light) }))}
                            onChange={(id) => { setRegionHintColor(region.key, id) }}
                          />
                        )}
                        reset={<RowReset dirty={region.hintC !== ''} label={resetLabel} title={resetTitle} onClick={() => { setRegionHintColor(region.key, '') }} />}
                      />
                      <div className={s.row}>
                        <div className={s.rowText}>
                          <div className={s.rowHint}>{t('aqua.regionResetHint')}</div>
                        </div>
                        <div className={s.rowCtl}>
                          <button type="button" className={css.textBtn} onClick={() => { resetRegion(region.key) }}>
                            {t('aqua.regionReset')}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
            <div className={s.cardHint}>{t('aqua.regionWeightsHint')}</div>
            <div className={s.row}>
              <div className={s.rowText}>
                <div className={s.rowHint}>{t('aqua.regionWeights')}</div>
              </div>
              <div className={s.rowCtl}>
                <button type="button" className={css.textBtn} onClick={() => { resetRegionWeights(); resetRegionHints() }}>
                  {t('aqua.resetAllRegions')}
                </button>
              </div>
            </div>
          </div>


          </section>
        )}

        {/* ===================== 06 动效与装饰 ===================== */}
        {section === 'decor' && (
          <section className={`${s.section} ${s.flowIn}`} data-section="decor">
          <div className={s.card}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{t('aqua.envMotionGroup')}</div>
            </div>
            <SettingRow
              title={t('aqua.ambientBreathe')}
              hint={t('aqua.ambientBreatheHint')}
              control={
                <Switch
                  checked={background === 'fluid' && ambientBreathe}
                  disabled={background !== 'fluid'}
                  label={t('aqua.ambientBreathe')}
                  onChange={setAmbientBreathe}
                />
              }
            />
            <SettingRow
              title={t('aqua.whale')}
              control={<Switch checked={whale} label={t('aqua.whale')} onChange={setWhale} />}
            />
            {whale && (
              <>
                <SettingRow
                  title={t('aqua.whaleSize')}
                  control={<Knob bare label={t('aqua.whaleSize')} value={whaleSize} min={60} max={140} step={5} unit="%" onChange={setWhaleSize} />}
                  reset={<RowReset dirty={whaleSize !== 100} label={resetLabel} title={resetTitle} onClick={() => { setWhaleSize(100) }} />}
                />
                <SettingRow
                  title={t('aqua.whaleOpacity')}
                  control={<Knob bare label={t('aqua.whaleOpacity')} value={whaleOpacity} min={0} max={100} step={5} unit="%" onChange={setWhaleOpacity} />}
                  reset={<RowReset dirty={whaleOpacity !== 100} label={resetLabel} title={resetTitle} onClick={() => { setWhaleOpacity(100) }} />}
                />
                <SettingRow
                  title={t('aqua.whaleInk')}
                  control={(
                    <ColorDots
                      bare
                      label={t('aqua.whaleInk')}
                      value={whaleInk}
                      options={DECOR_INKS.map(item => ({ id: item.id, label: optionLabel(item), color: item.id === '' ? '' : (dark ? item.dark : item.light) }))}
                      onChange={setWhaleInk}
                    />
                  )}
                  reset={<RowReset dirty={whaleInk !== ''} label={resetLabel} title={resetTitle} onClick={() => { setWhaleInk('') }} />}
                />
              </>
            )}

            <SettingRow
              title={t('aqua.critters')}
              control={<Switch checked={critters} label={t('aqua.critters')} onChange={setCritters} />}
            />
            {critters && (
              <>
                <SettingRow
                  title={t('aqua.crittersDensity')}
                  control={<Knob bare label={t('aqua.crittersDensity')} value={crittersDensity} min={0} max={100} step={5} unit="%" onChange={setCrittersDensity} />}
                  reset={<RowReset dirty={crittersDensity !== 60} label={resetLabel} title={resetTitle} onClick={() => { setCrittersDensity(60) }} />}
                />
                <SettingRow
                  title={t('aqua.crittersScale')}
                  control={<Knob bare label={t('aqua.crittersScale')} value={crittersScale} min={60} max={140} step={5} unit="%" onChange={setCrittersScale} />}
                  reset={<RowReset dirty={crittersScale !== 100} label={resetLabel} title={resetTitle} onClick={() => { setCrittersScale(100) }} />}
                />
                <SettingRow
                  title={t('aqua.critterInk')}
                  control={(
                    <ColorDots
                      bare
                      label={t('aqua.critterInk')}
                      value={critterInk}
                      options={DECOR_INKS.map(item => ({ id: item.id, label: optionLabel(item), color: item.id === '' ? '' : (dark ? item.dark : item.light) }))}
                      onChange={setCritterInk}
                    />
                  )}
                  reset={<RowReset dirty={critterInk !== ''} label={resetLabel} title={resetTitle} onClick={() => { setCritterInk('') }} />}
                />
              </>
            )}

            <SettingRow
              title={t('aqua.mesh')}
              control={<Switch checked={mesh} label={t('aqua.mesh')} onChange={setMesh} />}
            />
            {mesh && (
              <>
                <SettingRow
                  title={t('aqua.meshDensity')}
                  control={<Knob bare label={t('aqua.meshDensity')} value={meshDensity} min={0} max={100} step={5} unit="%" onChange={setMeshDensity} />}
                  reset={<RowReset dirty={meshDensity !== 70} label={resetLabel} title={resetTitle} onClick={() => { setMeshDensity(70) }} />}
                />
                <SettingRow
                  title={t('aqua.meshScale')}
                  control={<Knob bare label={t('aqua.meshScale')} value={meshScale} min={60} max={140} step={5} unit="%" onChange={setMeshScale} />}
                  reset={<RowReset dirty={meshScale !== 100} label={resetLabel} title={resetTitle} onClick={() => { setMeshScale(100) }} />}
                />
                <SettingRow
                  title={t('aqua.meshInk')}
                  control={(
                    <ColorDots
                      bare
                      label={t('aqua.meshInk')}
                      value={meshInk}
                      options={DECOR_INKS.map(item => ({ id: item.id, label: optionLabel(item), color: item.id === '' ? '' : (dark ? item.dark : item.light) }))}
                      onChange={setMeshInk}
                    />
                  )}
                  reset={<RowReset dirty={meshInk !== ''} label={resetLabel} title={resetTitle} onClick={() => { setMeshInk('') }} />}
                />
              </>
            )}
          </div>

          <div className={s.card}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{t('aqua.uiMotionGroup')}</div>
            </div>
            <SettingRow
              title={t('aqua.liquidMotion')}
              hint={t('aqua.liquidMotionHint')}
              control={<Switch checked={liquidMotion} label={t('aqua.liquidMotion')} onChange={setLiquidMotion} />}
            />
            <SettingRow
              title={t('aqua.edgeFlow')}
              hint={t('aqua.edgeFlowHint')}
              control={<Switch checked={edgeFlow} label={t('aqua.edgeFlow')} onChange={setEdgeFlow} />}
            />
            <SettingRow
              title={t('aqua.uiMotion')}
              hint={t('aqua.uiMotionHint')}
              control={<Switch checked={uiMotion} label={t('aqua.uiMotion')} onChange={setUiMotion} />}
            />
          </div>

          <div className={s.card}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{t('aqua.interactGroup')}</div>
              <div className={s.cardNote}>{t('aqua.spotlightColorSource')}</div>
            </div>
            <SettingRow
              title={t('aqua.spotlight')}
              hint={t('aqua.spotlightHint')}
              control={(
                <>
                  <Segmented
                    label={t('aqua.spotlightColorSource')}
                    value={spotlightSource}
                    options={[
                      { id: 'fluid' as const, label: t('aqua.spotlightFluid') },
                      { id: 'palette' as const, label: t('aqua.spotlightPalette') },
                    ]}
                    onSelect={setSpotlightSource}
                  />
                  <Switch checked={spotlight} label={t('aqua.spotlight')} onChange={setSpotlight} />
                </>
              )}
            />
          </div>
          </section>
        )}
      </div>
    </div>
  )
}
