export type AspectRatioId = '9:16' | '1:1' | '16:9' | '4:5'

export type TransitionType =
  | 'none'
  | 'dissolve'
  | 'fade-black'
  | 'fade-white'
  | 'slide-left'
  | 'slide-up'
  | 'zoom-in'
  | 'flash'

export type FitMode = 'cover' | 'contain'

export type StreamLayoutMode = 'single' | 'split-stack' | 'blur-bg' | 'pip'

export interface CropRegion {
  /** Normalized horizontal center (0..1) inside the source frame */
  x: number
  /** Normalized vertical center (0..1) inside the source frame */
  y: number
  /** Zoom multiplier (1.0 = default fit, up to 4.5 for tight facecam crop) */
  zoom: number
}

export interface StreamLayoutConfig {
  mode: StreamLayoutMode
  /** Fraction of 9:16 canvas height given to the top facecam in split-stack mode (0.25..0.55) */
  splitRatio: number
  /** Thin divider line color between cam and gameplay */
  dividerColor: string
  /** Source region used for streamer webcam */
  camCrop: CropRegion
  /** Source region used for gameplay focus */
  gameCrop: CropRegion
  /** Corner placement in PiP mode */
  pipCorner: 'top-left' | 'top-right'
  /** Scale of PiP webcam card (0.22..0.46) */
  pipSize: number
}

export type TextAnimation = 'none' | 'fade' | 'pop' | 'slide-up' | 'typewriter'

export type OverlayKind = 'text' | 'sticker'

export type StickerStyle = 'emoji' | 'badge'

export interface ColorAdjustments {
  brightness: number // -100 to 100
  contrast: number // -100 to 100
  saturation: number // -100 to 100
  temperature: number // -100 (cool) to 100 (warm)
  fade: number // 0 to 100
  vignette: number // 0 to 100
}

export interface FilterPreset {
  id: string
  name: string
  cssFilter: string
  tint?: string
  tintAlpha?: number
  adjustments?: Partial<ColorAdjustments>
  previewGradient: string
}

export interface TransitionConfig {
  type: TransitionType
  duration: number // seconds (0.15 - 1.5)
}

export interface VideoClip {
  id: string
  mediaType: 'video' | 'image'
  name: string
  src: string // blob: or data: URL
  sourceDuration: number // original media duration in seconds (for images, default 30s virtual max)
  trimStart: number // in seconds into source
  trimEnd: number // in seconds into source
  speed: number // 0.2 to 4.0
  volume: number // 0 to 2.0 (1 = 100%)
  muted: boolean
  fitMode: FitMode
  rotation: number // 0, 90, 180, 270
  flipH: boolean
  filterId: string
  adjustments: ColorAdjustments
  transitionIn: TransitionConfig
  thumbnails: string[] // small data URLs for timeline filmstrip
  kenBurns?: boolean // subtle zoom motion for still images
  fadeIn?: number // audio fade in seconds
  fadeOut?: number // audio fade out seconds
  streamLayout?: StreamLayoutConfig
  isLandscape?: boolean
}

export interface AudioClip {
  id: string
  name: string
  src: string
  category: 'music' | 'voiceover' | 'sfx'
  sourceDuration: number
  trimStart: number
  trimEnd: number
  startTime: number // position on main timeline in seconds
  volume: number // 0 to 2.0
  muted: boolean
  fadeIn: number // seconds
  fadeOut: number // seconds
  peaks: number[] // normalized 0..1 waveform bars
}

export interface TextStyleConfig {
  fontFamily: string
  fontSize: number // base size relative to 1080 height
  fontWeight: number
  color: string
  bgColor: string | null
  bgOpacity: number
  strokeColor: string | null
  strokeWidth: number
  shadow: boolean
  align: 'left' | 'center' | 'right'
  uppercase: boolean
  letterSpacing: number
  italic: boolean
}

export interface OverlayItem {
  id: string
  kind: OverlayKind
  startTime: number
  duration: number
  // Normalized position (0..1) on canvas
  x: number
  y: number
  scale: number
  rotation: number // degrees
  opacity: number
  // Text properties
  text?: string
  textStyle?: TextStyleConfig
  animation: TextAnimation
  // Sticker properties
  stickerContent?: string
  stickerStyle?: StickerStyle
  stickerBg?: string
  stickerFg?: string
}

export interface Project {
  id: string
  name: string
  aspectRatio: AspectRatioId
  backgroundColor: string
  clips: VideoClip[]
  audioClips: AudioClip[]
  overlays: OverlayItem[]
  createdAt: number
  updatedAt: number
  isDemo?: boolean
}

export interface ProjectMeta {
  id: string
  name: string
  aspectRatio: AspectRatioId
  duration: number
  clipCount: number
  thumbnail: string | null
  updatedAt: number
  isDemo?: boolean
}

export type ActiveTool =
  | 'root'
  | 'layout'
  | 'edit'
  | 'audio'
  | 'text'
  | 'stickers'
  | 'filters'
  | 'adjust'
  | 'ratio'
  | 'transition'

export interface SelectionState {
  type: 'clip' | 'audio' | 'overlay' | 'transition' | null
  id: string | null
}

export interface ExportSettings {
  resolution: '720p' | '1080p'
  fps: 30 | 60
  quality: 'standard' | 'high'
}

export interface ComputedClipSpan {
  clip: VideoClip
  index: number
  start: number
  end: number
  duration: number
}
