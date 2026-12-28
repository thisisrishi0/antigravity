import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FlipHorizontal2,
  LayoutTemplate,
  Maximize2,
  Mic,
  Minimize2,
  Music,
  Palette,
  PanelTop,
  Plus,
  Ratio,
  RotateCcw,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Square,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react'
import {
  ASPECT_RATIOS,
  BACKGROUND_COLORS,
  BUILTIN_AUDIO_TRACKS,
  CAM_CORNER_PRESETS,
  DEFAULT_STREAM_LAYOUT,
  DEFAULT_TEXT_STYLE,
  FILTER_PRESETS,
  FONT_OPTIONS,
  HOOK_BAR_TEMPLATES,
  SPEED_PRESETS,
  STICKER_BADGES,
  STICKER_EMOJIS,
  STREAM_LAYOUT_OPTIONS,
  TEXT_ANIMATIONS,
  TEXT_COLORS,
  TEXT_STYLE_PRESETS,
  TRANSITIONS,
} from '../data/presets'
import type {
  ActiveTool,
  AspectRatioId,
  AudioClip,
  ColorAdjustments,
  OverlayItem,
  Project,
  SelectionState,
  StreamLayoutConfig,
  TransitionConfig,
  VideoClip,
} from '../types/editor'
import {
  extractAudioPeaks,
  generateSynthAudioClip,
  importAudioFile,
  uid,
} from '../engine/mediaUtils'

interface ToolDockProps {
  project: Project
  currentTime: number
  activeTool: ActiveTool
  selection: SelectionState
  transitionTargetId: string | null
  onSetTool: (tool: ActiveTool) => void
  onSplit: () => void
  onTrimIn: () => void
  onTrimOut: () => void
  onAddMedia: () => void
  onUpdateClip: (id: string, patch: Partial<VideoClip>, recordHistory?: boolean) => void
  onDuplicateClip: (id: string) => void
  onMoveClip: (id: string, dir: -1 | 1) => void
  onDeleteClip: (id: string) => void
  onApplyFilterToAll: (filterId: string) => void
  onApplyAdjustmentsToAll: (adj: ColorAdjustments) => void
  onResetAdjustments: (clipId: string) => void
  onApplyLayoutToAll: (layout: StreamLayoutConfig) => void
  onSetTransition: (clipId: string, tr: TransitionConfig) => void
  onSetAspectRatio: (ratio: AspectRatioId) => void
  onSetBackgroundColor: (color: string) => void
  onAddAudioClip: (clip: AudioClip) => void
  onUpdateAudioClip: (id: string, patch: Partial<AudioClip>, recordHistory?: boolean) => void
  onDeleteAudioClip: (id: string) => void
  onAddOverlay: (item: OverlayItem) => void
  onUpdateOverlay: (id: string, patch: Partial<OverlayItem>, recordHistory?: boolean) => void
  onDuplicateOverlay: (id: string) => void
  onDeleteOverlay: (id: string) => void
  onToast: (msg: string) => void
}

