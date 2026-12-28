import type {
  AspectRatioId,
  ColorAdjustments,
  CropRegion,
  FilterPreset,
  StreamLayoutConfig,
  StreamLayoutMode,
  TextAnimation,
  TextStyleConfig,
  TransitionType,
} from '../types/editor'

export const DEFAULT_ADJUSTMENTS: ColorAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  fade: 0,
  vignette: 0,
}

export const DEFAULT_STREAM_LAYOUT: StreamLayoutConfig = {
  mode: 'single',
  splitRatio: 0.36,
  dividerColor: '#00d4e6',
  camCrop: { x: 0.16, y: 0.24, zoom: 2.35 },
  gameCrop: { x: 0.5, y: 0.52, zoom: 1.0 },
  pipCorner: 'top-right',
  pipSize: 0.34,
}

export const STREAM_LAYOUT_OPTIONS: {
  id: StreamLayoutMode
  label: string
  sublabel: string
}[] = [
  { id: 'split-stack', label: 'Cam+Game', sublabel: 'Stacked' },
  { id: 'blur-bg', label: 'Blur BG', sublabel: 'Full HUD' },
  { id: 'pip', label: 'PiP Cam', sublabel: 'Floating' },
  { id: 'single', label: 'Full Fill', sublabel: 'Single' },
]

export const CAM_CORNER_PRESETS: {
  id: string
  label: string
  crop: CropRegion
}[] = [
  { id: 'tl', label: 'Top L', crop: { x: 0.16, y: 0.24, zoom: 2.4 } },
  { id: 'tr', label: 'Top R', crop: { x: 0.84, y: 0.24, zoom: 2.4 } },
  { id: 'bl', label: 'Bot L', crop: { x: 0.16, y: 0.74, zoom: 2.4 } },
  { id: 'br', label: 'Bot R', crop: { x: 0.84, y: 0.74, zoom: 2.4 } },
  { id: 'mid', label: 'Center', crop: { x: 0.5, y: 0.35, zoom: 1.8 } },
]

export const HOOK_BAR_TEMPLATES: string[] = [
  'WAIT FOR THE CLUTCH',
  'NO WAY HE HIT THAT',
  'CHAT LOST IT HERE',
  '0.1s LEFT TO WIN',
  'BEST PLAY ALL STREAM',
]

export const ASPECT_RATIOS: {
  id: AspectRatioId
  label: string
  sublabel: string
  width: number
  height: number
  cssRatio: string
}[] = [
  { id: '9:16', label: '9:16', sublabel: 'Reels / TikTok', width: 1080, height: 1920, cssRatio: '9 / 16' },
  { id: '4:5', label: '4:5', sublabel: 'Instagram', width: 1080, height: 1350, cssRatio: '4 / 5' },
  { id: '1:1', label: '1:1', sublabel: 'Square', width: 1080, height: 1080, cssRatio: '1 / 1' },
  { id: '16:9', label: '16:9', sublabel: 'YouTube', width: 1920, height: 1080, cssRatio: '16 / 9' },
]

export const SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]

export const BACKGROUND_COLORS = [
  '#000000',
  '#0f1116',
  '#1e293b',
  '#f8fafc',
  '#ef4444',
  '#f59e0b',
  '#10b981',
  '#00d4e6',
  '#3b82f6',
  '#ec4899',
]

