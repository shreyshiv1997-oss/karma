"""Project privacy, collaboration permissions, review notes, and private video assets."""
from __future__ import annotations

import hashlib

import pytest
from app.services.storage import StoredObject
from tests.conftest import auth, register_user

pytestmark = pytest.mark.asyncio


class MemoryObjectStorage:
    backend_name = "test"

    def __init__(self):
        self.objects: dict[str, tuple[bytes, str]] = {}

    async def start(self): pass
    async def close(self): pass

    async def put(self, key, data, *, content_type, sha256):
        assert hashlib.sha256(data).hexdigest() == sha256
        self.objects[key] = (data, content_type)

    async def get(self, key):
        value = self.objects.get(key)
        return StoredObject(value[0], value[1]) if value else None

    async def delete(self, key): self.objects.pop(key, None)


@pytest.fixture
def video_storage(monkeypatch):
    from app.routers import video
    storage = MemoryObjectStorage()
    monkeypatch.setattr(video, "object_storage", storage)
    return storage


async def make_project(client, owner):
    response = await client.post("/api/v1/video/projects", headers=auth(owner["token"]),
                                 json={"title": "Neighbourhood story", "brief": {"audience": "locals", "tone": "warm"}})
    assert response.status_code == 201, response.text
    return response.json()


async def test_projects_are_private_and_owner_can_update_brief(client, session_factory):
    owner = await register_user(client, handle="video_owner")
    stranger = await register_user(client, handle="video_stranger")
    project = await make_project(client, owner)
    assert project["role"] == "owner"
    assert project["members"][0]["handle"] == "video_owner"

    listed = await client.get("/api/v1/video/projects", headers=auth(owner["token"]))
    assert listed.status_code == 200
    assert [row["id"] for row in listed.json()] == [project["id"]]

    hidden = await client.get(f"/api/v1/video/projects/{project['id']}", headers=auth(stranger["token"]))
    assert hidden.status_code == 404
    changed = await client.patch(f"/api/v1/video/projects/{project['id']}", headers=auth(owner["token"]),
                                 json={"title": "A better title", "brief": {"audience": "everyone"}})
    assert changed.status_code == 200
    assert changed.json()["title"] == "A better title"
    assert changed.json()["brief"] == {"audience": "everyone"}


async def test_invite_requires_owner_and_invitee_acceptance(client, session_factory):
    owner = await register_user(client, handle="project_owner")
    editor = await register_user(client, handle="project_editor")
    other = await register_user(client, handle="project_other")
    project = await make_project(client, owner)
    project_id = project["id"]

    invited = await client.post(f"/api/v1/video/projects/{project_id}/invites", headers=auth(owner["token"]),
                                json={"handle": "project_editor", "role": "editor"})
    assert invited.status_code == 201, invited.text
    assert invited.json()["status"] == "pending"
    assert (await client.get("/api/v1/video/invitations/me", headers=auth(editor["token"]))).json()[0]["project_id"] == project_id
    assert (await client.get(f"/api/v1/video/projects/{project_id}", headers=auth(editor["token"]))).status_code == 404

    forbidden = await client.post(f"/api/v1/video/projects/{project_id}/invites", headers=auth(other["token"]),
                                  json={"handle": "project_editor", "role": "reviewer"})
    assert forbidden.status_code == 404
    accepted = await client.post(f"/api/v1/video/projects/{project_id}/accept", headers=auth(editor["token"]))
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["role"] == "editor"
    assert accepted.json()["members"][-1]["status"] == "active"
    assert (await client.get(f"/api/v1/video/projects/{project_id}", headers=auth(editor["token"]))).status_code == 200


