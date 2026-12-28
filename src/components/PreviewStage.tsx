import { useEffect, useRef, useState } from 'react'
import { Film, Plus } from 'lucide-react'
import { ASPECT_RATIOS } from '../data/presets'
import type { OverlayItem, Project, SelectionState } from '../types/editor'
import { type MediaCache, renderProjectFrame } from '../engine/renderer'

interface PreviewStageProps {
  project: Project
  currentTime: number
  isPlaying: boolean
  selection: SelectionState
  mediaCache: MediaCache
  onSelectOverlay: (id: string | null) => void
  onUpdateOverlay: (id: string, patch: Partial<OverlayItem>, recordHistory?: boolean) => void
  onAddMedia: () => void
  onEditTextOverlay: (id: string) => void
}

export function PreviewStage({
  project,
  currentTime,
  isPlaying,
  selection,
  mediaCache,
  onSelectOverlay,
  onUpdateOverlay,
  onAddMedia,
  onEditTextOverlay,
}: PreviewStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const boundsRef = useRef<Map<string, { cx: number; cy: number; bw: number; bh: number }>>(new Map())
  const dragRef = useRef<{
    id: string
    startX: number
    startY: number
    origX: number
    origY: number
    moved: boolean
  } | null>(null)
  const pinchRef = useRef<{
    id: string
    startDist: number
    startAngle: number
    origScale: number
    origRot: number
  } | null>(null)
  const lastTapRef = useRef<{ id: string; at: number } | null>(null)
  const [snapGuides, setSnapGuides] = useState<{ v: boolean; h: boolean }>({ v: false, h: false })

  const ratioPreset = ASPECT_RATIOS.find((a) => a.id === project.aspectRatio) || ASPECT_RATIOS[0]

  // Keep canvas internal resolution sharp while staying fast on iPhone GPUs
  const renderW = ratioPreset.width >= ratioPreset.height ? 720 : Math.round((720 * ratioPreset.width) / ratioPreset.height)
  const renderH = ratioPreset.height >= ratioPreset.width ? 720 : Math.round((720 * ratioPreset.height) / ratioPreset.width)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const draw = () => {
      boundsRef.current = renderProjectFrame(ctx, project, mediaCache, currentTime, renderW, renderH, {
        selectedOverlayId: selection.type === 'overlay' ? selection.id : null,
        showSelectionBox: !isPlaying && selection.type === 'overlay',
        snapGuides,
      })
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
    // Test topmost overlay first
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

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pinchRef.current) return
    const pt = getCanvasPoint(e.clientX, e.clientY)
    const hit = hitTestOverlay(pt.x, pt.y)

    if (!hit) {
      onSelectOverlay(null)
      return
    }

    e.currentTarget.setPointerCapture(e.pointerId)
    onSelectOverlay(hit.id)
    dragRef.current = {
      id: hit.id,
      startX: pt.x,
      startY: pt.y,
      origX: hit.x,
      origY: hit.y,
      moved: false,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current || pinchRef.current) return
    const pt = getCanvasPoint(e.clientX, e.clientY)
    const d = dragRef.current
    const dx = pt.x - d.startX
    const dy = pt.y - d.startY
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true

    let nextX = Math.max(0.06, Math.min(0.94, d.origX + dx / renderW))
    let nextY = Math.max(0.06, Math.min(0.94, d.origY + dy / renderH))

    const snapV = Math.abs(nextX - 0.5) < 0.028
    const snapH = Math.abs(nextY - 0.5) < 0.028
    if (snapV) nextX = 0.5
    if (snapH) nextY = 0.5
    setSnapGuides({ v: snapV, h: snapH })

    onUpdateOverlay(d.id, { x: nextX, y: nextY }, false)
  }

  const handlePointerUp = () => {
    if (dragRef.current) {
      const d = dragRef.current
      if (!d.moved) {
        const now = Date.now()
        if (lastTapRef.current && lastTapRef.current.id === d.id && now - lastTapRef.current.at < 360) {
          const item = project.overlays.find((o) => o.id === d.id)
          if (item?.kind === 'text') onEditTextOverlay(d.id)
        }
        lastTapRef.current = { id: d.id, at: now }
      }
      dragRef.current = null
      setSnapGuides({ v: false, h: false })
    }
  }

  // Two-finger pinch to scale & rotate selected overlay on iPhone
  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2 && selection.type === 'overlay' && selection.id) {
      const item = project.overlays.find((o) => o.id === selection.id)
      if (!item) return
      dragRef.current = null
      const t1 = e.touches[0]
      const t2 = e.touches[1]
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)
      const angle = (Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX) * 180) / Math.PI
      pinchRef.current = {
        id: item.id,
        startDist: Math.max(10, dist),
        startAngle: angle,
        origScale: item.scale,
        origRot: item.rotation,
      }
    }
  }

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const p = pinchRef.current
      const t1 = e.touches[0]
      const t2 = e.touches[1]
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)
      const angle = (Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX) * 180) / Math.PI
      const scale = Math.max(0.35, Math.min(3.2, p.origScale * (dist / p.startDist)))
      const rotation = p.origRot + (angle - p.startAngle)
      onUpdateOverlay(p.id, { scale, rotation }, false)
    }
  }

  const handleTouchEnd = () => {
    if (pinchRef.current) pinchRef.current = null
  }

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
        )}
      </div>

      {!isPlaying && selection.type === 'overlay' && (
        <div className="preview-hint-pill">Drag to move · Pinch to resize · Double-tap text</div>
      )}
    </div>
  )
}
