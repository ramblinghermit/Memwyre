"""Authentication router (Clerk-backed)."""

import hashlib
import secrets
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from app.api import deps
from app.models.api_key import ApiKey
from app.models.user import User
from app.schemas.user import User as UserSchema

router = APIRouter()

EXTENSION_KEY_NAME = "Browser Extension (Auto)"


@router.get("/verify", response_model=UserSchema)
def verify_token(
    current_user: User = Depends(deps.get_current_authenticated_user),
) -> Any:
    """Verify current Clerk JWT or bv_sk_ API key and return the Memwyre User object."""
    return current_user


@router.post("/extension-token")
async def issue_extension_token(
    current_user: User = Depends(deps.get_current_user),
    db: AsyncSession = Depends(deps.get_db),
) -> Any:
    """
    Issue a fresh, long-lived bv_sk_ API key for the Memwyre browser extension.
    Replaces any previous auto-issued Browser Extension key for this user.
    """
    existing = await db.execute(
        select(ApiKey).where(
            ApiKey.user_id == current_user.id,
            ApiKey.name == EXTENSION_KEY_NAME,
            ApiKey.is_active == True,
        )
    )
    for old_key in existing.scalars().all():
        old_key.is_active = False
        db.add(old_key)

    raw_key = f"bv_sk_{secrets.token_urlsafe(32)}"
    key_hash = hashlib.sha256(raw_key.encode()).hexdigest()
    prefix = raw_key[:12] + "..."

    db_key = ApiKey(
        user_id=current_user.id,
        name=EXTENSION_KEY_NAME,
        key_hash=key_hash,
        prefix=prefix,
        scopes=["mcp:read", "mcp:write"],
        is_active=True,
    )
    db.add(db_key)
    await db.commit()

    return {"access_token": raw_key, "token_type": "bearer"}
