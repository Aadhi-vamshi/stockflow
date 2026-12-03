"""add login rate limits

Revision ID: 09c074254c09
Revises: e9893c3637e1
Create Date: 2026-12-02 19:24:02.405804
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "09c074254c09"
down_revision: str | None = "e9893c3637e1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "login_rate_limits",
        sa.Column("key_hash", sa.String(length=64), nullable=False),
        sa.Column("bucket_type", sa.String(length=20), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("window_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("blocked_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("key_hash"),
    )
    op.create_index(
        "ix_login_rate_limits_updated_at",
        "login_rate_limits",
        ["updated_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_login_rate_limits_updated_at",
        table_name="login_rate_limits",
    )
    op.drop_table("login_rate_limits")
