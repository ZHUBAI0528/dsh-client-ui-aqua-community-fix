/**
 * Aqua row slot store: a mirror of the layer's state (enable flag plus the
 * knobs and the backdrop source). The plugin's apply-world change listener is
 * the only writer; the panel component reads via props.useStore.
 */
import { defineStore, type EngineStoreHandle } from '@deepseek-ai/dsh-client-store'

/** Store state mirrored from the Aqua settings scope. */
export interface AquaRowState {
  /** Persisted layer enable flag. */
  enabled: boolean
  /** Glass blur radius, px. */
  blur: number
  /** Glass frost amount, 0-100. */
  frost: number
  /** Fluid hue, degrees (0-360, continuous). */
  fluidHue: number
  /** Fluid depth, 0-100 (continuous). */
  fluidDepth: number
  /** Glass brightness for the light appearance, -100..100 (0 = shipped look). */
  glassBrightnessLight: number
  /** Glass brightness for the dark appearance, -100..100 (0 = shipped look). */
  glassBrightnessDark: number
  /** Background brightness per backdrop source and appearance, -100..100 (0 = off). */
  bgBrightnessLight: number
  bgBrightnessDark: number
  bgBrightnessImageLight: number
  bgBrightnessImageDark: number
  bgBrightnessVideoLight: number
  bgBrightnessVideoDark: number
  /** Resolved palette is dark (brightness knob = darkening half). */
  dark: boolean
  /** Backdrop source: fluid board, image wallpaper, or video wallpaper. */
  background: 'fluid' | 'image' | 'video'
  /** Image wallpaper marker: '' | 'builtin:<id>' | 'img:<id>'. */
  wallpaper: string
  /** Video wallpaper marker: '' | 'idb:<id>' | 'fsa:<name>'. */
  video: string
  /** User image markers in display order (bundled ones are not listed). */
  customImages: string[]
  /** User video markers in display order (max three). */
  customVideos: string[]
  /** Particle whale in the chat area center. */
  whale: boolean
  /** Ambient marine life (fish / bubbles / plankton). */
  critters: boolean
  /** Interactive mesh (the site's dot-grid with pointer repel). */
  mesh: boolean
  /** Mesh grid density, 0-100 (higher = tighter pitch). */
  meshDensity: number
  /** Mesh dot scale, 60-140 (%, 100 = shipped). */
  meshScale: number
  /** Mesh ink preset id ('' = follow the resolved scheme). */
  meshInk: string
  /** Particle-whale size, 60-140 (%). */
  whaleSize: number
  /** Particle-whale opacity, 0-100 (%). */
  whaleOpacity: number
  /** Particle-whale ink preset id ('' = follow the resolved scheme). */
  whaleInk: string
  /** Critter density, 0-100. */
  crittersDensity: number
  /** Critter size, 60-140 (%). */
  crittersScale: number
  /** Critter ink preset id ('' = follow the host colour). */
  critterInk: string
  /** Wallpaper text halo. */
  textHalo: boolean
  /** Cursor spotlight glow following the pointer over the glass panes. */
  spotlight: boolean
  /** Cursor glow colour source: fluid hue or font palette accent. */
  spotlightSource: 'fluid' | 'palette'
  /** Fluid board animation (off = static frame). */
  fluidMotion: boolean
  /** Ambient gradient breathing animation. */
  ambientBreathe: boolean
  /** Liquid glass capsule travel + refraction on selection. */
  liquidMotion: boolean
  /** Continuous edge-light flow on selected pills. */
  edgeFlow: boolean
  /** Short UI transitions (flow-in, jelly chips, dialogs). */
  uiMotion: boolean
  /** Submenu/popup surface opacity, 0-100. */
  menuOpacity: number
  /** Chat surface veil, 0-100 (0 = backdrop untouched, 100 = opaque chat slab). */
  chatAlpha: number
  /** Wallpaper blur radius, px. */
  wallpaperBlur: number
  /** Wallpaper frost veil, 0-100. */
  wallpaperFrost: number
  /** Video wallpaper blur radius, px. */
  videoBlur: number
  /** Video wallpaper brightness, 0-100. */
  videoBrightness: number
  /* ---------- Typography ---------- */
  /** Conversation font stack (mirror of the host theme service). */
  fontText: string
  /** Code-block font stack (mirror of the host theme service). */
  fontCode: string
  /** Terminal font stack ('' = follow the host). */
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
  /** Line-height multiplier (1.0-2.5, 1.5 = host rhythm). */
  lineHeight: number
  /** Body font weight (300-800). */
  weightBody: number
  /** Heading font weight (400-800). */
  weightHeading: number
  /** Text-colour palette id. */
  palette: string
  /** Channels of the scheme that are switched off. */
  paletteOff: string
  /** Appearance preference (mirror of 设置 → 外观). */
  preference: 'light' | 'dark' | 'system'
  /** Region weights: 0 = follow the global body/heading knob. */
  weightBodySidebar: number
  weightHeadingSidebar: number
  weightBodyHeader: number
  weightHeadingHeader: number
  weightBodyChat: number
  weightHeadingChat: number
  weightBodyComposer: number
  weightHeadingComposer: number
  /** Explanatory-text weight (300-800). */
  hintWeight: number
  /** Explanatory-text strength (40-100). */
  hintOpacity: number
  /** Explanatory-text font stack (empty = follow the body font). */
  hintFont: string
  /** Explanatory-text colour preset id (empty = follow the scheme). */
  hintColor: string
  blurChat: number
  blurPages: number
  blurMenu: number
  blurSettings: number
  hintWeightSidebar: number
  hintOpacitySidebar: number
  hintWeightHeader: number
  hintOpacityHeader: number
  hintWeightChat: number
  hintOpacityChat: number
  hintWeightComposer: number
  hintOpacityComposer: number
  hintColorSidebar: string
  hintColorHeader: string
  hintColorChat: string
  hintColorComposer: string
  /** Conversation-only ink preset (empty = follow the font colour scheme). */
  chatColor: string

