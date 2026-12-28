import { useCallback, useEffect, useReducer, useRef } from 'react'
import { DEFAULT_ADJUSTMENTS } from '../data/presets'
import type {
  ActiveTool,
  AspectRatioId,
  AudioClip,
  ColorAdjustments,
  OverlayItem,
  Project,
  ProjectMeta,
  SelectionState,
  StreamLayoutConfig,
  TransitionConfig,
  VideoClip,
} from '../types/editor'
import {
  computeClipSpans,
  createDemoProject,
  createEmptyProject,
  getProjectDuration,
  uid,
} from '../engine/mediaUtils'

const RECENTS_KEY = 'cutflow_recent_projects_v1'

interface EditorHistory {
  past: Project[]
  present: Project
  future: Project[]
}

export interface EditorState {
  screen: 'home' | 'editor'
  history: EditorHistory
  currentTime: number
  isPlaying: boolean
  isMuted: boolean
  zoom: number // pixels per second (28 - 180)
  selection: SelectionState
  activeTool: ActiveTool
  recentProjects: ProjectMeta[]
  toast: { id: number; message: string } | null
}

type Action =
  | { type: 'OPEN_PROJECT'; project: Project }
  | { type: 'GO_HOME' }
  | { type: 'SET_TIME'; time: number }
  | { type: 'SET_PLAYING'; playing: boolean }
  | { type: 'TOGGLE_MUTE' }
  | { type: 'SET_ZOOM'; zoom: number }
  | { type: 'SET_SELECTION'; selection: SelectionState }
  | { type: 'SET_TOOL'; tool: ActiveTool }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'SHOW_TOAST'; message: string }
  | { type: 'CLEAR_TOAST' }
  | { type: 'UPDATE_PROJECT'; updater: (p: Project) => Project; recordHistory?: boolean }
  | { type: 'DELETE_RECENT'; id: string }

function loadRecents(): ProjectMeta[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveRecents(items: ProjectMeta[]) {
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(items.slice(0, 12)))
  } catch {
    // ignore quota errors
  }
}

function buildMeta(project: Project): ProjectMeta {
  return {
    id: project.id,
    name: project.name,
    aspectRatio: project.aspectRatio,
    duration: getProjectDuration(project),
    clipCount: project.clips.length,
    thumbnail: project.clips[0]?.thumbnails?.[0] || null,
    updatedAt: Date.now(),
    isDemo: project.isDemo,
  }
}

function upsertRecent(recents: ProjectMeta[], project: Project): ProjectMeta[] {
  if (project.clips.length === 0 && project.overlays.length === 0 && project.audioClips.length === 0) {
    return recents
  }
  const meta = buildMeta(project)
  const filtered = recents.filter((r) => r.id !== project.id)
  const next = [meta, ...filtered].slice(0, 12)
  saveRecents(next)
  return next
}

const initialProject = createEmptyProject()

const initialState: EditorState = {
  screen: 'home',
  history: {
    past: [],
    present: initialProject,
    future: [],
  },
  currentTime: 0,
  isPlaying: false,
  isMuted: false,
  zoom: 64,
  selection: { type: null, id: null },
  activeTool: 'root',
  recentProjects: loadRecents(),
  toast: null,
}

function pushHistory(history: EditorHistory, nextPresent: Project, record = true): EditorHistory {
  const stamped = { ...nextPresent, updatedAt: Date.now() }
  if (!record) {
    return { ...history, present: stamped }
  }
  const past = [...history.past.slice(-34), history.present]
  return { past, present: stamped, future: [] }
}

