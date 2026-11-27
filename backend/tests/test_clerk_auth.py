import sys
from pathlib import Path

backend_path = str(Path(__file__).parent.parent)
if backend_path not in sys.path:
    sys.path.insert(0, backend_path)

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import sessionmaker

from app.api import deps
from app.db.base import Base
from app.main import app
from app.models.project import Project
from app.models.user import User


@pytest_asyncio.fixture
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async_session = sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    async with async_session() as session:
        yield session

    await engine.dispose()


@pytest.mark.asyncio
async def test_clerk_jit_provisioning_and_verify(monkeypatch, db_session):
    async def mock_verify_clerk_token(token: str):
        assert token == "mock-clerk-jwt"
        return {"sub": "user_clerk_123"}

    async def mock_fetch_clerk_user(clerk_id: str):
        assert clerk_id == "user_clerk_123"
        return {
            "id": "user_clerk_123",
            "first_name": "Ada",
            "last_name": "Lovelace",
            "primary_email_address_id": "idn_1",
            "email_addresses": [
                {
                    "id": "idn_1",
                    "email_address": "ada@example.com",
                    "verification": {"status": "verified"},
                }
            ],
        }

    async def mock_welcome(email, name):
        return None

    monkeypatch.setattr(deps, "verify_clerk_token", mock_verify_clerk_token)
    monkeypatch.setattr(deps, "fetch_clerk_user", mock_fetch_clerk_user)
    monkeypatch.setattr("app.services.clerk_users.send_welcome_email", mock_welcome)

    async def override_get_db():
        yield db_session

    app.dependency_overrides[deps.get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            res = await client.get(
                "/api/v1/auth/verify",
                headers={"Authorization": "Bearer mock-clerk-jwt"},
            )
            assert res.status_code == 200
            data = res.json()
            assert data["email"] == "ada@example.com"
            assert data["is_verified"] is True

            proj_res = await db_session.execute(
                select(Project).where(Project.user_id == data["id"], Project.name == "default")
            )
            assert proj_res.scalars().first() is not None

            ext_res = await client.post(
                "/api/v1/auth/extension-token",
                headers={"Authorization": "Bearer mock-clerk-jwt"},
            )
            assert ext_res.status_code == 200
            ext_token = ext_res.json()["access_token"]
            assert ext_token.startswith("bv_sk_")

            key_res = await client.get(
                "/api/v1/auth/verify",
                headers={"Authorization": f"Bearer {ext_token}"},
            )
            assert key_res.status_code == 200
            assert key_res.json()["id"] == data["id"]
    finally:
        app.dependency_overrides.pop(deps.get_db, None)


@pytest.mark.asyncio
async def test_clerk_lazy_links_existing_user(monkeypatch, db_session):
    existing = User(
        email="legacy@example.com",
        name="Legacy User",
        hashed_password="argon2-hash-placeholder",
        is_active=True,
        is_verified=False,
    )
    db_session.add(existing)
    await db_session.commit()
    await db_session.refresh(existing)

    async def mock_verify_clerk_token(token: str):
        return {"sub": "user_clerk_legacy"}

    async def mock_fetch_clerk_user(clerk_id: str):
        return {
            "id": "user_clerk_legacy",
            "first_name": "Legacy",
            "last_name": "User",
            "primary_email_address_id": "idn_2",
            "email_addresses": [
                {
                    "id": "idn_2",
                    "email_address": "legacy@example.com",
                    "verification": {"status": "verified"},
                }
            ],
        }

    monkeypatch.setattr(deps, "verify_clerk_token", mock_verify_clerk_token)
    monkeypatch.setattr(deps, "fetch_clerk_user", mock_fetch_clerk_user)

    async def override_get_db():
        yield db_session

    app.dependency_overrides[deps.get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            res = await client.get(
                "/api/v1/auth/verify",
                headers={"Authorization": "Bearer any-token"},
            )
            assert res.status_code == 200
            assert res.json()["id"] == existing.id
            assert res.json()["is_verified"] is True

        await db_session.refresh(existing)
        assert existing.clerk_id == "user_clerk_legacy"
    finally:
        app.dependency_overrides.pop(deps.get_db, None)
