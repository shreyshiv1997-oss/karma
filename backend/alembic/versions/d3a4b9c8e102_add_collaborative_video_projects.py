"""Add authenticated video project collaboration and timecoded review notes.

Revision ID: d3a4b9c8e102
Revises: b7f3d1c4a9e8
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "d3a4b9c8e102"
down_revision = "b7f3d1c4a9e8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "video_editor_profiles",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("headline", sa.String(140), nullable=False, server_default="Video editor"),
        sa.Column("bio", sa.Text(), nullable=False, server_default=""),
        sa.Column("skills", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("portfolio", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("rate_from", sa.Integer(), nullable=True),
        sa.Column("currency", sa.String(3), nullable=False, server_default="INR"),
        sa.Column("is_available", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_listed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_video_editor_profiles_listed", "video_editor_profiles", ["is_listed", "updated_at"])

    op.create_table(
        "video_projects",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(140), nullable=False),
        sa.Column("brief", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column("status", sa.String(24), nullable=False, server_default="brief"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_video_projects_owner_id", "video_projects", ["owner_id"])
    op.create_index("ix_video_projects_status", "video_projects", ["status"])
    op.create_index("ix_video_projects_owner_updated", "video_projects", ["owner_id", "updated_at"])

    op.create_table(
        "video_project_members",
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("video_projects.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="pending"),
        sa.Column("invited_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_video_project_members_user_status", "video_project_members", ["user_id", "status"])

    op.create_table(
        "video_review_notes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("video_projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("time_seconds", sa.Float(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("resolved", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("resolved_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_video_review_notes_project_id", "video_review_notes", ["project_id"])
    op.create_index("ix_video_review_notes_author_id", "video_review_notes", ["author_id"])
    op.create_index("ix_video_review_notes_project_time", "video_review_notes", ["project_id", "time_seconds"])

    op.create_table(
        "video_project_assets",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("video_projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("media_id", sa.String(36), sa.ForeignKey("media_objects.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("uploaded_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("filename", sa.String(255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_video_project_assets_project_id", "video_project_assets", ["project_id"])


def downgrade() -> None:
    op.drop_index("ix_video_project_assets_project_id", table_name="video_project_assets")
    op.drop_table("video_project_assets")
    op.drop_index("ix_video_review_notes_project_time", table_name="video_review_notes")
    op.drop_index("ix_video_review_notes_author_id", table_name="video_review_notes")
    op.drop_index("ix_video_review_notes_project_id", table_name="video_review_notes")
    op.drop_table("video_review_notes")
    op.drop_index("ix_video_project_members_user_status", table_name="video_project_members")
    op.drop_table("video_project_members")
    op.drop_index("ix_video_projects_owner_updated", table_name="video_projects")
    op.drop_index("ix_video_projects_status", table_name="video_projects")
    op.drop_index("ix_video_projects_owner_id", table_name="video_projects")
    op.drop_table("video_projects")
    op.drop_index("ix_video_editor_profiles_listed", table_name="video_editor_profiles")
    op.drop_table("video_editor_profiles")
