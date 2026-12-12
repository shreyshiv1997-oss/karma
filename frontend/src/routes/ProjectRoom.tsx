import { useEffect, useRef, useState } from 'react'
import './project-room.css'
import { ApiError } from '../api/client'
import { videoApi, type VideoNote, type VideoProject } from '../api/video'

function timecode(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
function secondsFrom(input: string) {
  const parts = input.split(':').map(Number)
  if (parts.length === 2 && parts.every(Number.isFinite)) return Math.max(0, parts[0] * 60 + parts[1])
  const value = Number(input)
  return Number.isFinite(value) ? Math.max(0, value) : 0
}

export function ProjectRoom({ projectId, title, onBack, onOpenStudio }: {
  projectId:number; title:string; onBack:()=>void; onOpenStudio:()=>void
}) {
  const [project, setProject] = useState<VideoProject|null>(null)
  const [notes, setNotes] = useState<VideoNote[]>([])
  const [assets, setAssets] = useState<Array<{id:number;media_id:string;filename:string;content_type:string;byte_size:number;url:string;uploaded_by:number;created_at:string}>>([])
  const [activeTab, setActiveTab] = useState<'review'|'brief'|'files'>('review')
  const [draft, setDraft] = useState('')
  const [commentTime, setCommentTime] = useState('00:00')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [videoSrc, setVideoSrc] = useState('')
  const uploadRef = useRef<HTMLInputElement>(null)
  const titleValue = project?.title || title
  const openCount = notes.filter((note) => !note.resolved).length

  async function refresh() {
    setError('')
    try {
      const [projectData, noteData, assetData] = await Promise.all([videoApi.project(projectId), videoApi.notes(projectId), videoApi.assets(projectId)])
      setProject(projectData); setNotes(noteData); setAssets(assetData)
    } catch (cause) { setError(cause instanceof ApiError ? cause.detail : 'Could not load this project.') }
  }
  useEffect(() => { void refresh() }, [projectId])
  useEffect(() => {
    let cancelled = false
    let objectUrl = ''
    const first = assets[0]
    if (!first) { setVideoSrc(''); return }
    videoApi.assetBlob(first.url).then((blob) => {
      if (cancelled) return
      objectUrl = URL.createObjectURL(blob); setVideoSrc(objectUrl)
    }).catch((cause) => { if (!cancelled) setError(cause instanceof ApiError ? cause.detail : 'Could not load private video asset.') })
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [assets])

  async function addNote() {
    if (!draft.trim()) return
    setBusy(true); setError('')
    try { await videoApi.addNote(projectId, secondsFrom(commentTime), draft.trim()); setDraft(''); await refresh(); setNotice('Timecoded note saved for every project member.') }
    catch (cause) { setError(cause instanceof ApiError ? cause.detail : 'Could not save note.') }
    finally { setBusy(false) }
  }
  async function toggleNote(note: VideoNote) {
    setBusy(true); setError('')
    try { await videoApi.resolveNote(projectId, note.id, !note.resolved); await refresh() }
    catch (cause) { setError(cause instanceof ApiError ? cause.detail : 'Could not update note.') }
    finally { setBusy(false) }
  }
  async function changeStatus(status: VideoProject['status']) {
    setBusy(true); setError('')
    try { const updated = await videoApi.updateProject(projectId, { status }); setProject(updated); setNotice(`Project status changed to ${updated.status.replace(/_/g, ' ')}.`) }
    catch (cause) { setError(cause instanceof ApiError ? cause.detail : 'Could not update project status.') }
    finally { setBusy(false) }
  }
  async function uploadFiles(files: FileList|null) {
    if (!files?.length) return
    setBusy(true); setError('')
    try {
      for (const file of Array.from(files)) await videoApi.uploadVideo(projectId, file)
      await refresh(); setNotice(`${files.length} video file${files.length === 1 ? '' : 's'} uploaded to this private project.`)
    } catch (cause) { setError(cause instanceof ApiError ? cause.detail : 'Video upload failed.') }
    finally { setBusy(false); if (uploadRef.current) uploadRef.current.value = '' }
  }
  const status = project?.status ?? 'brief'
  const stages = ['brief','in_progress','in_review','approved'] as const
  const currentStage = stages.indexOf(status as typeof stages[number])
  const displayStage = status === 'changes_requested' ? 2 : currentStage

  return <div className="network-page project-room">
    <button className="room-back" onClick={onBack}>← All projects</button>
    <div className="room-heading"><div><div className="eyebrow">PRIVATE PROJECT ROOM · KARMA COLLABORATION</div><h1>{titleValue}</h1><p>Brief, video, and review notes shared with invited members only.</p></div><div className="room-heading-actions"><div className="room-people">{project?.members.slice(0,3).map((member) => <span className="mini-avatar sage" title={`${member.display_name} · ${member.role}`} key={member.user_id}>{member.display_name.split(/\s+/).map((part) => part[0]).join('').slice(0,2)}</span>)}<small>{project?.members.length ?? 0} member{project?.members.length === 1 ? '' : 's'}</small></div><button className="editor-cta" onClick={onOpenStudio}>Open editor ↗</button></div></div>
    {error && <div className="room-notice error" role="alert">{error}<button onClick={() => setError('')}>×</button></div>}
    <div className="room-stage"><div className="room-stage-label">PROJECT FLOW</div><div className="stage-steps">{(['Brief','In progress','Review','Approved'] as const).map((label,index) => <div className={index < displayStage ? 'stage-done' : index === displayStage ? 'stage-current' : 'stage-pending'} key={label}><i>{index < displayStage ? '✓' : index+1}</i><span>{label}</span></div>)}</div></div>
    <div className="room-tabs">{(['review','brief','files'] as const).map((tab) => <button key={tab} className={activeTab === tab ? 'active' : ''} onClick={() => setActiveTab(tab)}>{tab === 'review' ? 'Cut & feedback' : tab === 'brief' ? 'Project brief' : 'Files & versions'}{tab === 'review' && <span>{openCount}</span>}</button>)}<span className="room-status">● {status.replace(/_/g, ' ')}</span></div>
    {activeTab === 'review' && <div className="room-columns"><section className="review-player-panel">{videoSrc ? <div className="real-review-video"><video src={videoSrc} controls onTimeUpdate={(event) => setCommentTime(timecode(event.currentTarget.currentTime))}/></div> : <div className="review-preview empty-video"><div className="empty-video-message"><span>▧</span><b>No video uploaded yet</b><small>Upload a private project asset in Files & versions to review it here.</small><button onClick={() => setActiveTab('files')}>Go to project files</button></div><div className="review-player-top"><span>PROJECT REVIEW</span><span>—</span></div></div>}<div className="version-row"><div><span className="version-icon">{assets.length ? `V${assets.length}` : '—'}</span><div><b>{assets[0]?.filename ?? 'No review cut yet'}</b><small>{assets.length ? `${assets.length} project file${assets.length === 1 ? '' : 's'} · private media` : 'Upload a video to start collaborative review'}</small></div></div><button onClick={() => setActiveTab('files')}>Manage files ↗</button></div><div className="review-instructions"><span>✦</span><p><b>Timecoded feedback stays attached to this project.</b><br/>Add a note at the current playhead, resolve it when addressed, and approve the cut together.</p></div></section>
      <aside className="review-sidebar"><div className="review-sidebar-head"><div><b>Review notes</b><small>{openCount} open · {notes.length-openCount} resolved</small></div><button onClick={() => void refresh()}>↻</button></div><div className="review-notes">{notes.length ? notes.map((note) => <article className={`review-note ${note.resolved ? 'resolved' : ''}`} key={note.id}><div className="note-meta"><button className="note-time" onClick={() => { setCommentTime(timecode(note.time_seconds)); document.querySelector('.real-review-video video')?.scrollIntoView({behavior:'smooth',block:'center'}) }}>▶ {timecode(note.time_seconds)}</button><span>{note.author.display_name}</span><button className="resolve-note" disabled={busy} onClick={() => void toggleNote(note)}>{note.resolved ? 'Reopen' : 'Resolve'}</button></div><p>{note.body}</p>{note.resolved && <span className="resolved-label">✓ Resolved</span>}</article>) : <p className="no-notes">No notes yet. Add feedback at a specific moment in the cut.</p>}</div><div className="new-note"><div className="note-compose-top"><label>AT <input aria-label="Feedback timecode" value={commentTime} onChange={(e) => setCommentTime(e.target.value)} /></label><button onClick={() => document.querySelector('.real-review-video video')?.scrollIntoView({behavior:'smooth',block:'center'})}>Use playhead ⌖</button></div><textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Share a clear, kind, actionable note…" rows={3}/><button className="add-note-button" onClick={() => void addNote()} disabled={!draft.trim() || busy}>{busy ? 'Saving…' : '＋ Add timecoded note'}</button></div></aside></div>}
    {activeTab === 'brief' && <div className="brief-panel"><div className="brief-main"><div className="eyebrow">PROJECT BRIEF · {project?.role === 'owner' ? 'OWNER' : project?.role.toUpperCase()}</div><h2>{String(project?.brief.goal || 'A shared video project, shaped together.')}</h2>{Object.entries(project?.brief || {}).filter(([key,value]) => key !== 'goal' && typeof value === 'string' && value).map(([key,value]) => <div className="brief-field" key={key}><small>{key.replace(/_/g, ' ').toUpperCase()}</small><p>{String(value)}</p></div>)}{!Object.keys(project?.brief || {}).length && <p className="no-notes">No brief details added yet. Ask the project owner to update the brief.</p>}</div><aside className="brief-side"><b>Project members</b>{project?.members.map((member) => <div className="brief-person" key={member.user_id}><span className="mini-avatar sage">{member.display_name.split(/\s+/).map((part) => part[0]).join('').slice(0,2)}</span><div><b>{member.display_name}</b><small>{member.role} · {member.handle}</small></div><span>✦ {member.karma_work}</span></div>)}</aside></div>}
    {activeTab === 'files' && <div className="files-panel"><div className="files-panel-head"><div><b>Private project files</b><small>Video source and review exports are available to active members only.</small></div><button className="editor-cta" disabled={busy} onClick={() => uploadRef.current?.click()}>{busy ? 'Uploading…' : '＋ Add video'}</button><input ref={uploadRef} hidden type="file" accept="video/mp4,video/quicktime,video/webm" multiple onChange={(event) => void uploadFiles(event.target.files)}/></div>{assets.length ? assets.map((file) => <div className="file-row" key={file.id}><span className="file-type">▶</span><div><b>{file.filename}</b><small>{Math.ceil(file.byte_size / 1024 / 1024)} MB · uploaded {new Date(file.created_at).toLocaleString()}</small></div><button onClick={() => setNotice('Files are retained in the project object store. Deletion controls require a project-owner action.')}>···</button></div>) : <div className="empty-files"><span>▧</span><b>No project video files yet</b><p>Upload an MP4, MOV, or WebM. Files are stored in the configured backend object store and require project membership to view.</p><button className="invite-button" onClick={() => uploadRef.current?.click()}>Upload video</button></div>}</div>}
    {activeTab === 'review' && <div className="approval-bar"><div><span className={`approval-dot ${status === 'approved' ? 'green' : ''}`}/><div><b>{status === 'approved' ? 'Cut approved' : status === 'changes_requested' ? 'Changes requested' : status === 'in_review' ? 'Ready for review' : 'Project in progress'}</b><small>{status === 'approved' ? 'Approval is recorded on the server.' : 'Move the project through its workflow with the other members.'}</small></div></div><div>{project?.role === 'owner' && status === 'in_review' && <button className="approve-cut" disabled={busy} onClick={() => void changeStatus('approved')}>✓ Approve cut</button>}{project?.role !== 'owner' && status === 'in_review' && <button className="request-changes" disabled={busy} onClick={() => void changeStatus('changes_requested')}>Request changes</button>}{project?.role !== 'owner' && ['brief','changes_requested'].includes(status) && <button className="approve-cut" disabled={busy} onClick={() => void changeStatus('in_progress')}>Start editing</button>}{project?.role === 'owner' && ['brief','changes_requested'].includes(status) && <button className="request-changes" disabled={busy} onClick={() => void changeStatus('in_progress')}>Start project</button>}{project?.role === 'owner' && status === 'in_progress' && <button className="approve-cut" disabled={busy} onClick={() => void changeStatus('in_review')}>Submit for review</button>}{status === 'approved' && project?.role === 'owner' && <button className="request-changes" disabled={busy} onClick={() => void changeStatus('in_progress')}>Reopen project</button>}</div></div>}
    {notice && <div className="room-notice" role="status">{notice}<button onClick={() => setNotice('')}>×</button></div>}
  </div>
}
