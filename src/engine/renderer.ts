import { FILTER_PRESETS } from '../data/presets'
import type {
  ColorAdjustments,
  ComputedClipSpan,
  OverlayItem,
  Project,
  VideoClip,
} from '../types/editor'
import { computeClipSpans } from './mediaUtils'

export interface MediaCache {
  videos: Map<string, HTMLVideoElement>
  images: Map<string, HTMLImageElement>
  audios: Map<string, HTMLAudioElement>
}

export function createMediaCache(): MediaCache {
  return {
    videos: new Map(),
    images: new Map(),
    audios: new Map(),
  }
}

export function getOrCreateImage(cache: MediaCache, src: string): HTMLImageElement {
  let img = cache.images.get(src)
  if (!img) {
    img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = src
    cache.images.set(src, img)
  }
  return img
}

export function getOrCreateVideo(cache: MediaCache, clip: VideoClip): HTMLVideoElement {
  let vid = cache.videos.get(clip.id)
  if (!vid || vid.getAttribute('data-src') !== clip.src) {
    vid = document.createElement('video')
    vid.setAttribute('data-src', clip.src)
    vid.src = clip.src
    vid.playsInline = true
    vid.muted = clip.muted
    vid.crossOrigin = 'anonymous'
    vid.preload = 'auto'
    vid.load()
    cache.videos.set(clip.id, vid)
  }
  return vid
}

function buildFilterString(clip: VideoClip): { cssFilter: string; tint?: string; tintAlpha?: number; fade: number; vignette: number; temp: number } {
  const preset = FILTER_PRESETS.find((f) => f.id === clip.filterId) || FILTER_PRESETS[0]
  const adj: ColorAdjustments = {
    brightness: clip.adjustments.brightness + (preset.adjustments?.brightness || 0),
    contrast: clip.adjustments.contrast + (preset.adjustments?.contrast || 0),
    saturation: clip.adjustments.saturation + (preset.adjustments?.saturation || 0),
    temperature: clip.adjustments.temperature + (preset.adjustments?.temperature || 0),
    fade: Math.min(100, clip.adjustments.fade + (preset.adjustments?.fade || 0)),
    vignette: Math.min(100, clip.adjustments.vignette + (preset.adjustments?.vignette || 0)),
  }

  const parts: string[] = []
  if (preset.cssFilter && preset.cssFilter !== 'none') parts.push(preset.cssFilter)
  if (adj.brightness !== 0) parts.push(`brightness(${Math.max(0.2, 1 + adj.brightness / 100).toFixed(3)})`)
  if (adj.contrast !== 0) parts.push(`contrast(${Math.max(0.2, 1 + adj.contrast / 100).toFixed(3)})`)
  if (adj.saturation !== 0) parts.push(`saturate(${Math.max(0, 1 + adj.saturation / 100).toFixed(3)})`)

  return {
    cssFilter: parts.length ? parts.join(' ') : 'none',
    tint: preset.tint,
    tintAlpha: preset.tintAlpha,
    fade: adj.fade,
    vignette: adj.vignette,
    temp: adj.temperature,
  }
}

function drawCropIntoRect(
  ctx: CanvasRenderingContext2D,
  media: HTMLVideoElement | HTMLImageElement,
  mediaW: number,
  mediaH: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  crop: { x: number; y: number; zoom: number },
  flipH = false,
  extraScale = 1
) {
  if (!mediaW || !mediaH || dw <= 0 || dh <= 0) return
  const destRatio = dw / dh
  const srcRatio = mediaW / mediaH
  const zoom = Math.max(1, crop.zoom || 1)

  // Compute source rectangle matching destination aspect ratio (cover fill), then zoom in
  let baseSW = mediaW
  let baseSH = mediaH
  if (srcRatio > destRatio) {
    baseSW = mediaH * destRatio
  } else {
    baseSH = mediaW / destRatio
  }
  const sW = Math.min(mediaW, baseSW / (zoom * extraScale))
  const sH = Math.min(mediaH, baseSH / (zoom * extraScale))

  const centerX = Math.max(0, Math.min(1, crop.x)) * mediaW
  const centerY = Math.max(0, Math.min(1, crop.y)) * mediaH
  const sx = Math.max(0, Math.min(mediaW - sW, centerX - sW / 2))
  const sy = Math.max(0, Math.min(mediaH - sH, centerY - sH / 2))

  ctx.save()
  ctx.beginPath()
  ctx.rect(dx, dy, dw, dh)
  ctx.clip()
  if (flipH) {
    ctx.translate(dx + dw / 2, dy + dh / 2)
    ctx.scale(-1, 1)
    ctx.drawImage(media, sx, sy, sW, sH, -dw / 2, -dh / 2, dw, dh)
  } else {
    ctx.drawImage(media, sx, sy, sW, sH, dx, dy, dw, dh)
  }
  ctx.restore()
}

