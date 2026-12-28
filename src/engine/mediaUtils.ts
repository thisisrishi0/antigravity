import {
  DEFAULT_ADJUSTMENTS,
  TEXT_STYLE_PRESETS,
} from '../data/presets'
import type {
  AudioClip,
  ComputedClipSpan,
  Project,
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
export async function importMediaFile(file: File): Promise<VideoClip> {
  const isImage = file.type.startsWith('image/')
  const src = URL.createObjectURL(file)
  const cleanName = file.name.replace(/\.[^/.]+$/, '') || (isImage ? 'Photo' : 'Clip')

  if (isImage) {
    const thumb = await generateImageThumbnail(src)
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
    }
  }

  // Video file
  const duration = await new Promise<number>((resolve) => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    video.playsInline = true
    const timeout = window.setTimeout(() => resolve(5), 5000)
    video.onloadedmetadata = () => {
      clearTimeout(timeout)
      const d = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5
      video.src = ''
      resolve(d)
    }
    video.onerror = () => {
      clearTimeout(timeout)
      resolve(5)
    }
    video.src = src
  })

  const thumbs = await generateVideoThumbnails(src, duration, 7)

  return {
    id: uid('clip'),
    mediaType: 'video',
    name: cleanName,
    src,
    sourceDuration: duration,
    trimStart: 0,
    trimEnd: duration,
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
 * Generates high-resolution cinematic gradient artwork scenes as real data URLs
 * so the demo project works 100% offline with zero CORS issues on export.
 */
function renderDemoSceneDataUrl(sceneIndex: number): { full: string; thumb: string } {
  const w = 720
  const h = 1280
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!

  const palettes = [
    { bg1: '#07141f', bg2: '#0c3b4f', glow1: '#00d4e6', glow2: '#f59e0b', accent: '#ffffff', tag: '01 · GOLDEN HOUR', title: 'CHASING LIGHT', sub: '24 FPS · 4K' },
    { bg1: '#1a1114', bg2: '#4e211b', glow1: '#fb7185', glow2: '#fb923c', accent: '#fde047', tag: '02 · CITY RUSH', title: 'NIGHT MOTION', sub: 'CUT & FLOW' },
    { bg1: '#081b19', bg2: '#0f4c45', glow1: '#2dd4bf', glow2: '#38bdf8', accent: '#f8fafc', tag: '03 · COASTLINE', title: 'OPEN HORIZON', sub: 'STEREO MIX' },
  ]
  const p = palettes[sceneIndex % palettes.length]

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, p.bg1)
  grad.addColorStop(1, p.bg2)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  // Soft atmospheric light orbs
  const orb1 = ctx.createRadialGradient(w * (0.28 + sceneIndex * 0.2), h * 0.3, 20, w * 0.35, h * 0.32, w * 0.85)
  orb1.addColorStop(0, `${p.glow1}99`)
  orb1.addColorStop(0.5, `${p.glow1}28`)
  orb1.addColorStop(1, 'transparent')
  ctx.fillStyle = orb1
  ctx.fillRect(0, 0, w, h)

  const orb2 = ctx.createRadialGradient(w * (0.76 - sceneIndex * 0.15), h * 0.68, 10, w * 0.72, h * 0.66, w * 0.78)
  orb2.addColorStop(0, `${p.glow2}88`)
  orb2.addColorStop(0.55, `${p.glow2}22`)
  orb2.addColorStop(1, 'transparent')
  ctx.fillStyle = orb2
  ctx.fillRect(0, 0, w, h)

  // Abstract cinematic silhouette shapes per scene
  ctx.save()
  if (sceneIndex === 0) {
    // Horizon sun + mountain ridge
    ctx.beginPath()
    ctx.arc(w * 0.5, h * 0.56, 150, 0, Math.PI * 2)
    const sunGrad = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.72)
    sunGrad.addColorStop(0, '#fff7ed')
    sunGrad.addColorStop(0.5, '#fb923c')
    sunGrad.addColorStop(1, 'rgba(251,146,60,0.05)')
    ctx.fillStyle = sunGrad
    ctx.fill()

    ctx.fillStyle = 'rgba(4, 14, 22, 0.78)'
    ctx.beginPath()
    ctx.moveTo(0, h)
    ctx.lineTo(0, h * 0.62)
    ctx.quadraticCurveTo(w * 0.25, h * 0.52, w * 0.5, h * 0.63)
    ctx.quadraticCurveTo(w * 0.78, h * 0.72, w, h * 0.57)
    ctx.lineTo(w, h)
    ctx.closePath()
    ctx.fill()
  } else if (sceneIndex === 1) {
    // Perspective city lights + streaks
    for (let i = 0; i < 14; i++) {
      const bx = (i / 14) * w
      const bw = 38 + ((i * 19) % 36)
      const bh = 220 + ((i * 97) % 340)
      ctx.fillStyle = `rgba(12, 8, 12, ${0.48 + (i % 3) * 0.14})`
      ctx.fillRect(bx, h - bh, bw, bh)
      // warm windows
      ctx.fillStyle = 'rgba(253, 224, 71, 0.32)'
      for (let wy = h - bh + 22; wy < h - 60; wy += 28) {
        if ((i + wy) % 3 !== 0) {
          ctx.fillRect(bx + 8, wy, bw - 16, 4)
        }
      }
    }
    // diagonal speed beam
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.45)'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(-40, h * 0.72)
    ctx.lineTo(w + 40, h * 0.42)
    ctx.stroke()
  } else {
    // Minimal ocean waves
    for (let l = 0; l < 5; l++) {
      ctx.fillStyle = `rgba(3, 24, 26, ${0.28 + l * 0.14})`
      ctx.beginPath()
      const baseY = h * (0.56 + l * 0.08)
      ctx.moveTo(0, h)
      for (let x = 0; x <= w; x += 40) {
        const y = baseY + Math.sin(x * 0.012 + l * 1.3) * 28
        ctx.lineTo(x, y)
      }
      ctx.lineTo(w, h)
      ctx.closePath()
      ctx.fill()
    }
  }
  ctx.restore()

  // Subtle geometric editorial framing marks
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'
  ctx.lineWidth = 2
  const pad = 42
  const corner = 30
  ctx.beginPath()
  // top-left
  ctx.moveTo(pad, pad + corner); ctx.lineTo(pad, pad); ctx.lineTo(pad + corner, pad)
  // top-right
  ctx.moveTo(w - pad - corner, pad); ctx.lineTo(w - pad, pad); ctx.lineTo(w - pad, pad + corner)
  // bottom-left
  ctx.moveTo(pad, h - pad - corner); ctx.lineTo(pad, h - pad); ctx.lineTo(pad + corner, h - pad)
  // bottom-right
  ctx.moveTo(w - pad - corner, h - pad); ctx.lineTo(w - pad, h - pad); ctx.lineTo(w - pad, h - pad - corner)
  ctx.stroke()

  // Small crisp scene badge
  ctx.fillStyle = 'rgba(255,255,255,0.78)'
  ctx.font = '600 22px Inter, system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(p.tag, pad + 18, pad + 42)
  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(255,255,255,0.58)'
  ctx.fillText(p.sub, w - pad - 18, pad + 42)

  // Center subtle title watermark inside the plate
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  ctx.font = '700 84px "Space Grotesk", system-ui, sans-serif'
  ctx.fillText(p.title.split(' ')[0], w / 2, h * 0.44)

  // Delicate film grain dots
  ctx.fillStyle = 'rgba(255,255,255,0.035)'
  for (let i = 0; i < 650; i++) {
    const gx = (Math.sin(i * 19.3 + sceneIndex) * 0.5 + 0.5) * w
    const gy = (Math.cos(i * 47.7 + sceneIndex * 3) * 0.5 + 0.5) * h
    ctx.fillRect(gx, gy, 2, 2)
  }

  const full = canvas.toDataURL('image/jpeg', 0.88)

  const tc = document.createElement('canvas')
  tc.width = 72
  tc.height = 128
  tc.getContext('2d')!.drawImage(canvas, 0, 0, 72, 128)
  const thumb = tc.toDataURL('image/jpeg', 0.6)

  return { full, thumb }
}