  /** Active host locale id (drives the font names' language, not the copy). */
  locale: string

  /** Monotonic revision; -1 until first sync so revision 0 lands as a change. */
  revision: number
}

/** The full payload the layer pushes into the row store on every change. */
export interface AquaSettingsPayload {
  enabled: boolean
  blur: number
  frost: number
  glassBrightnessLight: number
  glassBrightnessDark: number
  fluidHue: number
  fluidDepth: number
  bgBrightnessLight: number
  bgBrightnessDark: number
  bgBrightnessImageLight: number
  bgBrightnessImageDark: number
  bgBrightnessVideoLight: number
  bgBrightnessVideoDark: number
  dark: boolean
  background: 'fluid' | 'image' | 'video'
  wallpaper: string
  video: string
  customImages: string[]
  customVideos: string[]
  whale: boolean
  critters: boolean
  mesh: boolean
  /** Mesh grid density, 0-100 (higher = tighter pitch). */
  meshDensity: number
  /** Mesh dot scale, 60-140 (%, 100 = shipped). */
  meshScale: number
  /** Mesh ink preset id ('' = follow the resolved scheme). */
  meshInk: string
  /** Particle-whale size, 60-140 (%). */
  whaleSize: number
  /** Particle-whale opacity, 0-100 (%). */
  whaleOpacity: number
  /** Particle-whale ink preset id ('' = follow the resolved scheme). */
  whaleInk: string
  /** Critter density, 0-100. */
  crittersDensity: number
  /** Critter size, 60-140 (%). */
  crittersScale: number
  /** Critter ink preset id ('' = follow the host colour). */
  critterInk: string
  /** Wallpaper text halo. */
  textHalo: boolean
  spotlight: boolean
  /** Cursor glow colour source: fluid hue or font palette accent. */
  spotlightSource: 'fluid' | 'palette'
  fluidMotion: boolean
  ambientBreathe: boolean
  liquidMotion: boolean
  edgeFlow: boolean
  uiMotion: boolean
  menuOpacity: number
  chatAlpha: number
  wallpaperBlur: number
  wallpaperFrost: number
  videoBlur: number
  videoBrightness: number
  /* ---------- Typography ---------- */
  fontText: string
  fontCode: string
  /** Terminal font stack ('' = follow the host). */
  fontTerminal: string
  /** Code-block ink preset ('' = follow the text colour). */
  scopeCodeInk: string
  /** Code-block weight (0 = follow the host). */
  scopeCodeWeight: number
  /** Terminal ink preset ('' = follow the host). */
  scopeTerminalInk: string
  /** Terminal weight (0 = follow the host). */
  scopeTerminalWeight: number
  fontSizeText: number
  fontSizeCode: number
  fontSizeTerminal: number
  lineHeight: number
  weightBody: number
  weightHeading: number
  palette: string
  /** Channels of the scheme that are switched off. */
  paletteOff: string
  preference: 'light' | 'dark' | 'system'
  /** Region weights: 0 = follow the global body/heading knob. */
  weightBodySidebar: number
  weightHeadingSidebar: number
  weightBodyHeader: number
  weightHeadingHeader: number
  weightBodyChat: number
  weightHeadingChat: number
  weightBodyComposer: number
  weightHeadingComposer: number
  /** Explanatory-text weight (300-800). */
  hintWeight: number
  /** Explanatory-text strength (40-100). */
  hintOpacity: number
  /** Explanatory-text font stack (empty = follow the body font). */
  hintFont: string
  hintColor: string
  blurChat: number
  blurPages: number
  blurMenu: number
  blurSettings: number
  hintWeightSidebar: number
  hintOpacitySidebar: number
  hintWeightHeader: number
  hintOpacityHeader: number
  hintWeightChat: number
  hintOpacityChat: number
  hintWeightComposer: number
  hintOpacityComposer: number
  hintColorSidebar: string
  hintColorHeader: string
  hintColorChat: string
  hintColorComposer: string
  /** Conversation-only ink preset (empty = follow the font colour scheme). */
  chatColor: string
  /** Active host locale id. */
  locale: string
}

