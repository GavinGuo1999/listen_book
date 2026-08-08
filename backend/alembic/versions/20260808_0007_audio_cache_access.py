"""add audio cache access timestamp

Revision ID: 20260808_0007
Revises: 20260802_0006
Create Date: 2026-08-08
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20260808_0007"
down_revision: str | None = "20260802_0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "audio_assets",
        sa.Column("last_accessed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        op.f("ix_audio_assets_last_accessed_at"),
        "audio_assets",
        ["last_accessed_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_audio_assets_last_accessed_at"),
        table_name="audio_assets",
    )
    op.drop_column("audio_assets", "last_accessed_at")