export const FILTER_PRESETS: FilterPreset[] = [
  {
    id: 'original',
    name: 'Original',
    cssFilter: 'none',
    previewGradient: 'linear-gradient(135deg, #334155, #64748b)',
  },
  {
    id: 'cinematic',
    name: 'Cinema',
    cssFilter: 'contrast(1.14) saturate(0.88) brightness(0.96)',
    tint: '#0f293a',
    tintAlpha: 0.14,
    adjustments: { vignette: 24 },
    previewGradient: 'linear-gradient(135deg, #1b3b4b, #c57b57)',
  },
  {
    id: 'teal-orange',
    name: 'Teal & Gold',
    cssFilter: 'contrast(1.18) saturate(1.22)',
    tint: '#007c8c',
    tintAlpha: 0.12,
    adjustments: { temperature: 18, vignette: 16 },
    previewGradient: 'linear-gradient(135deg, #007c8c, #f59e0b)',
  },
  {
    id: 'moody',
    name: 'Moody',
    cssFilter: 'contrast(1.16) saturate(0.62) brightness(0.88)',
    tint: '#18181b',
    tintAlpha: 0.16,
    adjustments: { fade: 14, vignette: 32 },
    previewGradient: 'linear-gradient(135deg, #18181b, #52525b)',
  },
  {
    id: 'film90',
    name: 'Film 90s',
    cssFilter: 'contrast(0.94) saturate(0.85) sepia(0.18)',
    adjustments: { fade: 22, temperature: 12, vignette: 20 },
    previewGradient: 'linear-gradient(135deg, #78716c, #d6b88e)',
  },
  {
    id: 'sunset',
    name: 'Golden',
    cssFilter: 'contrast(1.06) saturate(1.24) brightness(1.04)',
    tint: '#f97316',
    tintAlpha: 0.12,
    adjustments: { temperature: 32 },
    previewGradient: 'linear-gradient(135deg, #ea580c, #fde047)',
  },
  {
    id: 'cool-slate',
    name: 'Arctic',
    cssFilter: 'contrast(1.08) saturate(0.88) brightness(1.03)',
    tint: '#0ea5e9',
    tintAlpha: 0.12,
    adjustments: { temperature: -28 },
    previewGradient: 'linear-gradient(135deg, #0284c7, #bae6fd)',
  },
  {
    id: 'noir',
    name: 'B&W Noir',
    cssFilter: 'grayscale(1) contrast(1.32) brightness(0.96)',
    adjustments: { vignette: 30 },
    previewGradient: 'linear-gradient(135deg, #09090b, #e4e4e7)',
  },
  {
    id: 'vivid',
    name: 'Vivid',
    cssFilter: 'contrast(1.12) saturate(1.42) brightness(1.04)',
    previewGradient: 'linear-gradient(135deg, #06b6d4, #22c55e)',
  },
  {
    id: 'pastel',
    name: 'Soft Air',
    cssFilter: 'contrast(0.9) saturate(0.92) brightness(1.08)',
    tint: '#fce7f3',
    tintAlpha: 0.1,
    adjustments: { fade: 18 },
    previewGradient: 'linear-gradient(135deg, #fbcfe8, #bae6fd)',
  },
  {
    id: 'vintage',
    name: 'Analog',
    cssFilter: 'sepia(0.36) contrast(1.05) brightness(0.95)',
    adjustments: { fade: 16, vignette: 26 },
    previewGradient: 'linear-gradient(135deg, #451a03, #d97706)',
  },
  {
    id: 'neon',
    name: 'Night Cyan',
    cssFilter: 'contrast(1.22) saturate(1.35) brightness(0.94)',
    tint: '#00d4e6',
    tintAlpha: 0.14,
    adjustments: { temperature: -20, vignette: 22 },
    previewGradient: 'linear-gradient(135deg, #083344, #00d4e6)',
  },
]

export const TRANSITIONS: { id: TransitionType; name: string; badge: string }[] = [
  { id: 'none', name: 'None', badge: 'Cut' },
  { id: 'dissolve', name: 'Dissolve', badge: 'Mix' },
  { id: 'fade-black', name: 'Black Fade', badge: 'Blk' },
  { id: 'fade-white', name: 'White Fade', badge: 'Wht' },
  { id: 'slide-left', name: 'Slide Left', badge: '←' },
  { id: 'slide-up', name: 'Slide Up', badge: '↑' },
  { id: 'zoom-in', name: 'Zoom In', badge: '⊕' },
  { id: 'flash', name: 'Camera Flash', badge: '⚡' },
]