async def test_timecoded_notes_and_approval_state_machine(client, session_factory):
    owner = await register_user(client, handle="review_owner")
    editor = await register_user(client, handle="review_editor")
    project = await make_project(client, owner)
    pid = project["id"]
    await client.post(f"/api/v1/video/projects/{pid}/invites", headers=auth(owner["token"]),
                      json={"handle": "review_editor", "role": "editor"})
    await client.post(f"/api/v1/video/projects/{pid}/accept", headers=auth(editor["token"]))

    note = await client.post(f"/api/v1/video/projects/{pid}/notes", headers=auth(editor["token"]),
                             json={"time_seconds": 12.5, "body": "Hold this shot for one more beat."})
    assert note.status_code == 201, note.text
    assert note.json()["author"]["handle"] == "review_editor"
    notes = await client.get(f"/api/v1/video/projects/{pid}/notes", headers=auth(owner["token"]))
    assert notes.json()[0]["time_seconds"] == 12.5

    moved = await client.patch(f"/api/v1/video/projects/{pid}", headers=auth(owner["token"]), json={"status": "in_progress"})
    assert moved.status_code == 200
    review = await client.patch(f"/api/v1/video/projects/{pid}", headers=auth(owner["token"]), json={"status": "in_review"})
    assert review.status_code == 200
    approved = await client.patch(f"/api/v1/video/projects/{pid}", headers=auth(owner["token"]), json={"status": "approved"})
    assert approved.status_code == 200
    invalid = await client.patch(f"/api/v1/video/projects/{pid}", headers=auth(editor["token"]), json={"status": "approved"})
    assert invalid.status_code == 403

    resolved = await client.patch(f"/api/v1/video/projects/{pid}/notes/{note.json()['id']}", headers=auth(owner["token"]), json={"resolved": True})
    assert resolved.status_code == 200
    assert resolved.json()["resolved"] is True


async def test_editor_profiles_use_real_karma_identity_and_https_portfolio(client, session_factory):
    creator = await register_user(client, handle="cut_editor", name="Cut Editor")
    owner = await register_user(client, handle="project_hirer")
    published = await client.put("/api/v1/video/editors/me", headers=auth(creator["token"]), json={
        "headline": "Documentary video editor", "bio": "People-first short films.",
        "skills": ["DaVinci Resolve", "Story editing"],
        "portfolio": [{"title": "Neighborhood stories", "url": "https://example.com/reel"}],
        "rate_from": 2500, "currency": "INR", "is_available": True, "is_listed": True,
    })
    assert published.status_code == 200, published.text
    profile = published.json()
    assert profile["handle"] == "cut_editor"
    assert profile["portfolio"][0]["url"] == "https://example.com/reel"
    assert profile["karma"] == creator["user"]["karma"]

    directory = await client.get("/api/v1/video/editors?q=Documentary")
    assert directory.status_code == 200
    assert [person["user_id"] for person in directory.json()] == [creator["user"]["id"]]
    invalid_link = await client.put("/api/v1/video/editors/me", headers=auth(creator["token"]), json={
        "headline": "Documentary video editor", "portfolio": [{"title": "Unsafe", "url": "http://example.com"}],
    })
    assert invalid_link.status_code == 422
    private = await client.get("/api/v1/video/editors/me", headers=auth(owner["token"]))
    assert private.status_code == 200
    assert private.json() is None


async def test_video_upload_is_private_and_membership_checked(client, session_factory, video_storage):
    owner = await register_user(client, handle="media_owner")
    stranger = await register_user(client, handle="media_stranger")
    project = await make_project(client, owner)
    # Minimal ISO-BMFF signature; this validates container identification, not full decode.
    sample = b"\x00\x00\x00\x18ftypisom" + b"test-video-payload"
    uploaded = await client.post(f"/api/v1/video/projects/{project['id']}/assets",
                                 headers=auth(owner["token"]),
                                 files={"file": ("scene.mp4", sample, "video/mp4")})
    assert uploaded.status_code == 201, uploaded.text
    asset = uploaded.json()
    assert asset["filename"] == "scene.mp4"
    assert asset["byte_size"] == len(sample)

    fetched = await client.get(asset["url"], headers={**auth(owner["token"]), "Range": "bytes=0-5"})
    assert fetched.status_code == 206
    assert fetched.content == sample[:6]
    assert fetched.headers["content-range"] == f"bytes 0-5/{len(sample)}"

    unauthorized = await client.get(asset["url"], headers=auth(stranger["token"]))
    assert unauthorized.status_code == 404
    public_legacy = await client.get(f"/api/v1/media/objects/{asset['media_id']}")
    assert public_legacy.status_code == 404

    malformed = await client.post(f"/api/v1/video/projects/{project['id']}/assets",
                                  headers=auth(owner["token"]), files={"file": ("evil.mp4", b"not video", "video/mp4")})
    assert malformed.status_code == 415
