"""Authenticated video collaboration: projects, invitations, review notes, and source media.

This router stores collaboration state in the shared KARMA database and video bytes in the
configured object store. AI processing/rendering is intentionally a separate provider adapter;
this API never labels a transcript or edit as AI-generated when no processor ran.
"""
from __future__ import annotations

import hashlib
import hmac
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, File, Header, HTTPException, UploadFile, status
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.core.deps import CurrentUser, SessionDep
from app.core.ports import build_cache
from app.models.media import MediaObject
from app.models.user import User
from app.models.video import VideoEditorProfile, VideoProject, VideoProjectAsset, VideoProjectMember, VideoReviewNote
from app.schemas.video import (
    EditorProfileUpsert, ProjectAssetOut, ProjectCreate, ProjectInvite, ProjectOut, ProjectUpdate,
    ReviewNoteCreate, ReviewNoteOut, ReviewNoteUpdate,
)
from app.services.storage import StorageUnavailable, object_storage

router = APIRouter(prefix="/video", tags=["Video collaboration"])
_upload_cache = build_cache()


def _member_dict(member: VideoProjectMember, user: User) -> dict:
    return {"user_id": user.id, "handle": user.handle, "display_name": user.display_name,
            "avatar_url": user.avatar_url, "karma": user.karma, "karma_work": user.karma_work,
            "role": member.role, "status": member.status}


async def _project_access(session, project_id: int, user_id: int, *, active_only: bool = True):
    project = await session.get(VideoProject, project_id)
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")
    member = await session.get(VideoProjectMember, (project_id, user_id))
    if member is None or (active_only and member.status != "active"):
        raise HTTPException(status_code=404, detail="Project not found")
    return project, member


async def _project_out(session, project: VideoProject, member: VideoProjectMember) -> ProjectOut:
    rows = (await session.execute(
        select(VideoProjectMember, User)
        .join(User, User.id == VideoProjectMember.user_id)
        .where(VideoProjectMember.project_id == project.id)
        .order_by(VideoProjectMember.created_at)
    )).all()
    return ProjectOut(
        id=project.id, title=project.title, brief=project.brief or {}, status=project.status,
        role=member.role, members=[_member_dict(m, u) for m, u in rows],
        created_at=project.created_at.isoformat(), updated_at=project.updated_at.isoformat(),
    )


def _editor_out(profile: VideoEditorProfile, user: User) -> dict:
    return {"user_id": user.id, "handle": user.handle, "display_name": user.display_name,
            "avatar_url": user.avatar_url, "city": user.city, "bio": profile.bio or user.bio,
            "headline": profile.headline, "skills": profile.skills or [], "portfolio": profile.portfolio or [], "rate_from": profile.rate_from,
            "currency": profile.currency, "is_available": profile.is_available,
            "is_verified": user.is_verified, "verification_tier": user.verification_tier,
            "karma": user.karma, "karma_work": user.karma_work,
            "is_listed": profile.is_listed, "updated_at": profile.updated_at.isoformat()}


@router.get("/editors")
async def list_video_editors(session: SessionDep, q: str | None = None, city: str | None = None,
                            limit: int = 30, offset: int = 0):
    limit = min(max(limit, 1), 60)
    statement = (select(VideoEditorProfile, User)
                 .join(User, User.id == VideoEditorProfile.user_id)
                 .where(VideoEditorProfile.is_listed == True, User.is_suspended == False)
                 .order_by(User.karma_work.desc(), VideoEditorProfile.updated_at.desc())
                 .offset(max(offset, 0)).limit(limit))
    rows = (await session.execute(statement)).all()
    result = [_editor_out(profile, person) for profile, person in rows]
    if q:
        term = q.strip().casefold()
        result = [item for item in result if term in " ".join([item["display_name"], item["handle"], item["headline"], item["bio"], *item["skills"]]).casefold()]
    if city:
        term = city.strip().casefold()
        result = [item for item in result if term in (item["city"] or "").casefold()]
    return result


@router.get("/editors/me")
async def get_my_editor_profile(session: SessionDep, user: CurrentUser):
    profile = await session.get(VideoEditorProfile, user.id)
    if profile is None:
        return None
    return _editor_out(profile, user)


@router.put("/editors/me")
async def upsert_my_editor_profile(payload: EditorProfileUpsert, session: SessionDep, user: CurrentUser):
    profile = await session.get(VideoEditorProfile, user.id)
    if profile is None:
        profile = VideoEditorProfile(user_id=user.id)
        session.add(profile)
    profile.headline = payload.headline.strip()
    profile.bio = payload.bio.strip()
    profile.skills = list(dict.fromkeys(skill.strip() for skill in payload.skills if skill.strip()))
    profile.portfolio = [item.model_dump(mode="json") for item in payload.portfolio]
    profile.rate_from = payload.rate_from
    profile.currency = payload.currency
    profile.is_available = payload.is_available
    profile.is_listed = payload.is_listed
    profile.updated_at = datetime.now(UTC)
    await session.flush()
    return _editor_out(profile, user)


