"""add user tts settings and secondary audio voice

Revision ID: 20260802_0006
Revises: 20260715_0005
Create Date: 2026-08-02
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20260802_0006"
down_revision: str | None = "20260715_0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_AUDIO_UNIQUE = "audio_assets_sentence_id_model_name_model_version_voice_spe_key"
NEW_AUDIO_UNIQUE = "uq_audio_assets_tts_profile"


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "tts_chinese_voice",
            sa.String(length=120),
            server_default="zh-CN-XiaoxiaoNeural",
            nullable=False,
        ),
    )
    op.add_column(
        "users",
        sa.Column(
            "tts_english_voice",
            sa.String(length=120),
            server_default="en-US-JennyNeural",
            nullable=False,
        ),
    )
    op.add_column(
        "users",
        sa.Column("tts_speed", sa.Integer(), server_default="100", nullable=False),
    )
    op.create_check_constraint(
        "ck_users_tts_speed",
        "users",
        "tts_speed BETWEEN 80 AND 120",
    )

    op.add_column(
        "audio_assets",
        sa.Column(
            "secondary_voice",
            sa.String(length=120),
            server_default="en-US-JennyNeural",
            nullable=False,
        ),
    )
    op.drop_constraint(OLD_AUDIO_UNIQUE, "audio_assets", type_="unique")
    op.create_unique_constraint(
        NEW_AUDIO_UNIQUE,
        "audio_assets",
        [
            "sentence_id",
            "model_name",
            "model_version",
            "voice",
            "secondary_voice",
            "speed",
            "text_hash",
        ],
    )


def downgrade() -> None:
    op.drop_constraint(NEW_AUDIO_UNIQUE, "audio_assets", type_="unique")
    op.execute(
        sa.text(
            """
            DELETE FROM audio_assets
            WHERE id IN (
                SELECT id
                FROM (
                    SELECT
                        id,
                        row_number() OVER (
                            PARTITION BY
                                sentence_id,
                                model_name,
                                model_version,
                                voice,
                                speed,
                                text_hash
                            ORDER BY created_at DESC
                        ) AS duplicate_rank
                    FROM audio_assets
                ) ranked_assets
                WHERE duplicate_rank > 1
            )
            """
        )
    )
    op.create_unique_constraint(
        OLD_AUDIO_UNIQUE,
        "audio_assets",
        [
            "sentence_id",
            "model_name",
            "model_version",
            "voice",
            "speed",
            "text_hash",
        ],
    )
    op.drop_column("audio_assets", "secondary_voice")

    op.drop_constraint("ck_users_tts_speed", "users", type_="check")
    op.drop_column("users", "tts_speed")
    op.drop_column("users", "tts_english_voice")
    op.drop_column("users", "tts_chinese_voice")