function reducer(state: EditorState, action: Action): EditorState {
  switch (action.type) {
    case 'OPEN_PROJECT': {
      const firstClipId = action.project.clips[0]?.id || null
      return {
        ...state,
        screen: 'editor',
        history: { past: [], present: action.project, future: [] },
        currentTime: 0,
        isPlaying: false,
        selection: firstClipId ? { type: 'clip', id: firstClipId } : { type: null, id: null },
        activeTool: 'root',
        recentProjects: upsertRecent(state.recentProjects, action.project),
      }
    }
    case 'GO_HOME':
      return {
        ...state,
        screen: 'home',
        isPlaying: false,
        activeTool: 'root',
        recentProjects: upsertRecent(state.recentProjects, state.history.present),
      }
    case 'SET_TIME':
      return { ...state, currentTime: Math.max(0, action.time) }
    case 'SET_PLAYING':
      return { ...state, isPlaying: action.playing }
    case 'TOGGLE_MUTE':
      return { ...state, isMuted: !state.isMuted }
    case 'SET_ZOOM':
      return { ...state, zoom: Math.max(26, Math.min(180, action.zoom)) }
    case 'SET_SELECTION':
      return { ...state, selection: action.selection }
    case 'SET_TOOL':
      return { ...state, activeTool: action.tool }
    case 'UNDO': {
      if (state.history.past.length === 0) return state
      const previous = state.history.past[state.history.past.length - 1]
      const newPast = state.history.past.slice(0, -1)
      return {
        ...state,
        history: { past: newPast, present: previous, future: [state.history.present, ...state.history.future] },
        isPlaying: false,
      }
    }
    case 'REDO': {
      if (state.history.future.length === 0) return state
      const next = state.history.future[0]
      const newFuture = state.history.future.slice(1)
      return {
        ...state,
        history: { past: [...state.history.past, state.history.present], present: next, future: newFuture },
        isPlaying: false,
      }
    }
    case 'SHOW_TOAST':
      return { ...state, toast: { id: Date.now(), message: action.message } }
    case 'CLEAR_TOAST':
      return { ...state, toast: null }
    case 'UPDATE_PROJECT': {
      const nextProject = action.updater(state.history.present)
      return {
        ...state,
        history: pushHistory(state.history, nextProject, action.recordHistory !== false),
        recentProjects: upsertRecent(state.recentProjects, nextProject),
      }
    }
    case 'DELETE_RECENT': {
      const next = state.recentProjects.filter((r) => r.id !== action.id)
      saveRecents(next)
      return { ...state, recentProjects: next }
    }
    default:
      return state
  }
}

