import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react'
import './studio.css'
import { Network, type NetworkPage } from './Network'
import './studio-network.css'
import { useAuth } from '../store/auth'
import { Auth } from './Auth'
import { videoApi, type VideoProject } from '../api/video'

type Clip = { id: number; name: string; duration: string; type: string; size: string; url: string; file: File }
type Step = 'Plan' | 'Footage' | 'Edit' | 'Captions' | 'Polish' | 'Export'
const steps: Step[] = ['Plan', 'Footage', 'Edit', 'Captions', 'Polish', 'Export']
type TranscriptLine = { time: string; text: string; speaker: string; selected: boolean }
const initialClips: Clip[] = []

function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
function fileSize(bytes: number) { return `${Math.max(1, Math.round(bytes / 1024 / 1024))} MB` }

export function Studio() {
  const { user, ready, load, logout } = useAuth()
  const [activePage, setActivePage] = useState<NetworkPage>('studio')
  const [step, setStep] = useState<Step>('Edit')
  const [clips, setClips] = useState<Clip[]>(initialClips)
  const [projects, setProjects] = useState<VideoProject[]>([])
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null)
  const [selectedClip, setSelectedClip] = useState<Clip | null>(null)
  const [videoUrl, setVideoUrl] = useState('')
  const [transcript, setTranscript] = useState<TranscriptLine[]>([])
  const [working, setWorking] = useState(false)
  const [notice, setNotice] = useState('')
  const [playing, setPlaying] = useState(false)
  const [search, setSearch] = useState('')
  const [prompt, setPrompt] = useState('Make a warm, 30-second story about how we roast in small batches.')
  const [captionOn, setCaptionOn] = useState(true)
  const [aspect, setAspect] = useState<'16:9' | '9:16'>('16:9')
  const [modal, setModal] = useState<'export' | 'share' | null>(null)
  const [exported, setExported] = useState(false)
  const uploadRef = useRef<HTMLInputElement>(null)
  const playerRef = useRef<HTMLVideoElement>(null)
  const filteredTranscript = useMemo(() => transcript.filter((item) => item.text.toLowerCase().includes(search.toLowerCase())), [transcript, search])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!user || activePage !== 'studio') return
    let cancelled = false
    videoApi.projects().then((rows) => { if (!cancelled) { setProjects(rows); if (rows.length && !activeProjectId) setActiveProjectId(rows[0].id) } }).catch(() => { if (!cancelled) setNotice('Could not load your projects. Create or open a project from Projects.') })
    return () => { cancelled = true }
  }, [user, activePage, activeProjectId])
  useEffect(() => () => { clips.forEach((clip) => { if (clip.url) URL.revokeObjectURL(clip.url) }) }, [])
  useEffect(() => { if (playerRef.current) playerRef.current.onended = () => setPlaying(false) }, [videoUrl])
  const selected = selectedClip ?? clips[0]

  async function addFiles(files: FileList | null) {
    if (!files?.length) return
    const added: Clip[] = Array.from(files).filter((file) => file.type.startsWith('video/')).map((file, index) => ({
      id: Date.now() + index, name: file.name, duration: '—', type: 'New footage', size: fileSize(file.size), url: URL.createObjectURL(file), file,
    }))
    if (!added.length) { setNotice('Choose a video file (MP4, MOV, or WebM).'); return }
    added.forEach((clip) => {
      const probe = document.createElement('video'); probe.preload = 'metadata'; probe.src = clip.url
      probe.onloadedmetadata = () => setClips((current) => current.map((item) => item.id === clip.id ? { ...item, duration: formatDuration(probe.duration || 0) } : item))
    })
    setClips((current) => [...added, ...current])
    setSelectedClip(added[0]); setVideoUrl(added[0].url); setStep('Footage')
    if (!activeProjectId) { setNotice(`${added.length} clip${added.length === 1 ? '' : 's'} preview locally. Create a project to store footage privately and collaborate.`); return }
    setWorking(true); setNotice(`Uploading ${added.length} source clip${added.length === 1 ? '' : 's'} to your private project…`)
    try {
      await Promise.all(added.map((clip) => videoApi.uploadVideo(activeProjectId, clip.file)))
      setNotice(`${added.length} video${added.length === 1 ? '' : 's'} stored in “${projects.find((project) => project.id === activeProjectId)?.title || 'your project'}”.`)
    } catch (error) { setNotice(error instanceof Error ? `Local preview is available, but private upload failed: ${error.message}` : 'Local preview is available, but private upload failed.') }
    finally { setWorking(false) }
  }

  function runAssistant(action: string) {
    setNotice(`${action} is not connected yet. Add an AI provider and media-processing job service to enable it.`)
  }

  function select(clip: Clip) {
    setSelectedClip(clip); setVideoUrl(clip.url); setPlaying(false)
  }
  function togglePlayback() {
    if (!videoUrl) { setNotice('Upload a video to preview your footage.'); return }
    if (!playerRef.current) return
    if (playerRef.current.paused) { void playerRef.current.play(); setPlaying(true) }
    else { playerRef.current.pause(); setPlaying(false) }
  }

  function exportVideo() {
    setWorking(true); setNotice('Preparing your export…')
    window.setTimeout(() => { setWorking(false); setExported(true); setModal(null); setNotice('Export settings saved. Connect a rendering service to create a final file.') }, 900)
  }

  if (!ready) return <main className="studio-auth-loading">Opening your Cutroom workspace…</main>
  if (!user) return <Auth />

  return <div className="studio-shell">
    <header className="studio-topbar">
      <a className="studio-brand" href="#/studio" aria-label="Cutroom home"><span className="brand-mark">c</span><span>cutroom<span className="brand-ai">/ai</span></span></a>
      <button className="project-title" onClick={() => setActivePage(activePage === 'studio' ? 'projects' : 'studio')}><span className="project-dot"/>{activePage === 'studio' ? projects.find((project) => project.id === activeProjectId)?.title || 'No active project' : activePage === 'discover' ? 'Editor directory' : activePage === 'projects' ? 'Your collaborations' : 'Cutroom community'} <span className="saved-label">{activePage === 'studio' ? activeProjectId ? 'Private workspace' : 'Create a project to begin' : 'Karma trust · creator-led'}</span></button>
      <div className="top-actions"><button className="quiet-button" onClick={() => setModal('share')}>↗ <span>Share</span></button><button className="export-button" onClick={() => setModal('export')}>Export video <span>↗</span></button><button className="avatar" title={`${user.display_name} · sign out`} onClick={logout}>{user.display_name.slice(0, 1).toUpperCase()}</button></div>
    </header>
    <div className="studio-layout">
      <aside className="side-rail">
        <div className="workspace-switch"><span className="workspace-icon">CG</span><span><b>Common Ground</b><small>Creator workspace</small></span><span className="chevron">⌄</span></div>
        <div className="rail-label">CUTROOM</div>
        <nav className="step-nav" aria-label="Cutroom navigation">{([{ id: 'studio', label: 'My studio', glyph: '▣' }, { id: 'discover', label: 'Find editors', glyph: '⌕' }, { id: 'projects', label: 'Projects', glyph: '▤' }, { id: 'community', label: 'Community', glyph: '◉' }] as { id: NetworkPage; label: string; glyph: string }[]).map((item) => <button key={item.id} className={`step-nav-item ${activePage === item.id ? 'active' : ''}`} onClick={() => setActivePage(item.id)}><span className="step-icon">{item.glyph}</span><span>{item.label}</span>{item.id === 'projects' && <span className="step-count">3</span>}{item.id === 'discover' && <span className="step-pill">NEW</span>}</button>)}</nav>
        {activePage === 'studio' && <><div className="rail-label editor-rail-label">IN THIS EDIT</div><nav className="step-nav" aria-label="Editing workflow">{steps.map((item, i) => <button key={item} className={`step-nav-item ${step === item ? 'active' : ''} ${i < steps.indexOf(step) ? 'complete' : ''}`} onClick={() => setStep(item)}><span className="step-icon">{i < steps.indexOf(step) ? '✓' : ['◷','▧','✂','▤','✧','⇧'][i]}</span><span>{item}</span>{item === 'Footage' && <span className="step-count">{clips.length}</span>}{item === 'Edit' && <span className="step-pill">AI</span>}</button>)}</nav></>}
        <div className="rail-bottom"><div className="karma-trust-card"><div className="trust-avatar">M</div><div><b>Maya Chen</b><small>✦ 96 creator trust</small></div><button title="Your profile" onClick={() => setActivePage('community')}>↗</button></div><div className="storage-card"><span className="storage-icon">◈</span><div><b>Project storage</b><small>346 MB of 5 GB</small><div className="storage-track"><i/></div></div></div><button className="help-link" onClick={() => setNotice('Tip: keep your source footage and review every AI suggestion before publishing.')}>? <span>Help & quick tips</span></button><a className="karma-link" href="/karma">↗ <span>Community & reputation</span></a></div>
      </aside>

      <main className="studio-main">
        {activePage === 'studio' ? <>
        <div className="workflow-header"><div><div className="eyebrow">YOUR VIDEO WORKSPACE <span>·</span> PROJECT 01</div><h1>{step === 'Edit' ? 'Shape the story.' : `${step}.`}</h1><p>{step === 'Edit' ? 'A little AI, a lot of you. Make the edit feel like your story.' : step === 'Footage' ? 'Bring your footage together. Your originals stay yours.' : 'Take one thoughtful step closer to a video you’re proud to publish.'}</p></div><div className="progress-wrap"><div className="progress-caption"><span>PROJECT PROGRESS</span><b>{step === 'Edit' ? '3 of 6' : `${steps.indexOf(step) + 1} of 6`}</b></div><div className="progress-bar"><i style={{ width: `${(steps.indexOf(step) + 1) / 6 * 100}%` }}/></div></div></div>

        {notice && <div className="notice" role="status"><span>✦</span>{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}

        <div className="editor-grid">
          <section className="preview-column">
            <div className={`preview-frame ${aspect === '9:16' ? 'portrait' : ''}`}>
              {videoUrl ? <video ref={playerRef} src={videoUrl} className="preview-video" controls={false} onClick={togglePlayback} /> : <div className="sample-scene"><div className="scene-window"><div className="window-light"/><div className="roast-machine"><span/><i/><b/></div><div className="shelf"><i/><i/><i/></div></div><div className="scene-caption">SMALL BATCHES. BIG HEART.</div><div className="scene-brand">COMMON GROUND <span>COFFEE CO.</span></div><div className="scene-grain"/></div>}
              <div className="preview-topline"><span className="live-dot"/> PREVIEW <span className="preview-quality">{videoUrl ? 'SOURCE CLIP' : 'SAMPLE PROJECT'}</span></div>
              {captionOn && transcript.find((line) => line.selected) && <div className="preview-subtitle">{transcript.find((line) => line.selected)?.text}</div>}
              <button className="play-button" onClick={togglePlayback} aria-label={playing ? 'Pause preview' : 'Play preview'}>{playing ? 'Ⅱ' : '▶'}</button>
              <div className="preview-controls"><span>{videoUrl ? '00:00' : '00:08'} <span className="muted">/ {selected?.duration || '00:38'}</span></span><div className="preview-control-right"><button onClick={() => setAspect(aspect === '16:9' ? '9:16' : '16:9')} title="Change aspect ratio">▣ <span>{aspect}</span></button><button onClick={() => setCaptionOn(!captionOn)} className={captionOn ? 'control-on' : ''} title="Toggle preview captions">CC</button><button title="Preview settings">⚙</button><button title="Full screen" onClick={() => playerRef.current?.requestFullscreen?.()}>⛶</button></div></div>
            </div>
            <div className="timeline-card"><div className="timeline-top"><div><b>Timeline</b><span className="timeline-duration"> 00:38</span></div><div className="timeline-tools"><button title="Undo">↶</button><button title="Redo">↷</button><span/><button title="Zoom out">−</button><div className="zoom-track"><i/></div><button title="Zoom in">+</button></div></div><div className="time-ruler"><span>00:00</span><span>00:10</span><span>00:20</span><span>00:30</span><span>00:40</span></div><div className="track-row"><span className="track-name">VIDEO</span><div className="clip-track"><div className="timeline-clip clip-a"><i/><i/><i/><i/><i/><span>Intro · Take 03</span></div><div className="timeline-clip clip-b"><i/><i/><i/><span>Roasting process</span></div><div className="playhead"/></div></div><div className="track-row audio-row"><span className="track-name">AUDIO</span><div className="audio-track"><span className="waveform">▂▃▅▆▄▇▅▃▄▆▇▃▅▆▄▂▅▇▄▃▆▅▂▅▇▆▄▃▆▅▃</span><span className="audio-name">Original audio</span><div className="playhead lower"/></div></div></div>
            <div className="clip-strip-head"><div><b>Your footage</b><span className="clip-count">{clips.length} clips</span></div><button className="text-action" onClick={() => uploadRef.current?.click()}>＋ Add footage</button><input ref={uploadRef} hidden type="file" accept="video/*" multiple onChange={(event: ChangeEvent<HTMLInputElement>) => addFiles(event.target.files)}/></div>
            <div className="clip-strip">{clips.map((clip, i) => <button key={clip.id} className={`clip-card ${selected?.id === clip.id ? 'selected' : ''}`} onClick={() => select(clip)}><div className={`clip-thumb thumb-${i % 3}`}>{clip.url ? <video src={clip.url} muted preload="metadata"/> : <><span className="thumb-art">{i === 0 ? '◉' : i === 1 ? '✳' : '◌'}</span><span className="thumb-overlay"/></>}<span className="clip-duration">{clip.duration}</span></div><span className="clip-name">{clip.name}</span><span className="clip-meta">{clip.type} <i/> {clip.size}</span></button>)}<button className="add-clip" onClick={() => uploadRef.current?.click()}><span>＋</span><b>Add footage</b><small>MP4, MOV, WebM</small></button></div>
          </section>

          <aside className="assistant-column"><div className="assistant-card"><div className="assistant-heading"><div className="assistant-orb">✦</div><div><b>Your creative co-pilot</b><small>Thoughtful suggestions, always yours to approve.</small></div><span className="sparkle">✧</span></div><div className="assistant-divider"/><label className="field-label" htmlFor="edit-prompt">WHAT ARE WE MAKING?</label><textarea id="edit-prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3}/><div className="prompt-chips"><button onClick={() => setPrompt('Find the most heartfelt 30-second moment from this story.')}>✦ Find the story</button><button onClick={() => setPrompt('Make a punchy 15-second vertical cut for Reels.')}>▣ Make it a Short</button></div><button className="assistant-action" onClick={() => runAssistant('AI edit suggestions')}>✦ Connect AI to suggest edits <span>→</span></button><p className="human-note"><span>◉</span> AI processing is not configured. No edits are generated yet.</p></div>
            <div className="insight-card"><div className="insight-heading"><span className="insight-icon">✧</span><div><b>Story moments</b><small>AI-assisted discovery</small></div></div><div className="story-empty"><span>✦</span><b>{transcript.length ? 'No suggestions yet' : 'Waiting for a transcript'}</b><small>Transcription and AI clip suggestions require a configured processing provider. Source audio is never represented by generated text.</small></div><div className="insight-foot"><span className="accuracy-dot"/> Suggestions will be drafts for you to verify.</div></div>
            <div className="trust-note"><span>◇</span><p><b>Private project storage.</b><br/>{activeProjectId ? 'Uploaded source video is stored in the project object store and access is member-checked.' : 'Choose or create a project before uploading source files.'}</p></div>
          </aside>
        </div>

        <section className="transcript-card"><div className="transcript-head"><div><span className="transcript-icon">≡</span><div><b>Transcript & selects</b><small>Search, review, and choose what makes the cut.</small></div></div><div className="transcript-actions"><label className="transcript-search"><span>⌕</span><input placeholder="Find a moment…" value={search} onChange={(e) => setSearch(e.target.value)}/><kbd>⌘ F</kbd></label><button className="text-action" onClick={() => runAssistant('AI transcription')}>✦ Transcribe</button></div></div><div className="transcript-list">{filteredTranscript.length ? filteredTranscript.map((line) => <div className={`transcript-line ${line.selected ? 'is-selected' : ''}`} key={line.time}><button className="line-check" onClick={() => setTranscript((current) => current.map((item) => item.time === line.time ? { ...item, selected: !item.selected } : item))}>{line.selected ? '✓' : ''}</button><button className="line-time" onClick={() => setNotice(`Preview at ${line.time}. Listen to the source and surrounding sentence before editing.`)}>{line.time}</button><span className="speaker-tag">{line.speaker}</span><span className="line-text">{line.text}</span><button className="line-more" title="Line actions" onClick={() => setNotice(`Selected: “${line.text}”`)}>···</button></div>) : <div className="empty-search">{transcript.length ? `No transcript lines match “${search}”.` : 'No transcript yet. AI transcription is not connected; no words will be invented for your footage.'}</div>}</div><div className="transcript-foot"><span><span className="selection-check">✓</span> {transcript.filter((line) => line.selected).length} selects in rough cut</span><button onClick={() => runAssistant('Transcript review')}>Review transcript <span>→</span></button></div></section>

        <footer className="studio-footer"><span>Made for the story, not the algorithm. <span className="footer-heart">♥</span></span><div><button onClick={() => setNotice('Autosave is on for project settings. Local video files remain in this browser session.')}>↻ Autosaved</button><span className="footer-sep"/><button onClick={() => setModal('share')}>Give feedback</button><span>Cutroom AI · Preview workspace</span></div></footer>
        </> : <Network page={activePage} onOpenStudio={() => setActivePage('studio')} />}
      </main>
    </div>

    {modal && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null) }}><div className="studio-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close" onClick={() => setModal(null)} aria-label="Close">×</button>{modal === 'export' ? <><div className="modal-icon">⇧</div><div className="eyebrow">READY WHEN YOU ARE</div><h2 id="modal-title">Export your story</h2><p>Choose a format for your finished video. Your selected clips and edits stay in this workspace.</p><label className="modal-label">FORMAT<select value={aspect} onChange={(e) => setAspect(e.target.value as '16:9' | '9:16')}><option value="16:9">Landscape · 16:9 · YouTube</option><option value="9:16">Vertical · 9:16 · Shorts & Reels</option></select></label><label className="modal-label">QUALITY<select defaultValue="1080"><option value="1080">1080p · Full HD</option><option value="720">720p · HD</option></select></label><div className="modal-hint">This prototype previews export settings. A video-rendering service is needed to create the final edited file.</div><button className="export-button modal-submit" disabled={working} onClick={exportVideo}>{working ? 'Preparing…' : exported ? 'Settings saved ✓' : 'Save export settings →'}</button></> : <><div className="modal-icon">↗</div><div className="eyebrow">YOUR WORKSPACE</div><h2 id="modal-title">Share a project preview</h2><p>Share a review link with a collaborator once cloud project syncing is connected.</p><div className="share-preview"><span>Common Ground — Brand story</span><span className="share-status">Private · only you</span></div><button className="export-button modal-submit" onClick={() => { setModal(null); setNotice('Cloud sharing is not connected in this local prototype. Your project remains private.') }}>Got it</button></>}</div></div>}
  </div>
}
