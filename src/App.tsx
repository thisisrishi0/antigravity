import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeft,
  Download,
  Pause,
  Play,
  Redo2,
  Scissors,
  Undo2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { ExportModal } from './components/ExportModal'
import { HomeScreen } from './components/HomeScreen'
import { PreviewStage } from './components/PreviewStage'
import { Timeline } from './components/Timeline'
import { ToolDock } from './components/ToolDock'
import {
  computeClipSpans,
  formatTime,
  getAudioClipDuration,
  getProjectDuration,
  importMediaFile,
} from './engine/mediaUtils'
import { createMediaCache, getOrCreateVideo } from './engine/renderer'
import { useEditorStore } from './store/useEditorStore'

export function App() {
  const store = useEditorStore()
  const { state, project } = store
  const [showExport, setShowExport] = useState(false)
  const [transitionTargetId, setTransitionTargetId] = useState<string | null>(null)
  const mediaInputRef = useRef<HTMLInputElement | null>(null)
  const pendingNewProjectRef = useRef(false)
  const mediaCache = useMemo(() => createMediaCache(), [])
  const playbackClockRef = useRef<{ startedAt: number; startTime: number }>({ startedAt: 0, startTime: 0 })

  const totalDuration = useMemo(() => getProjectDuration(project), [project])

  // Keep HTMLMediaElements synced with playback state & currentTime
  useEffect(() => {
    const spans = computeClipSpans(project.clips)
    const activeSpan = spans.find((s) => state.currentTime >= s.start && state.currentTime < s.end)

    // Sync video clips
    for (const sp of spans) {
      if (sp.clip.mediaType !== 'video') continue
      const vid = getOrCreateVideo(mediaCache, sp.clip)
      const isCurrent = activeSpan?.clip.id === sp.clip.id
      vid.volume = Math.max(0, Math.min(1, sp.clip.volume))
      vid.muted = state.isMuted || sp.clip.muted || !isCurrent
      vid.playbackRate = Math.max(0.25, Math.min(4, sp.clip.speed))

      if (isCurrent) {
        const target = Math.min(
          sp.clip.trimEnd,
          sp.clip.trimStart + (state.currentTime - sp.start) * sp.clip.speed
        )
        if (!state.isPlaying) {
          if (!vid.paused) vid.pause()
          if (Math.abs(vid.currentTime - target) > 0.08) {
            try {
              vid.currentTime = Math.max(0, target)
            } catch {
              // ignore seek before metadata
            }
          }
        } else {
          if (Math.abs(vid.currentTime - target) > 0.28) {
            try {
              vid.currentTime = Math.max(0, target)
            } catch {
              // ignore
            }
          }
          if (vid.paused) vid.play().catch(() => {})
        }
      } else if (!vid.paused) {
        vid.pause()
      }
    }

    // Sync audio clips (music, voiceover, SFX)
    for (const aud of project.audioClips) {
      let el = mediaCache.audios.get(aud.id)
      if (!el || el.getAttribute('data-src') !== aud.src) {
        el = new Audio(aud.src)
        el.setAttribute('data-src', aud.src)
        el.preload = 'auto'
        mediaCache.audios.set(aud.id, el)
      }
      const dur = getAudioClipDuration(aud)
      const local = state.currentTime - aud.startTime
      const isActive = local >= 0 && local < dur

      if (state.isPlaying && isActive && !aud.muted && !state.isMuted) {
        const fadeInGain = aud.fadeIn > 0.01 ? Math.min(1, local / aud.fadeIn) : 1
        const fadeOutGain = aud.fadeOut > 0.01 ? Math.min(1, (dur - local) / aud.fadeOut) : 1
        el.volume = Math.max(0, Math.min(1, aud.volume * fadeInGain * fadeOutGain))
        const target = aud.trimStart + local
        if (Math.abs(el.currentTime - target) > 0.22) {
          try {
            el.currentTime = target
          } catch {
            // ignore
          }
        }
        if (el.paused) el.play().catch(() => {})
      } else if (!el.paused) {
        el.pause()
      }
    }
  }, [project.clips, project.audioClips, state.currentTime, state.isPlaying, state.isMuted, mediaCache])

  // Master playback RAF clock
  useEffect(() => {
    if (!state.isPlaying) return
    const dur = Math.max(totalDuration, 0.1)
    const startAt = state.currentTime >= dur - 0.05 ? 0 : state.currentTime
    playbackClockRef.current = { startedAt: performance.now(), startTime: startAt }

    let rafId = 0
    const step = () => {
      const elapsed = (performance.now() - playbackClockRef.current.startedAt) / 1000
      const next = playbackClockRef.current.startTime + elapsed
      if (next >= dur) {
        store.setTime(dur)
        store.setPlaying(false)
        return
      }
      store.setTime(next)
      rafId = requestAnimationFrame(step)
    }
    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.isPlaying, totalDuration])

  // Keyboard shortcuts for desktop preview convenience
  useEffect(() => {
    if (state.screen !== 'editor' || showExport) return
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.code === 'Space') {
        e.preventDefault()
        store.setPlaying(!state.isPlaying)
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) store.redo()
        else store.undo()
      } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        store.splitAtPlayhead()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [state.screen, state.isPlaying, showExport, store])

  const triggerMediaPicker = useCallback((forNewProject = false) => {
    pendingNewProjectRef.current = forNewProject
    mediaInputRef.current?.click()
  }, [])

  const handleMediaFilesPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length === 0) return

    store.toast(`Importing ${files.length} ${files.length === 1 ? 'file' : 'files'}…`)
    const clips = await Promise.all(files.map((f) => importMediaFile(f)))

    if (pendingNewProjectRef.current || state.screen === 'home') {
      store.openNewProject(clips, clips[0]?.name || 'My Edit')
    } else {
      store.addClips(clips)
    }
    pendingNewProjectRef.current = false
  }

  const togglePlay = () => {
    if (project.clips.length === 0) return
    if (!state.isPlaying && state.currentTime >= totalDuration - 0.05) {
      store.setTime(0)
    }
    store.setPlaying(!state.isPlaying)
  }

  return (
    <div className="app-shell">
      <input
        ref={mediaInputRef}
        type="file"
        accept="video/*,image/*"
        multiple
        style={{ display: 'none' }}
        onChange={handleMediaFilesPicked}
      />

      {state.toast && (
        <div key={state.toast.id} className="toast-banner">
          {state.toast.message}
        </div>
      )}

      {state.screen === 'home' ? (
        <HomeScreen
          recentProjects={state.recentProjects}
          onCreateNew={() => triggerMediaPicker(true)}
          onTryDemo={store.openDemoProject}
          onOpenEmpty={() => store.openNewProject([], 'Untitled Edit')}
          onDeleteRecent={store.deleteRecent}
        />
      ) : (
        <div className="editor-screen">
          {/* Top Header Bar */}
          <header className="editor-topbar">
            <div className="topbar-left">
              <button
                id="btn-go-home"
                type="button"
                className="icon-btn"
                aria-label="Back to projects"
                onClick={store.goHome}
              >
                <ChevronLeft size={22} />
              </button>
              <input
                type="text"
                className="project-name-input"
                value={project.name}
                aria-label="Project name"
                onChange={(e) => store.renameProject(e.target.value)}
              />
            </div>

            <div className="topbar-right">
              <button
                type="button"
                className="ratio-pill"
                onClick={() => store.setTool(state.activeTool === 'ratio' ? 'root' : 'ratio')}
                title="Aspect ratio"
              >
                {project.aspectRatio}
              </button>
              <button
                id="btn-undo"
                type="button"
                className="icon-btn"
                disabled={!store.canUndo}
                aria-label="Undo"
                onClick={store.undo}
              >
                <Undo2 size={17} />
              </button>
              <button
                id="btn-redo"
                type="button"
                className="icon-btn"
                disabled={!store.canRedo}
                aria-label="Redo"
                onClick={store.redo}
              >
                <Redo2 size={17} />
              </button>
              <button
                id="btn-open-export"
                type="button"
                className="export-btn"
                onClick={() => {
                  store.setPlaying(false)
                  setShowExport(true)
                }}
              >
                <Download size={14} />
                <span>Export</span>
              </button>
            </div>
          </header>

          {/* Live Compositor Preview Stage */}
          <PreviewStage
            project={project}
            currentTime={state.currentTime}
            isPlaying={state.isPlaying}
            activeTool={state.activeTool}
            selection={state.selection}
            mediaCache={mediaCache}
            onSelectOverlay={(id) =>
              store.setSelection(id ? { type: 'overlay', id } : { type: null, id: null })
            }
            onUpdateOverlay={store.updateOverlay}
            onDuplicateOverlay={store.duplicateOverlay}
            onDeleteOverlay={store.deleteOverlay}
            onUpdateClip={store.updateClip}
            onTogglePlay={togglePlay}
            onAddMedia={() => triggerMediaPicker(false)}
            onEditTextOverlay={(id) => {
              store.setSelection({ type: 'overlay', id })
              store.setTool('text')
            }}
          />

          {/* Transport Bar */}
          <div className="transport-bar">
            <div className="transport-time tabular-nums">
              <span className="current">{formatTime(state.currentTime)}</span>
              <span className="total">/ {formatTime(totalDuration)}</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                id="btn-quick-split"
                type="button"
                className="icon-btn"
                title="Split at playhead"
                onClick={store.splitAtPlayhead}
                disabled={project.clips.length === 0}
              >
                <Scissors size={16} />
              </button>
              <button
                id="btn-play-pause"
                type="button"
                className="play-btn"
                aria-label={state.isPlaying ? 'Pause' : 'Play'}
                onClick={togglePlay}
              >
                {state.isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" style={{ marginLeft: 2 }} />}
              </button>
              <button
                type="button"
                className="icon-btn"
                title={state.isMuted ? 'Unmute' : 'Mute'}
                onClick={store.toggleMute}
              >
                {state.isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
            </div>

            <div className="transport-right">
              <button
                type="button"
                className="icon-btn"
                aria-label="Zoom out timeline"
                onClick={() => store.setZoom(state.zoom - 18)}
              >
                <ZoomOut size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Zoom in timeline"
                onClick={() => store.setZoom(state.zoom + 18)}
              >
                <ZoomIn size={15} />
              </button>
            </div>
          </div>

          {/* Multi-track Touch Timeline */}
          <Timeline
            project={project}
            currentTime={state.currentTime}
            isPlaying={state.isPlaying}
            zoom={state.zoom}
            selection={state.selection}
            onSeek={store.setTime}
            onSetPlaying={store.setPlaying}
            onSetZoom={store.setZoom}
            onSelect={store.setSelection}
            onUpdateClip={store.updateClip}
            onUpdateAudio={store.updateAudioClip}
            onUpdateOverlay={store.updateOverlay}
            onOpenTransition={(clipId) => {
              setTransitionTargetId(clipId)
              store.setSelection({ type: 'clip', id: clipId })
              store.setTool('transition')
            }}
            onOpenAddMedia={() => triggerMediaPicker(false)}
            onOpenAddAudio={() => store.setTool('audio')}
            onOpenAddText={() => store.setTool('text')}
          />

          {/* Contextual Bottom Tool Dock */}
          <ToolDock
            project={project}
            currentTime={state.currentTime}
            activeTool={state.activeTool}
            selection={state.selection}
            transitionTargetId={transitionTargetId}
            onSetTool={store.setTool}
            onSplit={store.splitAtPlayhead}
            onTrimIn={store.setInToPlayhead}
            onTrimOut={store.setOutToPlayhead}
            onAddMedia={() => triggerMediaPicker(false)}
            onUpdateClip={store.updateClip}
            onDuplicateClip={store.duplicateClip}
            onMoveClip={store.moveClip}
            onDeleteClip={store.deleteClip}
            onApplyFilterToAll={store.applyFilterToAll}
            onApplyAdjustmentsToAll={store.applyAdjustmentsToAll}
            onResetAdjustments={store.resetClipAdjustments}
            onApplyLayoutToAll={store.applyLayoutToAll}
            onSetTransition={store.setClipTransition}
            onSetAspectRatio={store.setAspectRatio}
            onSetBackgroundColor={store.setBackgroundColor}
            onAddAudioClip={store.addAudioClip}
            onUpdateAudioClip={store.updateAudioClip}
            onDeleteAudioClip={store.deleteAudioClip}
            onAddOverlay={store.addOverlay}
            onUpdateOverlay={store.updateOverlay}
            onDuplicateOverlay={store.duplicateOverlay}
            onDeleteOverlay={store.deleteOverlay}
            onToast={store.toast}
          />
        </div>
      )}

      {showExport && (
        <ExportModal
          project={project}
          onClose={() => setShowExport(false)}
          onToast={store.toast}
        />
      )}
    </div>
  )
}

export default App
