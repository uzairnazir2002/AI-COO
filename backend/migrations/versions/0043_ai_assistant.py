"""assistant sources, suggested actions and daily question limits

Revision ID: 0043_ai_assistant
Revises: 0042_business_numbers
Create Date: 2027-01-01 18:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0043_ai_assistant"
down_revision: str | None = "0042_business_numbers"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("ai_chat_messages", sa.Column("sources", JSONB(), nullable=False, server_default="[]"))
    op.add_column("ai_chat_messages", sa.Column("model", sa.String(100), nullable=True))

    op.create_table(
        "ai_actions",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column("org_id", sa.UUID(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("message_id", sa.UUID(), sa.ForeignKey("ai_chat_messages.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("params", JSONB(), nullable=False),
        sa.Column("details", JSONB(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("decided_by_user_id", sa.UUID(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_ai_action_message", "ai_actions", ["message_id"])

    op.create_table(
        "ai_daily_usage",
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("scope", sa.String(64), primary_key=True),
        sa.Column("used", sa.Integer(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("ai_daily_usage")
    op.drop_table("ai_actions")
    op.drop_column("ai_chat_messages", "model")
    op.drop_column("ai_chat_messages", "sources")
