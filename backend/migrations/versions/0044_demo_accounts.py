"""demo accounts that expire

Revision ID: 0044_demo_accounts
Revises: 0043_ai_assistant
Create Date: 2027-01-01 23:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0044_demo_accounts"
down_revision: str | None = "0043_ai_assistant"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("demo_expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("demo_visitor", sa.String(32), nullable=True))
    op.create_index("ix_users_demo_expires_at", "users", ["demo_expires_at"])
    op.add_column("organizations", sa.Column("demo_expires_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("organizations", "demo_expires_at")
    op.drop_index("ix_users_demo_expires_at", table_name="users")
    op.drop_column("users", "demo_visitor")
    op.drop_column("users", "demo_expires_at")
