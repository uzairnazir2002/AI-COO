"""encrypt bank access tokens stored as plain text

Revision ID: 0041_encrypt_bank_access_tokens
Revises: 0040_auth_confirmation_code_and_provider_settings
Create Date: 2027-01-01 00:00:00
"""

from collections.abc import Callable, Sequence

import sqlalchemy as sa
from alembic import op

from app.core.secret_crypto import decrypt_secret, encrypt_secret, is_encrypted_secret

revision: str = "0041_encrypt_bank_access_tokens"
down_revision: str | None = "0040_auth_confirmation_code_and_provider_settings"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _rewrite(convert: Callable[[str], str], *, encrypted: bool) -> None:
    conn = op.get_bind()
    rows = conn.execute(
        sa.text("SELECT id, access_token_ref FROM bank_connections WHERE access_token_ref <> ''")
    ).all()
    for row_id, token in rows:
        if is_encrypted_secret(token) is encrypted:
            conn.execute(
                sa.text("UPDATE bank_connections SET access_token_ref = :token WHERE id = :id"),
                {"token": convert(token), "id": row_id},
            )


def upgrade() -> None:
    _rewrite(encrypt_secret, encrypted=False)


def downgrade() -> None:
    _rewrite(decrypt_secret, encrypted=True)
