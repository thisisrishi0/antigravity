import { ASPECT_RATIOS } from '../data/presets'
import type { ExportSettings, Project } from '../types/editor'
import { computeClipSpans, getAudioClipDuration, getVideoDuration } from './mediaUtils'
import { createMediaCache, getOrCreateImage, getOrCreateVideo, renderProjectFrame } from './renderer'

export interface ExportResult {
  blob: Blob
  url: string
  filename: string
  mimeType: string
  extension: string
  duration: number
  size: number
}

export interface ExportCallbacks {
  onProgress: (progress: number, status: string, etaSeconds: number | null) => void
  signal: AbortSignal
}

function pickSupportedMimeType(): { mimeType: string; extension: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ]
  if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' }
}

export function getPreferredExportFormat(): string {
  return pickSupportedMimeType().extension.toUpperCase()
}

function getExportDimensions(project: Project, resolution: ExportSettings['resolution']): { width: number; height: number } {
  const preset = ASPECT_RATIOS.find((a) => a.id === project.aspectRatio) || ASPECT_RATIOS[0]
  const scale = resolution === '1080p' ? 1 : 720 / 1080
  // Ensure even dimensions for H.264 / VP9 encoders
  const width = Math.round((preset.width * scale) / 2) * 2
  const height = Math.round((preset.height * scale) / 2) * 2
  return { width, height }
}

async function waitForVideoSeek(video: HTMLVideoElement, target: number): Promise<void> {
  if (Math.abs(video.currentTime - target) < 0.04) return
  return new Promise((resolve) => {
    const timeout = window.setTimeout(resolve, 250)
    const onSeeked = () => {
      clearTimeout(timeout)
      video.removeEventListener('seeked', onSeeked)
      resolve()
    }
    video.addEventListener('seeked', onSeeked)
    try {
      video.currentTime = target
    } catch {
      clearTimeout(timeout)
      video.removeEventListener('seeked', onSeeked)
      resolve()
    }
  })
}

async function preloadProjectMedia(project: Project, cache: ReturnType<typeof createMediaCache>): Promise<void> {
  const tasks: Promise<void>[] = []
  for (const clip of project.clips) {
    if (clip.mediaType === 'image') {
      const img = getOrCreateImage(cache, clip.src)
      if (!img.complete) {
        tasks.push(
          new Promise((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => resolve(), { once: true })
            window.setTimeout(resolve, 3500)
          })
        )
      }
    } else {
      const vid = getOrCreateVideo(cache, clip)
      if (vid.readyState < 2) {
        tasks.push(
          new Promise((resolve) => {
            vid.addEventListener('loadeddata', () => resolve(), { once: true })
            vid.addEventListener('error', () => resolve(), { once: true })
            window.setTimeout(resolve, 5000)
          })
        )
      }
    }
  }
  await Promise.all(tasks)
}