export function ToolDock(props: ToolDockProps) {
  const {
    project,
    currentTime,
    activeTool,
    selection,
    transitionTargetId,
    onSetTool,
    onSplit,
    onTrimIn,
    onTrimOut,
    onAddMedia,
    onUpdateClip,
    onDuplicateClip,
    onMoveClip,
    onDeleteClip,
    onApplyFilterToAll,
    onApplyAdjustmentsToAll,
    onResetAdjustments,
    onApplyLayoutToAll,
    onSetTransition,
    onSetAspectRatio,
    onSetBackgroundColor,
    onAddAudioClip,
    onUpdateAudioClip,
    onDeleteAudioClip,
    onAddOverlay,
    onUpdateOverlay,
    onDuplicateOverlay,
    onDeleteOverlay,
    onToast,
  } = props

  const [editSubTab, setEditSubTab] = useState<'actions' | 'speed' | 'volume'>('actions')
  const [textSubTab, setTextSubTab] = useState<'style' | 'font' | 'anim'>('style')
  const [isRecording, setIsRecording] = useState(false)
  const [recSeconds, setRecSeconds] = useState(0)
  const mediaRecRef = useRef<MediaRecorder | null>(null)
  const recStreamRef = useRef<MediaStream | null>(null)
  const recChunksRef = useRef<BlobPart[]>([])
  const recTimerRef = useRef<number | null>(null)
  const audioInputRef = useRef<HTMLInputElement | null>(null)

  const selectedClip =
    selection.type === 'clip'
      ? project.clips.find((c) => c.id === selection.id) || null
      : project.clips[0] || null
  const selectedClipIndex = selectedClip ? project.clips.findIndex((c) => c.id === selectedClip.id) : -1
  const selectedOverlay =
    selection.type === 'overlay'
      ? project.overlays.find((o) => o.id === selection.id) || null
      : null
  const selectedAudio =
    selection.type === 'audio'
      ? project.audioClips.find((a) => a.id === selection.id) || null
      : null
  const transitionClip = transitionTargetId
    ? project.clips.find((c) => c.id === transitionTargetId) || null
    : selectedClip

  // Cleanup recorder if unmounted
  useEffect(() => {
    return () => {
      if (recTimerRef.current) clearInterval(recTimerRef.current)
      recStreamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const startVoiceover = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onToast('Microphone not available on this device')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      recStreamRef.current = stream
      recChunksRef.current = []
      const rec = new MediaRecorder(stream)
      mediaRecRef.current = rec
      const startAtTime = currentTime
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recChunksRef.current.push(e.data)
      }
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        const blob = new Blob(recChunksRef.current, { type: rec.mimeType || 'audio/webm' })
        if (blob.size > 0) {
          const src = URL.createObjectURL(blob)
          const { duration, peaks } = await extractAudioPeaks(src, 44)
          onAddAudioClip({
            id: uid('aud'),
            name: 'Voiceover',
            src,
            category: 'voiceover',
            sourceDuration: duration,
            trimStart: 0,
            trimEnd: duration,
            startTime: startAtTime,
            volume: 1.15,
            muted: false,
            fadeIn: 0.08,
            fadeOut: 0.15,
            peaks,
          })
        }
      }
      rec.start()
      setIsRecording(true)
      setRecSeconds(0)
      recTimerRef.current = window.setInterval(() => {
        setRecSeconds((s) => s + 0.1)
      }, 100)
    } catch {
      onToast('Mic permission denied')
    }
  }

  const stopVoiceover = () => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current)
      recTimerRef.current = null
    }
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      mediaRecRef.current.stop()
    }
    setIsRecording(false)
  }

  const handleImportAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    onToast('Loading audio…')
    const clip = await importAudioFile(file, currentTime, 'music')
    onAddAudioClip(clip)
  }

  const handleAddNewText = (presetId?: string) => {
    const preset = TEXT_STYLE_PRESETS.find((p) => p.id === presetId) || TEXT_STYLE_PRESETS[0]
    const item: OverlayItem = {
      id: uid('ovr'),
      kind: 'text',
      startTime: currentTime,
      duration: 3,
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotation: 0,
      opacity: 1,
      text: 'Your text',
      textStyle: { ...preset.style },
      animation: 'pop',
    }
    onAddOverlay(item)
  }

  const handleAddStickerBadge = (content: string, bg: string, fg: string) => {
    onAddOverlay({
      id: uid('ovr'),
      kind: 'sticker',
      startTime: currentTime,
      duration: 2.8,
      x: 0.5,
      y: 0.45,
      scale: 1,
      rotation: 0,
      opacity: 1,
      stickerContent: content,
      stickerStyle: 'badge',
      stickerBg: bg,
      stickerFg: fg,
      animation: 'pop',
    })
  }

  const handleAddEmoji = (emoji: string) => {
    onAddOverlay({
      id: uid('ovr'),
      kind: 'sticker',
      startTime: currentTime,
      duration: 2.8,
      x: 0.5,
      y: 0.45,
      scale: 1,
      rotation: 0,
      opacity: 1,
      stickerContent: emoji,
      stickerStyle: 'emoji',
      animation: 'pop',
    })
  }

  // Hidden file input for audio import
  const audioFileInput = (
    <input
      ref={audioInputRef}
      type="file"
      accept="audio/*,.mp3,.m4a,.wav,.aac"
      style={{ display: 'none' }}
      onChange={handleImportAudio}
    />
  )

  if (activeTool === 'root') {
    return (
      <div className="tooldock-container">
        {audioFileInput}
        <nav className="root-toolbar no-scrollbar" aria-label="Editor tools">
          <button
            id="tool-layout"
            type="button"
            className="tool-tab-btn"
            onClick={() => onSetTool('layout')}
          >
            <LayoutTemplate size={20} />
            <span>Layout</span>
          </button>
          <button
            id="tool-edit"
            type="button"
            className="tool-tab-btn"
            onClick={() => {
              setEditSubTab('actions')
              onSetTool('edit')
            }}
          >
            <Scissors size={20} />
            <span>Edit</span>
          </button>
          <button
            id="tool-audio"
            type="button"
            className="tool-tab-btn"
            onClick={() => onSetTool('audio')}
          >
            <Music size={20} />
            <span>Audio</span>
          </button>
          <button
            id="tool-text"
            type="button"
            className="tool-tab-btn"
            onClick={() => onSetTool('text')}
          >
            <Type size={20} />
            <span>Text</span>
          </button>
          <button
            id="tool-stickers"
            type="button"
            className="tool-tab-btn"
            onClick={() => onSetTool('stickers')}
          >
            <Smile size={20} />
            <span>Stickers</span>
          </button>
          <button
            id="tool-filters"
            type="button"
            className="tool-tab-btn"
            onClick={() => onSetTool('filters')}
          >
            <Wand2 size={20} />
            <span>Filters</span>
          </button>
          <button
            id="tool-adjust"
            type="button"
            className="tool-tab-btn"
            onClick={() => onSetTool('adjust')}
          >
            <SlidersHorizontal size={20} />
            <span>Adjust</span>
          </button>
          <button
            id="tool-ratio"
            type="button"
            className="tool-tab-btn"
            onClick={() => onSetTool('ratio')}
          >
            <Ratio size={20} />
            <span>Ratio</span>
          </button>
          <button
            id="tool-add-media"
            type="button"
            className="tool-tab-btn"
            onClick={onAddMedia}
          >
            <Plus size={20} />
            <span>Add Clip</span>
          </button>
        </nav>
      </div>
    )
  }

  const currentLayout: StreamLayoutConfig = selectedClip?.streamLayout || DEFAULT_STREAM_LAYOUT
  const patchLayout = (patch: Partial<StreamLayoutConfig>, recordHistory = true) => {
    if (!selectedClip) return
    onUpdateClip(
      selectedClip.id,
      {
        streamLayout: {
          ...currentLayout,
          ...patch,
          camCrop: patch.camCrop ? { ...patch.camCrop } : { ...currentLayout.camCrop },
          gameCrop: patch.gameCrop ? { ...patch.gameCrop } : { ...currentLayout.gameCrop },
        },
      },
      recordHistory
    )
  }

  return (
    <div className="tooldock-container">
      {audioFileInput}
      <div className="tool-subpanel">
        <div className="subpanel-header">
          <div className="subpanel-title">
            {activeTool === 'layout' && '9:16 Stream Layout'}
            {activeTool === 'edit' && 'Clip Edit'}
            {activeTool === 'audio' && 'Audio & Voiceover'}
            {activeTool === 'text' && 'Text & Captions'}
            {activeTool === 'stickers' && 'Stickers'}
            {activeTool === 'filters' && 'Filters'}
            {activeTool === 'adjust' && 'Adjust Color'}
            {activeTool === 'ratio' && 'Canvas & Ratio'}
            {activeTool === 'transition' && 'Transition'}
          </div>
          <button
            type="button"
            className="subpanel-done"
            onClick={() => onSetTool('root')}
          >
            <Check size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 3 }} />
            Done
          </button>
        </div>

        <div className="subpanel-body no-scrollbar">
          {/* 9:16 STREAMER LAYOUT PANEL */}
          {activeTool === 'layout' && (
            <>
              {!selectedClip ? (
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', textAlign: 'center', padding: 10 }}>
                  Add a stream VOD clip to choose a 9:16 layout.
                </div>
              ) : (
                <>
                  <div className="layout-mode-grid">
                    {STREAM_LAYOUT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        id={`layout-mode-${opt.id}`}
                        type="button"
                        className={`action-chip ${currentLayout.mode === opt.id ? 'active' : ''}`}
                        onClick={() => patchLayout({ mode: opt.id })}
                      >
                        <span style={{ fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{opt.label}</span>
                        <span style={{ fontSize: 9, opacity: 0.78, whiteSpace: 'nowrap' }}>{opt.sublabel}</span>
                      </button>
                    ))}
                  </div>

                  {(currentLayout.mode === 'split-stack' || currentLayout.mode === 'pip') && (
                    <>
                      <div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 5 }}>
                          Facecam Source Corner
                        </div>
                        <div className="action-strip no-scrollbar">
                          {CAM_CORNER_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              className="pill-btn"
                              onClick={() => patchLayout({ camCrop: { ...preset.crop } })}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {currentLayout.mode === 'split-stack' && (
                        <div className="slider-row">
                          <div className="slider-meta">
                            <span className="slider-label">Top Cam Height</span>
                            <span className="slider-value">{Math.round(currentLayout.splitRatio * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            className="studio-slider"
                            min={0.25}
                            max={0.54}
                            step={0.01}
                            value={currentLayout.splitRatio}
                            onChange={(e) => patchLayout({ splitRatio: parseFloat(e.target.value) }, false)}
                          />
                        </div>
                      )}

                      {currentLayout.mode === 'pip' && (
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <button
                            type="button"
                            className={`pill-btn ${currentLayout.pipCorner === 'top-left' ? 'active' : ''}`}
                            onClick={() => patchLayout({ pipCorner: 'top-left' })}
                          >
                            Top Left
                          </button>
                          <button
                            type="button"
                            className={`pill-btn ${currentLayout.pipCorner === 'top-right' ? 'active' : ''}`}
                            onClick={() => patchLayout({ pipCorner: 'top-right' })}
                          >
                            Top Right
                          </button>
                        </div>
                      )}

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <div className="slider-row">
                          <div className="slider-meta">
                            <span className="slider-label">Cam Zoom</span>
                            <span className="slider-value">{currentLayout.camCrop.zoom.toFixed(1)}x</span>
                          </div>
                          <input
                            type="range"
                            className="studio-slider"
                            min={1.1}
                            max={4.5}
                            step={0.05}
                            value={currentLayout.camCrop.zoom}
                            onChange={(e) =>
                              patchLayout({ camCrop: { ...currentLayout.camCrop, zoom: parseFloat(e.target.value) } }, false)
                            }
                          />
                        </div>
                        <div className="slider-row">
                          <div className="slider-meta">
                            <span className="slider-label">Cam X</span>
                            <span className="slider-value">{Math.round(currentLayout.camCrop.x * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            className="studio-slider"
                            min={0}
                            max={1}
                            step={0.01}
                            value={currentLayout.camCrop.x}
                            onChange={(e) =>
                              patchLayout({ camCrop: { ...currentLayout.camCrop, x: parseFloat(e.target.value) } }, false)
                            }
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <div className="slider-row">
                          <div className="slider-meta">
                            <span className="slider-label">Cam Y</span>
                            <span className="slider-value">{Math.round(currentLayout.camCrop.y * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            className="studio-slider"
                            min={0}
                            max={1}
                            step={0.01}
                            value={currentLayout.camCrop.y}
                            onChange={(e) =>
                              patchLayout({ camCrop: { ...currentLayout.camCrop, y: parseFloat(e.target.value) } }, false)
                            }
                          />
                        </div>
                        <div className="slider-row">
                          <div className="slider-meta">
                            <span className="slider-label">Game Pan X</span>
                            <span className="slider-value">{Math.round(currentLayout.gameCrop.x * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            className="studio-slider"
                            min={0}
                            max={1}
                            step={0.01}
                            value={currentLayout.gameCrop.x}
                            onChange={(e) =>
                              patchLayout({ gameCrop: { ...currentLayout.gameCrop, x: parseFloat(e.target.value) } }, false)
                            }
                          />
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 5 }}>
                          {currentLayout.mode === 'pip' ? 'Cam Border Color' : 'Divider Line Color'}
                        </div>
                        <div className="color-row no-scrollbar">
                          <button
                            type="button"
                            className={`color-dot none ${currentLayout.dividerColor === 'transparent' ? 'active' : ''}`}
                            onClick={() => patchLayout({ dividerColor: 'transparent' })}
                          />
                          {['#00d4e6', '#ffffff', '#fb7185', '#fde047', '#4ade80', '#000000'].map((col) => (
                            <button
                              key={col}
                              type="button"
                              className={`color-dot ${currentLayout.dividerColor === col ? 'active' : ''}`}
                              style={{ background: col }}
                              onClick={() => patchLayout({ dividerColor: col })}
                            />
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {(currentLayout.mode === 'blur-bg' || currentLayout.mode === 'single') && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div className="slider-row">
                        <div className="slider-meta">
                          <span className="slider-label">Focus X</span>
                          <span className="slider-value">{Math.round(currentLayout.gameCrop.x * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          className="studio-slider"
                          min={0}
                          max={1}
                          step={0.01}
                          value={currentLayout.gameCrop.x}
                          onChange={(e) =>
                            patchLayout({ gameCrop: { ...currentLayout.gameCrop, x: parseFloat(e.target.value) } }, false)
                          }
                        />
                      </div>
                      <div className="slider-row">
                        <div className="slider-meta">
                          <span className="slider-label">Zoom</span>
                          <span className="slider-value">{currentLayout.gameCrop.zoom.toFixed(1)}x</span>
                        </div>
                        <input
                          type="range"
                          className="studio-slider"
                          min={1}
                          max={2.4}
                          step={0.05}
                          value={currentLayout.gameCrop.zoom}
                          onChange={(e) =>
                            patchLayout({ gameCrop: { ...currentLayout.gameCrop, zoom: parseFloat(e.target.value) } }, false)
                          }
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    className="pill-btn outline-accent"
                    onClick={() => onApplyLayoutToAll(currentLayout)}
                  >
                    Apply layout to all clips
                  </button>
                </>
              )}
            </>
          )}

          {/* EDIT PANEL */}
          {activeTool === 'edit' && (
            <>
              {!selectedClip ? (
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', textAlign: 'center', padding: 10 }}>
                  Add or tap a clip on the timeline to edit it.
                </div>
              ) : (
                <>
                  <div className="action-strip no-scrollbar">
                    <button
                      type="button"
                      className={`action-chip ${editSubTab === 'actions' ? 'active' : ''}`}
                      onClick={() => setEditSubTab('actions')}
                    >
                      <Scissors size={16} />
                      <span>Clip</span>
                    </button>
                    <button
                      type="button"
                      className={`action-chip ${editSubTab === 'speed' ? 'active' : ''}`}
                      onClick={() => setEditSubTab('speed')}
                    >
                      <Sparkles size={16} />
                      <span>Speed {selectedClip.speed}x</span>
                    </button>
                    <button
                      type="button"
                      className={`action-chip ${editSubTab === 'volume' ? 'active' : ''}`}
                      onClick={() => setEditSubTab('volume')}
                    >
                      {selectedClip.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                      <span>Audio</span>
                    </button>
                  </div>

                  {editSubTab === 'actions' && (
                    <div className="action-strip no-scrollbar">
                      <button type="button" className="action-chip" onClick={onSplit}>
                        <Scissors size={16} />
                        <span>Split</span>
                      </button>
                      <button type="button" className="action-chip" onClick={onTrimIn}>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 15, fontWeight: 800 }}>[</span>
                        <span>Trim In</span>
                      </button>
                      <button type="button" className="action-chip" onClick={onTrimOut}>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 15, fontWeight: 800 }}>]</span>
                        <span>Trim Out</span>
                      </button>
                      <button
                        type="button"
                        className="action-chip"
                        onClick={() => onUpdateClip(selectedClip.id, { fitMode: selectedClip.fitMode === 'cover' ? 'contain' : 'cover' })}
                      >
                        {selectedClip.fitMode === 'cover' ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                        <span>{selectedClip.fitMode === 'cover' ? 'Fit' : 'Fill'}</span>
                      </button>
                      <button
                        type="button"
                        className="action-chip"
                        onClick={() => onUpdateClip(selectedClip.id, { rotation: (selectedClip.rotation + 90) % 360 })}
                      >
                        <RotateCw size={16} />
                        <span>Rotate</span>
                      </button>
                      <button
                        type="button"
                        className="action-chip"
                        onClick={() => onUpdateClip(selectedClip.id, { flipH: !selectedClip.flipH })}
                      >
                        <FlipHorizontal2 size={16} />
                        <span>Flip</span>
                      </button>
                      <button
                        type="button"
                        className="action-chip"
                        disabled={selectedClipIndex <= 0}
                        onClick={() => onMoveClip(selectedClip.id, -1)}
                      >
                        <ArrowLeft size={16} />
                        <span>Left</span>
                      </button>
                      <button
                        type="button"
                        className="action-chip"
                        disabled={selectedClipIndex < 0 || selectedClipIndex >= project.clips.length - 1}
                        onClick={() => onMoveClip(selectedClip.id, 1)}
                      >
                        <ArrowRight size={16} />
                        <span>Right</span>
                      </button>
                      <button
                        type="button"
                        className="action-chip"
                        onClick={() => onDuplicateClip(selectedClip.id)}
                      >
                        <Copy size={16} />
                        <span>Copy</span>
                      </button>
                      <button
                        type="button"
                        className="action-chip danger"
                        onClick={() => onDeleteClip(selectedClip.id)}
                      >
                        <Trash2 size={16} />
                        <span>Delete</span>
                      </button>
                    </div>
                  )}

                  {editSubTab === 'speed' && (
                    <>
                      <div className="action-strip no-scrollbar">
                        {SPEED_PRESETS.map((sp) => (
                          <button
                            key={sp}
                            type="button"
                            className={`pill-btn ${selectedClip.speed === sp ? 'active' : ''}`}
                            onClick={() => onUpdateClip(selectedClip.id, { speed: sp })}
                          >
                            {sp}x
                          </button>
                        ))}
                      </div>
                      <div className="slider-row">
                        <div className="slider-meta">
                          <span className="slider-label">Playback speed</span>
                          <span className="slider-value">{selectedClip.speed.toFixed(2)}x</span>
                        </div>
                        <input
                          type="range"
                          className="studio-slider"
                          min={0.25}
                          max={4}
                          step={0.05}
                          value={selectedClip.speed}
                          onChange={(e) => onUpdateClip(selectedClip.id, { speed: parseFloat(e.target.value) }, false)}
                        />
                      </div>
                    </>
                  )}

                  {editSubTab === 'volume' && (
                    <>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className={`pill-btn ${selectedClip.muted ? 'active' : ''}`}
                          onClick={() => onUpdateClip(selectedClip.id, { muted: !selectedClip.muted })}
                        >
                          {selectedClip.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                          <span>{selectedClip.muted ? 'Unmute Clip' : 'Mute Clip'}</span>
                        </button>
                        {selectedClip.mediaType === 'image' && (
                          <button
                            type="button"
                            className={`pill-btn ${selectedClip.kenBurns !== false ? 'active' : ''}`}
                            onClick={() => onUpdateClip(selectedClip.id, { kenBurns: selectedClip.kenBurns === false })}
                          >
                            <span>Ken Burns Motion</span>
                          </button>
                        )}
                      </div>
                      <div className="slider-row">
                        <div className="slider-meta">
                          <span className="slider-label">Clip volume</span>
                          <span className="slider-value">{Math.round(selectedClip.volume * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          className="studio-slider"
                          min={0}
                          max={2}
                          step={0.05}
                          value={selectedClip.volume}
                          onChange={(e) => onUpdateClip(selectedClip.id, { volume: parseFloat(e.target.value), muted: false }, false)}
                        />
                      </div>
                    </>
                  )}
                </>
              )}
            </>
          )}

          {/* AUDIO PANEL */}
          {activeTool === 'audio' && (
            <>
              {selectedAudio && (
                <div style={{ padding: 10, borderRadius: 12, background: 'var(--bg-control)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700 }}>{selectedAudio.name}</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => onUpdateAudioClip(selectedAudio.id, { muted: !selectedAudio.muted })}
                      >
                        {selectedAudio.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ color: '#f87171' }}
                        onClick={() => onDeleteAudioClip(selectedAudio.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                  <div className="slider-row">
                    <div className="slider-meta">
                      <span className="slider-label">Volume</span>
                      <span className="slider-value">{Math.round(selectedAudio.volume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      className="studio-slider"
                      min={0}
                      max={2}
                      step={0.05}
                      value={selectedAudio.volume}
                      onChange={(e) => onUpdateAudioClip(selectedAudio.id, { volume: parseFloat(e.target.value) }, false)}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div className="slider-row">
                      <div className="slider-meta">
                        <span className="slider-label">Fade in</span>
                        <span className="slider-value">{selectedAudio.fadeIn.toFixed(1)}s</span>
                      </div>
                      <input
                        type="range"
                        className="studio-slider"
                        min={0}
                        max={2}
                        step={0.1}
                        value={selectedAudio.fadeIn}
                        onChange={(e) => onUpdateAudioClip(selectedAudio.id, { fadeIn: parseFloat(e.target.value) }, false)}
                      />
                    </div>
                    <div className="slider-row">
                      <div className="slider-meta">
                        <span className="slider-label">Fade out</span>
                        <span className="slider-value">{selectedAudio.fadeOut.toFixed(1)}s</span>
                      </div>
                      <input
                        type="range"
                        className="studio-slider"
                        min={0}
                        max={2}
                        step={0.1}
                        value={selectedAudio.fadeOut}
                        onChange={(e) => onUpdateAudioClip(selectedAudio.id, { fadeOut: parseFloat(e.target.value) }, false)}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Voiceover Recorder */}
              <div className="vo-card">
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>
                    {isRecording ? `Recording… ${recSeconds.toFixed(1)}s` : 'Record Voiceover'}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {isRecording ? 'Tap stop to place on timeline' : 'Starts at current playhead position'}
                  </div>
                </div>
                <button
                  type="button"
                  className={`vo-rec-btn ${isRecording ? 'recording' : ''}`}
                  onClick={isRecording ? stopVoiceover : startVoiceover}
                  aria-label={isRecording ? 'Stop recording' : 'Start voiceover recording'}
                >
                  {isRecording ? <Square size={16} fill="#fff" /> : <Mic size={19} />}
                </button>
              </div>

              <button
                type="button"
                className="pill-btn outline-accent"
                onClick={() => audioInputRef.current?.click()}
              >
                <Upload size={14} />
                <span>Import MP3 / M4A / WAV from iPhone</span>
              </button>

              <div className="audio-lib-list">
                {BUILTIN_AUDIO_TRACKS.map((track) => (
                  <div key={track.id} className="audio-lib-item">
                    <div className="audio-lib-info">
                      <span className="audio-lib-name">{track.name}</span>
                      <span className="audio-lib-mood">{track.mood} · Built-in</span>
                    </div>
                    <button
                      type="button"
                      className="pill-btn"
                      onClick={() => {
                        const clip = generateSynthAudioClip(
                          track.name,
                          track.duration,
                          track.bpm,
                          track.style,
                          currentTime
                        )
                        onAddAudioClip(clip)
                      }}
                    >
                      <Plus size={13} />
                      <span>Use</span>
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* TEXT PANEL */}
          {activeTool === 'text' && (
            <>
              <div className="action-strip no-scrollbar">
                <button
                  type="button"
                  className="pill-btn active"
                  onClick={() => handleAddNewText()}
                >
                  <Plus size={14} />
                  <span>Add Text</span>
                </button>
                <button
                  type="button"
                  className="pill-btn outline-accent"
                  onClick={() => {
                    const preset = TEXT_STYLE_PRESETS.find((p) => p.id === 'cyan-pill') || TEXT_STYLE_PRESETS[0]
                    onAddOverlay({
                      id: uid('ovr'),
                      kind: 'text',
                      startTime: 0,
                      duration: Math.max(3, project.clips.reduce((acc, c) => acc + (c.trimEnd - c.trimStart) / c.speed, 0)),
                      x: 0.5,
                      y: 0.38,
                      scale: 0.88,
                      rotation: 0,
                      opacity: 1,
                      text: HOOK_BAR_TEMPLATES[0],
                      textStyle: { ...preset.style, fontSize: 44 },
                      animation: 'pop',
                    })
                  }}
                >
                  <PanelTop size={14} />
                  <span>Hook Bar</span>
                </button>
                {selectedOverlay?.kind === 'text' && (
                  <>
                    <button
                      type="button"
                      className="icon-btn filled"
                      onClick={() => onDuplicateOverlay(selectedOverlay.id)}
                      title="Duplicate"
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn filled"
                      style={{ color: '#f87171' }}
                      onClick={() => onDeleteOverlay(selectedOverlay.id)}
                      title="Delete"
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
              </div>

              {selectedOverlay?.kind === 'text' && (
                <div className="action-strip no-scrollbar">
                  {HOOK_BAR_TEMPLATES.map((hook) => (
                    <button
                      key={hook}
                      type="button"
                      className="pill-btn"
                      onClick={() => onUpdateOverlay(selectedOverlay.id, { text: hook })}
                    >
                      {hook}
                    </button>
                  ))}
                </div>
              )}

              {selectedOverlay?.kind === 'text' ? (
                <>
                  <input
                    id="text-overlay-input"
                    type="text"
                    className="studio-input"
                    value={selectedOverlay.text || ''}
                    placeholder="Type caption text…"
                    onChange={(e) => onUpdateOverlay(selectedOverlay.id, { text: e.target.value }, false)}
                  />

                  <div className="action-strip no-scrollbar">
                    <button
                      type="button"
                      className={`pill-btn ${textSubTab === 'style' ? 'active' : ''}`}
                      onClick={() => setTextSubTab('style')}
                    >
                      <Palette size={13} />
                      <span>Style</span>
                    </button>
                    <button
                      type="button"
                      className={`pill-btn ${textSubTab === 'font' ? 'active' : ''}`}
                      onClick={() => setTextSubTab('font')}
                    >
                      <Type size={13} />
                      <span>Font</span>
                    </button>
                    <button
                      type="button"
                      className={`pill-btn ${textSubTab === 'anim' ? 'active' : ''}`}
                      onClick={() => setTextSubTab('anim')}
                    >
                      <Sparkles size={13} />
                      <span>Motion</span>
                    </button>
                  </div>

                  {textSubTab === 'style' && (
                    <>
                      <div className="action-strip no-scrollbar">
                        {TEXT_STYLE_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            className="pill-btn"
                            onClick={() =>
                              onUpdateOverlay(selectedOverlay.id, {
                                textStyle: { ...preset.style },
                              })
                            }
                          >
                            {preset.name}
                          </button>
                        ))}
                      </div>
                      <div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 5 }}>Text Color</div>
                        <div className="color-row no-scrollbar">
                          {TEXT_COLORS.map((col) => (
                            <button
                              key={col}
                              type="button"
                              className={`color-dot ${selectedOverlay.textStyle?.color === col ? 'active' : ''}`}
                              style={{ background: col }}
                              onClick={() =>
                                onUpdateOverlay(selectedOverlay.id, {
                                  textStyle: { ...(selectedOverlay.textStyle || DEFAULT_TEXT_STYLE), color: col },
                                })
                              }
                            />
                          ))}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 5 }}>Background Box</div>
                        <div className="color-row no-scrollbar">
                          <button
                            type="button"
                            className={`color-dot none ${!selectedOverlay.textStyle?.bgColor ? 'active' : ''}`}
                            onClick={() =>
                              onUpdateOverlay(selectedOverlay.id, {
                                textStyle: { ...(selectedOverlay.textStyle || DEFAULT_TEXT_STYLE), bgColor: null },
                              })
                            }
                          />
                          {TEXT_COLORS.map((col) => (
                            <button
                              key={`bg-${col}`}
                              type="button"
                              className={`color-dot ${selectedOverlay.textStyle?.bgColor === col ? 'active' : ''}`}
                              style={{ background: col }}
                              onClick={() =>
                                onUpdateOverlay(selectedOverlay.id, {
                                  textStyle: { ...(selectedOverlay.textStyle || DEFAULT_TEXT_STYLE), bgColor: col, bgOpacity: 0.9 },
                                })
                              }
                            />
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {textSubTab === 'font' && (
                    <>
                      <div className="action-strip no-scrollbar">
                        {FONT_OPTIONS.map((f) => (
                          <button
                            key={f.name}
                            type="button"
                            className={`pill-btn ${selectedOverlay.textStyle?.fontFamily === f.family ? 'active' : ''}`}
                            style={{ fontFamily: f.family }}
                            onClick={() =>
                              onUpdateOverlay(selectedOverlay.id, {
                                textStyle: { ...(selectedOverlay.textStyle || DEFAULT_TEXT_STYLE), fontFamily: f.family },
                              })
                            }
                          >
                            {f.name}
                          </button>
                        ))}
                      </div>
                      <div className="slider-row">
                        <div className="slider-meta">
                          <span className="slider-label">Text size</span>
                          <span className="slider-value">{Math.round(selectedOverlay.scale * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          className="studio-slider"
                          min={0.4}
                          max={2.4}
                          step={0.05}
                          value={selectedOverlay.scale}
                          onChange={(e) => onUpdateOverlay(selectedOverlay.id, { scale: parseFloat(e.target.value) }, false)}
                        />
                      </div>
                    </>
                  )}

                  {textSubTab === 'anim' && (
                    <>
                      <div className="action-strip no-scrollbar">
                        {TEXT_ANIMATIONS.map((an) => (
                          <button
                            key={an.id}
                            type="button"
                            className={`pill-btn ${selectedOverlay.animation === an.id ? 'active' : ''}`}
                            onClick={() => onUpdateOverlay(selectedOverlay.id, { animation: an.id })}
                          >
                            {an.name}
                          </button>
                        ))}
                      </div>
                      <div className="slider-row">
                        <div className="slider-meta">
                          <span className="slider-label">Duration</span>
                          <span className="slider-value">{selectedOverlay.duration.toFixed(1)}s</span>
                        </div>
                        <input
                          type="range"
                          className="studio-slider"
                          min={0.5}
                          max={12}
                          step={0.1}
                          value={selectedOverlay.duration}
                          onChange={(e) => onUpdateOverlay(selectedOverlay.id, { duration: parseFloat(e.target.value) }, false)}
                        />
                      </div>
                    </>
                  )}
                </>
              ) : (
                <div className="action-strip no-scrollbar">
                  {TEXT_STYLE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className="pill-btn"
                      onClick={() => handleAddNewText(preset.id)}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {/* STICKERS PANEL */}
          {activeTool === 'stickers' && (
            <>
              {selectedOverlay?.kind === 'sticker' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div className="slider-row" style={{ flex: 1 }}>
                    <div className="slider-meta">
                      <span className="slider-label">Scale</span>
                      <span className="slider-value">{Math.round(selectedOverlay.scale * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      className="studio-slider"
                      min={0.4}
                      max={2.6}
                      step={0.05}
                      value={selectedOverlay.scale}
                      onChange={(e) => onUpdateOverlay(selectedOverlay.id, { scale: parseFloat(e.target.value) }, false)}
                    />
                  </div>
                  <button
                    type="button"
                    className="icon-btn filled"
                    style={{ color: '#f87171' }}
                    onClick={() => onDeleteOverlay(selectedOverlay.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              )}

              <div className="sticker-badges no-scrollbar">
                {STICKER_BADGES.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className="sticker-badge-btn"
                    style={{ background: b.bg, color: b.fg }}
                    onClick={() => handleAddStickerBadge(b.content, b.bg, b.fg)}
                  >
                    {b.content}
                  </button>
                ))}
              </div>

              <div className="emoji-grid">
                {STICKER_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className="emoji-btn"
                    onClick={() => handleAddEmoji(emoji)}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* FILTERS PANEL */}
          {activeTool === 'filters' && (
            <>
              {!selectedClip ? (
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Add a clip first to apply filters.</div>
              ) : (
                <>
                  <div className="filter-strip no-scrollbar">
                    {FILTER_PRESETS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={`filter-card ${selectedClip.filterId === f.id ? 'active' : ''}`}
                        onClick={() => onUpdateClip(selectedClip.id, { filterId: f.id })}
                      >
                        <div
                          className="filter-swatch"
                          style={{ background: f.previewGradient }}
                        />
                        <span className="filter-name">{f.name}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="pill-btn outline-accent"
                    onClick={() => onApplyFilterToAll(selectedClip.filterId)}
                  >
                    Apply filter to all clips
                  </button>
                </>
              )}
            </>
          )}

          {/* ADJUST PANEL */}
          {activeTool === 'adjust' && (
            <>
              {!selectedClip ? (
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Add a clip first to color grade.</div>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
                    <button
                      type="button"
                      className="pill-btn"
                      onClick={() => onResetAdjustments(selectedClip.id)}
                    >
                      <RotateCcw size={13} />
                      <span>Reset</span>
                    </button>
                    <button
                      type="button"
                      className="pill-btn outline-accent"
                      onClick={() => onApplyAdjustmentsToAll(selectedClip.adjustments)}
                    >
                      Apply to all clips
                    </button>
                  </div>
                  {(
                    [
                      { key: 'brightness', label: 'Brightness', min: -100, max: 100 },
                      { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
                      { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
                      { key: 'temperature', label: 'Warmth', min: -100, max: 100 },
                      { key: 'fade', label: 'Fade', min: 0, max: 100 },
                      { key: 'vignette', label: 'Vignette', min: 0, max: 100 },
                    ] as { key: keyof ColorAdjustments; label: string; min: number; max: number }[]
                  ).map((item) => (
                    <div key={item.key} className="slider-row">
                      <div className="slider-meta">
                        <span className="slider-label">{item.label}</span>
                        <span className="slider-value">{selectedClip.adjustments[item.key]}</span>
                      </div>
                      <input
                        type="range"
                        className="studio-slider"
                        min={item.min}
                        max={item.max}
                        step={1}
                        value={selectedClip.adjustments[item.key]}
                        onChange={(e) =>
                          onUpdateClip(
                            selectedClip.id,
                            {
                              adjustments: {
                                ...selectedClip.adjustments,
                                [item.key]: parseInt(e.target.value, 10),
                              },
                            },
                            false
                          )
                        }
                      />
                    </div>
                  ))}
                </>
              )}
            </>
          )}

          {/* RATIO PANEL */}
          {activeTool === 'ratio' && (
            <>
              <div className="action-strip no-scrollbar">
                {ASPECT_RATIOS.map((ar) => (
                  <button
                    key={ar.id}
                    type="button"
                    className={`action-chip ${project.aspectRatio === ar.id ? 'active' : ''}`}
                    style={{ minWidth: 82 }}
                    onClick={() => onSetAspectRatio(ar.id)}
                  >
                    <span style={{ fontSize: 13, fontWeight: 800 }}>{ar.label}</span>
                    <span style={{ fontSize: 10, opacity: 0.78 }}>{ar.sublabel}</span>
                  </button>
                ))}
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 6 }}>Canvas Background</div>
                <div className="color-row no-scrollbar">
                  {BACKGROUND_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      className={`color-dot ${project.backgroundColor === col ? 'active' : ''}`}
                      style={{ background: col }}
                      onClick={() => onSetBackgroundColor(col)}
                    />
                  ))}
                </div>
              </div>
            </>
          )}

          {/* TRANSITION PANEL */}
          {activeTool === 'transition' && (
            <>
              {!transitionClip ? (
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Select a clip boundary to add a transition.</div>
              ) : (
                <>
                  <div className="action-strip no-scrollbar">
                    {TRANSITIONS.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        className={`action-chip ${transitionClip.transitionIn.type === tr.id ? 'active' : ''}`}
                        style={{ minWidth: 72 }}
                        onClick={() =>
                          onSetTransition(transitionClip.id, {
                            ...transitionClip.transitionIn,
                            type: tr.id,
                          })
                        }
                      >
                        <span style={{ fontSize: 13, fontWeight: 700 }}>{tr.badge}</span>
                        <span>{tr.name}</span>
                      </button>
                    ))}
                  </div>
                  <div className="slider-row">
                    <div className="slider-meta">
                      <span className="slider-label">Duration</span>
                      <span className="slider-value">{transitionClip.transitionIn.duration.toFixed(2)}s</span>
                    </div>
                    <input
                      type="range"
                      className="studio-slider"
                      min={0.15}
                      max={1.4}
                      step={0.05}
                      value={transitionClip.transitionIn.duration}
                      onChange={(e) =>
                        onSetTransition(transitionClip.id, {
                          ...transitionClip.transitionIn,
                          duration: parseFloat(e.target.value),
                        })
                      }
                    />
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* Dismiss quick X for desktop keyboard users if needed */}
        <button type="button" style={{ display: 'none' }} aria-hidden="true">
          <X size={12} />
        </button>
      </div>
    </div>
  )
}
