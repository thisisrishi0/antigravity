import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Film, Pause, Pencil, Play, Plus, RotateCw, Trash2 } from 'lucide-react'
import { ASPECT_RATIOS, DEFAULT_STREAM_LAYOUT } from '../data/presets'
import type {
  ActiveTool,
  OverlayItem,
  Project,
  SelectionState,
  StreamLayoutConfig,
  VideoClip,
} from '../types/editor'
import { computeClipSpans } from '../engine/mediaUtils'
import { type MediaCache, renderProjectFrame } from '../engine/renderer'

interface PreviewStageProps {
  project: Project
  currentTime: number
  isPlaying: boolean
  activeTool: ActiveTool
  selection: SelectionState
  mediaCache: MediaCache
  onSelectOverlay: (id: string | null) => void
  onUpdateOverlay: (id: string, patch: Partial<OverlayItem>, recordHistory?: boolean) => void
  onDuplicateOverlay: (id: string) => void
  onDeleteOverlay: (id: string) => void
  onUpdateClip: (id: string, patch: Partial<VideoClip>, recordHistory?: boolean) => void
  onTogglePlay: () => void
  onAddMedia: () => void
  onEditTextOverlay: (id: string) => void
}

type BoundsMap = Map<string, { cx: number; cy: number; bw: number; bh: number }>