export async function exportProjectVideo(
  project: Project,
  settings: ExportSettings,
  { onProgress, signal }: ExportCallbacks
): Promise<ExportResult> {
  if (project.clips.length === 0) {
    throw new Error('Add at least one clip before exporting.')
  }

  const totalDuration = Math.max(0.5, getVideoDuration(project))
  const { width, height } = getExportDimensions(project, settings.resolution)
  const { mimeType } = pickSupportedMimeType()

  onProgress(0.02, 'Preparing media…', null)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D is not supported in this browser.')

  const cache = createMediaCache()
  await preloadProjectMedia(project, cache)

  if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError')

  // Prepare Web Audio mixer for audio clips + music + voiceover
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  let audioCtx: AudioContext | null = null
  let audioDest: MediaStreamAudioDestinationNode | null = null
  const activeAudioNodes: AudioBufferSourceNode[] = []

  try {
    audioCtx = new AudioCtx()
    if (audioCtx.state === 'suspended') await audioCtx.resume()
    audioDest = audioCtx.createMediaStreamDestination()

    // Schedule decoded audio clips accurately onto the export clock
    const audioBuffers = await Promise.all(
      project.audioClips
        .filter((a) => !a.muted && a.volume > 0)
        .map(async (clip) => {
          try {
            const resp = await fetch(clip.src)
            const arr = await resp.arrayBuffer()
            const buf = await audioCtx!.decodeAudioData(arr)
            return { clip, buf }
          } catch {
            return null
          }
        })
    )

    const startAt = audioCtx.currentTime + 0.08
    for (const entry of audioBuffers) {
      if (!entry) continue
      const { clip, buf } = entry
      const dur = Math.min(getAudioClipDuration(clip), Math.max(0.1, totalDuration - clip.startTime))
      if (dur <= 0 || clip.startTime >= totalDuration) continue
      const src = audioCtx.createBufferSource()
      src.buffer = buf
      const gain = audioCtx.createGain()
      const vol = Math.min(2, Math.max(0, clip.volume))
      const t0 = startAt + clip.startTime
      const t1 = t0 + dur
      const fadeIn = Math.min(dur * 0.45, Math.max(0, clip.fadeIn))
      const fadeOut = Math.min(dur * 0.45, Math.max(0, clip.fadeOut))

      if (fadeIn > 0.01) {
        gain.gain.setValueAtTime(0.001, t0)
        gain.gain.linearRampToValueAtTime(vol, t0 + fadeIn)
      } else {
        gain.gain.setValueAtTime(vol, t0)
      }
      if (fadeOut > 0.01) {
        gain.gain.setValueAtTime(vol, Math.max(t0 + fadeIn, t1 - fadeOut))
        gain.gain.linearRampToValueAtTime(0.001, t1)
      }

      src.connect(gain)
      gain.connect(audioDest)
      try {
        src.start(t0, Math.max(0, clip.trimStart), dur)
        activeAudioNodes.push(src)
      } catch {
        // ignore invalid start offsets
      }
    }

    // Also include audio from non-muted video clips
    const spans = computeClipSpans(project.clips)
    for (const sp of spans) {
      if (sp.clip.mediaType !== 'video' || sp.clip.muted || sp.clip.volume <= 0) continue
      try {
        const resp = await fetch(sp.clip.src)
        const arr = await resp.arrayBuffer()
        const buf = await audioCtx.decodeAudioData(arr)
        const src = audioCtx.createBufferSource()
        src.buffer = buf
        src.playbackRate.value = Math.max(0.25, Math.min(4, sp.clip.speed))
        const gain = audioCtx.createGain()
        const vol = Math.min(2, Math.max(0, sp.clip.volume))
        const t0 = startAt + sp.start
        const rawDur = Math.max(0.1, sp.clip.trimEnd - sp.clip.trimStart)
        gain.gain.setValueAtTime(vol, t0)
        src.connect(gain)
        gain.connect(audioDest)
        src.start(t0, Math.max(0, sp.clip.trimStart), rawDur)
        activeAudioNodes.push(src)
      } catch {
        // video might have no audio track or unsupported codec for Web Audio decode
      }
    }
  } catch {
    audioCtx = null
    audioDest = null
  }

  // Build combined video + audio stream
  const canvasStream = canvas.captureStream(settings.fps)
  const combinedStream = new MediaStream()
  canvasStream.getVideoTracks().forEach((t) => combinedStream.addTrack(t))
  if (audioDest) {
    audioDest.stream.getAudioTracks().forEach((t) => combinedStream.addTrack(t))
  }

  const videoBitsPerSecond =
    settings.resolution === '1080p'
      ? settings.quality === 'high'
        ? 8_000_000
        : 5_000_000
      : settings.quality === 'high'
      ? 4_500_000
      : 2_800_000

  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond,
    })
  } catch {
    recorder = new MediaRecorder(combinedStream)
  }

  const chunks: BlobPart[] = []
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data)
  }

  const spans = computeClipSpans(project.clips)
  const cleanup = () => {
    activeAudioNodes.forEach((n) => {
      try {
        n.stop()
      } catch {
        // ignore
      }
    })
    cache.videos.forEach((v) => {
      v.pause()
      v.src = ''
    })
    canvasStream.getTracks().forEach((t) => t.stop())
    audioCtx?.close().catch(() => {})
  }

  return new Promise<ExportResult>((resolve, reject) => {
    let rafId = 0
    const startedAt = performance.now()
    let finished = false

    const abortHandler = () => {
      if (finished) return
      finished = true
      cancelAnimationFrame(rafId)
      try {
        if (recorder.state !== 'inactive') recorder.stop()
      } catch {
        // ignore
      }
      cleanup()
      reject(new DOMException('Export cancelled', 'AbortError'))
    }
    signal.addEventListener('abort', abortHandler, { once: true })

    recorder.onerror = () => {
      if (finished) return
      finished = true
      cancelAnimationFrame(rafId)
      cleanup()
      reject(new Error('Recording failed during export. Try 720p or Safari on iPhone.'))
    }

    recorder.onstop = () => {
      signal.removeEventListener('abort', abortHandler)
      if (finished) return
      finished = true
      cleanup()
      const finalMime = recorder.mimeType || mimeType
      const actualExt = finalMime.includes('mp4') ? 'mp4' : 'webm'
      const blob = new Blob(chunks, { type: finalMime })
      const safeName = (project.name || 'cutflow-video').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cutflow-video'
      const filename = `${safeName}.${actualExt}`
      const url = URL.createObjectURL(blob)
      onProgress(1, 'Done!', 0)
      resolve({
        blob,
        url,
        filename,
        mimeType: finalMime,
        extension: actualExt,
        duration: totalDuration,
        size: blob.size,
      })
    }

    // Draw initial frame before starting recorder
    renderProjectFrame(ctx, project, cache, 0, width, height)
    recorder.start(250)

    const tick = async () => {
      if (finished) return
      const elapsed = (performance.now() - startedAt) / 1000
      const clamped = Math.min(totalDuration, elapsed)

      // Sync active video element positions
      const activeSpan = spans.find((s) => clamped >= s.start && clamped < s.end) || spans[spans.length - 1]
      if (activeSpan && activeSpan.clip.mediaType === 'video') {
        const vid = getOrCreateVideo(cache, activeSpan.clip)
        const target = Math.min(
          activeSpan.clip.trimEnd,
          activeSpan.clip.trimStart + (clamped - activeSpan.start) * activeSpan.clip.speed
        )
        if (Math.abs(vid.currentTime - target) > 0.25) {
          await waitForVideoSeek(vid, target)
        }
        if (vid.paused) {
          vid.muted = true
          vid.playbackRate = Math.max(0.25, Math.min(4, activeSpan.clip.speed))
          vid.play().catch(() => {})
        }
      }

      renderProjectFrame(ctx, project, cache, clamped, width, height)

      const prog = Math.min(0.99, clamped / totalDuration)
      const eta = Math.max(0, totalDuration - clamped)
      onProgress(prog, `Rendering ${Math.round(prog * 100)}%`, eta)

      if (elapsed >= totalDuration) {
        onProgress(0.99, 'Finalizing file…', 0)
        window.setTimeout(() => {
          if (!finished && recorder.state !== 'inactive') {
            recorder.stop()
          }
        }, 120)
        return
      }

      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
  })
}

export async function shareOrSaveExport(result: ExportResult): Promise<'shared' | 'downloaded'> {
  // Try native iPhone Share Sheet first so users can tap "Save Video" straight into Photos
  try {
    const file = new File([result.blob], result.filename, { type: result.mimeType })
    if (navigator.canShare && navigator.canShare({ files: [file] }) && typeof navigator.share === 'function') {
      await navigator.share({
        files: [file],
        title: result.filename,
      })
      return 'shared'
    }
  } catch (err) {
    // User cancelled share sheet or unsupported — fallback only if not an AbortError from user cancel
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'shared'
    }
  }

  // Fallback direct download
  const a = document.createElement('a')
  a.href = result.url
  a.download = result.filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  return 'downloaded'
}