export const FONT_OPTIONS: { name: string; family: string; sample: string }[] = [
  { name: 'Modern', family: "'Inter', system-ui, sans-serif", sample: 'Aa' },
  { name: 'Display', family: "'Space Grotesk', system-ui, sans-serif", sample: 'Aa' },
  { name: 'Poster', family: "'Bebas Neue', Impact, sans-serif", sample: 'AA' },
  { name: 'Editorial', family: "'Playfair Display', Georgia, serif", sample: 'Aa' },
  { name: 'Rounded', family: "'Fredoka', system-ui, sans-serif", sample: 'Aa' },
  { name: 'Script', family: "'Caveat', cursive", sample: 'Aa' },
  { name: 'Mono', family: "'JetBrains Mono', monospace", sample: 'Aa' },
]

export const TEXT_COLORS = [
  '#ffffff',
  '#000000',
  '#00d4e6',
  '#fde047',
  '#fb7185',
  '#4ade80',
  '#fb923c',
  '#38bdf8',
  '#f472b6',
  '#e2e8f0',
]

export const TEXT_ANIMATIONS: { id: TextAnimation; name: string }[] = [
  { id: 'none', name: 'None' },
  { id: 'fade', name: 'Fade' },
  { id: 'pop', name: 'Pop' },
  { id: 'slide-up', name: 'Slide' },
  { id: 'typewriter', name: 'Type' },
]

export const DEFAULT_TEXT_STYLE: TextStyleConfig = {
  fontFamily: "'Space Grotesk', system-ui, sans-serif",
  fontSize: 58,
  fontWeight: 700,
  color: '#ffffff',
  bgColor: null,
  bgOpacity: 0.78,
  strokeColor: '#000000',
  strokeWidth: 4,
  shadow: true,
  align: 'center',
  uppercase: false,
  letterSpacing: 0,
  italic: false,
}

export const TEXT_STYLE_PRESETS: {
  id: string
  name: string
  sample: string
  style: TextStyleConfig
}[] = [
  {
    id: 'classic',
    name: 'Classic',
    sample: 'Bold',
    style: { ...DEFAULT_TEXT_STYLE },
  },
  {
    id: 'reel-caption',
    name: 'Caption',
    sample: 'CAP',
    style: {
      fontFamily: "'Inter', system-ui, sans-serif",
      fontSize: 48,
      fontWeight: 700,
      color: '#0b0c0f',
      bgColor: '#ffffff',
      bgOpacity: 0.96,
      strokeColor: null,
      strokeWidth: 0,
      shadow: false,
      align: 'center',
      uppercase: false,
      letterSpacing: -0.5,
      italic: false,
    },
  },
  {
    id: 'cyan-pill',
    name: 'Cyan Box',
    sample: 'LIVE',
    style: {
      fontFamily: "'Space Grotesk', system-ui, sans-serif",
      fontSize: 52,
      fontWeight: 700,
      color: '#061216',
      bgColor: '#00d4e6',
      bgOpacity: 0.95,
      strokeColor: null,
      strokeWidth: 0,
      shadow: false,
      align: 'center',
      uppercase: true,
      letterSpacing: 1.5,
      italic: false,
    },
  },
  {
    id: 'poster',
    name: 'Poster',
    sample: 'HYPE',
    style: {
      fontFamily: "'Bebas Neue', Impact, sans-serif",
      fontSize: 82,
      fontWeight: 700,
      color: '#fde047',
      bgColor: null,
      bgOpacity: 0,
      strokeColor: '#000000',
      strokeWidth: 8,
      shadow: true,
      align: 'center',
      uppercase: true,
      letterSpacing: 2,
      italic: false,
    },
  },
  {
    id: 'editorial',
    name: 'Cinema',
    sample: 'Story',
    style: {
      fontFamily: "'Playfair Display', Georgia, serif",
      fontSize: 56,
      fontWeight: 700,
      color: '#f8fafc',
      bgColor: null,
      bgOpacity: 0,
      strokeColor: null,
      strokeWidth: 0,
      shadow: true,
      align: 'center',
      uppercase: false,
      letterSpacing: 1,
      italic: true,
    },
  },
  {
    id: 'dark-bar',
    name: 'Subtitle',
    sample: 'Sub',
    style: {
      fontFamily: "'Inter', system-ui, sans-serif",
      fontSize: 42,
      fontWeight: 600,
      color: '#ffffff',
      bgColor: '#000000',
      bgOpacity: 0.72,
      strokeColor: null,
      strokeWidth: 0,
      shadow: false,
      align: 'center',
      uppercase: false,
      letterSpacing: 0,
      italic: false,
    },
  },
  {
    id: 'script',
    name: 'Vlog',
    sample: 'Vibe',
    style: {
      fontFamily: "'Caveat', cursive",
      fontSize: 78,
      fontWeight: 700,
      color: '#ffffff',
      bgColor: null,
      bgOpacity: 0,
      strokeColor: '#0b0c0f',
      strokeWidth: 3,
      shadow: true,
      align: 'center',
      uppercase: false,
      letterSpacing: 0,
      italic: false,
    },
  },
  {
    id: 'mono-tag',
    name: 'Timestamp',
    sample: 'REC',
    style: {
      fontFamily: "'JetBrains Mono', monospace",
      fontSize: 38,
      fontWeight: 700,
      color: '#4ade80',
      bgColor: '#090d11',
      bgOpacity: 0.85,
      strokeColor: null,
      strokeWidth: 0,
      shadow: false,
      align: 'center',
      uppercase: true,
      letterSpacing: 2,
      italic: false,
    },
  },
]

