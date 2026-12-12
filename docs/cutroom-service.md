# Cutroom by KARMA — service slice

Cutroom is the creator collaboration layer on the existing KARMA identity and trust ledger. This implementation adds persistent editor profiles, private video projects, invitations, review notes, and private video assets. It uses the existing authenticated users and KARMA work-trust values; it does not create a second account system.

## Run locally

Start the API from `backend/` using the repository's normal development setup and apply migrations:

```sh
alembic upgrade head
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Start the web app from `frontend/`:

```sh
npm ci
npm run dev
```

The Vite development proxy sends `/api` requests to the backend at port 8000. Create an account in the app or use a seeded development account if your local database has been seeded. The existing KARMA app remains available at `/karma`.

For a production container deployment, the migration is included in Alembic and the existing Compose stack requires its configured PostgreSQL, Redis, S3-compatible object storage, trusted hosts, and allowed origins. Set `MAX_VIDEO_UPLOAD_SIZE_MB` (default 250 MB) deliberately to match the capacity and ingress limits of your deployment. Do not use the local filesystem object store for horizontally scaled production.

## Implemented API

All routes are under `/api/v1` and project operations require a KARMA access token.

- `GET /video/editors` — listed editor profiles with real KARMA account/work-trust data.
- `GET /video/editors/me`, `PUT /video/editors/me` — manage your public editor listing, skills, HTTPS portfolio links, availability, and optional starting rate.
- `POST /video/projects`, `GET /video/projects`, `GET /video/projects/{id}`, `PATCH /video/projects/{id}` — create and manage member-visible projects and their workflow state.
- `POST /video/projects/{id}/invites`, `GET /video/invitations/me`, `POST /video/projects/{id}/accept` — invite an existing KARMA user by handle and require the invitee to accept before access.
- `GET/POST /video/projects/{id}/notes`, `PATCH /video/projects/{id}/notes/{note_id}` — persistent timecoded review notes and resolution state.
- `POST /video/projects/{id}/assets`, `GET /video/projects/{id}/assets`, `GET /video/assets/{media_id}` — authenticated video upload, listing, and member-checked byte-range delivery.

Project media is not readable through the legacy public media endpoint. Access checks use active project membership; uninvited users receive a not-found response. Uploads validate container signatures, enforce configured size and per-account rate limits, store content in the configured object store, and persist checksums. The browser attaches the KARMA bearer token to private asset reads and uses object URLs for playback.

## What is not implemented yet

This is a real, database-backed collaboration MVP—not a finished AI nonlinear editor or a production marketplace. Specifically:

- AI transcription, text-based editing, translation, noise cleanup, generative video, and clip recommendations need a chosen provider, credentials, background jobs, and result-review handling. The UI explicitly reports that AI processing is not configured rather than generating pretend results.
- The browser can upload and preview source media; there is no multi-track editing engine, trim/cut persistence, or final video render/export pipeline yet.
- Editor portfolios currently use outbound HTTPS reel links; in-app public showreel hosting is not added.
- Project invitations and review notes persist, but delivery notifications and realtime push updates are not implemented.
- Payments, escrow, refunds, and project-specific contracts are not connected to the existing gig payment flow. Do not treat a project room as a paid contract.
- The existing KARMA feed is connected for posts and appreciation. Dedicated Cutroom moderation and project dispute workflows still need product and policy work.
- The upload endpoint buffers each request before storage. For large-scale production, replace it with signed multipart uploads and streamed/range-backed object delivery, and configure reverse-proxy request limits and quotas.

Before public launch, also complete threat modeling, abuse/report flows, privacy and retention settings, file malware/media validation, portfolio moderation, notification delivery, monitoring/backups, and an operational incident process. See the API docs in the development environment for the full request and response schemas.
