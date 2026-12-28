import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Download, Share, X } from 'lucide-react'
import type { ExportSettings, Project } from '../types/editor'
import {
  exportProjectVideo,
  type ExportResult,
  getPreferredExportFormat,
  shareOrSaveExport,
} from '../engine/exporter'
import { formatBytes, formatTime, getVideoDuration } from '../engine/mediaUtils'

interface ExportModalProps {
  project: Project
  onClose: () => void
  onToast: (msg: string) => void
}

export function ExportModal({ project, onClose, onToast }: ExportModalProps) {
  const [settings, setSettings] = useState<ExportSettings>({
    resolution: '720p',
    fps: 30,
    quality: 'high',
  })
  const [phase, setPhase] = useState<'config' | 'rendering' | 'done' | 'error'>('config')
  const [progress, setProgress] = useState(0)
  const [statusText, setStatusText] = useState('')
  const [eta, setEta] = useState<number | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [result, setResult] = useState<ExportResult | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const totalDur = getVideoDuration(project)
  const preferredFmt = getPreferredExportFormat()

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const handleStartExport = async () => {
    if (project.clips.length === 0) {
      onToast('Add at least one clip first')
      return
    }
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setPhase('rendering')
    setProgress(0)
    setStatusText('Preparing media…')
    setErrorMsg('')

    try {
      const res = await exportProjectVideo(project, settings, {
        signal: ctrl.signal,
        onProgress: (p, st, e) => {
          setProgress(p)
          setStatusText(st)
          setEta(e)
        },
      })
      setResult(res)
      setPhase('done')
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setPhase('config')
        return
      }
      setErrorMsg(err instanceof Error ? err.message : 'Export failed')
      setPhase('error')
    }
  }

  const handleCancel = () => {
    if (phase === 'rendering') {
      abortRef.current?.abort()
    } else {
      onClose()
    }
  }

  const handleSaveToPhotos = async () => {
    if (!result) return
    const how = await shareOrSaveExport(result)
    onToast(how === 'shared' ? 'Opened Share Sheet — tap Save Video' : `Saved ${result.filename}`)
  }

  const handleDirectDownload = () => {
    if (!result) return
    const a = document.createElement('a')
    a.href = result.url
    a.download = result.filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    onToast(`Downloading ${result.filename}`)
  }

  return (
    <div className="modal-backdrop" onClick={phase === 'rendering' ? undefined : onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">
            {phase === 'config' && 'Export video'}
            {phase === 'rendering' && 'Rendering…'}
            {phase === 'done' && 'Ready to save'}
            {phase === 'error' && 'Export error'}
          </h2>
          <button
            type="button"
            className="icon-btn filled"
            onClick={handleCancel}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {phase === 'config' && (
          <>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
              <span>{project.aspectRatio} · {project.clips.length} clips · {formatTime(totalDur)}</span>
              <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{preferredFmt}</span>
            </div>

            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Resolution</div>
              <div className="export-option-grid">
                <button
                  type="button"
                  className={`export-option-card ${settings.resolution === '720p' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, resolution: '720p' }))}
                >
                  <span className="export-option-title">720p HD</span>
                  <span className="export-option-sub">Fastest · Best for mobile</span>
                </button>
                <button
                  type="button"
                  className={`export-option-card ${settings.resolution === '1080p' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, resolution: '1080p' }))}
                >
                  <span className="export-option-title">1080p Full HD</span>
                  <span className="export-option-sub">Crisp Reels / TikTok</span>
                </button>
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>Frame Rate</div>
              <div className="export-option-grid">
                <button
                  type="button"
                  className={`export-option-card ${settings.fps === 30 ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, fps: 30 }))}
                >
                  <span className="export-option-title">30 fps</span>
                  <span className="export-option-sub">Standard cinema feel</span>
                </button>
                <button
                  type="button"
                  className={`export-option-card ${settings.fps === 60 ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, fps: 60 }))}
                >
                  <span className="export-option-title">60 fps</span>
                  <span className="export-option-sub">Smooth action motion</span>
                </button>
              </div>
            </div>

            <button
              id="btn-start-export"
              type="button"
              className="primary-cta"
              onClick={handleStartExport}
            >
              <Download size={17} />
              <span>Export {preferredFmt}</span>
            </button>
          </>
        )}

        {phase === 'rendering' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '8px 0' }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, display: 'flex', justifyContent: 'space-between' }}>
              <span>{statusText}</span>
              <span className="tabular-nums" style={{ color: 'var(--accent)' }}>
                {Math.round(progress * 100)}%
              </span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Keep this tab open on your iPhone while rendering.
              {eta !== null && eta > 0.4 ? ` ~${Math.ceil(eta)}s remaining.` : ''}
            </div>
            <button type="button" className="secondary-cta" onClick={handleCancel}>
              Cancel
            </button>
          </div>
        )}

        {phase === 'done' && result && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <video
              src={result.url}
              controls
              playsInline
              className="export-preview-video"
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#4ade80', fontWeight: 600 }}>
                <CheckCircle2 size={14} />
                {result.extension.toUpperCase()} exported
              </span>
              <span className="tabular-nums">
                {formatTime(result.duration)} · {formatBytes(result.size)}
              </span>
            </div>
            <button type="button" className="primary-cta" onClick={handleSaveToPhotos}>
              <Share size={16} />
              <span>Save to Photos / Share</span>
            </button>
            <button type="button" className="secondary-cta" onClick={handleDirectDownload}>
              <Download size={16} />
              <span>Download {result.filename}</span>
            </button>
          </div>
        )}

        {phase === 'error' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ margin: 0, fontSize: 13.5, color: '#fca5a5', lineHeight: 1.5 }}>
              {errorMsg}
            </p>
            <button type="button" className="primary-cta" onClick={handleStartExport}>
              Try Again
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