export function createDemoProject(): Project {
  const s1 = renderDemoSceneDataUrl(0)
  const s2 = renderDemoSceneDataUrl(1)
  const s3 = renderDemoSceneDataUrl(2)

  const clips: VideoClip[] = [
    {
      id: uid('clip'),
      mediaType: 'image',
      name: 'Golden Hour',
      src: s1.full,
      sourceDuration: 30,
      trimStart: 0,
      trimEnd: 3.2,
      speed: 1,
      volume: 1,
      muted: true,
      fitMode: 'cover',
      rotation: 0,
      flipH: false,
      filterId: 'cinematic',
      adjustments: { ...DEFAULT_ADJUSTMENTS },
      transitionIn: { type: 'none', duration: 0.45 },
      thumbnails: [s1.thumb, s1.thumb, s1.thumb],
      kenBurns: true,
    },
    {
      id: uid('clip'),
      mediaType: 'image',
      name: 'City Motion',
      src: s2.full,
      sourceDuration: 30,
      trimStart: 0,
      trimEnd: 3.0,
      speed: 1,
      volume: 1,
      muted: true,
      fitMode: 'cover',
      rotation: 0,
      flipH: false,
      filterId: 'teal-orange',
      adjustments: { ...DEFAULT_ADJUSTMENTS },
      transitionIn: { type: 'zoom-in', duration: 0.55 },
      thumbnails: [s2.thumb, s2.thumb, s2.thumb],
      kenBurns: true,
    },
    {
      id: uid('clip'),
      mediaType: 'image',
      name: 'Open Horizon',
      src: s3.full,
      sourceDuration: 30,
      trimStart: 0,
      trimEnd: 3.3,
      speed: 1,
      volume: 1,
      muted: true,
      fitMode: 'cover',
      rotation: 0,
      flipH: false,
      filterId: 'vivid',
      adjustments: { ...DEFAULT_ADJUSTMENTS },
      transitionIn: { type: 'dissolve', duration: 0.6 },
      thumbnails: [s3.thumb, s3.thumb, s3.thumb],
      kenBurns: true,
    },
  ]

  const audioClip = generateSynthAudioClip('Sunset Lo-Fi Beat', 9.5, 92, 'lofi', 0)

  const posterStyle = TEXT_STYLE_PRESETS.find((p) => p.id === 'cyan-pill')!.style
  const classicStyle = TEXT_STYLE_PRESETS.find((p) => p.id === 'classic')!.style

  const now = Date.now()
  return {
    id: uid('proj'),
    name: 'Weekend Reel Demo',
    aspectRatio: '9:16',
    backgroundColor: '#000000',
    clips,
    audioClips: [audioClip],
    overlays: [
      {
        id: uid('ovr'),
        kind: 'text',
        startTime: 0,
        duration: 2.95,
        x: 0.5,
        y: 0.3,
        scale: 1,
        rotation: 0,
        opacity: 1,
        text: 'TAP TO EDIT',
        textStyle: { ...posterStyle },
        animation: 'pop',
      },
      {
        id: uid('ovr'),
        kind: 'text',
        startTime: 3.4,
        duration: 2.6,
        x: 0.5,
        y: 0.72,
        scale: 0.96,
        rotation: 0,
        opacity: 1,
        text: 'Trim · Split · Filters · Export',
        textStyle: { ...classicStyle, fontSize: 44 },
        animation: 'slide-up',
      },
      {
        id: uid('ovr'),
        kind: 'sticker',
        startTime: 6.4,
        duration: 2.9,
        x: 0.5,
        y: 0.5,
        scale: 1.05,
        rotation: -4,
        opacity: 1,
        stickerContent: 'NEW',
        stickerStyle: 'badge',
        stickerBg: '#00d4e6',
        stickerFg: '#061216',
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
