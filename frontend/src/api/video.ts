import { api, get, getBlob, patch, post, postForm } from './client'

export type VideoProject = {
  id: number
  title: string
  brief: Record<string, unknown>
  status: 'brief' | 'in_progress' | 'in_review' | 'changes_requested' | 'approved' | 'archived'
  role: string
  members: Array<{user_id:number;handle:string;display_name:string;avatar_url:string|null;karma:number;karma_work:number;role:string;status:string}>
  created_at: string
  updated_at: string
}
export type VideoNote = {
  id:number; project_id:number; time_seconds:number; body:string; resolved:boolean
  author:{id:number;handle:string;display_name:string;avatar_url:string|null}; created_at:string
}
export type EditorProfile = {
  user_id:number;handle:string;display_name:string;avatar_url:string|null;city:string|null;bio:string
  headline:string;skills:string[];portfolio:Array<{title:string;url:string}>;rate_from:number|null;currency:string;is_available:boolean
  is_verified:boolean;verification_tier:string;karma:number;karma_work:number;is_listed:boolean;updated_at:string
}

export const videoApi = {
  projects: () => get<VideoProject[]>('/video/projects'),
  project: (id:number) => get<VideoProject>(`/video/projects/${id}`),
  createProject: (title:string, brief:Record<string,unknown>) => post<VideoProject>('/video/projects',{title,brief}),
  updateProject: (id:number, values:Record<string,unknown>) => patch<VideoProject>(`/video/projects/${id}`,values),
  invite: (id:number, handle:string, role:'editor'|'reviewer'='editor') => post(`/video/projects/${id}/invites`,{handle,role}),
  invitations: () => get<Array<{project_id:number;title:string;role:string;invited_by:{handle:string;display_name:string};created_at:string}>>('/video/invitations/me'),
  accept: (id:number) => post<VideoProject>(`/video/projects/${id}/accept`),
  notes: (id:number) => get<VideoNote[]>(`/video/projects/${id}/notes`),
  addNote: (id:number,time_seconds:number,body:string) => post<VideoNote>(`/video/projects/${id}/notes`,{time_seconds,body}),
  resolveNote: (projectId:number,noteId:number,resolved:boolean) => patch<VideoNote>(`/video/projects/${projectId}/notes/${noteId}`,{resolved}),
  assets: (id:number) => get<Array<{id:number;media_id:string;filename:string;content_type:string;byte_size:number;sha256:string;url:string;uploaded_by:number;created_at:string}>>(`/video/projects/${id}/assets`),
  uploadVideo: (id:number,file:File) => { const body = new FormData(); body.append('file',file); return postForm<{id:number;media_id:string;filename:string;content_type:string;byte_size:number;sha256:string;url:string;uploaded_by:number;created_at:string}>(`/video/projects/${id}/assets`,body) },
  assetBlob: (url:string) => getBlob(url),
  editors: (q='') => get<EditorProfile[]>(`/video/editors${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  myEditorProfile: () => get<EditorProfile|null>('/video/editors/me'),
  saveEditorProfile: (body:Record<string,unknown>) => api<EditorProfile>('/video/editors/me',{method:'PUT',body:JSON.stringify(body)}),
}