function drawMediaFit(
  ctx: CanvasRenderingContext2D,
  media: HTMLVideoElement | HTMLImageElement,
  mediaW: number,
  mediaH: number,
  canvasW: number,
  canvasH: number,
  clip: VideoClip,
  extraScale = 1,
  offsetX = 0,
  offsetY = 0
) {
  if (!mediaW || !mediaH) return

  const layout = clip.streamLayout
  const mode = layout?.mode || 'single'

  // 1) Stacked Facecam Top / Gameplay Bottom (classic viral 9:16 streamer clip layout)
  if (layout && mode === 'split-stack') {
    const ratio = Math.max(0.24, Math.min(0.56, layout.splitRatio || 0.36))
    const topH = Math.round(canvasH * ratio)
    const botH = canvasH - topH

    ctx.save()
    ctx.translate(offsetX, offsetY)

    // Top: Streamer Facecam crop
    drawCropIntoRect(ctx, media, mediaW, mediaH, 0, 0, canvasW, topH, layout.camCrop, clip.flipH, extraScale)

    // Bottom: Gameplay focus crop
    drawCropIntoRect(ctx, media, mediaW, mediaH, 0, topH, canvasW, botH, layout.gameCrop, clip.flipH, extraScale)

    // Crisp divider bar between cam and gameplay
    if (layout.dividerColor && layout.dividerColor !== 'transparent') {
      const barH = Math.max(2, Math.round(canvasH * 0.0045))
      ctx.fillStyle = layout.dividerColor
      ctx.fillRect(0, topH - Math.floor(barH / 2), canvasW, barH)
    }

    ctx.restore()
    return
  }

  // 2) Blur Background (full 16:9 HUD kept sharp over blurred zoomed self-copy)
  if (layout && mode === 'blur-bg') {
    ctx.save()
    ctx.translate(offsetX, offsetY)

    // Blurred backdrop filling canvas
    ctx.save()
    try {
      ctx.filter = `blur(${Math.round(canvasW * 0.032)}px) brightness(0.58)`
    } catch {
      // ignore if blur filter unavailable
    }
    drawCropIntoRect(ctx, media, mediaW, mediaH, -24, -24, canvasW + 48, canvasH + 48, { x: 0.5, y: 0.5, zoom: 1.08 }, clip.flipH, 1)
    ctx.restore()

    // Subtle dark vignette scrim behind centered frame
    ctx.fillStyle = 'rgba(0,0,0,0.22)'
    ctx.fillRect(0, 0, canvasW, canvasH)

    // Sharp foreground 16:9 stream centered
    const fgScale = Math.min(canvasW / mediaW, canvasH / mediaH) * Math.max(1, Math.min(1.6, layout.gameCrop.zoom || 1))
    const fgW = mediaW * fgScale
    const fgH = mediaH * fgScale
    const fgX = (canvasW - fgW) / 2
    const fgY = Math.max(0, Math.min(canvasH - fgH, canvasH * layout.gameCrop.y - fgH / 2))

    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.55)'
    ctx.shadowBlur = 24
    ctx.fillStyle = '#000'
    ctx.fillRect(fgX, fgY, fgW, fgH)
    ctx.restore()

    ctx.drawImage(media, fgX, fgY, fgW, fgH)
    ctx.restore()
    return
  }

  // 3) Picture-in-Picture Corner Cam (full gameplay + floating rounded webcam bubble)
  if (layout && mode === 'pip') {
    ctx.save()
    ctx.translate(offsetX, offsetY)

    drawCropIntoRect(ctx, media, mediaW, mediaH, 0, 0, canvasW, canvasH, layout.gameCrop, clip.flipH, extraScale)

    const pipW = Math.round(canvasW * Math.max(0.24, Math.min(0.46, layout.pipSize || 0.34)))
    const pipH = Math.round(pipW * 0.78)
    const pad = Math.round(canvasW * 0.045)
    const px = layout.pipCorner === 'top-left' ? pad : canvasW - pipW - pad
    const py = Math.round(canvasH * 0.09)
    const rad = Math.round(pipW * 0.1)

    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.55)'
    ctx.shadowBlur = 20
    ctx.shadowOffsetY = 6
    drawRoundedRect(ctx, px, py, pipW, pipH, rad)
    ctx.fillStyle = '#000000'
    ctx.fill()
    ctx.restore()

    ctx.save()
    drawRoundedRect(ctx, px, py, pipW, pipH, rad)
    ctx.clip()
    drawCropIntoRect(ctx, media, mediaW, mediaH, px, py, pipW, pipH, layout.camCrop, clip.flipH, 1)
    ctx.restore()

    ctx.save()
    drawRoundedRect(ctx, px, py, pipW, pipH, rad)
    ctx.strokeStyle = layout.dividerColor || '#00d4e6'
    ctx.lineWidth = Math.max(2.5, canvasW * 0.006)
    ctx.stroke()
    ctx.restore()

    ctx.restore()
    return
  }

  // 4) Single crop / classic cover or contain (with optional rotation/flip & gameCrop pan)
  if (layout && clip.fitMode === 'cover' && (clip.rotation || 0) === 0) {
    ctx.save()
    ctx.translate(offsetX, offsetY)
    drawCropIntoRect(ctx, media, mediaW, mediaH, 0, 0, canvasW, canvasH, layout.gameCrop, clip.flipH, extraScale)
    ctx.restore()
    return
  }

  const rotRad = ((clip.rotation || 0) * Math.PI) / 180
  const isRotated90 = Math.abs(clip.rotation % 180) === 90
  const effW = isRotated90 ? mediaH : mediaW
  const effH = isRotated90 ? mediaW : mediaH

  const scale =
    clip.fitMode === 'contain'
      ? Math.min(canvasW / effW, canvasH / effH)
      : Math.max(canvasW / effW, canvasH / effH)

  const drawW = mediaW * scale
  const drawH = mediaH * scale

  ctx.save()
  ctx.translate(canvasW / 2 + offsetX, canvasH / 2 + offsetY)
  ctx.scale(extraScale * (clip.flipH ? -1 : 1), extraScale)
  ctx.rotate(rotRad)
  ctx.drawImage(media, -drawW / 2, -drawH / 2, drawW, drawH)
  ctx.restore()
}

