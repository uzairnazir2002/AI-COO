"""Encryption for third-party credentials we must store, such as bank access tokens.

Unlike `pii_crypto`, this never falls back to plaintext: without PII_ENCRYPTION_KEYS it derives a key
from SECRET_KEY, and a value that cannot be decrypted raises instead of being passed on.
"""

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import get_settings
from app.core.pii_crypto import _active_fernet, _load_keyring

_PREFIX = "sec:v1:"
_DERIVED_KEY_ID = "app-secret"


class SecretDecryptionError(RuntimeError):
    pass


def _derived_fernet() -> Fernet:
    digest = hashlib.sha256(b"ai-coo:provider-secrets:" + get_settings().secret_key.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def is_encrypted_secret(value: str) -> bool:
    return value.startswith(_PREFIX)


def encrypt_secret(value: str) -> str:
    key_id, fernet = _active_fernet() or (_DERIVED_KEY_ID, _derived_fernet())
    return f"{_PREFIX}{key_id}:{fernet.encrypt(value.encode()).decode()}"


def decrypt_secret(value: str) -> str:
    if not is_encrypted_secret(value):
        raise SecretDecryptionError("Stored credential is not encrypted; run database migrations")
    key_id, _, token = value[len(_PREFIX) :].partition(":")
    fernet = _derived_fernet() if key_id == _DERIVED_KEY_ID else _load_keyring().get(key_id)
    if fernet is None:
        raise SecretDecryptionError(f"Encryption key '{key_id}' is not configured")
    try:
        return fernet.decrypt(token.encode()).decode()
    except InvalidToken as exc:
        raise SecretDecryptionError("Stored credential cannot be decrypted with the current keys") from exc


def reencrypt_secret(value: str) -> str:
    return encrypt_secret(decrypt_secret(value))