export function useEditorStore() {
  const [state, dispatch] = useReducer(reducer, initialState)
  const toastTimerRef = useRef<number | null>(null)

  const toast = useCallback((message: string) => {
    dispatch({ type: 'SHOW_TOAST', message })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => dispatch({ type: 'CLEAR_TOAST' }), 2200)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  const project = state.history.present

  const openNewProject = useCallback((clips: VideoClip[] = [], name = 'New Project') => {
    const p = createEmptyProject(name)
    p.clips = clips
    dispatch({ type: 'OPEN_PROJECT', project: p })
  }, [])

  const openDemoProject = useCallback(() => {
    const demo = createDemoProject()
    dispatch({ type: 'OPEN_PROJECT', project: demo })
    toast('Demo Reel loaded — try Trim, Split & Export!')
  }, [toast])

  const goHome = useCallback(() => dispatch({ type: 'GO_HOME' }), [])
  const setTime = useCallback((t: number) => dispatch({ type: 'SET_TIME', time: t }), [])
  const setPlaying = useCallback((playing: boolean) => dispatch({ type: 'SET_PLAYING', playing }), [])
  const toggleMute = useCallback(() => dispatch({ type: 'TOGGLE_MUTE' }), [])
  const setZoom = useCallback((zoom: number) => dispatch({ type: 'SET_ZOOM', zoom }), [])
  const setSelection = useCallback((sel: SelectionState) => dispatch({ type: 'SET_SELECTION', selection: sel }), [])
  const setTool = useCallback((tool: ActiveTool) => dispatch({ type: 'SET_TOOL', tool }), [])
  const undo = useCallback(() => {
    dispatch({ type: 'UNDO' })
    toast('Undid last change')
  }, [toast])
  const redo = useCallback(() => {
    dispatch({ type: 'REDO' })
    toast('Redid change')
  }, [toast])

  const renameProject = useCallback((name: string) => {
    dispatch({ type: 'UPDATE_PROJECT', updater: (p) => ({ ...p, name }) })
  }, [])

  const setAspectRatio = useCallback((aspectRatio: AspectRatioId) => {
    dispatch({ type: 'UPDATE_PROJECT', updater: (p) => ({ ...p, aspectRatio }) })
  }, [])

  const setBackgroundColor = useCallback((backgroundColor: string) => {
    dispatch({ type: 'UPDATE_PROJECT', updater: (p) => ({ ...p, backgroundColor }) })
  }, [])

  const addClips = useCallback((newClips: VideoClip[]) => {
    if (newClips.length === 0) return
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({ ...p, clips: [...p.clips, ...newClips] }),
    })
    dispatch({ type: 'SET_SELECTION', selection: { type: 'clip', id: newClips[0].id } })
    toast(`Added ${newClips.length} ${newClips.length === 1 ? 'clip' : 'clips'}`)
  }, [toast])

  const updateClip = useCallback((clipId: string, patch: Partial<VideoClip>, recordHistory = true) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      recordHistory,
      updater: (p) => ({
        ...p,
        clips: p.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
      }),
    })
  }, [])

  const applyFilterToAll = useCallback((filterId: string, adjustments?: ColorAdjustments) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({
        ...p,
        clips: p.clips.map((c) => ({
          ...c,
          filterId,
          ...(adjustments ? { adjustments: { ...adjustments } } : {}),
        })),
      }),
    })
    toast('Applied to all clips')
  }, [toast])

  const applyAdjustmentsToAll = useCallback((adjustments: ColorAdjustments) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({
        ...p,
        clips: p.clips.map((c) => ({ ...c, adjustments: { ...adjustments } })),
      }),
    })
    toast('Adjustments applied to all clips')
  }, [toast])

  const resetClipAdjustments = useCallback((clipId: string) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({
        ...p,
        clips: p.clips.map((c) =>
          c.id === clipId ? { ...c, adjustments: { ...DEFAULT_ADJUSTMENTS } } : c
        ),
      }),
    })
    toast('Adjustments reset')
  }, [toast])

  const applyLayoutToAll = useCallback((layout: StreamLayoutConfig) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({
        ...p,
        clips: p.clips.map((c) => ({
          ...c,
          streamLayout: {
            ...layout,
            camCrop: { ...layout.camCrop },
            gameCrop: { ...layout.gameCrop },
          },
        })),
      }),
    })
    toast('9:16 layout applied to all clips')
  }, [toast])

  const setInToPlayhead = useCallback(() => {
    const spans = computeClipSpans(project.clips)
    const active = spans.find((s) => state.currentTime > s.start + 0.1 && state.currentTime < s.end - 0.2)
    if (!active) {
      toast('Scrub inside a clip to trim start')
      return
    }
    const nextTrimStart = active.clip.trimStart + (state.currentTime - active.start) * active.clip.speed
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({
        ...p,
        clips: p.clips.map((c) => (c.id === active.clip.id ? { ...c, trimStart: nextTrimStart } : c)),
      }),
    })
    dispatch({ type: 'SET_TIME', time: active.start })
    toast('Trimmed clip start (In)')
  }, [project.clips, state.currentTime, toast])

  const setOutToPlayhead = useCallback(() => {
    const spans = computeClipSpans(project.clips)
    const active = spans.find((s) => state.currentTime > s.start + 0.2 && state.currentTime < s.end - 0.1)
    if (!active) {
      toast('Scrub inside a clip to trim end')
      return
    }
    const nextTrimEnd = active.clip.trimStart + (state.currentTime - active.start) * active.clip.speed
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({
        ...p,
        clips: p.clips.map((c) => (c.id === active.clip.id ? { ...c, trimEnd: nextTrimEnd } : c)),
      }),
    })
    toast('Trimmed clip end (Out)')
  }, [project.clips, state.currentTime, toast])

  const setClipTransition = useCallback((clipId: string, transitionIn: TransitionConfig) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({
        ...p,
        clips: p.clips.map((c) => (c.id === clipId ? { ...c, transitionIn } : c)),
      }),
    })
  }, [])

  const splitAtPlayhead = useCallback(() => {
    const spans = computeClipSpans(project.clips)
    const active = spans.find((s) => state.currentTime > s.start + 0.15 && state.currentTime < s.end - 0.15)
    if (!active) {
      toast('Move playhead inside a clip to split')
      return
    }
    const splitPoint = active.clip.trimStart + (state.currentTime - active.start) * active.clip.speed
    const left: VideoClip = {
      ...active.clip,
      id: active.clip.id,
      trimEnd: splitPoint,
    }
    const right: VideoClip = {
      ...active.clip,
      id: uid('clip'),
      trimStart: splitPoint,
      transitionIn: { type: 'none', duration: 0.45 },
    }
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => {
        const idx = p.clips.findIndex((c) => c.id === active.clip.id)
        if (idx === -1) return p
        const next = [...p.clips]
        next.splice(idx, 1, left, right)
        return { ...p, clips: next }
      },
    })
    dispatch({ type: 'SET_SELECTION', selection: { type: 'clip', id: right.id } })
    toast('Clip split')
  }, [project.clips, state.currentTime, toast])

  const duplicateClip = useCallback((clipId: string) => {
    const copyId = uid('clip')
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => {
        const idx = p.clips.findIndex((c) => c.id === clipId)
        if (idx === -1) return p
        const orig = p.clips[idx]
        const copy: VideoClip = { ...orig, id: copyId }
        const next = [...p.clips]
        next.splice(idx + 1, 0, copy)
        return { ...p, clips: next }
      },
    })
    dispatch({ type: 'SET_SELECTION', selection: { type: 'clip', id: copyId } })
    toast('Clip duplicated')
  }, [toast])

  const moveClip = useCallback((clipId: string, dir: -1 | 1) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => {
        const idx = p.clips.findIndex((c) => c.id === clipId)
        const target = idx + dir
        if (idx === -1 || target < 0 || target >= p.clips.length) return p
        const next = [...p.clips]
        const [item] = next.splice(idx, 1)
        next.splice(target, 0, item)
        return { ...p, clips: next }
      },
    })
  }, [])

  const deleteClip = useCallback((clipId: string) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({
        ...p,
        clips: p.clips.filter((c) => c.id !== clipId),
      }),
    })
    dispatch({ type: 'SET_SELECTION', selection: { type: null, id: null } })
    toast('Clip removed')
  }, [toast])

  // Audio clip actions
  const addAudioClip = useCallback((clip: AudioClip) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({ ...p, audioClips: [...p.audioClips, clip] }),
    })
    dispatch({ type: 'SET_SELECTION', selection: { type: 'audio', id: clip.id } })
    toast(`Added audio: ${clip.name}`)
  }, [toast])

  const updateAudioClip = useCallback((id: string, patch: Partial<AudioClip>, recordHistory = true) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      recordHistory,
      updater: (p) => ({
        ...p,
        audioClips: p.audioClips.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      }),
    })
  }, [])

  const deleteAudioClip = useCallback((id: string) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({ ...p, audioClips: p.audioClips.filter((a) => a.id !== id) }),
    })
    dispatch({ type: 'SET_SELECTION', selection: { type: null, id: null } })
    toast('Audio removed')
  }, [toast])

  // Overlay actions
  const addOverlay = useCallback((item: OverlayItem) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({ ...p, overlays: [...p.overlays, item] }),
    })
    dispatch({ type: 'SET_SELECTION', selection: { type: 'overlay', id: item.id } })
  }, [])

  const updateOverlay = useCallback((id: string, patch: Partial<OverlayItem>, recordHistory = true) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      recordHistory,
      updater: (p) => ({
        ...p,
        overlays: p.overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)),
      }),
    })
  }, [])

  const duplicateOverlay = useCallback((id: string) => {
    const newId = uid('ovr')
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => {
        const orig = p.overlays.find((o) => o.id === id)
        if (!orig) return p
        const copy: OverlayItem = {
          ...orig,
          id: newId,
          startTime: orig.startTime + 0.3,
          x: Math.min(0.85, orig.x + 0.04),
          y: Math.min(0.85, orig.y + 0.04),
        }
        return { ...p, overlays: [...p.overlays, copy] }
      },
    })
    dispatch({ type: 'SET_SELECTION', selection: { type: 'overlay', id: newId } })
    toast('Duplicated layer')
  }, [toast])

  const deleteOverlay = useCallback((id: string) => {
    dispatch({
      type: 'UPDATE_PROJECT',
      updater: (p) => ({ ...p, overlays: p.overlays.filter((o) => o.id !== id) }),
    })
    dispatch({ type: 'SET_SELECTION', selection: { type: null, id: null } })
    toast('Layer removed')
  }, [toast])

  const deleteRecent = useCallback((id: string) => {
    dispatch({ type: 'DELETE_RECENT', id })
  }, [])

  return {
    state,
    project,
    canUndo: state.history.past.length > 0,
    canRedo: state.history.future.length > 0,
    toast,
    openNewProject,
    openDemoProject,
    goHome,
    setTime,
    setPlaying,
    toggleMute,
    setZoom,
    setSelection,
    setTool,
    undo,
    redo,
    renameProject,
    setAspectRatio,
    setBackgroundColor,
    addClips,
    updateClip,
    applyFilterToAll,
    applyAdjustmentsToAll,
    resetClipAdjustments,
    applyLayoutToAll,
    setInToPlayhead,
    setOutToPlayhead,
    setClipTransition,
    splitAtPlayhead,
    duplicateClip,
    moveClip,
    deleteClip,
    addAudioClip,
    updateAudioClip,
    deleteAudioClip,
    addOverlay,
    updateOverlay,
    duplicateOverlay,
    deleteOverlay,
    deleteRecent,
  }
}