@router.post("/projects", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
async def create_project(payload: ProjectCreate, session: SessionDep, user: CurrentUser):
    project = VideoProject(owner_id=user.id, title=payload.title, brief=payload.brief, status="brief")
    session.add(project)
    await session.flush()
    owner = VideoProjectMember(project_id=project.id, user_id=user.id, role="owner", status="active")
    session.add(owner)
    await session.flush()
    return await _project_out(session, project, owner)


@router.get("/projects", response_model=list[ProjectOut])
async def list_projects(session: SessionDep, user: CurrentUser):
    rows = (await session.execute(
        select(VideoProject, VideoProjectMember)
        .join(VideoProjectMember, VideoProjectMember.project_id == VideoProject.id)
        .where(VideoProjectMember.user_id == user.id, VideoProjectMember.status == "active")
        .order_by(VideoProject.updated_at.desc(), VideoProject.id.desc())
    )).all()
    return [await _project_out(session, project, member) for project, member in rows]


@router.get("/invitations/me")
async def list_invitations(session: SessionDep, user: CurrentUser):
    rows = (await session.execute(
        select(VideoProjectMember, VideoProject, User)
        .join(VideoProject, VideoProject.id == VideoProjectMember.project_id)
        .join(User, User.id == VideoProjectMember.invited_by)
        .where(VideoProjectMember.user_id == user.id, VideoProjectMember.status == "pending")
        .order_by(VideoProjectMember.created_at.desc())
    )).all()
    return [{"project_id": member.project_id, "title": project.title, "role": member.role,
             "invited_by": {"handle": inviter.handle, "display_name": inviter.display_name},
             "created_at": member.created_at.isoformat()} for member, project, inviter in rows]


@router.get("/projects/{project_id}", response_model=ProjectOut)
async def get_project(project_id: int, session: SessionDep, user: CurrentUser):
    project, member = await _project_access(session, project_id, user.id)
    return await _project_out(session, project, member)


@router.patch("/projects/{project_id}", response_model=ProjectOut)
async def update_project(project_id: int, payload: ProjectUpdate, session: SessionDep, user: CurrentUser):
    project, member = await _project_access(session, project_id, user.id)
    changes = payload.model_dump(exclude_unset=True)
    if "title" in changes or "brief" in changes:
        if member.role != "owner":
            raise HTTPException(status_code=403, detail="Only the project owner can edit the brief")
        if "title" in changes and changes["title"] is not None:
            project.title = changes["title"]
        if "brief" in changes and changes["brief"] is not None:
            project.brief = changes["brief"]
    if "status" in changes and changes["status"] is not None:
        new_status = changes["status"]
        if new_status in {"approved", "archived"} and member.role != "owner":
            raise HTTPException(status_code=403, detail="Only the project owner can approve or archive")
        allowed = {
            "brief": {"in_progress", "archived"},
            "in_progress": {"in_review", "archived"},
            "in_review": {"changes_requested", "approved", "in_progress"},
            "changes_requested": {"in_progress", "in_review", "archived"},
            "approved": {"in_progress", "archived"},
            "archived": {"in_progress"},
        }
        if new_status not in allowed.get(project.status, set()):
            raise HTTPException(status_code=409, detail=f"Cannot move project from {project.status} to {new_status}")
        project.status = new_status
    project.updated_at = datetime.now(UTC)
    await session.flush()
    return await _project_out(session, project, member)


@router.post("/projects/{project_id}/invites", status_code=status.HTTP_201_CREATED)
async def invite_member(project_id: int, payload: ProjectInvite, session: SessionDep, user: CurrentUser):
    project, member = await _project_access(session, project_id, user.id)
    if member.role != "owner":
        raise HTTPException(status_code=403, detail="Only the project owner can invite collaborators")
    invitee = await session.scalar(select(User).where(User.handle == payload.handle))
    if invitee is None or invitee.is_suspended:
        raise HTTPException(status_code=404, detail="Creator not found")
    if invitee.id == user.id:
        raise HTTPException(status_code=422, detail="You already own this project")
    existing = await session.get(VideoProjectMember, (project_id, invitee.id))
    if existing is not None:
        if existing.status == "active":
            raise HTTPException(status_code=409, detail="This creator is already a project member")
        raise HTTPException(status_code=409, detail="An invitation is already pending")
    session.add(VideoProjectMember(project_id=project_id, user_id=invitee.id,
                                   role=payload.role, status="pending", invited_by=user.id))
    project.updated_at = datetime.now(UTC)
    await session.flush()
    return {"project_id": project.id, "handle": invitee.handle, "role": payload.role, "status": "pending"}


@router.post("/projects/{project_id}/accept")
async def accept_invitation(project_id: int, session: SessionDep, user: CurrentUser):
    project, member = await _project_access(session, project_id, user.id, active_only=False)
    if member.status != "pending":
        raise HTTPException(status_code=409, detail="No pending invitation for this project")
    member.status = "active"
    project.updated_at = datetime.now(UTC)
    await session.flush()
    return await _project_out(session, project, member)


@router.get("/projects/{project_id}/notes", response_model=list[ReviewNoteOut])
async def list_notes(project_id: int, session: SessionDep, user: CurrentUser):
    await _project_access(session, project_id, user.id)
    rows = (await session.execute(
        select(VideoReviewNote, User).join(User, User.id == VideoReviewNote.author_id)
        .where(VideoReviewNote.project_id == project_id)
        .order_by(VideoReviewNote.time_seconds, VideoReviewNote.created_at)
    )).all()
    return [ReviewNoteOut(id=note.id, project_id=note.project_id, time_seconds=note.time_seconds,
                          body=note.body, resolved=note.resolved,
                          author={"id": author.id, "handle": author.handle, "display_name": author.display_name,
                                  "avatar_url": author.avatar_url}, created_at=note.created_at.isoformat())
            for note, author in rows]


@router.post("/projects/{project_id}/notes", response_model=ReviewNoteOut, status_code=status.HTTP_201_CREATED)
async def create_note(project_id: int, payload: ReviewNoteCreate, session: SessionDep, user: CurrentUser):
    project, _ = await _project_access(session, project_id, user.id)
    note = VideoReviewNote(project_id=project_id, author_id=user.id,
                           time_seconds=payload.time_seconds, body=payload.body.strip())
    session.add(note)
    project.updated_at = datetime.now(UTC)
    await session.flush()
    return ReviewNoteOut(id=note.id, project_id=note.project_id, time_seconds=note.time_seconds,
                         body=note.body, resolved=note.resolved,
                         author={"id": user.id, "handle": user.handle, "display_name": user.display_name,
                                 "avatar_url": user.avatar_url}, created_at=note.created_at.isoformat())


@router.patch("/projects/{project_id}/notes/{note_id}", response_model=ReviewNoteOut)
async def update_note(project_id: int, note_id: int, payload: ReviewNoteUpdate,
                      session: SessionDep, user: CurrentUser):
    _, member = await _project_access(session, project_id, user.id)
    note = await session.get(VideoReviewNote, note_id)
    if note is None or note.project_id != project_id:
        raise HTTPException(status_code=404, detail="Review note not found")
    if note.author_id != user.id and member.role not in {"owner", "editor"}:
        raise HTTPException(status_code=403, detail="Only the author or project editor can resolve this note")
    note.resolved = payload.resolved
    note.resolved_by = user.id if payload.resolved else None
    note.updated_at = datetime.now(UTC)
    author = await session.get(User, note.author_id)
    return ReviewNoteOut(id=note.id, project_id=note.project_id, time_seconds=note.time_seconds,
                         body=note.body, resolved=note.resolved,
                         author={"id": author.id, "handle": author.handle, "display_name": author.display_name,
                                 "avatar_url": author.avatar_url}, created_at=note.created_at.isoformat())


def _sniff_video(data: bytes) -> str | None:
    if len(data) >= 12 and data[4:8] == b"ftyp":
        return "video/mp4"
    if data.startswith(b"\x1aE\xdf\xa3"):
        return "video/webm"
    return None


@router.post("/projects/{project_id}/assets", status_code=status.HTTP_201_CREATED)
async def upload_project_video(project_id: int, file: Annotated[UploadFile, File()],
                               session: SessionDep, user: CurrentUser):
    project, _ = await _project_access(session, project_id, user.id)
    try:
        count = await _upload_cache.incr_window(f"karma:video:upload:{user.id}", settings.MEDIA_UPLOAD_WINDOW)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Video upload protections are unavailable") from exc
    if count > settings.MEDIA_UPLOAD_LIMIT:
        raise HTTPException(status_code=429, detail="Video upload limit reached; try again later")
    maximum = settings.MAX_VIDEO_UPLOAD_SIZE_MB * 1024 * 1024
    chunks: list[bytes] = []
    total = 0
    try:
        while chunk := await file.read(1024 * 1024):
            total += len(chunk)
            if total > maximum:
                raise HTTPException(status_code=413, detail=f"Video exceeds {settings.MAX_VIDEO_UPLOAD_SIZE_MB} MB")
            chunks.append(chunk)
    finally:
        await file.close()
    data = b"".join(chunks)
    detected = _sniff_video(data)
    if detected is None:
        raise HTTPException(status_code=415, detail="Only MP4/MOV (ftyp) and WebM video files are supported")
    claimed = (file.content_type or "").lower()
    if claimed not in {"", "application/octet-stream", detected, "video/quicktime" if detected == "video/mp4" else detected}:
        raise HTTPException(status_code=415, detail="Declared and detected video types differ")
    content_type = "video/webm" if detected == "video/webm" else ("video/quicktime" if claimed == "video/quicktime" else "video/mp4")
    object_id = str(uuid4())
    now = datetime.now(UTC)
    digest = hashlib.sha256(data).hexdigest()
    key = f"video-projects/{project.id}/{user.id}/{now:%Y/%m}/{object_id}"
    media = MediaObject(id=object_id, owner_id=user.id, purpose="video_project", storage_key=key,
                        content_type=content_type, byte_size=len(data), sha256=digest, status="uploading")
    session.add(media)
    await session.flush()
    try:
        await object_storage.put(key, data, content_type=content_type, sha256=digest)
    except StorageUnavailable as exc:
        raise HTTPException(status_code=503, detail="Video storage unavailable") from exc
    media.status = "ready"
    asset = VideoProjectAsset(project_id=project.id, media_id=object_id, uploaded_by=user.id,
                              filename=(file.filename or "video").replace("/", "_").replace("\\", "_")[:255])
    session.add(asset)
    project.updated_at = datetime.now(UTC)
    await session.flush()
    return {"id": asset.id, "media_id": object_id, "filename": asset.filename,
            "content_type": content_type, "byte_size": len(data), "sha256": digest,
            "url": f"{settings.API_PREFIX}/video/assets/{object_id}", "uploaded_by": user.id,
            "created_at": asset.created_at.isoformat()}


@router.get("/projects/{project_id}/assets", response_model=list[ProjectAssetOut])
async def list_project_assets(project_id: int, session: SessionDep, user: CurrentUser):
    await _project_access(session, project_id, user.id)
    rows = (await session.execute(
        select(VideoProjectAsset, MediaObject)
        .join(MediaObject, MediaObject.id == VideoProjectAsset.media_id)
        .where(VideoProjectAsset.project_id == project_id)
        .order_by(VideoProjectAsset.created_at.desc())
    )).all()
    return [ProjectAssetOut(id=a.id, media_id=m.id, filename=a.filename, content_type=m.content_type,
                            byte_size=m.byte_size, sha256=m.sha256,
                            url=f"{settings.API_PREFIX}/video/assets/{m.id}", uploaded_by=a.uploaded_by,
                            created_at=a.created_at.isoformat()) for a, m in rows]


@router.get("/assets/{media_id}")
async def get_project_video(media_id: UUID, session: SessionDep, user: CurrentUser,
                            range_header: Annotated[str | None, Header(alias="Range")] = None):
    media_id_str = str(media_id)
    asset = await session.scalar(select(VideoProjectAsset).where(VideoProjectAsset.media_id == media_id_str))
    if asset is None:
        raise HTTPException(status_code=404, detail="Video asset not found")
    await _project_access(session, asset.project_id, user.id)
    media = await session.get(MediaObject, media_id_str)
    if media is None or media.status != "ready":
        raise HTTPException(status_code=404, detail="Video asset not found")
    try:
        stored = await object_storage.get(media.storage_key)
    except StorageUnavailable as exc:
        raise HTTPException(status_code=503, detail="Video storage unavailable") from exc
    if stored is None or len(stored.data) != media.byte_size or not hmac.compare_digest(hashlib.sha256(stored.data).hexdigest(), media.sha256):
        raise HTTPException(status_code=503, detail="Video integrity check failed")
    data = stored.data
    headers = {"Accept-Ranges": "bytes", "Cache-Control": "private, no-store", "ETag": f'"{media.sha256}"', "X-Content-Type-Options": "nosniff"}
    if range_header:
        try:
            unit, span = range_header.split("=", 1)
            if unit != "bytes" or "," in span:
                raise ValueError
            first, last = span.split("-", 1)
            if first == "":
                suffix = int(last)
                if suffix <= 0:
                    raise ValueError
                start, end = max(0, len(data) - suffix), len(data) - 1
            else:
                start = int(first)
                end = min(int(last), len(data) - 1) if last else len(data) - 1
            if start < 0 or end < start or start >= len(data):
                raise ValueError
        except (ValueError, IndexError):
            raise HTTPException(status_code=416, detail="Invalid byte range", headers={"Content-Range": f"bytes */{len(data)}"})
        part = data[start:end+1]
        headers["Content-Range"] = f"bytes {start}-{end}/{len(data)}"
        headers["Content-Length"] = str(len(part))
        return Response(part, status_code=206, media_type=media.content_type, headers=headers)
    headers["Content-Length"] = str(len(data))
    return Response(data, media_type=media.content_type, headers=headers)
