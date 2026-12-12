import { useEffect, useMemo, useState } from 'react'
import './network.css'
import { ProjectRoom } from './ProjectRoom'
import './network-functional.css'
import './network-community.css'
import { ApiError, get, post } from '../api/client'
import type { Post } from '../api/types'
import { videoApi, type EditorProfile, type VideoProject } from '../api/video'

export type NetworkPage = 'studio' | 'discover' | 'projects' | 'community'

type EditorCardData = { user_id:number; name:string; handle:string; role:string; city:string; karma:number; rate:string; initials:string; color:string; tags:string[]; blurb:string; work:string[]; portfolio:Array<{title:string;url:string}>; completed:number; verified:boolean; available:boolean }
function editorCard(profile: EditorProfile): EditorCardData {
  return { user_id: profile.user_id, name: profile.display_name, handle: `@${profile.handle}`, role: profile.headline,
    city: profile.city || 'Location not set', karma: profile.karma_work, rate: profile.rate_from ? `${profile.currency} ${profile.rate_from}+` : 'Ask for a quote',
    initials: profile.display_name.split(/\s+/).map((part) => part[0] || '').join('').slice(0,2).toUpperCase(),
    color: ['sage','clay','lilac','blue'][profile.user_id % 4], tags: profile.skills, blurb: profile.bio,
    work: [], portfolio: profile.portfolio || [], completed: 0, verified: profile.is_verified, available: profile.is_available }
}