function drawClipVisual(
  ctx: CanvasRenderingContext2D,
  clip: VideoClip,
  cache: MediaCache,
  width: number,
  height: number,
  localTime: number,
  duration: number,
  options: { alpha?: number; scale?: number; offsetX?: number; offsetY?: number; skipBg?: boolean } = {}
) {
  const { alpha = 1, scale = 1, offsetX = 0, offsetY = 0 } = options
  if (alpha <= 0.005) return

  let media: HTMLVideoElement | HTMLImageElement | null = null
  let mediaW = 0
  let mediaH = 0

  if (clip.mediaType === 'image') {
    const img = getOrCreateImage(cache, clip.src)
    if (img.complete && img.naturalWidth > 0) {
      media = img
      mediaW = img.naturalWidth
      mediaH = img.naturalHeight
    }
  } else {
    const vid = getOrCreateVideo(cache, clip)
    if (vid.readyState >= 2 && vid.videoWidth > 0) {
      media = vid
      mediaW = vid.videoWidth
      mediaH = vid.videoHeight
    }
  }

  const filterInfo = buildFilterString(clip)
  const kenBurnsScale =
    clip.mediaType === 'image' && clip.kenBurns !== false
      ? 1 + Math.min(1, Math.max(0, localTime / Math.max(0.5, duration))) * 0.075
      : 1

  ctx.save()
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha))

  // Apply canvas filter safely (iOS Safari supports ctx.filter on modern versions, gracefully ignored if not)
  try {
    ctx.filter = filterInfo.cssFilter
  } catch {
    // ignore unsupported filter
  }

  if (media) {
    drawMediaFit(ctx, media, mediaW, mediaH, width, height, clip, scale * kenBurnsScale, offsetX, offsetY)
  }

  try {
    ctx.filter = 'none'
  } catch {
    // ignore
  }

  // Preset color tint
  if (filterInfo.tint && filterInfo.tintAlpha) {
    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha)) * filterInfo.tintAlpha
    ctx.fillStyle = filterInfo.tint
    ctx.fillRect(offsetX, offsetY, width, height)
    ctx.restore()
  }

  // Temperature / Warmth overlay
  if (filterInfo.temp !== 0) {
    ctx.save()
    const strength = Math.abs(filterInfo.temp) / 100
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha)) * strength * 0.2
    ctx.fillStyle = filterInfo.temp > 0 ? '#ff9d3b' : '#38b6ff'
    ctx.fillRect(offsetX, offsetY, width, height)
    ctx.restore()
  }

  // Fade (lifted blacks)
  if (filterInfo.fade > 0) {
    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha)) * (filterInfo.fade / 100) * 0.26
    ctx.fillStyle = '#e5e7eb'
    ctx.fillRect(offsetX, offsetY, width, height)
    ctx.restore()
  }

  // Vignette
  if (filterInfo.vignette > 0) {
    const vig = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.26,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72
    )
    vig.addColorStop(0, 'rgba(0,0,0,0)')
    vig.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, (filterInfo.vignette / 100) * 0.78).toFixed(3)})`)
    ctx.fillStyle = vig
    ctx.fillRect(0, 0, width, height)
  }

  ctx.restore()
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function drawOverlayItem(
  ctx: CanvasRenderingContext2D,
  item: OverlayItem,
  time: number,
  width: number,
  height: number
): { cx: number; cy: number; bw: number; bh: number } | null {
  const local = time - item.startTime
  if (local < 0 || local > item.duration) return null

  // Compute entrance / exit animation
  const animDur = Math.min(0.32, item.duration * 0.35)
  const enterT = Math.min(1, local / Math.max(0.05, animDur))
  const exitT = Math.min(1, (item.duration - local) / Math.max(0.05, Math.min(0.22, item.duration * 0.25)))
  const baseUnit = height / 1080

  let alpha = item.opacity
  let animScale = 1
  let animOffsetY = 0
  let textProgress = 1

  if (item.animation === 'fade') {
    alpha *= Math.min(enterT, exitT)
  } else if (item.animation === 'pop') {
    const s = enterT < 1 ? 0.55 + Math.sin(enterT * Math.PI * 0.72) * 0.52 : 1
    animScale = enterT < 1 ? s : 1
    alpha *= exitT
  } else if (item.animation === 'slide-up') {
    const ease = 1 - Math.pow(1 - enterT, 3)
    animOffsetY = (1 - ease) * 65 * baseUnit
    alpha *= Math.min(enterT, exitT)
  } else if (item.animation === 'typewriter') {
    textProgress = Math.min(1, local / Math.max(0.3, Math.min(1.6, item.duration * 0.65)))
    alpha *= exitT
  }

  const cx = item.x * width
  const cy = item.y * height + animOffsetY

  ctx.save()
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha))
  ctx.translate(cx, cy)
  ctx.rotate((item.rotation * Math.PI) / 180)
  ctx.scale(item.scale * animScale, item.scale * animScale)

  let bw = 120 * baseUnit
  let bh = 60 * baseUnit

  if (item.kind === 'sticker') {
    const content = item.stickerContent || '✨'
    if (item.stickerStyle === 'badge') {
      const fontSize = Math.round(42 * baseUnit)
      ctx.font = `800 ${fontSize}px "Space Grotesk", Inter, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const metrics = ctx.measureText(content)
      const padX = 28 * baseUnit
      const padY = 16 * baseUnit
      bw = metrics.width + padX * 2
      bh = fontSize + padY * 2

      ctx.save()
      ctx.shadowColor = 'rgba(0,0,0,0.38)'
      ctx.shadowBlur = 18 * baseUnit
      ctx.shadowOffsetY = 6 * baseUnit
      ctx.fillStyle = item.stickerBg || '#00d4e6'
      drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2)
      ctx.fill()
      ctx.restore()

      ctx.fillStyle = item.stickerFg || '#061216'
      ctx.fillText(content, 0, 2 * baseUnit)
    } else {
      const fontSize = Math.round(126 * baseUnit)
      ctx.font = `${fontSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      bw = fontSize * 1.15
      bh = fontSize * 1.15
      ctx.fillText(content, 0, 4 * baseUnit)
    }
  } else if (item.kind === 'text' && item.textStyle) {
    const st = item.textStyle
    const rawText = st.uppercase ? (item.text || '').toUpperCase() : item.text || ''
    const displayLen = Math.max(1, Math.ceil(rawText.length * textProgress))
    const visibleText = textProgress < 1 ? rawText.slice(0, displayLen) : rawText
    const lines = visibleText.split('\n')

    const fontSize = Math.max(16, Math.round(st.fontSize * baseUnit))
    const fontPrefix = st.italic ? 'italic ' : ''
    ctx.font = `${fontPrefix}${st.fontWeight} ${fontSize}px ${st.fontFamily}`
    ctx.textBaseline = 'middle'
    ctx.textAlign = st.align

    const lineHeight = fontSize * 1.2
    const maxLineW = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 40 * baseUnit)
    const padX = st.bgColor ? 24 * baseUnit : 10 * baseUnit
    const padY = st.bgColor ? 14 * baseUnit : 8 * baseUnit
    bw = maxLineW + padX * 2
    bh = lines.length * lineHeight + padY * 2

    if (st.bgColor) {
      ctx.save()
      ctx.globalAlpha *= st.bgOpacity
      ctx.fillStyle = st.bgColor
      drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, 14 * baseUnit)
      ctx.fill()
      ctx.restore()
    }

    const startY = -((lines.length - 1) * lineHeight) / 2
    const textX = st.align === 'left' ? -maxLineW / 2 : st.align === 'right' ? maxLineW / 2 : 0

    lines.forEach((line, idx) => {
      const ly = startY + idx * lineHeight
      if (st.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.68)'
        ctx.shadowBlur = 12 * baseUnit
        ctx.shadowOffsetY = 4 * baseUnit
      } else {
        ctx.shadowColor = 'transparent'
        ctx.shadowBlur = 0
      }

      if (st.strokeColor && st.strokeWidth > 0) {
        ctx.strokeStyle = st.strokeColor
        ctx.lineWidth = st.strokeWidth * baseUnit * 1.4
        ctx.lineJoin = 'round'
        ctx.strokeText(line, textX, ly)
      }
      ctx.fillStyle = st.color
      ctx.fillText(line, textX, ly)
    })
  }

  ctx.restore()
  return { cx: item.x * width, cy: item.y * height, bw: bw * item.scale, bh: bh * item.scale }
}

export interface RenderOptions {
  selectedOverlayId?: string | null
  showSelectionBox?: boolean
  snapGuides?: { v: boolean; h: boolean }
}

/**
 * Unified frame compositor used identically for live preview and video export.
 */
export function renderProjectFrame(
  ctx: CanvasRenderingContext2D,
  project: Project,
  cache: MediaCache,
  time: number,
  width: number,
  height: number,
  options: RenderOptions = {}
): Map<string, { cx: number; cy: number; bw: number; bh: number }> {
  const overlayBounds = new Map<string, { cx: number; cy: number; bw: number; bh: number }>()

  // Clear with project canvas background
  ctx.save()
  ctx.fillStyle = project.backgroundColor || '#000000'
  ctx.fillRect(0, 0, width, height)
  ctx.restore()

  const spans: ComputedClipSpan[] = computeClipSpans(project.clips)
  if (spans.length === 0) return overlayBounds

  // Find active clip span
  const activeSpan = spans.find((s) => time >= s.start && time < s.end) || (time >= spans[spans.length - 1].end ? spans[spans.length - 1] : spans[0])
  const localTime = Math.max(0, time - activeSpan.start)
  const prevSpan = activeSpan.index > 0 ? spans[activeSpan.index - 1] : null

  const tr = activeSpan.clip.transitionIn
  const hasTransition = prevSpan && tr.type !== 'none' && localTime < tr.duration && tr.duration > 0.05

  if (hasTransition && prevSpan) {
    const p = easeInOut(Math.min(1, localTime / tr.duration))
    const prevLocal = Math.max(0, prevSpan.duration - 0.04)

    switch (tr.type) {
      case 'dissolve':
        drawClipVisual(ctx, prevSpan.clip, cache, width, height, prevLocal, prevSpan.duration, { alpha: 1 })
        drawClipVisual(ctx, activeSpan.clip, cache, width, height, localTime, activeSpan.duration, { alpha: p })
        break
      case 'fade-black':
        if (p < 0.5) {
          drawClipVisual(ctx, prevSpan.clip, cache, width, height, prevLocal, prevSpan.duration, { alpha: 1 - p * 2 })
        } else {
          drawClipVisual(ctx, activeSpan.clip, cache, width, height, localTime, activeSpan.duration, { alpha: (p - 0.5) * 2 })
        }
        break
      case 'fade-white':
        if (p < 0.5) {
          drawClipVisual(ctx, prevSpan.clip, cache, width, height, prevLocal, prevSpan.duration, { alpha: 1 })
          ctx.fillStyle = `rgba(255,255,255,${(p * 2).toFixed(3)})`
          ctx.fillRect(0, 0, width, height)
        } else {
          drawClipVisual(ctx, activeSpan.clip, cache, width, height, localTime, activeSpan.duration, { alpha: 1 })
          ctx.fillStyle = `rgba(255,255,255,${((1 - p) * 2).toFixed(3)})`
          ctx.fillRect(0, 0, width, height)
        }
        break
      case 'slide-left':
        drawClipVisual(ctx, prevSpan.clip, cache, width, height, prevLocal, prevSpan.duration, { offsetX: -p * width })
        drawClipVisual(ctx, activeSpan.clip, cache, width, height, localTime, activeSpan.duration, { offsetX: (1 - p) * width })
        break
      case 'slide-up':
        drawClipVisual(ctx, prevSpan.clip, cache, width, height, prevLocal, prevSpan.duration, { offsetY: -p * height })
        drawClipVisual(ctx, activeSpan.clip, cache, width, height, localTime, activeSpan.duration, { offsetY: (1 - p) * height })
        break
      case 'zoom-in':
        drawClipVisual(ctx, prevSpan.clip, cache, width, height, prevLocal, prevSpan.duration, { scale: 1 + p * 0.45, alpha: 1 - p })
        drawClipVisual(ctx, activeSpan.clip, cache, width, height, localTime, activeSpan.duration, { scale: 0.8 + p * 0.2, alpha: p })
        break
      case 'flash': {
        if (p < 0.35) {
          drawClipVisual(ctx, prevSpan.clip, cache, width, height, prevLocal, prevSpan.duration, { alpha: 1 })
        } else {
          drawClipVisual(ctx, activeSpan.clip, cache, width, height, localTime, activeSpan.duration, { alpha: 1 })
        }
        const flashAlpha = Math.max(0, 1 - Math.abs(p - 0.35) * 2.8)
        ctx.fillStyle = `rgba(255,255,255,${(flashAlpha * 0.92).toFixed(3)})`
        ctx.fillRect(0, 0, width, height)
        break
      }
      default:
        drawClipVisual(ctx, activeSpan.clip, cache, width, height, localTime, activeSpan.duration)
    }
  } else {
    drawClipVisual(ctx, activeSpan.clip, cache, width, height, localTime, activeSpan.duration)
  }

  // Draw overlays (text & stickers)
  for (const item of project.overlays) {
    const bounds = drawOverlayItem(ctx, item, time, width, height)
    if (bounds) overlayBounds.set(item.id, bounds)
  }

  // Optional snap guides while dragging on preview
  if (options.snapGuides?.v) {
    ctx.save()
    ctx.strokeStyle = '#00d4e6'
    ctx.lineWidth = Math.max(1.5, width / 540)
    ctx.setLineDash([8, 6])
    ctx.beginPath()
    ctx.moveTo(width / 2, 0)
    ctx.lineTo(width / 2, height)
    ctx.stroke()
    ctx.restore()
  }
  if (options.snapGuides?.h) {
    ctx.save()
    ctx.strokeStyle = '#00d4e6'
    ctx.lineWidth = Math.max(1.5, width / 540)
    ctx.setLineDash([8, 6])
    ctx.beginPath()
    ctx.moveTo(0, height / 2)
    ctx.lineTo(width, height / 2)
    ctx.stroke()
    ctx.restore()
  }

  // Optional selection outline on selected overlay
  if (options.showSelectionBox && options.selectedOverlayId) {
    const sel = project.overlays.find((o) => o.id === options.selectedOverlayId)
    const b = overlayBounds.get(options.selectedOverlayId)
    if (sel && b) {
      const pad = 12 * (height / 1080)
      ctx.save()
      ctx.translate(b.cx, b.cy)
      ctx.rotate((sel.rotation * Math.PI) / 180)
      ctx.strokeStyle = '#00d4e6'
      ctx.lineWidth = Math.max(2, width / 380)
      ctx.strokeRect(-b.bw / 2 - pad, -b.bh / 2 - pad, b.bw + pad * 2, b.bh + pad * 2)

      // Corner resize dots
      const r = Math.max(6, width / 90)
      const corners = [
        [-b.bw / 2 - pad, -b.bh / 2 - pad],
        [b.bw / 2 + pad, -b.bh / 2 - pad],
        [-b.bw / 2 - pad, b.bh / 2 + pad],
        [b.bw / 2 + pad, b.bh / 2 + pad],
      ]
      ctx.fillStyle = '#ffffff'
      for (const [cx, cy] of corners) {
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }
      ctx.restore()
    }
  }

  return overlayBounds
}
