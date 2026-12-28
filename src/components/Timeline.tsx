import { useEffect, useMemo, useRef, useState } from 'react'
import { Music, Plus, Type } from 'lucide-react'
import type {
  AudioClip,
  OverlayItem,
  Project,
  SelectionState,
  VideoClip,
} from '../types/editor'
import {
  computeClipSpans,
  formatTime,
  getAudioClipDuration,
  getProjectDuration,
} from '../engine/mediaUtils'

interface TimelineProps {
  project: Project
  currentTime: number
  isPlaying: boolean
  zoom: number
  selection: SelectionState
  onSeek: (time: number) => void
  onSetPlaying: (playing: boolean) => void
  onSetZoom: (zoom: number) => void
  onSelect: (sel: SelectionState) => void
  onUpdateClip: (id: string, patch: Partial<VideoClip>, recordHistory?: boolean) => void
  onUpdateAudio: (id: string, patch: Partial<AudioClip>, recordHistory?: boolean) => void
  onUpdateOverlay: (id: string, patch: Partial<OverlayItem>, recordHistory?: boolean) => void
  onOpenTransition: (clipId: string) => void
  onOpenAddMedia: () => void
  onOpenAddAudio: () => void
  onOpenAddText: () => void
}

export function Timeline({
  project,
  currentTime,
  isPlaying,
  zoom,
  selection,
  onSeek,
  onSetPlaying,
  onSetZoom,
  onSelect,
  onUpdateClip,
  onUpdateAudio,
  onUpdateOverlay,
  onOpenTransition,
  onOpenAddMedia,
  onOpenAddAudio,
  onOpenAddText,
}: TimelineProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const isUserScrollingRef = useRef(false)
  const programmaticScrollRef = useRef(false)
  const pinchZoomRef = useRef<{ startDist: number; startZoom: number } | null>(null)
  const [viewportWidth, setViewportWidth] = useState(390)

  const [dragState, setDragState] = useState<{
    kind: 'clip-left' | 'clip-right' | 'overlay-move' | 'overlay-left' | 'overlay-right' | 'audio-move' | 'audio-left' | 'audio-right'
    id: string
    startX: number
    origStart: number
    origEnd: number
    origPos: number
    speed: number
    maxDur: number
  } | null>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const update = () => setViewportWidth(el.clientWidth || 390)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const spans = useMemo(() => computeClipSpans(project.clips), [project.clips])
  const totalDuration = useMemo(() => Math.max(getProjectDuration(project), 4), [project])
  const halfPad = viewportWidth / 2
  const timelinePxWidth = Math.ceil(totalDuration * zoom) + viewportWidth

  // Keep timeline scroll position locked to playhead during playback or external seeks
  useEffect(() => {
    const el = scrollRef.current
    if (!el || isUserScrollingRef.current || dragState) return
    const targetScrollLeft = Math.max(0, currentTime * zoom)
    if (Math.abs(el.scrollLeft - targetScrollLeft) > 1.5) {
      programmaticScrollRef.current = true
      el.scrollLeft = targetScrollLeft
      requestAnimationFrame(() => {
        programmaticScrollRef.current = false
      })
    }
  }, [currentTime, zoom, dragState])

  // Global pointer listeners while trimming or dragging bars
  useEffect(() => {
    if (!dragState) return
    const handleMove = (e: PointerEvent) => {
      const dx = e.clientX - dragState.startX
      const dt = dx / zoom

      if (dragState.kind === 'clip-left') {
        const nextTrimStart = Math.max(
          0,
          Math.min(dragState.origEnd - 0.3 * dragState.speed, dragState.origStart + dt * dragState.speed)
        )
        onUpdateClip(dragState.id, { trimStart: nextTrimStart }, false)
      } else if (dragState.kind === 'clip-right') {
        const nextTrimEnd = Math.min(
          dragState.maxDur,
          Math.max(dragState.origStart + 0.3 * dragState.speed, dragState.origEnd + dt * dragState.speed)
        )
        onUpdateClip(dragState.id, { trimEnd: nextTrimEnd }, false)
      } else if (dragState.kind === 'overlay-move') {
        const nextStart = Math.max(0, dragState.origPos + dt)
        onUpdateOverlay(dragState.id, { startTime: nextStart }, false)
      } else if (dragState.kind === 'overlay-left') {
        const maxShift = dragState.origEnd - 0.4
        const nextStart = Math.max(0, Math.min(maxShift, dragState.origStart + dt))
        const nextDur = Math.max(0.4, dragState.origEnd - nextStart)
        onUpdateOverlay(dragState.id, { startTime: nextStart, duration: nextDur }, false)
      } else if (dragState.kind === 'overlay-right') {
        const nextDur = Math.max(0.4, dragState.origEnd - dragState.origStart + dt)
        onUpdateOverlay(dragState.id, { duration: nextDur }, false)
      } else if (dragState.kind === 'audio-move') {
        const nextStart = Math.max(0, dragState.origPos + dt)
        onUpdateAudio(dragState.id, { startTime: nextStart }, false)
      } else if (dragState.kind === 'audio-left') {
        const nextTrimStart = Math.max(0, Math.min(dragState.origEnd - 0.3, dragState.origStart + dt))
        const delta = nextTrimStart - dragState.origStart
        onUpdateAudio(
          dragState.id,
          { trimStart: nextTrimStart, startTime: Math.max(0, dragState.origPos + delta) },
          false
        )
      } else if (dragState.kind === 'audio-right') {
        const nextTrimEnd = Math.min(dragState.maxDur, Math.max(dragState.origStart + 0.3, dragState.origEnd + dt))
        onUpdateAudio(dragState.id, { trimEnd: nextTrimEnd }, false)
      }
    }

    const handleUp = () => setDragState(null)

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleUp)
    }
  }, [dragState, zoom, onUpdateClip, onUpdateAudio, onUpdateOverlay])

  const scrollIdleRef = useRef<number | null>(null)
  const handleScroll = () => {
    const el = scrollRef.current
    if (!el || programmaticScrollRef.current || dragState) return
    isUserScrollingRef.current = true
    if (isPlaying) onSetPlaying(false)
    const t = Math.max(0, Math.min(totalDuration, el.scrollLeft / zoom))
    onSeek(t)
    if (scrollIdleRef.current) clearTimeout(scrollIdleRef.current)
    scrollIdleRef.current = window.setTimeout(() => {
      isUserScrollingRef.current = false
    }, 120)
  }

  // Ruler ticks adaptive to zoom
  const tickStep = zoom >= 110 ? 1 : zoom >= 52 ? 2 : 4
  const rulerTicks = useMemo(() => {
    const arr: number[] = []
    for (let t = 0; t <= Math.ceil(totalDuration) + tickStep; t += tickStep) {
      arr.push(t)
    }
    return arr
  }, [totalDuration, tickStep])

  const subTicks = useMemo(() => {
    const arr: number[] = []
    const step = tickStep / 2
    for (let t = step; t <= Math.ceil(totalDuration) + tickStep; t += tickStep) {
      arr.push(t)
    }
    return arr
  }, [totalDuration, tickStep])

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[1].clientX - e.touches[0].clientX,
        e.touches[1].clientY - e.touches[0].clientY
      )
      pinchZoomRef.current = { startDist: Math.max(12, dist), startZoom: zoom }
    }
  }

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchZoomRef.current) {
      const dist = Math.hypot(
        e.touches[1].clientX - e.touches[0].clientX,
        e.touches[1].clientY - e.touches[0].clientY
      )
      onSetZoom(pinchZoomRef.current.startZoom * (dist / pinchZoomRef.current.startDist))
    }
  }

  const handleTouchEnd = () => {
    pinchZoomRef.current = null
  }

  const videoEndX = spans.length > 0 ? halfPad + spans[spans.length - 1].end * zoom : halfPad

  return (
    <div className="timeline-shell">
      <div
        ref={scrollRef}
        className="timeline-scroll no-scrollbar"
        onScroll={handleScroll}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{ overflowX: dragState ? 'hidden' : 'auto' }}
      >
        <div className="timeline-canvas-inner" style={{ width: timelinePxWidth }}>
          {/* Ruler */}
          <div className="timeline-ruler">
            {rulerTicks.map((t) => (
              <div
                key={`tick-${t}`}
                className="ruler-tick"
                style={{ left: halfPad + t * zoom }}
              >
                <span className="ruler-label tabular-nums">{formatTime(t, false)}</span>
                <span className="ruler-mark" />
              </div>
            ))}
            {subTicks.map((t) => (
              <div
                key={`sub-${t}`}
                className="ruler-submark"
                style={{ left: halfPad + t * zoom }}
              />
            ))}
          </div>

          {/* Primary Video Track */}
          <div className="track-row video-row">
            {spans.map(({ clip, index, start, duration }) => {
              const left = halfPad + start * zoom
              const width = Math.max(26, duration * zoom)
              const isSelected = selection.type === 'clip' && selection.id === clip.id
              const thumbCount = Math.max(1, Math.min(8, Math.round(width / 44)))
              const thumbs = clip.thumbnails.length > 0 ? clip.thumbnails : []

              return (
                <div key={clip.id}>
                  <div
                    className={`video-clip-block ${isSelected ? 'selected' : ''}`}
                    style={{ left, width }}
                    onClick={(e) => {
                      e.stopPropagation()
                      onSelect({ type: 'clip', id: clip.id })
                    }}
                  >
                    <div className="clip-thumbs-strip">
                      {thumbs.length > 0 ? (
                        Array.from({ length: thumbCount }).map((_, idx) => (
                          <img
                            key={idx}
                            src={thumbs[Math.min(thumbs.length - 1, Math.floor((idx / thumbCount) * thumbs.length))]}
                            alt=""
                            className="clip-thumb-img"
                            draggable={false}
                          />
                        ))
                      ) : (
                        <div style={{ width: '100%', height: '100%', background: 'linear-gradient(135deg,#1d2432,#2b3548)' }} />
                      )}
                    </div>

                    <div className="clip-label-overlay">
                      <span className="clip-badge tabular-nums">{duration.toFixed(1)}s</span>
                      {clip.speed !== 1 && (
                        <span className="clip-badge speed">{clip.speed}x</span>
                      )}
                    </div>

                    {isSelected && (
                      <>
                        <div
                          className="trim-handle left"
                          onPointerDown={(e) => {
                            e.stopPropagation()
                            onSetPlaying(false)
                            setDragState({
                              kind: 'clip-left',
                              id: clip.id,
                              startX: e.clientX,
                              origStart: clip.trimStart,
                              origEnd: clip.trimEnd,
                              origPos: 0,
                              speed: clip.speed,
                              maxDur: clip.sourceDuration,
                            })
                          }}
                        >
                          <span className="trim-handle-grip" />
                        </div>
                        <div
                          className="trim-handle right"
                          onPointerDown={(e) => {
                            e.stopPropagation()
                            onSetPlaying(false)
                            setDragState({
                              kind: 'clip-right',
                              id: clip.id,
                              startX: e.clientX,
                              origStart: clip.trimStart,
                              origEnd: clip.trimEnd,
                              origPos: 0,
                              speed: clip.speed,
                              maxDur: clip.sourceDuration,
                            })
                          }}
                        >
                          <span className="trim-handle-grip" />
                        </div>
                      </>
                    )}
                  </div>

                  {/* Transition node between adjacent clips */}
                  {index > 0 && (
                    <button
                      type="button"
                      className={`transition-node ${clip.transitionIn.type !== 'none' ? 'active' : ''}`}
                      style={{ left }}
                      title="Transition"
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenTransition(clip.id)
                      }}
                    >
                      {clip.transitionIn.type !== 'none' ? '◆' : '+'}
                    </button>
                  )}
                </div>
              )
            })}

            <button
              type="button"
              className="timeline-add-clip-btn"
              style={{ left: videoEndX + 12 }}
              title="Add media"
              onClick={onOpenAddMedia}
            >
              <Plus size={18} />
            </button>
          </div>

          {/* Text & Sticker Overlay Track */}
          <div className="track-row overlay-row">
            {project.overlays.length === 0 ? (
              <div className="track-empty-label">
                <button type="button" className="track-shortcut-btn" onClick={onOpenAddText}>
                  <Type size={11} />
                  <span>+ Add text / caption</span>
                </button>
              </div>
            ) : (
              project.overlays.map((ovr) => {
                const left = halfPad + ovr.startTime * zoom
                const width = Math.max(30, ovr.duration * zoom)
                const isSelected = selection.type === 'overlay' && selection.id === ovr.id
                return (
                  <div
                    key={ovr.id}
                    className={`overlay-bar ${ovr.kind} ${isSelected ? 'selected' : ''}`}
                    style={{ left, width }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      onSelect({ type: 'overlay', id: ovr.id })
                      onSetPlaying(false)
                      setDragState({
                        kind: 'overlay-move',
                        id: ovr.id,
                        startX: e.clientX,
                        origStart: ovr.startTime,
                        origEnd: ovr.startTime + ovr.duration,
                        origPos: ovr.startTime,
                        speed: 1,
                        maxDur: 120,
                      })
                    }}
                  >
                    <span className="overlay-bar-label">
                      {ovr.kind === 'sticker' ? `${ovr.stickerContent || '✨'} Sticker` : ovr.text || 'Text'}
                    </span>
                    {isSelected && (
                      <>
                        <div
                          className="trim-handle thin left"
                          onPointerDown={(e) => {
                            e.stopPropagation()
                            setDragState({
                              kind: 'overlay-left',
                              id: ovr.id,
                              startX: e.clientX,
                              origStart: ovr.startTime,
                              origEnd: ovr.startTime + ovr.duration,
                              origPos: ovr.startTime,
                              speed: 1,
                              maxDur: 120,
                            })
                          }}
                        >
                          <span className="trim-handle-grip" />
                        </div>
                        <div
                          className="trim-handle thin right"
                          onPointerDown={(e) => {
                            e.stopPropagation()
                            setDragState({
                              kind: 'overlay-right',
                              id: ovr.id,
                              startX: e.clientX,
                              origStart: ovr.startTime,
                              origEnd: ovr.startTime + ovr.duration,
                              origPos: ovr.startTime,
                              speed: 1,
                              maxDur: 120,
                            })
                          }}
                        >
                          <span className="trim-handle-grip" />
                        </div>
                      </>
                    )}
                  </div>
                )
              })
            )}
          </div>

          {/* Audio / Voiceover Track */}
          <div className="track-row audio-row">
            {project.audioClips.length === 0 ? (
              <div className="track-empty-label">
                <button type="button" className="track-shortcut-btn" onClick={onOpenAddAudio}>
                  <Music size={11} />
                  <span>+ Add audio / voiceover</span>
                </button>
              </div>
            ) : (
              project.audioClips.map((aud) => {
                const dur = getAudioClipDuration(aud)
                const left = halfPad + aud.startTime * zoom
                const width = Math.max(32, dur * zoom)
                const isSelected = selection.type === 'audio' && selection.id === aud.id
                return (
                  <div
                    key={aud.id}
                    className={`audio-bar ${aud.category} ${isSelected ? 'selected' : ''}`}
                    style={{ left, width }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      onSelect({ type: 'audio', id: aud.id })
                      onSetPlaying(false)
                      setDragState({
                        kind: 'audio-move',
                        id: aud.id,
                        startX: e.clientX,
                        origStart: aud.trimStart,
                        origEnd: aud.trimEnd,
                        origPos: aud.startTime,
                        speed: 1,
                        maxDur: aud.sourceDuration,
                      })
                    }}
                  >
                    <span className="audio-bar-title">{aud.muted ? '🔇 ' : ''}{aud.name}</span>
                    <div className="waveform-strip">
                      {aud.peaks.map((p, i) => (
                        <span
                          key={i}
                          className="waveform-bar"
                          style={{ height: `${Math.max(18, Math.round(p * 100))}%` }}
                        />
                      ))}
                    </div>
                    {isSelected && (
                      <>
                        <div
                          className="trim-handle thin left"
                          onPointerDown={(e) => {
                            e.stopPropagation()
                            setDragState({
                              kind: 'audio-left',
                              id: aud.id,
                              startX: e.clientX,
                              origStart: aud.trimStart,
                              origEnd: aud.trimEnd,
                              origPos: aud.startTime,
                              speed: 1,
                              maxDur: aud.sourceDuration,
                            })
                          }}
                        >
                          <span className="trim-handle-grip" />
                        </div>
                        <div
                          className="trim-handle thin right"
                          onPointerDown={(e) => {
                            e.stopPropagation()
                            setDragState({
                              kind: 'audio-right',
                              id: aud.id,
                              startX: e.clientX,
                              origStart: aud.trimStart,
                              origEnd: aud.trimEnd,
                              origPos: aud.startTime,
                              speed: 1,
                              maxDur: aud.sourceDuration,
                            })
                          }}
                        >
                          <span className="trim-handle-grip" />
                        </div>
                      </>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* Centered fixed playhead */}
      <div className="playhead-line">
        <div className="playhead-cap" />
      </div>
    </div>
  )
}