export function PreviewStage({
  project,
  currentTime,
  isPlaying,
  activeTool,
  selection,
  mediaCache,
  onSelectOverlay,
  onUpdateOverlay,
  onDuplicateOverlay,
  onDeleteOverlay,
  onUpdateClip,
  onTogglePlay,
  onAddMedia,
  onEditTextOverlay,
}: PreviewStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const boundsRef = useRef<BoundsMap>(new Map())
  const [selectedBounds, setSelectedBounds] = useState<{ cx: number; cy: number; bw: number; bh: number } | null>(null)

  const dragRef = useRef<
    | {
        mode: 'overlay'
        id: string
        startX: number
        startY: number
        origX: number
        origY: number
        moved: boolean
      }
    | {
        mode: 'divider'
        clipId: string
        layout: StreamLayoutConfig
        startY: number
        origRatio: number
        moved: boolean
      }
    | {
        mode: 'crop'
        clipId: string
        target: 'cam' | 'game'
        layout: StreamLayoutConfig
        startX: number
        startY: number
        origCrop: { x: number; y: number; zoom: number }
        moved: boolean
      }
    | null
  >(null)

  const rotateKnobRef = useRef<{
    id: string
    cx: number
    cy: number
    startDist: number
    startAngle: number
    origScale: number
    origRot: number
  } | null>(null)

  const pinchRef = useRef<
    | {
        mode: 'overlay'
        id: string
        startDist: number
        startAngle: number
        origScale: number
        origRot: number
      }
    | {
        mode: 'crop'
        clipId: string
        target: 'cam' | 'game'
        layout: StreamLayoutConfig
        startDist: number
        origZoom: number
      }
    | null
  >(null)

  const lastTapRef = useRef<{ id: string; at: number } | null>(null)
  const [snapGuides, setSnapGuides] = useState<{ v: boolean; h: boolean }>({ v: false, h: false })
  const [activeHint, setActiveHint] = useState<string | null>(null)
  const [playFlash, setPlayFlash] = useState<'play' | 'pause' | null>(null)
  const flashTimerRef = useRef<number | null>(null)

  const ratioPreset = ASPECT_RATIOS.find((a) => a.id === project.aspectRatio) || ASPECT_RATIOS[0]

  // Keep canvas internal resolution sharp while staying fast on iPhone GPUs
  const renderW = ratioPreset.width >= ratioPreset.height ? 720 : Math.round((720 * ratioPreset.width) / ratioPreset.height)
  const renderH = ratioPreset.height >= ratioPreset.width ? 720 : Math.round((720 * ratioPreset.height) / ratioPreset.width)

  const activeClip = useMemo(() => {
    const spans = computeClipSpans(project.clips)
    if (spans.length === 0) return null
    const found =
      spans.find((s) => currentTime >= s.start && currentTime < s.end) ||
      (currentTime >= spans[spans.length - 1].end ? spans[spans.length - 1] : spans[0])
    return found?.clip || null
  }, [project.clips, currentTime])

  const selectedOverlay = useMemo(
    () => (selection.type === 'overlay' ? project.overlays.find((o) => o.id === selection.id) || null : null),
    [project.overlays, selection]
  )

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const draw = () => {
      const nextBounds = renderProjectFrame(ctx, project, mediaCache, currentTime, renderW, renderH, {
        selectedOverlayId: selection.type === 'overlay' ? selection.id : null,
        showSelectionBox: !isPlaying && selection.type === 'overlay',
        snapGuides,
      })
      boundsRef.current = nextBounds
      if (!isPlaying && selection.type === 'overlay' && selection.id) {
        setSelectedBounds(nextBounds.get(selection.id) || null)
      } else {
        setSelectedBounds(null)
      }
    }

    draw()

    // Ensure images trigger a repaint as soon as they finish decoding
    const pendingImages: HTMLImageElement[] = []
    for (const clip of project.clips) {
      if (clip.mediaType === 'image') {
        const img = mediaCache.images.get(clip.src)
        if (img && !img.complete) {
          img.addEventListener('load', draw, { once: true })
          pendingImages.push(img)
        }
      }
    }
    return () => {
      pendingImages.forEach((img) => img.removeEventListener('load', draw))
    }
  }, [project, currentTime, isPlaying, selection, mediaCache, renderW, renderH, snapGuides])

  const getCanvasPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0, w: 1, h: 1 }
    const rect = canvas.getBoundingClientRect()
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * renderW,
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * renderH,
      w: rect.width,
      h: rect.height,
    }
  }

  const hitTestOverlay = (px: number, py: number): OverlayItem | null => {
    for (let i = project.overlays.length - 1; i >= 0; i--) {
      const item = project.overlays[i]
      const b = boundsRef.current.get(item.id)
      if (!b) continue
      const pad = 22
      const halfW = b.bw / 2 + pad
      const halfH = b.bh / 2 + pad
      if (Math.abs(px - b.cx) <= halfW && Math.abs(py - b.cy) <= halfH) {
        return item
      }
    }
    return null
  }

  const detectVideoRegion = (px: number, py: number, layout: StreamLayoutConfig): 'divider' | 'cam' | 'game' => {
    if (layout.mode === 'split-stack') {
      const splitY = (layout.splitRatio || 0.36) * renderH
      if (Math.abs(py - splitY) <= 22) return 'divider'
      return py < splitY ? 'cam' : 'game'
    }
    if (layout.mode === 'pip') {
      const pipW = renderW * Math.max(0.24, Math.min(0.46, layout.pipSize || 0.34))
      const pipH = pipW * 0.78
      const pad = renderW * 0.045
      const pipX = layout.pipCorner === 'top-left' ? pad : renderW - pipW - pad
      const pipY = renderH * 0.09
      if (px >= pipX - 10 && px <= pipX + pipW + 10 && py >= pipY - 10 && py <= pipY + pipH + 10) {
        return 'cam'
      }
    }
    return 'game'
  }

  const triggerPlayFlash = (nextPlaying: boolean) => {
    setPlayFlash(nextPlaying ? 'play' : 'pause')
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    flashTimerRef.current = window.setTimeout(() => setPlayFlash(null), 420)
  }

  const patchClipLayout = (clipId: string, layout: StreamLayoutConfig, patch: Partial<StreamLayoutConfig>) => {
    onUpdateClip(
      clipId,
      {
        streamLayout: {
          ...layout,
          ...patch,
          camCrop: patch.camCrop ? { ...patch.camCrop } : { ...layout.camCrop },
          gameCrop: patch.gameCrop ? { ...patch.gameCrop } : { ...layout.gameCrop },
        },
      },
      false
    )
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pinchRef.current || rotateKnobRef.current) return
    const pt = getCanvasPoint(e.clientX, e.clientY)
    const hit = hitTestOverlay(pt.x, pt.y)

    if (hit) {
      e.currentTarget.setPointerCapture(e.pointerId)
      onSelectOverlay(hit.id)
      dragRef.current = {
        mode: 'overlay',
        id: hit.id,
        startX: pt.x,
        startY: pt.y,
        origX: hit.x,
        origY: hit.y,
        moved: false,
      }
      return
    }

    onSelectOverlay(null)
    if (!activeClip) return

    const layout = activeClip.streamLayout || DEFAULT_STREAM_LAYOUT
    const region = detectVideoRegion(pt.x, pt.y, layout)
    e.currentTarget.setPointerCapture(e.pointerId)

    if (region === 'divider') {
      dragRef.current = {
        mode: 'divider',
        clipId: activeClip.id,
        layout,
        startY: pt.y,
        origRatio: layout.splitRatio || 0.36,
        moved: false,
      }
    } else {
      dragRef.current = {
        mode: 'crop',
        clipId: activeClip.id,
        target: region,
        layout,
        startX: pt.x,
        startY: pt.y,
        origCrop: region === 'cam' ? { ...layout.camCrop } : { ...layout.gameCrop },
        moved: false,
      }
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current || pinchRef.current) return
    const pt = getCanvasPoint(e.clientX, e.clientY)
    const d = dragRef.current

    if (d.mode === 'overlay') {
      const dx = pt.x - d.startX
      const dy = pt.y - d.startY
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) d.moved = true

      let nextX = Math.max(0.06, Math.min(0.94, d.origX + dx / renderW))
      let nextY = Math.max(0.06, Math.min(0.94, d.origY + dy / renderH))

      const snapV = Math.abs(nextX - 0.5) < 0.028
      const snapH = Math.abs(nextY - 0.5) < 0.028
      if (snapV) nextX = 0.5
      if (snapH) nextY = 0.5
      setSnapGuides({ v: snapV, h: snapH })

      onUpdateOverlay(d.id, { x: nextX, y: nextY }, false)
      return
    }

    if (d.mode === 'divider') {
      const dy = pt.y - d.startY
      if (Math.abs(dy) > 4) d.moved = true
      if (!d.moved) return
      const nextRatio = Math.max(0.24, Math.min(0.56, d.origRatio + dy / renderH))
      setActiveHint(`Divider · ${Math.round(nextRatio * 100)}%`)
      patchClipLayout(d.clipId, d.layout, { splitRatio: nextRatio })
      return
    }

    if (d.mode === 'crop') {
      const dx = pt.x - d.startX
      const dy = pt.y - d.startY
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) d.moved = true
      if (!d.moved) return

      const zoom = Math.max(1, d.origCrop.zoom || 1)
      const nextX = Math.max(0, Math.min(1, d.origCrop.x - dx / (renderW * zoom)))
      const nextY = Math.max(0, Math.min(1, d.origCrop.y - dy / (renderH * zoom)))
      setActiveHint(d.target === 'cam' ? 'Panning Facecam' : 'Panning Gameplay')
      if (d.target === 'cam') {
        patchClipLayout(d.clipId, d.layout, { camCrop: { ...d.origCrop, x: nextX, y: nextY } })
      } else {
        patchClipLayout(d.clipId, d.layout, { gameCrop: { ...d.origCrop, x: nextX, y: nextY } })
      }
    }
  }

  const handlePointerUp = () => {
    if (!dragRef.current) return
    const d = dragRef.current
    dragRef.current = null
    setSnapGuides({ v: false, h: false })
    setActiveHint(null)

    if (!d.moved) {
      if (d.mode === 'overlay') {
        const now = Date.now()
        if (lastTapRef.current && lastTapRef.current.id === d.id && now - lastTapRef.current.at < 360) {
          const item = project.overlays.find((o) => o.id === d.id)
          if (item?.kind === 'text') onEditTextOverlay(d.id)
        }
        lastTapRef.current = { id: d.id, at: now }
      } else {
        // Clean tap on video toggles Play / Pause
        triggerPlayFlash(!isPlaying)
        onTogglePlay()
      }
    }
  }

  // Two-finger pinch to scale & rotate overlay OR pinch-zoom cam/game crop
  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length !== 2) return
    dragRef.current = null
    const t1 = e.touches[0]
    const t2 = e.touches[1]
    const dist = Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY))
    const angle = (Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX) * 180) / Math.PI

    if (selection.type === 'overlay' && selection.id) {
      const item = project.overlays.find((o) => o.id === selection.id)
      if (!item) return
      pinchRef.current = {
        mode: 'overlay',
        id: item.id,
        startDist: dist,
        startAngle: angle,
        origScale: item.scale,
        origRot: item.rotation,
      }
      return
    }

    if (activeClip) {
      const midPt = getCanvasPoint((t1.clientX + t2.clientX) / 2, (t1.clientY + t2.clientY) / 2)
      const layout = activeClip.streamLayout || DEFAULT_STREAM_LAYOUT
      const region = detectVideoRegion(midPt.x, midPt.y, layout)
      const target: 'cam' | 'game' = region === 'cam' ? 'cam' : 'game'
      const origZoom = target === 'cam' ? layout.camCrop.zoom : layout.gameCrop.zoom
      pinchRef.current = {
        mode: 'crop',
        clipId: activeClip.id,
        target,
        layout,
        startDist: dist,
        origZoom,
      }
    }
  }

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length !== 2 || !pinchRef.current) return
    const p = pinchRef.current
    const t1 = e.touches[0]
    const t2 = e.touches[1]
    const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)

    if (p.mode === 'overlay') {
      const angle = (Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX) * 180) / Math.PI
      const scale = Math.max(0.35, Math.min(3.2, p.origScale * (dist / p.startDist)))
      const rotation = p.origRot + (angle - p.startAngle)
      onUpdateOverlay(p.id, { scale, rotation }, false)
      return
    }

    const nextZoom = Math.max(1.0, Math.min(4.5, p.origZoom * (dist / p.startDist)))
    setActiveHint(`${p.target === 'cam' ? 'Cam' : 'Game'} Zoom · ${nextZoom.toFixed(1)}x`)
    if (p.target === 'cam') {
      patchClipLayout(p.clipId, p.layout, { camCrop: { ...p.layout.camCrop, zoom: nextZoom } })
    } else {
      patchClipLayout(p.clipId, p.layout, { gameCrop: { ...p.layout.gameCrop, zoom: nextZoom } })
    }
  }

  const handleTouchEnd = () => {
    if (pinchRef.current) {
      pinchRef.current = null
      setActiveHint(null)
    }
  }

  // One-finger rotate + scale drag handle for selected overlay
  const handleRotateKnobDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!selectedOverlay || !selectedBounds) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const pt = getCanvasPoint(e.clientX, e.clientY)
    const dx = pt.x - selectedBounds.cx
    const dy = pt.y - selectedBounds.cy
    rotateKnobRef.current = {
      id: selectedOverlay.id,
      cx: selectedBounds.cx,
      cy: selectedBounds.cy,
      startDist: Math.max(16, Math.hypot(dx, dy)),
      startAngle: (Math.atan2(dy, dx) * 180) / Math.PI,
      origScale: selectedOverlay.scale,
      origRot: selectedOverlay.rotation,
    }
  }

  const handleRotateKnobMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!rotateKnobRef.current) return
    e.stopPropagation()
    const k = rotateKnobRef.current
    const pt = getCanvasPoint(e.clientX, e.clientY)
    const dx = pt.x - k.cx
    const dy = pt.y - k.cy
    const dist = Math.max(16, Math.hypot(dx, dy))
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI
    const nextScale = Math.max(0.35, Math.min(3.2, k.origScale * (dist / k.startDist)))
    const nextRot = k.origRot + (angle - k.startAngle)
    onUpdateOverlay(k.id, { scale: nextScale, rotation: nextRot }, false)
  }

  const handleRotateKnobUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rotateKnobRef.current) {
      e.stopPropagation()
      rotateKnobRef.current = null
    }
  }

  const showFloatingHandles = !isPlaying && selectedOverlay && selectedBounds
  const toolbarLeftPct = selectedBounds ? Math.max(18, Math.min(82, (selectedBounds.cx / renderW) * 100)) : 50
  const rawTopPct = selectedBounds ? ((selectedBounds.cy - selectedBounds.bh / 2 - 22) / renderH) * 100 : 20
  const placeToolbarBelow = rawTopPct < 10
  const toolbarTopPct = selectedBounds
    ? placeToolbarBelow
      ? Math.min(88, ((selectedBounds.cy + selectedBounds.bh / 2 + 22) / renderH) * 100)
      : Math.max(4, rawTopPct)
    : 20

  const knobLeftPct = selectedBounds ? Math.max(6, Math.min(94, ((selectedBounds.cx + selectedBounds.bw / 2 + 10) / renderW) * 100)) : 50
  const knobTopPct = selectedBounds ? Math.max(6, Math.min(94, ((selectedBounds.cy + selectedBounds.bh / 2 + 10) / renderH) * 100)) : 50

  const showDividerGrip =
    !isPlaying &&
    activeTool === 'layout' &&
    activeClip?.streamLayout?.mode === 'split-stack'

  const hintText =
    activeHint ||
    (!isPlaying && selection.type === 'overlay'
      ? 'Drag to move · Knob or pinch to resize/rotate · Double-tap text'
      : !isPlaying && activeTool === 'layout'
      ? 'Drag/pinch Cam or Game · Drag divider line'
      : null)

  return (
    <div className="preview-stage">
      <div
        className="preview-frame"
        style={{ aspectRatio: ratioPreset.cssRatio }}
      >
        {project.clips.length === 0 ? (
          <div className="preview-empty">
            <Film size={36} color="var(--text-muted)" />
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
              Add your first clip
            </div>
            <button type="button" className="pill-btn outline-accent" onClick={onAddMedia}>
              <Plus size={15} />
              <span>Import Media</span>
            </button>
          </div>
        ) : (
          <>
            <canvas
              ref={canvasRef}
              width={renderW}
              height={renderH}
              className="preview-canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
            />

            {showDividerGrip && activeClip?.streamLayout && (
              <div
                className="preview-divider-grip"
                style={{ top: `${(activeClip.streamLayout.splitRatio || 0.36) * 100}%` }}
              >
                ═ SPLIT
              </div>
            )}

            {showFloatingHandles && selectedOverlay && (
              <>
                <div
                  className={`preview-overlay-toolbar ${placeToolbarBelow ? 'below' : ''}`}
                  style={{ left: `${toolbarLeftPct}%`, top: `${toolbarTopPct}%` }}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {selectedOverlay.kind === 'text' && (
                    <button
                      id="btn-canvas-edit-text"
                      type="button"
                      className="preview-overlay-action"
                      aria-label="Edit text"
                      onClick={() => onEditTextOverlay(selectedOverlay.id)}
                    >
                      <Pencil size={13} />
                    </button>
                  )}
                  <button
                    id="btn-canvas-dup-overlay"
                    type="button"
                    className="preview-overlay-action"
                    aria-label="Duplicate layer"
                    onClick={() => onDuplicateOverlay(selectedOverlay.id)}
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    id="btn-canvas-del-overlay"
                    type="button"
                    className="preview-overlay-action danger"
                    aria-label="Delete layer"
                    onClick={() => onDeleteOverlay(selectedOverlay.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                <div
                  id="btn-canvas-rotate-knob"
                  className="preview-rotate-knob"
                  style={{ left: `${knobLeftPct}%`, top: `${knobTopPct}%` }}
                  title="Drag to scale & rotate"
                  onPointerDown={handleRotateKnobDown}
                  onPointerMove={handleRotateKnobMove}
                  onPointerUp={handleRotateKnobUp}
                  onPointerCancel={handleRotateKnobUp}
                >
                  <RotateCw size={12} strokeWidth={2.5} />
                </div>
              </>
            )}

            {playFlash && (
              <div className="preview-play-flash">
                {playFlash === 'play' ? <Play size={22} fill="#fff" style={{ marginLeft: 2 }} /> : <Pause size={22} fill="#fff" />}
              </div>
            )}
          </>
        )}
      </div>

      {hintText && <div className="preview-hint-pill">{hintText}</div>}
    </div>
  )
}
