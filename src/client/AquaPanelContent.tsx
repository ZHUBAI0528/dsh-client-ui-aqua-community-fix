/**
 * Aqua glass-theme control body, shared by the sidebar panel page.
 *
 * Layout: a fixed appearance row (the same light/dark/system switch as
 * 设置 → 外观) followed by collapsible groups — glass material, background,
 * fonts, decorations. Font family / size / weight / colour-scheme settings each
 * carry a reset button and a hover preview so the effect is visible before the
 * value is committed.
 *
 * Every write goes straight through to the layer, so the skin moves live.
 */
import { useEffect, useRef, useState } from 'react'
import { IconCheckOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Collapsible, ColorDots, fileToDataUrl, FontPicker, Knob, PalettePicker, PreviewBubble, ResetButton, Segmented, TabBar, ValueSelect, WeightSelect,
  type FontPickerOption,
} from './AquaControls.tsx'
import { CHAT_COLORS, CODE_FONT_PRESETS, HINT_COLORS, PALETTE_CHANNELS, paletteName, TEXT_FONT_PRESETS, TEXT_PALETTES, type FontRole } from './typography.ts'
import { DECOR_INKS } from './decor-ink.ts'
import { deleteImportedFont, ensureImportedFontFaces, FontImportError, releaseImportedFont, saveImportedFont, verifyImportedFont, type ImportedFont } from './font-store.ts'
import { loadImageBlob, loadVideoCover } from './wallpaper-store.ts'
import { BUILTIN_WALLPAPERS } from './builtin-wallpapers.ts'
import type { AquaRowState } from './settings-store.ts'
import { isChineseLocale, type AquaLocaleKey } from './locales.ts'
import css from './AquaAppearanceRow.module.css'

/** Font-weight stops: these sliders move in 100s, there is nothing in between. */
const WEIGHT_TICKS = [300, 400, 500, 600, 700, 800] as const

/** Selectable explanatory-text strengths (5% steps; 0 = follow the global knob). */
const HINT_OPACITY_STEPS = [40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100] as const

/** How many user videos the backdrop list holds (mirrors the layer's cap). */
const MAX_CUSTOM_VIDEOS = 3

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

/**
 * Panel groups, in tab order, with the copy key each one uses. Single source
 * for the tab bar AND for restoring the remembered tab — a group present in one
 * list but not the other would render a dead tab or restore to one.
 */
const PANEL_TABS = [
  { id: 'glass', label: 'aqua.materialGroup' },
  { id: 'background', label: 'aqua.background' },
  { id: 'fonts', label: 'aqua.typographyGroup' },
  { id: 'colors', label: 'aqua.colorGroup' },
  { id: 'regions', label: 'aqua.regionsGroup' },
  { id: 'decor', label: 'aqua.decorGroup' },
] as const satisfies ReadonlyArray<{ id: string, label: AquaLocaleKey }>

/** One selectable group page. */
type PanelTab = typeof PANEL_TABS[number]['id']

/** localStorage key holding the tab to reopen on. */
const PANEL_TAB_KEY = 'dsh.ui-aqua.panelTab'

/**
 * The group the panel was last left on. Unknown ids (an older/newer build, a
 * hand-edited key) fall back to 背景 instead of rendering nothing.
 * @returns the tab to open with.
 */
function readPanelTab(): PanelTab {
  try {
    const raw = localStorage.getItem(PANEL_TAB_KEY)
    const hit = PANEL_TABS.find(item => item.id === raw)
    return hit?.id ?? 'background'
  } catch {
    return 'background'
  }
}

/** Persist the group so the next open lands on it. */
function writePanelTab(tab: PanelTab): void {
  try {
    localStorage.setItem(PANEL_TAB_KEY, tab)
  } catch {
    /* a storage-less profile still works for this session */
  }
}

/** Detect if running in Electron renderer. */
function isElectron(): boolean {
  try {
    // @ts-expect-error - process may not exist in browser
    return typeof process !== 'undefined' && !!process.versions?.electron
  } catch {
    return false
  }
}

/** Check if File System Access API is truly available (not just polyfilled). */
function hasNativeFileSystemAccess(): boolean {
  if (isElectron()) return false
  return typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function'
}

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
  setSubmenuHold: (value: boolean) => void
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
  /** Caption ink preset ('' = follow the explanatory colour). */
  setCaptionInk: (id: string) => void
  /** Caption strength (20-100). */
  setCaptionOpacity: (value: number) => void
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
 * Render the Aqua knob body.
 * @param props - composed slot props.
 * @returns the control groups.
 */