export const STICKER_BADGES: {
  id: string
  content: string
  bg: string
  fg: string
}[] = [
  { id: 'rec', content: '● REC', bg: '#ef4444', fg: '#ffffff' },
  { id: 'new', content: 'NEW', bg: '#00d4e6', fg: '#061216' },
  { id: 'hot', content: 'HOT 🔥', bg: '#f97316', fg: '#ffffff' },
  { id: 'top', content: 'TOP 10', bg: '#fde047', fg: '#0b0c0f' },
  { id: 'pov', content: 'POV:', bg: '#ffffff', fg: '#0b0c0f' },
  { id: 'follow', content: 'FOLLOW +', bg: '#0b0c0f', fg: '#00d4e6' },
  { id: 'bts', content: 'BTS', bg: '#22c55e', fg: '#061216' },
  { id: 'sound', content: 'SOUND ON 🔊', bg: '#18181b', fg: '#ffffff' },
]

export const STICKER_EMOJIS = [
  '🔥', '✨', '💯', '🎬', '⚡', '❤️', '😂', '😍',
  '🙌', '🎉', '⭐', '🚀', '👀', '💥', '🎵', '📸',
  '👇', '👉', '✅', '⚠️', '💎', '🌟', '😎', '🫶',
]

export const BUILTIN_AUDIO_TRACKS: {
  id: string
  name: string
  mood: string
  duration: number
  bpm: number
  style: 'lofi' | 'house' | 'trap' | 'ambient' | 'whoosh' | 'pop'
}[] = [
  { id: 'beat-sunset', name: 'Sunset Lo-Fi', mood: 'Chill · 88 BPM', duration: 12, bpm: 88, style: 'lofi' },
  { id: 'beat-pulse', name: 'City Pulse', mood: 'Upbeat · 122 BPM', duration: 12, bpm: 122, style: 'house' },
  { id: 'beat-drop', name: 'Night Drive', mood: 'Punchy · 140 BPM', duration: 10, bpm: 140, style: 'trap' },
  { id: 'beat-horizon', name: 'Open Horizon', mood: 'Ambient · 76 BPM', duration: 14, bpm: 76, style: 'ambient' },
  { id: 'sfx-whoosh', name: 'Transition Whoosh', mood: 'SFX · 1.2s', duration: 1.2, bpm: 120, style: 'whoosh' },
  { id: 'sfx-pop', name: 'Caption Pop', mood: 'SFX · 0.5s', duration: 0.5, bpm: 120, style: 'pop' },
]