/** Declared action shape giving the exported factory a stable return type. */
type AquaRowActions = {
  sync: (draft: AquaRowState, next: AquaSettingsPayload, revision: number) => void
}

/**
 * Declares the Aqua panel state and write surface.
 * @returns the store handle.
 */
export function createAquaRowStore(): EngineStoreHandle<AquaRowState, AquaRowActions> {  return defineStore({
    init: (): AquaRowState => ({
      enabled: true,
      blur: 20,
      frost: 7,
      glassBrightnessLight: 0,
      glassBrightnessDark: 0,
      fluidHue: 320,
      fluidDepth: 25,
      bgBrightnessLight: 0,
      bgBrightnessDark: 0,
      bgBrightnessImageLight: 0,
      bgBrightnessImageDark: 0,
      bgBrightnessVideoLight: 0,
      bgBrightnessVideoDark: 0,
      dark: false,
      background: 'fluid',
      wallpaper: '',
      video: '',
      customImages: [],
      customVideos: [],
      whale: true,
      critters: true,
      mesh: true,
      meshDensity: 70,
      meshScale: 100,
      meshInk: '',
      whaleSize: 100,
      whaleOpacity: 100,
      whaleInk: '',
      crittersDensity: 60,
      crittersScale: 100,
      critterInk: '',
      textHalo: true,
      spotlight: true,
      spotlightSource: 'fluid',
      fluidMotion: true,
      ambientBreathe: true,
      liquidMotion: true,
      edgeFlow: true,
      uiMotion: true,
      menuOpacity: 60,
      chatAlpha: 25,
      wallpaperBlur: 0,
      wallpaperFrost: 0,
      videoBlur: 6,
      videoBrightness: 45,
      /* Typography defaults */
      fontText: '',
      fontCode: '',
      fontTerminal: '',
      scopeCodeInk: '',
      scopeCodeWeight: 0,
      scopeTerminalInk: '',
      scopeTerminalWeight: 0,
      fontSizeText: 14,
      fontSizeCode: 11,
      fontSizeTerminal: 13,
      lineHeight: 1.5,
      weightBody: 400,
      weightHeading: 600,
      palette: 'ink',
      paletteOff: '',
      preference: 'system',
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
      hintWeightHeader: 400,
      hintOpacityHeader: 92,
      hintWeightChat: 400,
      hintOpacityChat: 92,
      hintWeightComposer: 400,
      hintOpacityComposer: 92,
      hintColorSidebar: '',
      hintColorHeader: '',
      hintColorChat: '',
      hintColorComposer: '',
      chatColor: '',
      locale: '',
      revision: -1,
    }),
    actions: {
      sync: (d, next: AquaSettingsPayload, revision: number) => {
        if (revision <= d.revision) return
        d.enabled = next.enabled
        d.blur = next.blur
        d.frost = next.frost
        d.glassBrightnessLight = next.glassBrightnessLight
        d.glassBrightnessDark = next.glassBrightnessDark
        d.fluidHue = next.fluidHue
        d.fluidDepth = next.fluidDepth
        d.bgBrightnessLight = next.bgBrightnessLight
        d.bgBrightnessDark = next.bgBrightnessDark
        d.bgBrightnessImageLight = next.bgBrightnessImageLight
        d.bgBrightnessImageDark = next.bgBrightnessImageDark
        d.bgBrightnessVideoLight = next.bgBrightnessVideoLight
        d.bgBrightnessVideoDark = next.bgBrightnessVideoDark
        d.dark = next.dark
        d.background = next.background
        d.wallpaper = next.wallpaper
        d.video = next.video
        d.customImages = next.customImages
        d.customVideos = next.customVideos
        d.whale = next.whale
        d.critters = next.critters
        d.mesh = next.mesh
        d.meshDensity = next.meshDensity
        d.meshScale = next.meshScale
        d.meshInk = next.meshInk
        d.whaleSize = next.whaleSize
        d.whaleOpacity = next.whaleOpacity
        d.whaleInk = next.whaleInk
        d.crittersDensity = next.crittersDensity
        d.crittersScale = next.crittersScale
        d.critterInk = next.critterInk
        d.textHalo = next.textHalo
        d.spotlight = next.spotlight
        d.spotlightSource = next.spotlightSource
        d.fluidMotion = next.fluidMotion
        d.ambientBreathe = next.ambientBreathe
        d.liquidMotion = next.liquidMotion
        d.edgeFlow = next.edgeFlow
        d.uiMotion = next.uiMotion
        d.menuOpacity = next.menuOpacity
        d.chatAlpha = next.chatAlpha
        d.wallpaperBlur = next.wallpaperBlur
        d.wallpaperFrost = next.wallpaperFrost
        d.videoBlur = next.videoBlur
        d.videoBrightness = next.videoBrightness
        d.fontText = next.fontText
        d.fontCode = next.fontCode
        d.fontTerminal = next.fontTerminal
        d.scopeCodeInk = next.scopeCodeInk
        d.scopeCodeWeight = next.scopeCodeWeight
        d.scopeTerminalInk = next.scopeTerminalInk
        d.scopeTerminalWeight = next.scopeTerminalWeight
        d.fontSizeText = next.fontSizeText
        d.fontSizeCode = next.fontSizeCode
        d.fontSizeTerminal = next.fontSizeTerminal
        d.lineHeight = next.lineHeight
        d.weightBody = next.weightBody
        d.weightHeading = next.weightHeading
        d.palette = next.palette
        d.paletteOff = next.paletteOff
        d.preference = next.preference
        d.weightBodySidebar = next.weightBodySidebar
        d.weightHeadingSidebar = next.weightHeadingSidebar
        d.weightBodyHeader = next.weightBodyHeader
        d.weightHeadingHeader = next.weightHeadingHeader
        d.weightBodyChat = next.weightBodyChat
        d.weightHeadingChat = next.weightHeadingChat
        d.weightBodyComposer = next.weightBodyComposer
        d.weightHeadingComposer = next.weightHeadingComposer
        d.hintWeight = next.hintWeight
        d.hintOpacity = next.hintOpacity
        d.hintFont = next.hintFont
        d.hintColor = next.hintColor
        d.blurChat = next.blurChat
        d.blurPages = next.blurPages
        d.blurMenu = next.blurMenu
        d.blurSettings = next.blurSettings
        d.hintWeightSidebar = next.hintWeightSidebar
        d.hintOpacitySidebar = next.hintOpacitySidebar
        d.hintWeightHeader = next.hintWeightHeader
        d.hintOpacityHeader = next.hintOpacityHeader
        d.hintWeightChat = next.hintWeightChat
        d.hintOpacityChat = next.hintOpacityChat
        d.hintWeightComposer = next.hintWeightComposer
        d.hintOpacityComposer = next.hintOpacityComposer
        d.hintColorSidebar = next.hintColorSidebar
        d.hintColorHeader = next.hintColorHeader
        d.hintColorChat = next.hintColorChat
        d.hintColorComposer = next.hintColorComposer
        d.chatColor = next.chatColor
        d.locale = next.locale
        d.revision = revision
      },
    },
  })
}

/**
 * The slot's store declaration, in the official plugin-manager shape: the
 * declaration spread plus `create` overridden to hand back ONE shared
 * instance. The host materializes the slot's store through `create()`, so the
 * panel component, the inject factory, and the apply-world `sync` writer all
 * observe the same snapshot.
 */
const aquaPanelStoreHandle = createAquaRowStore()
const aquaPanelStoreInstance = aquaPanelStoreHandle.create()

/** The store declaration handed to the slot registration. */
export const aquaPanelStore = {
  ...aquaPanelStoreHandle,
  create: () => aquaPanelStoreInstance,
}

/**
 * The baked action face the slot's inject factory receives: the store's
 * `sync` action with the draft argument already bound (call it as
 * `sync(next, revision)`).
 */
export interface AquaPanelActions {
  /** Mirror one layer-state payload into the store. */
  sync: (next: AquaSettingsPayload, revision: number) => void
}
