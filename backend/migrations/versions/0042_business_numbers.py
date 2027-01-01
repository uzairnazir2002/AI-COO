"""business currency and time zone, payroll expense link, alert identity

Revision ID: 0042_business_numbers
Revises: 0041_encrypt_bank_access_tokens
Create Date: 2027-01-01 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0042_business_numbers"
down_revision: str | None = "0041_encrypt_bank_access_tokens"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "organization_settings", sa.Column("currency", sa.String(3), nullable=False, server_default="USD")
    )
    op.add_column(
        "organization_settings", sa.Column("timezone", sa.String(64), nullable=False, server_default="UTC")
    )

    op.add_column(
        "workforce_payroll_periods",
        sa.Column("expense_transaction_id", sa.UUID(), nullable=True),
    )
    op.create_foreign_key(
        "fk_workforce_payroll_period_expense_tx",
        "workforce_payroll_periods",
        "transactions",
        ["expense_transaction_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column("alerts", sa.Column("fingerprint", sa.String(255), nullable=True))
    op.add_column("alerts", sa.Column("resolved_at", sa.DateTime(), nullable=True))
    op.create_index(
        "uq_alert_org_active_fingerprint",
        "alerts",
        ["org_id", "fingerprint"],
        unique=True,
        postgresql_where=sa.text("resolved_at IS NULL AND fingerprint IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_alert_org_active_fingerprint", table_name="alerts")
    # The older version only knows OPEN and DISMISSED.
    op.execute("UPDATE alerts SET status = 'DISMISSED' WHERE status = 'RESOLVED'")
    op.drop_column("alerts", "resolved_at")
    op.drop_column("alerts", "fingerprint")
    op.drop_constraint("fk_workforce_payroll_period_expense_tx", "workforce_payroll_periods", type_="foreignkey")
    op.drop_column("workforce_payroll_periods", "expense_transaction_id")
    op.drop_column("organization_settings", "timezone")
    op.drop_column("organization_settings", "currency")
