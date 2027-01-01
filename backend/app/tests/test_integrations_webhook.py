import hashlib
import time
import uuid
from importlib import reload
from types import SimpleNamespace

import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import serialization
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwk, jwt


class _FakeDb:
    def add(self, _obj):
        return None

    async def flush(self):
        return None

    async def commit(self):
        return None


class _FakeBankRepo:
    def __init__(self, _db):
        pass

    async def list_active_connections_by_external_item(self, *, provider, external_item_id):
        _ = (provider, external_item_id)
        return [
            SimpleNamespace(
                id=uuid.uuid4(),
                org_id=uuid.uuid4(),
                connected_by_user_id=uuid.uuid4(),
            )
        ]


class _FakeJobRepo:
    def __init__(self, _db):
        self.pending = []

    async def by_dedupe_key(self, _dedupe_key, _org_id=None):
        return None

    async def upsert_pending(self, **kwargs):
        self.pending.append(kwargs)
        return None


@pytest.fixture
def integrations_module(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "test")
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://u:p@localhost:5432/db")
    monkeypatch.setenv("REDIS_URL", "redis://localhost:6379/0")
    from app.core.config import get_settings
    get_settings.cache_clear()
    import app.api.v1.integrations as integrations

    return reload(integrations)


def _app(integrations_module, monkeypatch):
    app = FastAPI()
    app.include_router(integrations_module.router, prefix="/api/v1/integrations")

    async def fake_db():
        yield _FakeDb()

    app.dependency_overrides[integrations_module.get_db] = fake_db
    monkeypatch.setattr(integrations_module, "BankRepo", _FakeBankRepo)
    monkeypatch.setattr(integrations_module, "JobRepo", _FakeJobRepo)
    monkeypatch.setattr(
        integrations_module,
        "sync_bank_connection",
        SimpleNamespace(apply_async=lambda args: SimpleNamespace(id="webhook-sync-task")),
    )
    return app


BODY = b'{"item_id":"item_123","webhook_type":"TRANSACTIONS","webhook_code":"SYNC_UPDATES_AVAILABLE"}'


@pytest.fixture
def signer(monkeypatch):
    from app.domain.services import bank_provider

    private = ec.generate_private_key(ec.SECP256R1())
    pem = private.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    ).decode()
    public = jwk.construct(private.public_key(), "ES256").to_dict()

    async def fake_post(self, path, payload):
        assert (path, payload) == ("/webhook_verification_key/get", {"key_id": "key-1"})
        return {"key": {**public, "expired_at": None}}

    monkeypatch.setattr(bank_provider.PlaidBankProvider, "_post", fake_post)
    monkeypatch.setattr(bank_provider, "_plaid_key_cache", {})

    def sign(body=BODY, age=0, key=pem, alg="ES256"):
        claims = {"iat": int(time.time()) - age, "request_body_sha256": hashlib.sha256(body).hexdigest()}
        return jwt.encode(claims, key, algorithm=alg, headers={"kid": "key-1"})

    return sign


def _post(integrations_module, monkeypatch, token):
    client = TestClient(_app(integrations_module, monkeypatch))
    headers = {"Content-Type": "application/json", **({"Plaid-Verification": token} if token else {})}
    return client.post("/api/v1/integrations/banks/plaid/webhook", content=BODY, headers=headers)


def test_plaid_webhook_enqueues_sync(monkeypatch, integrations_module, signer):
    res = _post(integrations_module, monkeypatch, signer())
    assert res.status_code == 200, res.text
    assert res.json() == {"ok": True, "enqueued": 1}


def test_plaid_webhook_rejects_forged_requests(monkeypatch, integrations_module, signer):
    other = ec.generate_private_key(ec.SECP256R1()).private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    ).decode()
    forged = {
        "missing": None,
        "garbage": "not-a-token",
        "changed body": signer(body=b"{}"),
        "replayed": signer(age=301),
        "another key": signer(key=other),
        "wrong algorithm": signer(key="shared-secret", alg="HS256"),
    }
    for name, token in forged.items():
        assert _post(integrations_module, monkeypatch, token).status_code == 401, name
