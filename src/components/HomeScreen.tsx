import { useState } from 'react'
import {
  Film,
  Layers,
  Mic,
  Plus,
  Share,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Wand2,
  X,
  Download,
} from 'lucide-react'
import type { ProjectMeta } from '../types/editor'
import { formatTime } from '../engine/mediaUtils'

interface HomeScreenProps {
  recentProjects: ProjectMeta[]
  onCreateNew: () => void
  onTryDemo: () => void
  onOpenEmpty: () => void
  onDeleteRecent: (id: string) => void
}

export function HomeScreen({
  recentProjects,
  onCreateNew,
  onTryDemo,
  onOpenEmpty,
  onDeleteRecent,
}: HomeScreenProps) {
  const [showInstall, setShowInstall] = useState(false)

  return (
    <div className="home-screen">
      <div className="home-inner">
        <header className="home-header">
          <div className="brand-mark">
            <img src="./icon-192.png" alt="CutFlow icon" className="brand-icon" />
            <h1 className="brand-name">CutFlow</h1>
          </div>
          <button
            id="btn-install-guide"
            type="button"
            className="install-pill"
            onClick={() => setShowInstall(true)}
          >
            <Share size={13} />
            <span>Install</span>
          </button>
        </header>

        <button
          id="btn-new-project"
          type="button"
          className="hero-create-card"
          onClick={onCreateNew}
        >
          <div className="hero-plus-circle">
            <Plus size={28} strokeWidth={2.5} />
          </div>
          <h2 className="hero-create-title">New project</h2>
          <p className="hero-create-sub">Import videos & photos from your iPhone</p>
        </button>

        <div className="home-quick-row">
          <button
            id="btn-try-demo"
            type="button"
            className="quick-tile"
            onClick={onTryDemo}
          >
            <div className="quick-tile-icon amber">
              <Sparkles size={18} />
            </div>
            <div className="quick-tile-text">
              <span className="quick-tile-title">Demo Reel</span>
              <span className="quick-tile-desc">3 clips + music</span>
            </div>
          </button>

          <button
            id="btn-blank-canvas"
            type="button"
            className="quick-tile"
            onClick={onOpenEmpty}
          >
            <div className="quick-tile-icon">
              <Layers size={18} />
            </div>
            <div className="quick-tile-text">
              <span className="quick-tile-title">Blank Studio</span>
              <span className="quick-tile-desc">Start empty</span>
            </div>
          </button>
        </div>

        <section>
          <div className="section-header">
            <h2 className="section-title">Everything included</h2>
            <span className="section-note">On-device · Private</span>
          </div>
          <div className="cap-grid">
            <div className="cap-item">
              <Film size={17} />
              <span>Trim & Split</span>
            </div>
            <div className="cap-item">
              <Type size={17} />
              <span>Text & Stickers</span>
            </div>
            <div className="cap-item">
              <Wand2 size={17} />
              <span>12 Filters</span>
            </div>
            <div className="cap-item">
              <SlidersHorizontal size={17} />
              <span>Color Grade</span>
            </div>
            <div className="cap-item">
              <Mic size={17} />
              <span>Voiceover</span>
            </div>
            <div className="cap-item">
              <Download size={17} />
              <span>MP4 Export</span>
            </div>
          </div>
        </section>

        <section>
          <div className="section-header">
            <h2 className="section-title">Recent activity</h2>
            <span className="section-note">{recentProjects.length} saved</span>
          </div>

          {recentProjects.length === 0 ? (
            <div className="empty-recents">
              No projects yet. Tap <strong>New project</strong> to pick clips from your iPhone Photos, or open the <strong>Demo Reel</strong> to explore every tool immediately.
            </div>
          ) : (
            <div className="recents-list">
              {recentProjects.map((item) => (
                <div key={item.id} className="recent-row">
                  {item.thumbnail ? (
                    <img src={item.thumbnail} alt="" className="recent-thumb" />
                  ) : (
                    <div className="recent-thumb">
                      <Film size={18} />
                    </div>
                  )}
                  <div className="recent-info">
                    <div className="recent-name">{item.name}</div>
                    <div className="recent-meta tabular-nums">
                      {item.aspectRatio} · {item.clipCount} clips · {formatTime(item.duration)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="recent-del"
                    aria-label="Remove recent entry"
                    onClick={() => onDeleteRecent(item.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {showInstall && (
        <div className="modal-backdrop" onClick={() => setShowInstall(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Install on iPhone</h2>
              <button type="button" className="icon-btn filled" onClick={() => setShowInstall(false)}>
                <X size={18} />
              </button>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Run CutFlow full-screen like a native iOS app—no App Store or Mac required.
            </p>
            <div className="install-step">
              <div className="step-num">1</div>
              <div style={{ fontSize: 13, lineHeight: 1.45 }}>
                Open this page in <strong>Safari</strong> on your iPhone.
              </div>
            </div>
            <div className="install-step">
              <div className="step-num">2</div>
              <div style={{ fontSize: 13, lineHeight: 1.45 }}>
                Tap the <strong>Share</strong> button <Share size={13} style={{ display: 'inline', verticalAlign: 'middle' }} /> at the bottom of Safari.
              </div>
            </div>
            <div className="install-step">
              <div className="step-num">3</div>
              <div style={{ fontSize: 13, lineHeight: 1.45 }}>
                Scroll down and choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
              </div>
            </div>
            <button type="button" className="primary-cta" onClick={() => setShowInstall(false)}>
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
