"""Clerk Webhook endpoint (verified via Svix)."""

import logging
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession
from svix.webhooks import Webhook, WebhookVerificationError

from app.api import deps
from app.core.clerk import extract_clerk_profile
from app.core.config import settings
from app.services.clerk_users import deactivate_user_by_clerk_id, upsert_user_from_clerk

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/clerk")
async def clerk_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(deps.get_db),
):
    """Handle Clerk user lifecycle webhooks (user.created, user.updated, user.deleted)."""
    if not settings.CLERK_WEBHOOK_SIGNING_SECRET:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Clerk webhook signing secret is not configured.",
        )

    payload_bytes = await request.body()
    headers = {
        "svix-id": request.headers.get("svix-id", ""),
        "svix-timestamp": request.headers.get("svix-timestamp", ""),
        "svix-signature": request.headers.get("svix-signature", ""),
    }

    try:
        wh = Webhook(settings.CLERK_WEBHOOK_SIGNING_SECRET)
        event = wh.verify(payload_bytes, headers)
    except WebhookVerificationError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Clerk webhook signature.",
        )

    event_type = event.get("type")
    data = event.get("data") or {}
    clerk_id = data.get("id")

    if not clerk_id:
        return {"status": "ignored", "reason": "missing clerk user id"}

    if event_type in ("user.created", "user.updated"):
        email, name, is_verified = extract_clerk_profile(data)
        await upsert_user_from_clerk(
            db=db,
            clerk_id=clerk_id,
            email=email,
            name=name,
            is_verified=is_verified,
            background_tasks=background_tasks,
        )
    elif event_type == "user.deleted":
        await deactivate_user_by_clerk_id(db=db, clerk_id=clerk_id)

    return {"status": "ok", "event": event_type}
