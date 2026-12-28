import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_STREAM_LAYOUT,
  TEXT_STYLE_PRESETS,
} from '../data/presets'
import type {
  AudioClip,
  ComputedClipSpan,
  Project,
  StreamLayoutMode,
  VideoClip,
} from '../types/editor'

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`
}

export function formatTime(seconds: number, showTenths = true): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0)
  const mins = Math.floor(safe / 60)
  const secs = Math.floor(safe % 60)
  const tenths = Math.floor((safe - Math.floor(safe)) * 10)
  const base = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  return showTenths ? `${base}.${tenths}` : base
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function getClipDuration(clip: VideoClip): number {
  const raw = Math.max(0.2, clip.trimEnd - clip.trimStart)
  return raw / Math.max(0.2, clip.speed)
}

export function getAudioClipDuration(clip: AudioClip): number {
  return Math.max(0.2, clip.trimEnd - clip.trimStart)
}

export function computeClipSpans(clips: VideoClip[]): ComputedClipSpan[] {
  let cursor = 0
  return clips.map((clip, index) => {
    const duration = getClipDuration(clip)
    const span: ComputedClipSpan = {
      clip,
      index,
      start: cursor,
      end: cursor + duration,
      duration,
    }
    cursor += duration
    return span
  })
}

export function getProjectDuration(project: Project): number {
  const videoTotal = project.clips.reduce((acc, c) => acc + getClipDuration(c), 0)
  const audioTotal = project.audioClips.reduce(
    (acc, a) => Math.max(acc, a.startTime + getAudioClipDuration(a)),
    0
  )
  const overlayTotal = project.overlays.reduce(
    (acc, o) => Math.max(acc, o.startTime + o.duration),
    0
  )
  return Math.max(videoTotal, audioTotal, overlayTotal, 0)
}

export function getVideoDuration(project: Project): number {
  return project.clips.reduce((acc, c) => acc + getClipDuration(c), 0)
}

/**
 * Generates evenly spaced filmstrip JPEG data URLs from a video URL.
 */
async function generateVideoThumbnails(src: string, duration: number, count = 6): Promise<string[]> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'metadata'
    video.crossOrigin = 'anonymous'
    video.src = src

    const thumbs: string[] = []
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      video.src = ''
      resolve(thumbs)
    }

    const timer = window.setTimeout(finish, 6000)

    video.addEventListener('error', () => {
      clearTimeout(timer)
      finish()
    })

    video.addEventListener('loadedmetadata', async () => {
      const targetW = 96
      const ratio = video.videoWidth > 0 && video.videoHeight > 0 ? video.videoWidth / video.videoHeight : 9 / 16
      const targetH = Math.max(54, Math.round(targetW / Math.max(0.4, Math.min(2.2, ratio))))
      const canvas = document.createElement('canvas')
      canvas.width = targetW
      canvas.height = targetH
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        clearTimeout(timer)
        finish()
        return
      }

      const safeDur = Math.max(0.2, duration || video.duration || 1)
      const actualCount = Math.min(count, Math.max(2, Math.ceil(safeDur / 1.5)))

      for (let i = 0; i < actualCount; i++) {
        const t = Math.min(safeDur - 0.05, (i / Math.max(1, actualCount - 1)) * safeDur * 0.92 + 0.02)
        await new Promise<void>((res) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked)
            try {
              ctx.drawImage(video, 0, 0, targetW, targetH)
              thumbs.push(canvas.toDataURL('image/jpeg', 0.55))
            } catch {
              // ignore draw error
            }
            res()
          }
          const seekTimeout = window.setTimeout(() => {
            video.removeEventListener('seeked', onSeeked)
            res()
          }, 900)
          video.addEventListener('seeked', () => {
            clearTimeout(seekTimeout)
            onSeeked()
          })
          try {
            video.currentTime = Math.max(0, t)
          } catch {
            clearTimeout(seekTimeout)
            res()
          }
        })
      }

      clearTimeout(timer)
      finish()
    })
  })
}

/**
 * Generates a small thumbnail from an image URL.
 */
async function generateImageThumbnail(src: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = 96
      canvas.height = 96
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(src)
        return
      }
      const scale = Math.max(canvas.width / img.width, canvas.height / img.height)
      const w = img.width * scale
      const h = img.height * scale
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
      resolve(canvas.toDataURL('image/jpeg', 0.6))
    }
    img.onerror = () => resolve('')
    img.src = src
  })
}

/**
 * Reads an image or video File from iPhone Photos / Files into a VideoClip.
 */
export async function importMediaFile(
  file: File,
  defaultLayoutMode?: StreamLayoutMode
): Promise<VideoClip> {
  const isImage = file.type.startsWith('image/')
  const src = URL.createObjectURL(file)
  const cleanName = file.name.replace(/\.[^/.]+$/, '') || (isImage ? 'Photo' : 'Clip')

  if (isImage) {
    const { isLandscape } = await new Promise<{ isLandscape: boolean }>((resolve) => {
      const img = new Image()
      img.onload = () => resolve({ isLandscape: img.naturalWidth > img.naturalHeight * 1.15 })
      img.onerror = () => resolve({ isLandscape: false })
      img.src = src
    })
    const thumb = await generateImageThumbnail(src)
    const mode: StreamLayoutMode = defaultLayoutMode || (isLandscape ? 'split-stack' : 'single')
    return {
      id: uid('clip'),
      mediaType: 'image',
      name: cleanName,
      src,
      sourceDuration: 30, // virtual max trim duration
      trimStart: 0,
      trimEnd: 3.5,
      speed: 1,
      volume: 1,
      muted: true,
      fitMode: 'cover',
      rotation: 0,
      flipH: false,
      filterId: 'original',
      adjustments: { ...DEFAULT_ADJUSTMENTS },
      transitionIn: { type: 'none', duration: 0.45 },
      thumbnails: thumb ? [thumb] : [],
      kenBurns: true,
      fadeIn: 0,
      fadeOut: 0,
      isLandscape,
      streamLayout: {
        ...DEFAULT_STREAM_LAYOUT,
        mode,
      },
    }
  }

  // Video file
  const meta = await new Promise<{ duration: number; isLandscape: boolean }>((resolve) => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    video.playsInline = true
    const timeout = window.setTimeout(() => resolve({ duration: 5, isLandscape: false }), 5000)
    video.onloadedmetadata = () => {
      clearTimeout(timeout)
      const d = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5
      const isLand = video.videoWidth > 0 && video.videoHeight > 0 && video.videoWidth > video.videoHeight * 1.15
      video.src = ''
      resolve({ duration: d, isLandscape: isLand })
    }
    video.onerror = () => {
      clearTimeout(timeout)
      resolve({ duration: 5, isLandscape: false })
    }
    video.src = src
  })

  const thumbs = await generateVideoThumbnails(src, meta.duration, 7)
  const mode: StreamLayoutMode = defaultLayoutMode || (meta.isLandscape ? 'split-stack' : 'single')

  return {
    id: uid('clip'),
    mediaType: 'video',
    name: cleanName,
    src,
    sourceDuration: meta.duration,
    trimStart: 0,
    trimEnd: meta.duration,
    speed: 1,
    volume: 1,
    muted: false,
    fitMode: 'cover',
    rotation: 0,
    flipH: false,
    filterId: 'original',
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    transitionIn: { type: 'none', duration: 0.45 },
    thumbnails: thumbs,
    fadeIn: 0,
    fadeOut: 0,
    isLandscape: meta.isLandscape,
    streamLayout: {
      ...DEFAULT_STREAM_LAYOUT,
      mode,
    },
  }
}

/**
 * Extracts normalized waveform peak bars from an audio Blob/URL.
 */
export async function extractAudioPeaks(src: string, barCount = 48): Promise<{ duration: number; peaks: number[] }> {
  try {
    const res = await fetch(src)
    const buf = await res.arrayBuffer()
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AudioCtx()
    const audioBuf = await ctx.decodeAudioData(buf.slice(0))
    const raw = audioBuf.getChannelData(0)
    const blockSize = Math.max(1, Math.floor(raw.length / barCount))
    const peaks: number[] = []
    let maxPeak = 0.01
    for (let i = 0; i < barCount; i++) {
      let sum = 0
      const start = i * blockSize
      const end = Math.min(raw.length, start + blockSize)
      for (let j = start; j < end; j += 4) {
        const v = Math.abs(raw[j])
        if (v > sum) sum = v
      }
      peaks.push(sum)
      if (sum > maxPeak) maxPeak = sum
    }
    await ctx.close().catch(() => {})
    return {
      duration: Math.max(0.2, audioBuf.duration),
      peaks: peaks.map((p) => Math.max(0.08, p / maxPeak)),
    }
  } catch {
    return {
      duration: 5,
      peaks: Array.from({ length: barCount }, (_, i) => 0.25 + 0.55 * Math.abs(Math.sin(i * 0.45))),
    }
  }
}

export async function importAudioFile(file: File, startTime = 0, category: AudioClip['category'] = 'music'): Promise<AudioClip> {
  const src = URL.createObjectURL(file)
  const { duration, peaks } = await extractAudioPeaks(src, 56)
  return {
    id: uid('aud'),
    name: file.name.replace(/\.[^/.]+$/, '') || 'Audio',
    src,
    category,
    sourceDuration: duration,
    trimStart: 0,
    trimEnd: duration,
    startTime,
    volume: 0.9,
    muted: false,
    fadeIn: 0.2,
    fadeOut: 0.4,
    peaks,
  }
}

/**
 * Encodes mono Float32Array samples into a playable WAV Blob URL.
 */
function encodeWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }

  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, samples.length * 2, true)

  let offset = 44
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }

  return new Blob([buffer], { type: 'audio/wav' })
}

/**
 * Synthesizes clean, royalty-free built-in beats and SFX locally with zero external network calls.
 */
export function generateSynthAudioClip(
  name: string,
  duration: number,
  bpm: number,
  style: 'lofi' | 'house' | 'trap' | 'ambient' | 'whoosh' | 'pop',
  startTime = 0
): AudioClip {
  const sampleRate = 22050
  const length = Math.max(1000, Math.floor(sampleRate * duration))
  const samples = new Float32Array(length)
  const beatDur = 60 / bpm

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate
    let val = 0

    if (style === 'whoosh') {
      const env = Math.sin(Math.min(1, t / duration) * Math.PI)
      const noise = Math.sin(i * 12.9898) * 43758.5453
      const white = (noise - Math.floor(noise)) * 2 - 1
      const sweep = Math.sin(2 * Math.PI * (90 + 620 * Math.pow(t / duration, 1.8)) * t)
      val = (white * 0.45 + sweep * 0.35) * env * 0.85
    } else if (style === 'pop') {
      const env = Math.exp(-t * 18)
      val = Math.sin(2 * Math.PI * (520 - 360 * Math.min(1, t / 0.14)) * t) * env * 0.9
    } else {
      const beatIndex = Math.floor(t / beatDur)
      const bt = t - beatIndex * beatDur
      const barStep = beatIndex % 4

      // Kick drum
      if (style === 'house' || (style === 'lofi' && (barStep === 0 || barStep === 2)) || (style === 'trap' && (barStep === 0 || barStep === 2))) {
        const kickEnv = Math.exp(-bt * (style === 'trap' ? 9 : 14))
        val += Math.sin(2 * Math.PI * (52 + 95 * Math.exp(-bt * 26)) * bt) * kickEnv * 0.48
      }

      // Snare / clap on 1 & 3
      if ((style === 'lofi' || style === 'trap') && (barStep === 1 || barStep === 3)) {
        const snareEnv = Math.exp(-bt * 18)
        const n = Math.sin(i * 78.233) * 14231.2
        const white = (n - Math.floor(n)) * 2 - 1
        val += white * snareEnv * 0.16
      }

      // Hi-hat ticks
      if (style !== 'ambient') {
        const hatStep = style === 'trap' ? beatDur / 2 : beatDur / 2
        const ht = t % hatStep
        const hatEnv = Math.exp(-ht * 42)
        const n = Math.sin(i * 45.123) * 9123.5
        const white = (n - Math.floor(n)) * 2 - 1
        val += white * hatEnv * 0.08
      }

      // Warm chord pad progression
      const chordIdx = Math.floor(t / (beatDur * 4)) % 4
      const chords =
        style === 'ambient'
          ? [[220, 261.6, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 246.9, 329.6]]
          : style === 'lofi'
          ? [[261.6, 329.6, 392.0, 493.9], [220, 261.6, 329.6, 392.0], [174.6, 220, 261.6, 329.6], [196, 246.9, 293.7, 349.2]]
          : [[196, 246.9, 293.7], [220, 261.6, 329.6], [164.8, 196, 246.9], [146.8, 220, 261.6]]
      const chord = chords[chordIdx]
      let pad = 0
      for (const f of chord) {
        pad += Math.sin(2 * Math.PI * f * t) * 0.06
        if (style === 'house' || style === 'trap') {
          pad += Math.sin(2 * Math.PI * (f / 2) * t) * 0.04
        }
      }
      const sidechain = style === 'house' ? 0.45 + 0.55 * Math.min(1, bt / (beatDur * 0.55)) : 1
      val += pad * sidechain
    }

    // Master fade edges
    const fadeIn = Math.min(1, t / 0.15)
    const fadeOut = Math.min(1, (duration - t) / 0.35)
    samples[i] = Math.max(-0.98, Math.min(0.98, val * fadeIn * fadeOut))
  }

  const blob = encodeWavBlob(samples, sampleRate)
  const src = URL.createObjectURL(blob)

  const barCount = Math.max(14, Math.min(56, Math.round(duration * 5)))
  const peaks: number[] = []
  const step = Math.max(1, Math.floor(samples.length / barCount))
  for (let b = 0; b < barCount; b++) {
    let peak = 0
    for (let j = b * step; j < Math.min(samples.length, (b + 1) * step); j += 8) {
      const v = Math.abs(samples[j])
      if (v > peak) peak = v
    }
    peaks.push(Math.max(0.12, Math.min(1, peak * 1.25)))
  }

  return {
    id: uid('aud'),
    name,
    src,
    category: style === 'whoosh' || style === 'pop' ? 'sfx' : 'music',
    sourceDuration: duration,
    trimStart: 0,
    trimEnd: duration,
    startTime,
    volume: style === 'whoosh' || style === 'pop' ? 0.75 : 0.65,
    muted: false,
    fadeIn: style === 'whoosh' || style === 'pop' ? 0.02 : 0.25,
    fadeOut: style === 'whoosh' || style === 'pop' ? 0.08 : 0.6,
    peaks,
  }
}

/**
 * Generates high-resolution 16:9 horizontal livestream frames (top-left streamer webcam
 * + widescreen gameplay scene & HUD) so the demo project showcases 9:16 Stacked
 * Cam+Game, Blur BG, PiP, and Full Fill layouts 100% offline with zero CORS issues.
 */
function renderDemoSceneDataUrl(sceneIndex: number): { full: string; thumb: string } {
  const w = 1280
  const h = 720
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!

  const scenes = [
    {
      sky1: '#07141f',
      sky2: '#0f364b',
      accent: '#00d4e6',
      warm: '#fb923c',
      hudLabel: 'MATCH POINT · 12-11',
      killFeed: 'YOU  »  ACE  (HS)',
      camBg1: '#111827',
      camBg2: '#0b2f38',
      camRim: '#00d4e6',
      expression: 'focused' as const,
      sub: 'ROUND 24',
    },
    {
      sky1: '#160d18',
      sky2: '#3f1e2e',
      accent: '#fb7185',
      warm: '#fde047',
      hudLabel: '1V3 CLUTCH · 00:04',
      killFeed: 'TRIPLE ELIMINATION',
      camBg1: '#17111a',
      camBg2: '#3b1525',
      camRim: '#fb7185',
      expression: 'hyped' as const,
      sub: 'OVERTIME',
    },
    {
      sky1: '#071915',
      sky2: '#0f473e',
      accent: '#2dd4bf',
      warm: '#38bdf8',
      hudLabel: 'VICTORY · 13-11',
      killFeed: 'CLIP SAVED · GGWP',
      camBg1: '#0c1816',
      camBg2: '#0d3b33',
      camRim: '#2dd4bf',
      expression: 'win' as const,
      sub: 'FINAL',
    },
  ]
  const s = scenes[sceneIndex % scenes.length]

  // --- WIDESCREEN GAMEPLAY BACKGROUND ---
  const bg = ctx.createLinearGradient(0, 0, w, h)
  bg.addColorStop(0, s.sky1)
  bg.addColorStop(1, s.sky2)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  // Perspective arena floor grid
  ctx.save()
  ctx.strokeStyle = `${s.accent}2e`
  ctx.lineWidth = 2
  const horizonY = h * 0.48
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath()
    ctx.moveTo(w / 2 + i * 36, horizonY)
    ctx.lineTo(w / 2 + i * 195, h)
    ctx.stroke()
  }
  for (let r = 0; r < 7; r++) {
    const t = Math.pow(r / 6, 1.8)
    const y = horizonY + t * (h - horizonY)
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(w, y)
    ctx.stroke()
  }
  ctx.restore()

  // Dramatic arena light glow
  const glow = ctx.createRadialGradient(w * (0.56 + (sceneIndex - 1) * 0.08), horizonY, 20, w * 0.56, horizonY, 420)
  glow.addColorStop(0, `${s.warm}88`)
  glow.addColorStop(0.42, `${s.accent}44`)
  glow.addColorStop(1, 'transparent')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, w, h)

  // Architectural arena pillars / cover boxes
  ctx.fillStyle = 'rgba(5, 10, 16, 0.72)'
  ctx.fillRect(w * 0.36, horizonY - 120, 68, 220)
  ctx.fillRect(w * 0.72, horizonY - 165, 92, 265)
  ctx.fillRect(w * 0.22, horizonY + 10, 120, 160)

  // Highlight edges on cover
  ctx.strokeStyle = `${s.accent}66`
  ctx.lineWidth = 3
  ctx.strokeRect(w * 0.36, horizonY - 120, 68, 220)
  ctx.strokeRect(w * 0.72, horizonY - 165, 92, 265)

  // Glowing target silhouette in gameplay area
  const tx = w * (0.52 + sceneIndex * 0.04)
  const ty = horizonY - 14
  ctx.fillStyle = `${s.warm}cc`
  ctx.beginPath()
  ctx.arc(tx, ty - 28, 16, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillRect(tx - 14, ty - 10, 28, 52)

  // Crisp center reticle / crosshair
  ctx.save()
  ctx.translate(w * 0.52, h * 0.5)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(-22, 0); ctx.lineTo(-8, 0)
  ctx.moveTo(8, 0); ctx.lineTo(22, 0)
  ctx.moveTo(0, -22); ctx.lineTo(0, -8)
  ctx.moveTo(0, 8); ctx.lineTo(0, 22)
  ctx.stroke()
  ctx.fillStyle = s.accent
  ctx.beginPath()
  ctx.arc(0, 0, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Action tracer beam on hype frame
  if (sceneIndex === 1) {
    ctx.strokeStyle = '#fde047'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(w * 0.76, h * 0.88)
    ctx.lineTo(tx, ty - 16)
    ctx.stroke()
  }

  // Stylized gameplay HUD: scoreboard bar positioned cleanly below stacked divider
  ctx.fillStyle = 'rgba(7, 10, 14, 0.78)'
  ctx.beginPath()
  ctx.roundRect(w / 2 - 145, 92, 290, 44, 12)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = '#ffffff'
  ctx.font = '700 19px "Space Grotesk", Inter, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(s.hudLabel, w / 2, 121)

  // Killfeed badge (top right)
  ctx.fillStyle = 'rgba(7, 10, 14, 0.76)'
  ctx.beginPath()
  ctx.roundRect(w - 300, 92, 272, 42, 10)
  ctx.fill()
  ctx.strokeStyle = s.accent
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = s.accent
  ctx.font = '700 16px "JetBrains Mono", monospace'
  ctx.textAlign = 'center'
  ctx.fillText(s.killFeed, w - 164, 119)

  // Bottom HUD health & ammo strip (clean non-overlapping spacing)
  ctx.fillStyle = 'rgba(7, 10, 14, 0.8)'
  ctx.beginPath()
  ctx.roundRect(w / 2 - 210, h - 78, 420, 52, 14)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.14)'
  ctx.fillRect(w / 2 - 186, h - 56, 152, 10)
  ctx.fillStyle = '#4ade80'
  ctx.fillRect(w / 2 - 186, h - 56, sceneIndex === 1 ? 62 : 152, 10)
  ctx.fillStyle = '#ffffff'
  ctx.font = '700 18px "JetBrains Mono", monospace'
  ctx.textAlign = 'right'
  ctx.fillText(sceneIndex === 1 ? '14 HP · 07/24' : '100 HP · 30/90', w / 2 + 186, h - 45)

  // --- TOP-LEFT STREAMER WEBCAM BOX (cropped to Top Half in 9:16 Stacked!) ---
  const camX = 24
  const camY = 24
  const camW = 360
  const camH = 290

  ctx.save()
  ctx.beginPath()
  ctx.roundRect(camX, camY, camW, camH, 16)
  ctx.clip()

  // Room + RGB LED wall glow behind streamer
  const camGrad = ctx.createLinearGradient(camX, camY, camX + camW, camY + camH)
  camGrad.addColorStop(0, s.camBg1)
  camGrad.addColorStop(1, s.camBg2)
  ctx.fillStyle = camGrad
  ctx.fillRect(camX, camY, camW, camH)

  const led = ctx.createRadialGradient(camX + camW * 0.78, camY + camH * 0.25, 10, camX + camW * 0.78, camY + camH * 0.25, 220)
  led.addColorStop(0, `${s.camRim}99`)
  led.addColorStop(1, 'transparent')
  ctx.fillStyle = led
  ctx.fillRect(camX, camY, camW, camH)

  // Acoustic panels subtle grid
  ctx.fillStyle = 'rgba(0,0,0,0.22)'
  ctx.fillRect(camX + 26, camY + 34, 48, 48)
  ctx.fillRect(camX + 82, camY + 34, 48, 48)
  ctx.fillRect(camX + 26, camY + 90, 48, 48)

  // Streamer chair backrest
  ctx.fillStyle = '#0a0c10'
  ctx.beginPath()
  ctx.roundRect(camX + 94, camY + 116, 172, 185, 38)
  ctx.fill()
  ctx.strokeStyle = `${s.camRim}55`
  ctx.lineWidth = 3
  ctx.stroke()

  // Shoulders & hoodie
  ctx.fillStyle = '#1e2433'
  ctx.beginPath()
  ctx.ellipse(camX + 180, camY + 292, 102, 74, 0, Math.PI, Math.PI * 2)
  ctx.fill()

  // Head + skin tone
  const headY = s.expression === 'hyped' ? camY + 144 : camY + 150
  ctx.fillStyle = '#e8be9e'
  ctx.beginPath()
  ctx.arc(camX + 180, headY, 44, 0, Math.PI * 2)
  ctx.fill()

  // Hair / cap
  ctx.fillStyle = '#12151c'
  ctx.beginPath()
  ctx.arc(camX + 180, headY - 12, 46, Math.PI, Math.PI * 2)
  ctx.fill()

  // Gaming headset
  ctx.strokeStyle = s.camRim
  ctx.lineWidth = 7
  ctx.beginPath()
  ctx.arc(camX + 180, headY - 4, 49, Math.PI * 1.04, Math.PI * 1.96)
  ctx.stroke()
  ctx.fillStyle = '#111827'
  ctx.beginPath()
  ctx.roundRect(camX + 124, headY - 16, 18, 38, 8)
  ctx.roundRect(camX + 218, headY - 16, 18, 38, 8)
  ctx.fill()

  // Expressive eyes & mouth per clip moment
  ctx.fillStyle = '#111827'
  ctx.beginPath()
  ctx.arc(camX + 164, headY + 2, 4.5, 0, Math.PI * 2)
  ctx.arc(camX + 196, headY + 2, 4.5, 0, Math.PI * 2)
  ctx.fill()
  if (s.expression === 'hyped') {
    ctx.fillStyle = '#7f1d1d'
    ctx.beginPath()
    ctx.ellipse(camX + 180, headY + 22, 14, 10, 0, 0, Math.PI * 2)
    ctx.fill()
  } else if (s.expression === 'win') {
    ctx.strokeStyle = '#111827'
    ctx.lineWidth = 3.5
    ctx.beginPath()
    ctx.arc(camX + 180, headY + 14, 14, 0.15 * Math.PI, 0.85 * Math.PI)
    ctx.stroke()
  } else {
    ctx.strokeStyle = '#111827'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(camX + 169, headY + 20)
    ctx.lineTo(camX + 191, headY + 20)
    ctx.stroke()
  }

  // Boom mic arm
  ctx.strokeStyle = '#090b0f'
  ctx.lineWidth = 9
  ctx.beginPath()
  ctx.moveTo(camX + 24, camY + 266)
  ctx.lineTo(camX + 132, camY + 212)
  ctx.stroke()
  ctx.fillStyle = '#1f2937'
  ctx.beginPath()
  ctx.roundRect(camX + 126, camY + 198, 22, 34, 10)
  ctx.fill()

  // Live pill inside webcam
  ctx.fillStyle = '#ef4444'
  ctx.beginPath()
  ctx.roundRect(camX + 14, camY + 14, 74, 24, 999)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = '800 12px Inter, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('● LIVE', camX + 51, camY + 30)

  ctx.restore()

  // Webcam outer border
  ctx.strokeStyle = s.camRim
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.roundRect(camX, camY, camW, camH, 16)
  ctx.stroke()

  const full = canvas.toDataURL('image/jpeg', 0.88)

  const tc = document.createElement('canvas')
  tc.width = 128
  tc.height = 72
  tc.getContext('2d')!.drawImage(canvas, 0, 0, 128, 72)
  const thumb = tc.toDataURL('image/jpeg', 0.62)

  return { full, thumb }
}

export function createDemoProject(): Project {
  const s1 = renderDemoSceneDataUrl(0)
  const s2 = renderDemoSceneDataUrl(1)
  const s3 = renderDemoSceneDataUrl(2)

  const streamerLayout = {
    ...DEFAULT_STREAM_LAYOUT,
    mode: 'split-stack' as const,
    splitRatio: 0.38,
    dividerColor: '#00d4e6',
    camCrop: { x: 0.16, y: 0.24, zoom: 2.35 },
    gameCrop: { x: 0.56, y: 0.54, zoom: 1.05 },
  }

  const clips: VideoClip[] = [
    {
      id: uid('clip'),
      mediaType: 'image',
      name: 'Setup · 12-11',
      src: s1.full,
      sourceDuration: 30,
      trimStart: 0,
      trimEnd: 2.8,
      speed: 1,
      volume: 1,
      muted: true,
      fitMode: 'cover',
      rotation: 0,
      flipH: false,
      filterId: 'vivid',
      adjustments: { ...DEFAULT_ADJUSTMENTS },
      transitionIn: { type: 'none', duration: 0.4 },
      thumbnails: [s1.thumb, s1.thumb, s1.thumb],
      kenBurns: true,
      isLandscape: true,
      streamLayout: { ...streamerLayout },
    },
    {
      id: uid('clip'),
      mediaType: 'image',
      name: '1v3 Clutch',
      src: s2.full,
      sourceDuration: 30,
      trimStart: 0,
      trimEnd: 3.1,
      speed: 1,
      volume: 1,
      muted: true,
      fitMode: 'cover',
      rotation: 0,
      flipH: false,
      filterId: 'teal-orange',
      adjustments: { ...DEFAULT_ADJUSTMENTS },
      transitionIn: { type: 'zoom-in', duration: 0.35 },
      thumbnails: [s2.thumb, s2.thumb, s2.thumb],
      kenBurns: true,
      isLandscape: true,
      streamLayout: { ...streamerLayout, dividerColor: '#fb7185' },
    },
    {
      id: uid('clip'),
      mediaType: 'image',
      name: 'Victory Reaction',
      src: s3.full,
      sourceDuration: 30,
      trimStart: 0,
      trimEnd: 2.9,
      speed: 1,
      volume: 1,
      muted: true,
      fitMode: 'cover',
      rotation: 0,
      flipH: false,
      filterId: 'cinematic',
      adjustments: { ...DEFAULT_ADJUSTMENTS },
      transitionIn: { type: 'flash', duration: 0.3 },
      thumbnails: [s3.thumb, s3.thumb, s3.thumb],
      kenBurns: true,
      isLandscape: true,
      streamLayout: { ...streamerLayout, dividerColor: '#2dd4bf' },
    },
  ]

  const audioClip = generateSynthAudioClip('Hype Stream Beat', 8.8, 128, 'trap', 0)

  const cyanBox = TEXT_STYLE_PRESETS.find((p) => p.id === 'cyan-pill')!.style
  const posterStyle = TEXT_STYLE_PRESETS.find((p) => p.id === 'poster')!.style

  const now = Date.now()
  return {
    id: uid('proj'),
    name: '1v3 Clutch Clip',
    aspectRatio: '9:16',
    backgroundColor: '#000000',
    clips,
    audioClips: [audioClip],
    overlays: [
      {
        id: uid('ovr'),
        kind: 'text',
        startTime: 0,
        duration: 8.8,
        x: 0.5,
        y: 0.38,
        scale: 0.88,
        rotation: 0,
        opacity: 1,
        text: 'WAIT FOR THE CLUTCH',
        textStyle: { ...cyanBox, fontSize: 44 },
        animation: 'pop',
      },
      {
        id: uid('ovr'),
        kind: 'text',
        startTime: 2.9,
        duration: 2.8,
        x: 0.5,
        y: 0.78,
        scale: 0.94,
        rotation: 0,
        opacity: 1,
        text: 'NO WAY HE HIT THAT',
        textStyle: { ...posterStyle, fontSize: 70 },
        animation: 'pop',
      },
      {
        id: uid('ovr'),
        kind: 'sticker',
        startTime: 6.0,
        duration: 2.6,
        x: 0.5,
        y: 0.76,
        scale: 1.05,
        rotation: -3,
        opacity: 1,
        stickerContent: 'HOT 🔥',
        stickerStyle: 'badge',
        stickerBg: '#f97316',
        stickerFg: '#ffffff',
        animation: 'pop',
      },
    ],
    createdAt: now,
    updatedAt: now,
    isDemo: true,
  }
}

export function createEmptyProject(name = 'Untitled Project'): Project {
  const now = Date.now()
  return {
    id: uid('proj'),
    name,
    aspectRatio: '9:16',
    backgroundColor: '#000000',
    clips: [],
    audioClips: [],
    overlays: [],
    createdAt: now,
    updatedAt: now,
  }
}