export function Network({ page, onOpenStudio }: { page: Exclude<NetworkPage, 'studio'>; onOpenStudio: () => void }) {
  const [query, setQuery] = useState('')
  const [specialty, setSpecialty] = useState('Everyone')
  const [creator, setCreator] = useState<EditorCardData | null>(null)
  const [requestSent, setRequestSent] = useState<string | null>(null)
  const [communityPosts, setCommunityPosts] = useState<Post[]>([])
  const [communityDraft, setCommunityDraft] = useState('')
  const [composerOpen, setComposerOpen] = useState(false)
  const [communityBusy, setCommunityBusy] = useState(false)
  const [projectRows, setProjectRows] = useState<VideoProject[]>([])
  const [invitations, setInvitations] = useState<Array<{project_id:number;title:string;role:string;invited_by:{handle:string;display_name:string};created_at:string}>>([])
  const [editorRows, setEditorRows] = useState<EditorProfile[]>([])
  const [selectedProject, setSelectedProject] = useState<VideoProject | null>(null)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState(false)
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const [newProjectTitle, setNewProjectTitle] = useState('')
  const [newProjectGoal, setNewProjectGoal] = useState('')
  const [editorFormOpen, setEditorFormOpen] = useState(false)
  const [editorHeadline, setEditorHeadline] = useState('')
  const [editorBio, setEditorBio] = useState('')
  const [editorSkills, setEditorSkills] = useState('')
  const [editorPortfolio, setEditorPortfolio] = useState('')
  const [editorRate, setEditorRate] = useState('')
  const [editorListed, setEditorListed] = useState(false)
  const editors = useMemo(() => editorRows.map(editorCard), [editorRows])
  const filtered = useMemo(() => editors.filter((person) => `${person.name} ${person.role} ${person.tags.join(' ')} ${person.city}`.toLowerCase().includes(query.toLowerCase()) && (specialty === 'Everyone' || person.tags.some((tag) => tag.toLowerCase().includes(specialty.toLowerCase())))), [editors, query, specialty])

  useEffect(() => {
    let cancelled = false
    if (page === 'discover') {
      videoApi.editors().then((rows) => !cancelled && setEditorRows(rows)).catch((error) => !cancelled && setLoadError(error instanceof ApiError ? error.detail : 'Could not load editors.'))
      videoApi.myEditorProfile().then((profile) => { if (!cancelled && profile) { setEditorHeadline(profile.headline); setEditorBio(profile.bio); setEditorSkills(profile.skills.join(', ')); setEditorPortfolio(profile.portfolio.map((item) => `${item.title} | ${item.url}`).join('\n')); setEditorRate(profile.rate_from?.toString() || ''); setEditorListed(profile.is_listed) } }).catch(() => undefined)
    }
    if (page === 'community') get<Post[]>('/feed/posts?limit=30').then((rows) => !cancelled && setCommunityPosts(rows)).catch((error) => !cancelled && setLoadError(error instanceof ApiError ? error.detail : 'Could not load the community feed.'))
    if (page === 'projects') {
      videoApi.projects().then((rows) => !cancelled && setProjectRows(rows)).catch((error) => !cancelled && setLoadError(error instanceof ApiError ? error.detail : 'Could not load projects.'))
      videoApi.invitations().then((rows) => !cancelled && setInvitations(rows)).catch(() => undefined)
    }
    return () => { cancelled = true }
  }, [page])

  async function createProject(event?: React.FormEvent) {
    event?.preventDefault()
    if (!newProjectTitle.trim()) return
    setBusy(true); setLoadError('')
    try {
      const project = await videoApi.createProject(newProjectTitle.trim(), { goal: newProjectGoal.trim(), audience: '', tone: '', deliverables: [] })
      setProjectRows((current) => [project, ...current]); setSelectedProject(project); setNewProjectOpen(false); setNewProjectTitle(''); setNewProjectGoal('')
    } catch (error) { setLoadError(error instanceof ApiError ? error.detail : 'Could not create project.') }
    finally { setBusy(false) }
  }

  async function publishCommunityPost(event: React.FormEvent) {
    event.preventDefault(); if (!communityDraft.trim()) return
    setCommunityBusy(true); setLoadError('')
    try { const created = await post<Post>('/feed/posts',{kind:'post',body:communityDraft.trim()}); setCommunityPosts((current) => [created,...current]); setCommunityDraft(''); setComposerOpen(false) }
    catch (error) { setLoadError(error instanceof ApiError ? error.detail : 'Could not publish your post.') }
    finally { setCommunityBusy(false) }
  }
  async function toggleAppreciation(item:Post) {
    try { const updated = await post<Post>(`/feed/posts/${item.id}/like`); setCommunityPosts((current) => current.map((post) => post.id === item.id ? updated : post)) }
    catch (error) { setLoadError(error instanceof ApiError ? error.detail : 'Could not update appreciation.') }
  }
  function postAge(date:string) { const minutes=Math.max(0,Math.floor((Date.now()-new Date(date).getTime())/60000)); return minutes<60 ? `${minutes}m` : minutes<1440 ? `${Math.floor(minutes/60)}h` : `${Math.floor(minutes/1440)}d` }

  async function acceptProjectInvite(projectId:number) {
    setBusy(true); setLoadError('')
    try { const project = await videoApi.accept(projectId); setProjectRows((current) => [project, ...current.filter((item) => item.id !== project.id)]); setInvitations((current) => current.filter((item) => item.project_id !== projectId)); setSelectedProject(project) }
    catch (error) { setLoadError(error instanceof ApiError ? error.detail : 'Could not accept invitation.') }
    finally { setBusy(false) }
  }

  async function saveEditorProfile(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setLoadError('')
    try {
      await videoApi.saveEditorProfile({ headline: editorHeadline, bio: editorBio, skills: editorSkills.split(',').map((item) => item.trim()).filter(Boolean), portfolio: editorPortfolio.split('\n').map((line) => { const [title, ...url] = line.split('|'); return { title: title?.trim() || '', url: url.join('|').trim() } }).filter((item) => item.title && item.url), rate_from: editorRate ? Number(editorRate) : null, currency: 'INR', is_available: true, is_listed: editorListed })
      const rows = await videoApi.editors(); setEditorRows(rows); setEditorFormOpen(false); setRequestSent('Your editor profile is saved.')
    } catch (error) { setLoadError(error instanceof ApiError ? error.detail : 'Could not save your profile.') }
    finally { setBusy(false) }
  }

  async function inviteCreator(person: EditorCardData) {
    setBusy(true); setLoadError('')
    try {
      let project = projectRows.find((item) => item.role === 'owner')
      if (!project) { project = await videoApi.createProject(`Project with ${person.name}`, { goal: 'Start a collaboration' }); setProjectRows((current) => [project!, ...current]) }
      await videoApi.invite(project.id, person.handle.replace(/^@/, ''), 'editor')
      setRequestSent(`Invitation sent to ${person.name} for “${project.title}”.`)
    } catch (error) { setLoadError(error instanceof ApiError ? error.detail : 'Could not send invitation.') }
    finally { setBusy(false) }
  }


  if (page === 'discover') return <div className="network-page">
    <div className="network-heading"><div><div className="eyebrow">VIDEO EDITOR DIRECTORY · KARMA TRUST</div><h1>Find your next editor.</h1><p>Real profiles, a clear brief, and project invitations that live in one place.</p></div><button className="editor-cta" onClick={() => setEditorFormOpen(true)}>＋ List your skills</button></div>
    <div className="discovery-toolbar"><label className="creator-search"><span>⌕</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, style, or tool…"/><kbd>⌘ K</kbd></label><div className="filter-row">{['Everyone','Shorts','Color grading','Story-first'].map((item) => <button key={item} className={specialty === item ? 'filter-chip active' : 'filter-chip'} onClick={() => setSpecialty(item)}>{item}</button>)}</div><button className="sort-button" onClick={() => setSpecialty('Everyone')}>✧ Trusted first <span>⌄</span></button></div>
    <div className="network-section-title"><div><b>Editors worth meeting</b><span>{filtered.length} public profiles from the community</span></div><button onClick={() => { setQuery(''); setSpecialty('Everyone') }}>Clear filters ↗</button></div>
    <div className="creator-grid">{filtered.map((person) => <article className="editor-card" key={person.handle}><div className={`editor-cover ${person.color}`}><span className="cover-label">CREATOR PORTFOLIO</span><div className="cover-art"><i/><i/><i/></div><div className="cover-title">{person.portfolio[0]?.title || person.role}</div><button className="cover-play" onClick={() => setCreator(person)} aria-label={`View ${person.name}'s work`}>▶</button></div><div className="editor-info"><div className={`editor-avatar ${person.color}`}>{person.initials}{person.available && <span className="online-dot"/>}</div><button className="profile-open" onClick={() => setCreator(person)}><b>{person.name}</b>{person.verified && <span className="verified-mark" title="KARMA verified">✓</span>}<small>{person.handle}</small></button><div className="editor-rep"><span>✦</span> {person.karma}<small> trust</small></div></div><p className="editor-role">{person.role}</p><p className="editor-blurb">{person.blurb}</p><div className="editor-tags">{person.tags.map((tag) => <button key={tag} onClick={() => setSpecialty(tag)}>{tag}</button>)}</div><div className="editor-bottom"><span>⌖ {person.city}</span><b>{person.rate}</b></div><div className="editor-card-actions"><button className="portfolio-button" onClick={() => setCreator(person)}>View portfolio <span>↗</span></button><button className="invite-button" onClick={() => { setCreator(person); setRequestSent(null) }}>Invite to project</button></div></article>)}</div>
    <div className="trust-explainer"><span>✦</span><p><b>Trust that travels with the work.</b> Karma is designed around completed collaborations and community contributions—not follower counts. These preview profiles and scores are sample data.</p><button onClick={() => setRequestSent('Karma combines verified work and community contribution. Every score links to a real activity history.')}>How trust works ↗</button></div>
    {loadError && <div className="inline-feedback" role="alert">{loadError}<button onClick={() => setLoadError('')}>×</button></div>}
    {!editors.length && !loadError && <div className="empty-network"><span>✦</span><b>No public editor profiles yet.</b><p>Be the first to list your editing skills. Your Karma trust score comes from your account history.</p><button className="invite-button" onClick={() => setEditorFormOpen(true)}>Create an editor profile</button></div>}
    {editorFormOpen && <div className="network-modal-bg" onClick={(e) => { if (e.target === e.currentTarget) setEditorFormOpen(false) }}><form className="creator-modal editor-profile-form" onSubmit={saveEditorProfile}><button type="button" className="network-modal-close form-close" onClick={() => setEditorFormOpen(false)}>×</button><div className="eyebrow">YOUR CREATOR PROFILE</div><h2>Show people what you do.</h2><p>Your listing is public only when you choose to publish it. Use secure HTTPS links for portfolio reels.</p><label>Headline<input required minLength={3} maxLength={140} value={editorHeadline} onChange={(e) => setEditorHeadline(e.target.value)} placeholder="Documentary editor · short-form storyteller"/></label><label>About your work<textarea maxLength={2000} rows={3} value={editorBio} onChange={(e) => setEditorBio(e.target.value)} placeholder="What kind of stories do you help people tell?"/></label><label>Skills and tools<input value={editorSkills} onChange={(e) => setEditorSkills(e.target.value)} placeholder="Premiere Pro, DaVinci Resolve, captions"/></label><label>Portfolio links<textarea rows={3} value={editorPortfolio} onChange={(e) => setEditorPortfolio(e.target.value)} placeholder={'One per line: Project name | https://your-reel.example'} /></label><label>Starting rate (INR)<input type="number" min="0" value={editorRate} onChange={(e) => setEditorRate(e.target.value)} placeholder="Optional"/></label><label className="listing-toggle"><input type="checkbox" checked={editorListed} onChange={(e) => setEditorListed(e.target.checked)}/> Publish my profile in editor search</label>{loadError && <p className="form-error">{loadError}</p>}<button className="invite-button profile-save" disabled={busy}>{busy ? 'Saving…' : 'Save editor profile'}</button></form></div>}
    {requestSent && !creator && <div className="inline-feedback" role="status">{requestSent}<button onClick={() => setRequestSent(null)}>×</button></div>}
    {creator && <div className="network-modal-bg" onClick={(e) => { if (e.target === e.currentTarget) setCreator(null) }}><div className="creator-modal" role="dialog" aria-modal="true" aria-label={`${creator.name} portfolio`}><button className="network-modal-close" onClick={() => setCreator(null)}>×</button><div className={`profile-hero ${creator.color}`}><div className={`editor-avatar large ${creator.color}`}>{creator.initials}{creator.available && <span className="online-dot"/>}</div><div><div className="profile-name-line"><h2>{creator.name}</h2>{creator.verified && <span className="verified-mark" title="KARMA verified">✓</span>}</div><p>{creator.role} · {creator.city}</p><span className="profile-trust">✦ {creator.karma} work trust · {creator.verified ? 'verified account' : 'community profile'}</span></div></div><p className="profile-bio">{creator.blurb}</p><div className="profile-skills">{creator.tags.map((tag) => <span key={tag}>{tag}</span>)}</div><div className="portfolio-title-row"><b>Selected work</b><span>Links supplied by the editor</span></div>{creator.portfolio.length ? <div className="portfolio-links">{creator.portfolio.map((item) => <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer"><span>▶</span>{item.title}<small>Open reel ↗</small></a>)}</div> : <p className="no-portfolio">This editor hasn’t added portfolio links yet.</p>}<div className="profile-skills">{creator.tags.map((tag) => <span key={tag}>{tag}</span>)}</div><div className="profile-footer"><div><small>Starting at</small><b>{creator.rate}</b></div><button className="invite-button" disabled={busy} onClick={() => void inviteCreator(creator)}>{busy ? 'Sending…' : 'Invite to a project →'}</button></div>{requestSent && <div className="request-feedback" role="status">✓ {requestSent}</div>}</div></div>}
  </div>

  if (page === 'projects') return selectedProject ? <ProjectRoom
    projectId={selectedProject.id}
    title={selectedProject.title}
    onBack={() => setSelectedProject(null)}
    onOpenStudio={onOpenStudio}
  /> : <div className="network-page"><div className="network-heading"><div><div className="eyebrow">YOUR COLLABORATION SPACE · PRIVATE PROJECTS</div><h1>Projects that move together.</h1><p>Brief, footage, feedback, and edits in one room. Your work, your people.</p></div><button className="editor-cta" onClick={() => setNewProjectOpen(true)}>＋ New project</button></div>{loadError && <div className="inline-feedback" role="alert">{loadError}<button onClick={() => setLoadError('')}>×</button></div>}{invitations.length > 0 && <div className="incoming-invites"><div className="incoming-invites-title"><b>Project invitations</b><small>Invited collaborators must accept before they can view a room.</small></div>{invitations.map((invite) => <div className="incoming-invite" key={invite.project_id}><span><b>{invite.title}</b><small>{invite.invited_by.display_name} · invited as {invite.role}</small></span><button className="invite-button" disabled={busy} onClick={() => void acceptProjectInvite(invite.project_id)}>{busy ? 'Joining…' : 'Accept invite'}</button></div>)}</div>}<div className="project-summary"><div><span className="summary-dot green"/><b>{projectRows.filter((p) => !['approved','archived'].includes(p.status)).length} active</b><small>projects</small></div><div><span className="summary-dot amber"/><b>{projectRows.filter((p) => p.status === 'in_review').length} needs you</b><small>review</small></div><div><span className="summary-icon">✦</span><b>{projectRows.length ? Math.round(projectRows.reduce((sum,p) => sum + p.members.reduce((n,m) => n + m.karma_work,0) / Math.max(1,p.members.length),0) / projectRows.length) : '—'}</b><small>team work trust</small></div></div><div className="network-section-title"><div><b>Recent projects</b><span>Your private workspaces</span></div><button onClick={() => videoApi.projects().then(setProjectRows).catch((error) => setLoadError(error instanceof ApiError ? error.detail : 'Could not refresh projects.'))}>↻ Refresh</button></div>{projectRows.length ? <div className="project-list">{projectRows.map((project, i) => <article className="project-card" key={project.id}><div className={`project-cover ${['sage','clay','lilac','blue'][project.id % 4]}`}><span>{project.title.split(/\s+/).slice(0,2).map((word) => word[0]).join('').toUpperCase()}</span><div className="project-mini-art"><i/><i/><i/></div></div><div className="project-detail"><div className="project-status-row"><span className={`project-status status-${i % 3}`}>{project.status.replace(/_/g, ' ')}</span><span>{project.members.length} member{project.members.length === 1 ? '' : 's'}</span></div><h2>{project.title}</h2><p>{project.members.map((member) => member.display_name).join(' · ')}</p><div className="project-progress"><div><span>Project status</span><b>{project.status.replace(/_/g, ' ')}</b></div><i><span style={{width: project.status === 'approved' ? '100%' : project.status === 'in_review' ? '78%' : project.status === 'in_progress' ? '52%' : '18%'}}/></i></div><div className="project-people">{project.members.slice(0,3).map((member) => <div title={`${member.display_name} · ${member.role}`} className={`mini-avatar ${['sage','clay','lilac','blue'][member.user_id % 4]}`} key={member.user_id}>{member.display_name.split(/\s+/).map((part) => part[0]).join('').slice(0,2)}</div>)}<span>{project.role} · {project.members.length} collaborator{project.members.length === 1 ? '' : 's'}</span></div></div><button className="open-project-button" onClick={() => setSelectedProject(project)}>{project.status === 'in_review' ? 'Review cut' : 'Open workspace'} <span>→</span></button></article>)}</div> : <div className="empty-network"><span>▤</span><b>Your projects will live here.</b><p>Create a private workspace, set the brief, invite an editor by handle, and review cuts with timecoded notes.</p><button className="invite-button" onClick={() => setNewProjectOpen(true)}>Create your first project</button></div>}<div className="collab-note"><div>◈</div><p><b>Real project rooms, not just a file handoff.</b><br/>Projects, members, and review notes are stored in KARMA. Video assets use the configured private object store.</p><button onClick={() => setRequestSent('Project data is protected by authenticated membership checks. Invited collaborators must accept before they can view the room.')}>About access ↗</button></div>{requestSent && <div className="inline-feedback">{requestSent}<button onClick={() => setRequestSent(null)}>×</button></div>}{newProjectOpen && <div className="network-modal-bg" onClick={(e) => { if (e.target === e.currentTarget) setNewProjectOpen(false) }}><form className="creator-modal editor-profile-form" onSubmit={createProject}><button type="button" className="network-modal-close form-close" onClick={() => setNewProjectOpen(false)}>×</button><div className="eyebrow">NEW PRIVATE WORKSPACE</div><h2>Start with the brief.</h2><p>Create a project, then invite an editor by their Cutroom handle. Your project stays private to its members.</p><label>Project name<input required minLength={3} maxLength={140} value={newProjectTitle} onChange={(e) => setNewProjectTitle(e.target.value)} placeholder="A short name your collaborators will recognize"/></label><label>What are you making?<textarea rows={3} value={newProjectGoal} onChange={(e) => setNewProjectGoal(e.target.value)} placeholder="Audience, outcome, tone, important facts…"/></label>{loadError && <p className="form-error">{loadError}</p>}<button className="invite-button profile-save" disabled={busy}>{busy ? 'Creating…' : 'Create project room →'}</button></form></div>}</div>

  return <div className="network-page community-page"><div className="network-heading"><div><div className="eyebrow">KARMA COMMUNITY · REAL CREATOR POSTS</div><h1>Good work is worth sharing.</h1><p>Trade notes, find collaborators, and show the process—not just the polish.</p></div><button className="editor-cta" onClick={() => setComposerOpen(true)}>＋ Share a note</button></div>{loadError && <div className="inline-feedback" role="alert">{loadError}<button onClick={() => setLoadError('')}>×</button></div>}<div className="community-layout"><div className="community-feed">{composerOpen ? <form className="feed-composer-form" onSubmit={publishCommunityPost}><textarea autoFocus rows={3} maxLength={2000} value={communityDraft} onChange={(e) => setCommunityDraft(e.target.value)} placeholder="Share a work-in-progress, an editing note, or a collaboration call…"/><div><small>{communityDraft.length}/2000 · Posts are public on the KARMA feed.</small><button type="button" onClick={() => {setComposerOpen(false);setCommunityDraft('')}}>Cancel</button><button className="invite-button" disabled={communityBusy || !communityDraft.trim()}>{communityBusy ? 'Publishing…' : 'Publish note'}</button></div></form> : <div className="feed-composer"><div className="composer-avatar">✦</div><button onClick={() => setComposerOpen(true)}>What are you working on?</button><span>＋</span></div>}{communityPosts.length ? communityPosts.map((item) => <article className="community-post" key={item.id}><div className="post-author"><div className="editor-avatar sage">{(item.author_name || item.author_handle || '?').split(/\s+/).map((part) => part[0]).join('').slice(0,2).toUpperCase()}</div><div><b>{item.author_name || item.author_handle || 'KARMA creator'} {item.author_tier && <span className="verified-mark" title={item.author_tier}>✓</span>}</b><small>@{item.author_handle || 'creator'} · {postAge(item.created_at)} · {item.kind}</small></div><span className="post-kind">✦ {item.author_karma ?? '—'} trust</span></div><p>{item.body}</p>{item.media_urls.length > 0 && <div className="community-media">{item.media_urls.map((url) => <img key={url} src={url} loading="lazy" alt="Creator post media"/>)}</div>}{item.hashtags.length > 0 && <div className="post-hashtags">{item.hashtags.map((tag) => <span key={tag}>#{tag}</span>)}</div>}<div className="post-actions"><button onClick={() => void toggleAppreciation(item)}>♡ {item.likes_count} appreciations</button><button onClick={() => setRequestSent(`Open KARMA community post ${item.id} to continue the discussion.`)}>◯ {item.comments_count} replies</button></div></article>) : <div className="empty-network"><span>◉</span><b>No community posts yet.</b><p>Share the first note from this workspace. Your post will also appear in the KARMA feed.</p><button className="invite-button" onClick={() => setComposerOpen(true)}>Write a community note</button></div>}</div><aside className="community-aside"><div className="community-callout"><span>✦</span><h3>People before platforms.</h3><p>Posts here use the KARMA community feed and creator identity. Appreciation updates the shared social record.</p><button onClick={() => window.location.assign('/karma')}>Open KARMA community →</button></div><div className="community-callout trend-card"><div className="aside-title">YOUR TRUST, IN CONTEXT <span>NOT A FOLLOWER COUNT</span></div><p>Profiles show the work trust score from the shared KARMA account. Completed collaborations and community activity remain auditable.</p><button onClick={() => window.location.assign('/karma')}>View your trust ledger ↗</button></div><div className="community-aside-foot">Respectful collaboration, grounded in real work <span>✦</span></div></aside></div>{requestSent && <div className="inline-feedback" role="status">{requestSent}<button onClick={() => setRequestSent(null)}>×</button></div>}</div>
}