export function AquaPanelContent(props: AquaPanelContentComponentProps) {
  const { t, useStore } = props
  const {
    setBlur, setFrost, setGlassBrightness, setFluidHue, setFluidDepth, setBgBrightness,
    setBackground, setWallpaper, setVideo, addCustomImage, removeCustomImages, addCustomVideo, removeCustomVideos, setWhale, setCritters, setMesh, setMeshDensity, setMeshScale, setMeshInk, setWhaleSize, setWhaleOpacity, setWhaleInk, setCrittersDensity, setCrittersScale, setCritterInk, setTextHalo, setSpotlight, setSubmenuHold, setMenuOpacity,
    setWallpaperBlur, setWallpaperFrost, setVideoBlur, setVideoBrightness, authorizeVideo,
    setFontText, setFontCode, setFontTerminal, setScopeCodeInk, setScopeCodeWeight, setScopeTerminalInk, setScopeTerminalWeight, setCaptionInk, setCaptionOpacity, setFontSizeRole, setLineHeight, setWeightBody, setWeightHeading, setPalette, setPaletteChannel,
    resetFontText, resetFontCode, resetFontSizeRole, resetLineHeight, resetPalette,
    setThemePreference,
    setRegionWeight, setHintWeight, setHintOpacity, setHintFont, setHintColor, resetRegionWeights,
    setBlurChat, setBlurPages, setRegionHintNumber, setRegionHintColor, resetRegionHints, resetRegion, setChatColor,
  } = props

  const blur = useStore(s => s.blur)
  const frost = useStore(s => s.frost)
  const glassBrightnessLight = useStore(s => s.glassBrightnessLight)
  const glassBrightnessDark = useStore(s => s.glassBrightnessDark)
  const fluidHue = useStore(s => s.fluidHue)
  const fluidDepth = useStore(s => s.fluidDepth)
  const bgBrightnessLight = useStore(s => s.bgBrightnessLight)
  const bgBrightnessDark = useStore(s => s.bgBrightnessDark)
  const bgBrightnessImageLight = useStore(s => s.bgBrightnessImageLight)
  const bgBrightnessImageDark = useStore(s => s.bgBrightnessImageDark)
  const bgBrightnessVideoLight = useStore(s => s.bgBrightnessVideoLight)
  const bgBrightnessVideoDark = useStore(s => s.bgBrightnessVideoDark)
  const dark = useStore(s => s.dark)
  const background = useStore(s => s.background)
  const video = useStore(s => s.video)
  const customImages = useStore(s => s.customImages)
  const customVideos = useStore(s => s.customVideos)
  const imageUrls = useMarkerUrls(customImages)
  const videoCovers = useVideoCovers(customVideos)
  const whale = useStore(s => s.whale)
  const critters = useStore(s => s.critters)
  const mesh = useStore(s => s.mesh)
  const meshDensity = useStore(s => s.meshDensity)
  const meshScale = useStore(s => s.meshScale)
  const meshInk = useStore(s => s.meshInk)
  const whaleSize = useStore(s => s.whaleSize)
  const whaleOpacity = useStore(s => s.whaleOpacity)
  const whaleInk = useStore(s => s.whaleInk)
  const crittersDensity = useStore(s => s.crittersDensity)
  const crittersScale = useStore(s => s.crittersScale)
  const critterInk = useStore(s => s.critterInk)
  const textHalo = useStore(s => s.textHalo)
  const spotlight = useStore(s => s.spotlight)
  const submenuHold = useStore(s => s.submenuHold)
  const menuOpacity = useStore(s => s.menuOpacity)
  const wallpaper = useStore(s => s.wallpaper)
  const wallpaperBlur = useStore(s => s.wallpaperBlur)
  const wallpaperFrost = useStore(s => s.wallpaperFrost)
  const videoBlur = useStore(s => s.videoBlur)
  const videoBrightness = useStore(s => s.videoBrightness)
  const fontText = useStore(s => s.fontText)
  const fontCode = useStore(s => s.fontCode)
  const fontTerminal = useStore(s => s.fontTerminal)
  const scopeCodeInk = useStore(s => s.scopeCodeInk)
  const scopeCodeWeight = useStore(s => s.scopeCodeWeight)
  const scopeTerminalInk = useStore(s => s.scopeTerminalInk)
  const scopeTerminalWeight = useStore(s => s.scopeTerminalWeight)
  const captionInk = useStore(s => s.captionInk)
  const captionOpacity = useStore(s => s.captionOpacity)
  const fontSizeText = useStore(s => s.fontSizeText)
  const fontSizeCode = useStore(s => s.fontSizeCode)
  const fontSizeTerminal = useStore(s => s.fontSizeTerminal)
  const lineHeight = useStore(s => s.lineHeight)
  const weightBody = useStore(s => s.weightBody)
  const weightHeading = useStore(s => s.weightHeading)
  const palette = useStore(s => s.palette)
  const paletteOff = useStore(s => s.paletteOff)
  const paletteChannelsOff = paletteOff === '' ? [] : paletteOff.split(',')
  const preference = useStore(s => s.preference)
  const weightBodySidebar = useStore(s => s.weightBodySidebar)
  const weightHeadingSidebar = useStore(s => s.weightHeadingSidebar)
  const weightBodyHeader = useStore(s => s.weightBodyHeader)
  const weightHeadingHeader = useStore(s => s.weightHeadingHeader)
  const weightBodyChat = useStore(s => s.weightBodyChat)
  const weightHeadingChat = useStore(s => s.weightHeadingChat)
  const weightBodyComposer = useStore(s => s.weightBodyComposer)
  const weightHeadingComposer = useStore(s => s.weightHeadingComposer)
  const hintWeight = useStore(s => s.hintWeight)
  const hintOpacity = useStore(s => s.hintOpacity)
  const hintFont = useStore(s => s.hintFont)
  const hintColor = useStore(s => s.hintColor)
  const blurChat = useStore(s => s.blurChat)
  const blurPages = useStore(s => s.blurPages)
  const hintWeightSidebar = useStore(s => s.hintWeightSidebar)
  const hintOpacitySidebar = useStore(s => s.hintOpacitySidebar)
  const hintColorSidebar = useStore(s => s.hintColorSidebar)
  const hintWeightHeader = useStore(s => s.hintWeightHeader)
  const hintOpacityHeader = useStore(s => s.hintOpacityHeader)
  const hintColorHeader = useStore(s => s.hintColorHeader)
  const hintWeightChat = useStore(s => s.hintWeightChat)
  const hintOpacityChat = useStore(s => s.hintOpacityChat)
  const hintColorChat = useStore(s => s.hintColorChat)
  const hintWeightComposer = useStore(s => s.hintWeightComposer)
  const hintOpacityComposer = useStore(s => s.hintOpacityComposer)
  const hintColorComposer = useStore(s => s.hintColorComposer)
  const chatColor = useStore(s => s.chatColor)
  const locale = useStore(s => s.locale)

  /** Read a picked image, store it as a user wallpaper, and make it current.
   *  `fileToDataUrl` downscales to ≤1920px and rejects oversize/undecodable files. */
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
  /* Card-style tab switcher: exactly one group page is mounted at a time, and
     the choice is remembered — reopening lands on the group the user was last
     in instead of always snapping back to 背景. */
  const [tab, setTab] = useState<PanelTab>(readPanelTab)
  const selectTab = (next: PanelTab): void => {
    setTab(next)
    writePanelTab(next)
  }
  /* Fold flags for the nested region cards. The top-level groups are not
     collapsible: the tab bar already shows exactly one of them, so their
     headers are hidden and an `open` flag there could never be read. */
  const [openRegionMap, setOpenRegionMap] = useState<Record<string, boolean>>({})


  // 背景亮度 uses the same symmetric scale as 玻璃亮度: 0 is the neutral middle,
  // left dims, right brightens. Both appearances span the whole range, so the
  // knob no longer swaps halves when 外观 flips — only which stored value it
  // edits changes.
  // Each appearance keeps its own glass-brightness value, and the background
  // brightness is kept per backdrop source as well — the slider always edits the
  // slot it is showing.
  const glassBrightness = dark ? glassBrightnessDark : glassBrightnessLight
  const bgBrightness = background === 'image'
    ? (dark ? bgBrightnessImageDark : bgBrightnessImageLight)
    : background === 'video'
      ? (dark ? bgBrightnessVideoDark : bgBrightnessVideoLight)
      : (dark ? bgBrightnessDark : bgBrightnessLight)

  /* ---------- Typography helpers ---------- */

  // The host reports its language id through the locale service; the panel copy
  // comes from the dictionary, so the font names follow the same switch.
  const chinese = isChineseLocale(locale)

  // Booting the panel restores every imported @font-face and lists them.
  useEffect(() => {
    let cancelled = false
    void ensureImportedFontFaces()
      .then((fonts) => { if (!cancelled) setImportedFonts(fonts) })
      .catch(() => { /* no IndexedDB — the import entry simply stays inert */ })
    return () => { cancelled = true }
  }, [])

  const optionLabel = (preset: { zh: string, en: string }): string => (chinese ? preset.zh : preset.en)

  /** Imported faces join both pickers under their real family name. */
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

  /** Resolve a picker id back to the CSS stack it carries. */
  const stackOf = (list: typeof textFontOptions, id: string): string => list.find(option => option.id === id)?.stack ?? ''

  /** The picker id for a stored stack (imported faces included). */
  const idOf = (list: typeof textFontOptions, stack: string): string => list.find(option => option.stack === stack)?.id ?? 'theme'

  /** Build the picker rows for one role (badge + delete only on imported faces). */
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

  /** Turn a rejected import into the sentence that explains it. */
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
        // `@font-face` failures are silent: confirm the browser really resolved
        // the family before claiming success and switching the body font to it.
        if (!await verifyImportedFont(saved.family)) {
          window.alert(t('aqua.fontImportBroken'))
          return
        }
        // Picking it right away is the whole point of importing one.
        setFontText(`"${saved.family}"`)
        // The popup must say WHERE it landed: body font only, code needs the
        // other picker.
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
      // Clear the references too. Leaving them made the picker say "跟随主题"
      // while the state still pointed at a family that no longer exists.
      if (fontText === stack) resetFontText()
      if (fontCode === stack) resetFontCode()
      if (hintFont === stack) setHintFont('')
      setImportedFonts(await ensureImportedFontFaces())
    })()
  }

  /** The five glass regions, in reading order, with their live values. */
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

  return (
    <div className={css.group}>
      {/* 外观：与「设置 → 外观」同一个开关，不折叠。三态独占一行、左对齐；
          标题文字已去掉，无障碍名称仍由 Segmented 的 aria-label 提供。 */}
      <section className={`${css.subGroup} ${css.spanAll}`}>
        <div className={css.appearanceHead}>
          <Segmented
            variant="chips"
            label={t('aqua.appearance')}
            value={preference}
            options={[
              { id: 'light' as const, label: t('aqua.appearanceLight'), icon: '☀' },
              { id: 'dark' as const, label: t('aqua.appearanceDark'), icon: '☾' },
              { id: 'system' as const, label: t('aqua.appearanceSystem'), icon: '◐' },
            ]}
            onSelect={setThemePreference}
          />
        </div>
      </section>

      {/* 卡片式标签：一次只显示一个设置组 */}
      <div className={css.spanAll}>
        <TabBar
          label={t('aqua.title')}
          value={tab}
          onChange={(id) => { selectTab(id as PanelTab) }}
          items={PANEL_TABS.map(item => ({ id: item.id, label: t(item.label) }))}
        />
        {/* 背景页的流体/图片/视频是「背景」这一格的下一层，做成同款连贯胶囊
            直接吸附在主标签条下方；其余页不渲染，避免多出一条空行。 */}
        {tab === 'background' && (
          <div className={css.subTabRow}>
            <Segmented
              variant="bar"
              label={t('aqua.background')}
              value={background}
              options={[
                { id: 'fluid' as const, label: t('aqua.backgroundFluid') },
                { id: 'image' as const, label: t('aqua.backgroundImage') },
                { id: 'video' as const, label: t('aqua.backgroundVideo') },
              ]}
              onSelect={setBackground}
            />
          </div>
        )}
      </div>

      {/* 玻璃材质 */}
      <Collapsible
        title={t('aqua.materialGroup')}
        open
        visible={tab === 'glass'}
        hideHeader
      >
        <Knob label={t('aqua.blur')} value={blur} min={0} max={40} step={0.5} unit="px" onChange={setBlur} />
        <Knob label={t('aqua.frost')} value={frost} min={0} max={100} step={1} unit="%" onChange={setFrost} />
        {/* 还原不走按钮：双击滑条轨道把这一项打回 0，走的还是同一条持久化通路，
            不会碰任何别的设置，行宽也和其它滑条一致。 */}
        <Knob label={t('aqua.glassBrightness')} value={glassBrightness} min={-100} max={100} step={1} unit="%" onChange={setGlassBrightness} onReset={() => { setGlassBrightness(0) }} />
        <div className={css.knobHint}>{t('aqua.glassBrightnessHint')}</div>
        {/* 会话区两态模糊度住在【背景】页：它们描述的是背景透出多少，不是材质本身 */}
      </Collapsible>

      {/* 背景 */}
      <Collapsible
        title={t('aqua.background')}
        open
        visible={tab === 'background'}
        hideHeader
      >
        {background === 'fluid' && (
          <>
            <Knob label={t('aqua.fluidHue')} value={fluidHue} min={0} max={360} step={1} unit="°" onChange={setFluidHue} />
            <Knob label={t('aqua.fluidDepth')} value={fluidDepth} min={0} max={100} step={1} unit="%" onChange={setFluidDepth} />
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
            <Knob label={t('aqua.wallpaperBlur')} value={wallpaperBlur} min={0} max={40} step={0.5} unit="px" onChange={setWallpaperBlur} />
            <Knob label={t('aqua.wallpaperFrost')} value={wallpaperFrost} min={0} max={100} step={1} unit="%" onChange={setWallpaperFrost} />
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
            <Knob label={t('aqua.videoBlur')} value={videoBlur} min={0} max={40} step={0.5} unit="px" onChange={setVideoBlur} />
            <Knob label={t('aqua.videoBrightness')} value={videoBrightness} min={0} max={100} step={1} unit="%" onChange={setVideoBrightness} />
            <div className={css.knobHint}>{t('aqua.videoHint')}</div>
          </>
        )}

        {/* 背景亮度按外观各存一份，双击还原只清当前这一份（浅色清浅色、深色清深色）。 */}
        <Knob label={t('aqua.bgBrightness')} value={bgBrightness} min={-100} max={100} step={1} unit="%" onChange={setBgBrightness} onReset={() => { setBgBrightness(0) }} />
        <div className={css.knobHint}>{t('aqua.bgBrightnessHint')}</div>
        <div className={css.row}>
          <span className={css.rowLabel}>{t('aqua.textHalo')}</span>
          <button
            type="button"
            className={textHalo ? css.toggleOn : css.toggle}
            aria-pressed={textHalo}
            onClick={() => { setTextHalo(!textHalo) }}
          >
            <span className={css.check}>{textHalo && <IconCheckOutlineRegular />}</span>
            {textHalo ? t('aqua.enable') : t('aqua.disable')}
          </button>
        </div>
        <div className={css.knobHint}>{t('aqua.textHaloHint')}</div>

        {/* 会话区模糊度：按左侧边栏的状态二选一，同一时刻只有一个生效。
            两个旋钮各占一行，注释紧跟在自己那一项下面 — side by side the two
            notes ran together and it was impossible to tell which knob each
            described. */}
        <div className={css.stack}>
          <Knob label={t('aqua.blurChat')} value={blurChat} min={0} max={40} step={0.5} unit="px" onChange={setBlurChat} />
          <div className={css.knobHint}>{t('aqua.blurChatHint')}</div>
        </div>
        <div className={css.stack}>
          <Knob label={t('aqua.blurPages')} value={blurPages} min={0} max={40} step={0.5} unit="px" onChange={setBlurPages} />
          <div className={css.knobHint}>{t('aqua.blurPagesHint')}</div>
        </div>

        <Knob label={t('aqua.menuOpacity')} value={menuOpacity} min={0} max={100} step={1} unit="%" onChange={setMenuOpacity} />
      </Collapsible>

      {/* 字体：字体 / 字号 / 排版 / 色彩方案 四段 */}
      <Collapsible
        title={t('aqua.typographyGroup')}
        open
        visible={tab === 'fonts'}
        hideHeader
      >
        {/* 字体 */}
        <div className={css.miniTitle}>{t('aqua.fontText')} / {t('aqua.fontCode')}</div>
        <div className={css.fieldRow}>
          <FontPicker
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
        </div>
        <div className={css.knobHint}>{t('aqua.fontTextHint')}</div>

        <div className={css.fieldRow}>
          <FontPicker
            label={t('aqua.fontCode')}
            value={idOf(codeFontOptions, fontCode)}
            options={pickerOptions(codeFontOptions)}
            onChange={(id) => { setFontCode(stackOf(codeFontOptions, id)) }}
            onRestore={resetFontCode}
            restoreLabel={t('aqua.fontRestoreAll')}
            deleteLabel={t('aqua.deleteFont')}
          />
        </div>
        <div className={css.knobHint}>{t('aqua.fontCodeHint')}</div>

        <div className={css.fieldRow}>
          <FontPicker
            label={t('aqua.fontTerminal')}
            value={idOf(codeFontOptions, fontTerminal)}
            options={pickerOptions(codeFontOptions)}
            onChange={(id) => { setFontTerminal(stackOf(codeFontOptions, id)) }}
            onRestore={() => { setFontTerminal('') }}
            restoreLabel={t('aqua.fontRestoreAll')}
            deleteLabel={t('aqua.deleteFont')}
          />
        </div>
        <div className={css.knobHint}>{t('aqua.fontTerminalHint')}</div>

        <div className={css.miniTitle}>{t('aqua.scopeGroup')}</div>
        <div className={css.fieldRow}>
          <span className={css.rowLabel}>{t('aqua.scopeCodeInk')}</span>
          <ColorDots
            label={t('aqua.scopeCodeInk')}
            value={scopeCodeInk}
            options={HINT_COLORS.map(item => ({ id: item.id, label: optionLabel(item), color: item.id === '' ? '' : (dark ? item.dark : item.light) }))}
            onChange={setScopeCodeInk}
          />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setScopeCodeInk('') }} />
        </div>
        <div className={css.fieldRow}>
          <span className={css.rowLabel}>{t('aqua.scopeCodeWeight')}</span>
          <WeightSelect label={t('aqua.scopeCodeWeight')} value={scopeCodeWeight} followLabel={t('aqua.weightFollow')} onChange={setScopeCodeWeight} />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setScopeCodeWeight(0) }} />
        </div>
        <div className={css.fieldRow}>
          <span className={css.rowLabel}>{t('aqua.scopeTerminalInk')}</span>
          <ColorDots
            label={t('aqua.scopeTerminalInk')}
            value={scopeTerminalInk}
            options={HINT_COLORS.map(item => ({ id: item.id, label: optionLabel(item), color: item.id === '' ? '' : (dark ? item.dark : item.light) }))}
            onChange={setScopeTerminalInk}
          />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setScopeTerminalInk('') }} />
        </div>
        <div className={css.fieldRow}>
          <span className={css.rowLabel}>{t('aqua.scopeTerminalWeight')}</span>
          <WeightSelect label={t('aqua.scopeTerminalWeight')} value={scopeTerminalWeight} followLabel={t('aqua.weightFollow')} onChange={setScopeTerminalWeight} />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setScopeTerminalWeight(0) }} />
        </div>
        <div className={css.knobHint}>{t('aqua.scopeInkHint')}</div>

        <div className={css.miniTitle}>{t('aqua.captionGroup')}</div>
        <div className={css.fieldRow}>
          <span className={css.rowLabel}>{t('aqua.captionInk')}</span>
          <ColorDots
            label={t('aqua.captionInk')}
            value={captionInk}
            options={HINT_COLORS.map(item => ({ id: item.id, label: optionLabel(item), color: item.id === '' ? '' : (dark ? item.dark : item.light) }))}
            onChange={setCaptionInk}
          />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setCaptionInk('') }} />
        </div>
        <div className={css.fieldRow}>
          <span className={css.rowLabel}>{t('aqua.captionOpacity')}</span>
          <Knob label={t('aqua.captionOpacity')} value={captionOpacity} min={20} max={100} step={5} unit="%" onChange={setCaptionOpacity} />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setCaptionOpacity(100) }} />
        </div>
        <div className={css.knobHint}>{t('aqua.captionHint')}</div>

        {/* 字号 */}
        <div className={css.miniTitle}>{t('aqua.fontSizeText')} / {t('aqua.fontSizeCode')} / {t('aqua.fontSizeTerminal')}</div>
        <div className={css.fieldRow}>
          <Knob label={t('aqua.fontSizeText')} value={fontSizeText} min={10} max={22} step={1} unit="px" onChange={(value) => { setFontSizeRole('text', value) }} />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { resetFontSizeRole('text') }} />
        </div>
        <div className={css.fieldRow}>
          <Knob label={t('aqua.fontSizeCode')} value={fontSizeCode} min={10} max={16} step={1} unit="px" onChange={(value) => { setFontSizeRole('code', value) }} />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { resetFontSizeRole('code') }} />
        </div>
        <div className={css.fieldRow}>
          <Knob label={t('aqua.fontSizeTerminal')} value={fontSizeTerminal} min={10} max={20} step={1} unit="px" onChange={(value) => { setFontSizeRole('terminal', value) }} />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { resetFontSizeRole('terminal') }} />
        </div>
        <div className={css.knobHint}>{t('aqua.fontSizeHint')}</div>

        {/* 排版：行间距 / 正文粗细 / 标题粗细（各自带悬停预览） */}
        <div className={css.miniTitle}>{t('aqua.weightBody')} / {t('aqua.weightHeading')}</div>

        <div className={css.fieldRow}>
          <Knob label={t('aqua.weightBody')} value={weightBody} min={300} max={800} step={100} unit="" ticks={WEIGHT_TICKS} onChange={setWeightBody} />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setWeightBody(400) }} />
          <PreviewBubble text={t('aqua.previewBodyWeight')} style={{ fontWeight: weightBody }} />
        </div>

        <div className={css.fieldRow}>
          <Knob label={t('aqua.weightHeading')} value={weightHeading} min={400} max={800} step={100} unit="" ticks={WEIGHT_TICKS} onChange={setWeightHeading} />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setWeightHeading(600) }} />
          <PreviewBubble
            text={t('aqua.previewHeadingWeight')}
            style={{ fontWeight: weightHeading, fontSize: 15 }}
          />
        </div>
        <div className={css.knobHint}>{t('aqua.weightHint')}</div>

        {/* 说明文字 */}
        <div className={css.miniTitle}>{t('aqua.hintGroup')}</div>
        <div className={css.fieldRow}>
          <FontPicker
            label={t('aqua.hintFont')}
            value={hintFont === '' ? 'follow' : (idOf(textFontOptions, hintFont) === 'theme' ? 'follow' : idOf(textFontOptions, hintFont))}
            options={hintFontOptions}
            onChange={(id) => { setHintFont(id === 'follow' ? '' : stackOf(textFontOptions, id)) }}
            restoreLabel={t('aqua.fontRestoreAll')}
            deleteLabel={t('aqua.deleteFont')}
          />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setHintFont('') }} />
        </div>
        {/* The hover bubble is gone: the note sits in the page, right under the
            picker, exactly like 正文字体 does. A tooltip that only appears while
            the pointer is over the row is unreadable while you are choosing. */}
        <div className={css.knobHint}>{t('aqua.hintFontHint')}</div>
        <div className={css.fieldRow}>
          <Knob label={t('aqua.hintWeight')} value={hintWeight} min={300} max={800} step={100} unit="" ticks={WEIGHT_TICKS} onChange={setHintWeight} />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setHintWeight(400) }} />
        </div>
        <div className={css.fieldRow}>
          <Knob label={t('aqua.hintOpacity')} value={hintOpacity} min={40} max={100} step={5} unit="%" onChange={setHintOpacity} />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setHintOpacity(80) }} />
        </div>
        <div className={css.knobHint}>{t('aqua.hintGroupHint')}</div>

        <div className={css.knobHint}>{t('aqua.importFontHint')}</div>
      </Collapsible>

      {/* 字体颜色：独立标签页，与字体设置组分离 */}
      <Collapsible
        title={t('aqua.colorGroup')}
        open
        visible={tab === 'colors'}
        hideHeader
      >
        <div className={css.fieldRow}>
          <PalettePicker
            label={t('aqua.textColorScheme')}
            value={palette}
            themeLabel={optionLabel(TEXT_PALETTES[0])}
            sample={t('aqua.paletteTipSample')}
            accentSample={t('aqua.paletteTipAccent')}
            hintSample={t('aqua.paletteTipHint')}
            modeLabel={dark ? t('aqua.palettePreviewDark') : t('aqua.palettePreviewLight')}
            options={TEXT_PALETTES.map(item => ({
              id: item.id,
              // The label spells out the two colours the card is SHOWING, so it
              // flips with the appearance together with the swatches.
              label: paletteName(item, chinese, dark),
              light: item.light,
              dark: item.dark,
              darkMode: dark,
            }))}
            onChange={setPalette}
          />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={resetPalette} />
        <div className={css.miniTitle}>{t('aqua.paletteChannels')}</div>
        {PALETTE_CHANNELS.map(channel => {
          const on = !paletteChannelsOff.includes(channel.id)
          return (
            <div className={css.row} key={channel.id}>
              <span className={css.rowLabel}>{optionLabel(channel)}</span>
              <button
                type="button"
                className={on ? css.toggleOn : css.toggle}
                aria-pressed={on}
                onClick={() => { setPaletteChannel(channel.id, !on) }}
              >
                <span className={css.check}>{on && <IconCheckOutlineRegular />}</span>
                {on ? t('aqua.enable') : t('aqua.disable')}
              </button>
            </div>
          )
        })}
        <div className={css.knobHint}>{t('aqua.paletteChannelsHint')}</div>
        </div>
        <div className={`${css.knobHint} ${css.hintAfter}`}>{t('aqua.textColorHint')}</div>

        {/* 会话字体颜色：纯色方案，跟「说明性文字颜色」同一套交互 */}
        <div className={css.fieldRow}>
          <ColorDots
            label={t('aqua.colorChat')}
            value={chatColor}
            options={CHAT_COLORS.map(item => ({
              id: item.id,
              label: optionLabel(item),
              color: item.id === '' ? '' : (dark ? item.dark : item.light),
            }))}
            onChange={setChatColor}
          />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setChatColor('') }} />
        </div>
        <div className={`${css.knobHint} ${css.hintAfter}`}>{t('aqua.colorChatHint')}</div>

        <div className={css.fieldRow}>
          <ColorDots
            label={t('aqua.hintColorGlobal')}
            value={hintColor}
            options={HINT_COLORS.map(item => ({
              id: item.id,
              label: optionLabel(item),
              color: item.id === '' ? '' : (dark ? item.dark : item.light),
            }))}
            onChange={setHintColor}
          />
          <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setHintColor('') }} />
        </div>
        <div className={`${css.knobHint} ${css.hintAfter}`}>{t('aqua.hintColorHint')}</div>
      </Collapsible>

      {/* 区域：五大玻璃区域，结构与「背景」组一致，每组一个折叠卡片 */}
      <Collapsible
        title={t('aqua.regionsGroup')}
        open
        visible={tab === 'regions'}
        hideHeader
        summary={t('aqua.regionWeights')}
      >
        {regionRows.map(region => {
          const open = openRegionMap[region.key] === true
          const label = (value: number) => (value === 0 ? t('aqua.weightFollow') : String(value))
          return (
            <Collapsible
              key={region.key}
              title={region.label}
              open={open}
              onToggle={() => { setOpenRegionMap(prev => ({ ...prev, [region.key]: !open })) }}
              summary={label(region.body) + ' / ' + label(region.heading)}
            >
              <div className={css.fieldRow}>
                <span className={css.rowLabel}>{t('aqua.weightColumn')}</span>
                <WeightSelect
                  label={region.label + ' ' + t('aqua.weightColumn')}
                  value={region.body}
                  followLabel={t('aqua.weightFollow')}
                  onChange={(value) => { setRegionWeight(region.key, 'body', value) }}
                />
                <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setRegionWeight(region.key, 'body', 0) }} />
              </div>
              <div className={css.fieldRow}>
                <span className={css.rowLabel}>{t('aqua.weightHeadingColumn')}</span>
                <WeightSelect
                  label={region.label + ' ' + t('aqua.weightHeadingColumn')}
                  value={region.heading}
                  followLabel={t('aqua.weightFollow')}
                  onChange={(value) => { setRegionWeight(region.key, 'heading', value) }}
                />
                <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setRegionWeight(region.key, 'heading', 0) }} />
              </div>

              {/* 行间距归属会话区 */}
              {region.key === 'chat' && (
                <div className={css.fieldRow}>
                  <Knob label={t('aqua.lineHeight')} value={lineHeight} min={1} max={2.5} step={0.05} unit="" onChange={setLineHeight} />
                  <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={resetLineHeight} />
                  <PreviewBubble text={t('aqua.previewLineHeight')} style={{ lineHeight }} />
                </div>
              )}

              {/* 该区域的说明文字：字重 / 浓度 / 颜色 */}
              <div className={css.miniTitle}>{t('aqua.regionHintGroup')}</div>
              <div className={css.fieldRow}>
                <span className={css.rowLabel}>{t('aqua.hintWeight')}</span>
                <WeightSelect
                  label={region.label + ' ' + t('aqua.hintWeight')}
                  value={region.hintW}
                  followLabel={t('aqua.weightFollow')}
                  onChange={(value) => { setRegionHintNumber(region.key, 'weight', value) }}
                />
                <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setRegionHintNumber(region.key, 'weight', 0) }} />
              </div>
              <div className={css.fieldRow}>
                <span className={css.rowLabel}>{t('aqua.hintOpacity')}</span>
                <ValueSelect
                  label={region.label + ' ' + t('aqua.hintOpacity')}
                  value={region.hintO}
                  followLabel={t('aqua.weightFollow')}
                  options={HINT_OPACITY_STEPS}
                  render={(value) => `${value}%`}
                  onChange={(value) => { setRegionHintNumber(region.key, 'opacity', value) }}
                />
                <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setRegionHintNumber(region.key, 'opacity', 0) }} />
              </div>
              <div className={css.fieldRow}>
                <ColorDots
                  label={t('aqua.hintColor')}
                  value={region.hintC}
                  options={HINT_COLORS.map(item => ({
                    id: item.id,
                    label: optionLabel(item),
                    color: item.id === '' ? '' : (dark ? item.dark : item.light),
                  }))}
                  onChange={(id) => { setRegionHintColor(region.key, id) }}
                />
                <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setRegionHintColor(region.key, '') }} />
              </div>
              {/* One click puts the whole region back — the injected reset was
                  already implemented but had no control pointing at it. */}
              <div className={css.fieldRow}>
                <span className={css.knobHint}>{t('aqua.regionResetHint')}</span>
                <button type="button" className={css.textBtn} onClick={() => { resetRegion(region.key) }}>
                  {t('aqua.regionReset')}
                </button>
              </div>
            </Collapsible>
          )
        })}
        <div className={css.fieldRow}>
          <span className={css.knobHint}>{t('aqua.regionWeightsHint')}</span>
          <button
            type="button"
            className={css.textBtn}
            onClick={() => { resetRegionWeights(); resetRegionHints() }}
          >
            {t('aqua.resetAllRegions')}
          </button>
        </div>
      </Collapsible>

      {/* 装饰：环境 + 悬停 + 子菜单交互 */}
      <Collapsible
        title={t('aqua.decorGroup')}
        open
        visible={tab === 'decor'}
        hideHeader
      >
        <div className={css.miniTitle}>{t('aqua.decorAmbient')}</div>
        <div className={css.row}>
          <span className={css.rowLabel}>{t('aqua.whale')}</span>
          <button
            type="button"
            className={whale ? css.toggleOn : css.toggle}
            aria-pressed={whale}
            onClick={() => { setWhale(!whale) }}
          >
            <span className={css.check}>{whale && <IconCheckOutlineRegular />}</span>
            {whale ? t('aqua.enable') : t('aqua.disable')}
          </button>
        </div>
        {whale && (
          <>
            <div className={css.fieldRow}>
              <Knob label={t('aqua.whaleSize')} value={whaleSize} min={60} max={140} step={5} unit="%" onChange={setWhaleSize} />
              <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setWhaleSize(100) }} />
            </div>
            <div className={css.fieldRow}>
              <Knob label={t('aqua.whaleOpacity')} value={whaleOpacity} min={0} max={100} step={5} unit="%" onChange={setWhaleOpacity} />
              <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setWhaleOpacity(100) }} />
            </div>
            <div className={css.fieldRow}>
              <ColorDots
                label={t('aqua.whaleInk')}
                value={whaleInk}
                options={DECOR_INKS.map(item => ({
                  id: item.id,
                  label: optionLabel(item),
                  color: item.id === '' ? '' : (dark ? item.dark : item.light),
                }))}
                onChange={setWhaleInk}
              />
              <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setWhaleInk('') }} />
            </div>
          </>
        )}
        <div className={css.row}>
          <span className={css.rowLabel}>{t('aqua.critters')}</span>
          <button
            type="button"
            className={critters ? css.toggleOn : css.toggle}
            aria-pressed={critters}
            onClick={() => { setCritters(!critters) }}
          >
            <span className={css.check}>{critters && <IconCheckOutlineRegular />}</span>
            {critters ? t('aqua.enable') : t('aqua.disable')}
          </button>
        </div>
        {critters && (
          <>
            <div className={css.fieldRow}>
              <Knob label={t('aqua.crittersDensity')} value={crittersDensity} min={0} max={100} step={5} unit="%" onChange={setCrittersDensity} />
              <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setCrittersDensity(60) }} />
            </div>
            <div className={css.fieldRow}>
              <Knob label={t('aqua.crittersScale')} value={crittersScale} min={60} max={140} step={5} unit="%" onChange={setCrittersScale} />
              <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setCrittersScale(100) }} />
            </div>
            <div className={css.fieldRow}>
              <ColorDots
                label={t('aqua.critterInk')}
                value={critterInk}
                options={DECOR_INKS.map(item => ({
                  id: item.id,
                  label: optionLabel(item),
                  color: item.id === '' ? '' : (dark ? item.dark : item.light),
                }))}
                onChange={setCritterInk}
              />
              <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setCritterInk('') }} />
            </div>
          </>
        )}
        <div className={css.row}>
          <span className={css.rowLabel}>{t('aqua.mesh')}</span>
          <button
            type="button"
            className={mesh ? css.toggleOn : css.toggle}
            aria-pressed={mesh}
            onClick={() => { setMesh(!mesh) }}
          >
            <span className={css.check}>{mesh && <IconCheckOutlineRegular />}</span>
            {mesh ? t('aqua.enable') : t('aqua.disable')}
          </button>
        </div>
        {mesh && (
          <>
            <div className={css.fieldRow}>
              <Knob label={t('aqua.meshDensity')} value={meshDensity} min={0} max={100} step={5} unit="%" onChange={setMeshDensity} />
              <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setMeshDensity(70) }} />
            </div>
            <div className={css.fieldRow}>
              <Knob label={t('aqua.meshScale')} value={meshScale} min={60} max={140} step={5} unit="%" onChange={setMeshScale} />
              <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setMeshScale(100) }} />
            </div>
            <div className={css.fieldRow}>
              <ColorDots
                label={t('aqua.meshInk')}
                value={meshInk}
                options={DECOR_INKS.map(item => ({
                  id: item.id,
                  label: optionLabel(item),
                  color: item.id === '' ? '' : (dark ? item.dark : item.light),
                }))}
                onChange={setMeshInk}
              />
              <ResetButton label={t('aqua.fontReset')} title={t('aqua.fontResetTitle')} onClick={() => { setMeshInk('') }} />
            </div>
          </>
        )}

        <div className={css.miniTitle}>{t('aqua.decorHover')}</div>
        <div className={css.row}>
          <span className={css.rowLabel}>{t('aqua.spotlight')}</span>
          <button
            type="button"
            className={spotlight ? css.toggleOn : css.toggle}
            aria-pressed={spotlight}
            onClick={() => { setSpotlight(!spotlight) }}
          >
            <span className={css.check}>{spotlight && <IconCheckOutlineRegular />}</span>
            {spotlight ? t('aqua.enable') : t('aqua.disable')}
          </button>
        </div>

        <div className={css.miniTitle}>{t('aqua.submenuGroup')}</div>
        <div className={css.row}>
          <span className={css.rowLabel}>{t('aqua.submenuHold')}</span>
          <button
            type="button"
            className={submenuHold ? css.toggleOn : css.toggle}
            aria-pressed={submenuHold}
            title={t('aqua.submenuHoldHint')}
            onClick={() => { setSubmenuHold(!submenuHold) }}
          >
            <span className={css.check}>{submenuHold && <IconCheckOutlineRegular />}</span>
            {submenuHold ? t('aqua.enable') : t('aqua.disable')}
          </button>
        </div>
      </Collapsible>
    </div>
  )
}
