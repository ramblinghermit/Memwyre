"""Shared Clerk user provisioning, lazy linking, and sync service."""

import asyncio
import logging
from typing import Optional

from fastapi import BackgroundTasks
from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from app.models.project import Project
from app.models.user import User
from app.services.bypass import check_and_apply_domain_whitelist
from app.services.email import send_welcome_email

logger = logging.getLogger(__name__)


async def _ensure_default_project(db: AsyncSession, user_id: int) -> None:
    result = await db.execute(
        select(Project).where(Project.user_id == user_id, Project.name == "default")
    )
    if result.scalars().first():
        return
    proj = Project(
        user_id=user_id,
        name="default",
        description="Default workspace project",
        color="#4f46e5",
    )
    db.add(proj)
    await db.commit()


def _schedule_welcome_email(
    email: str, name: Optional[str], background_tasks: Optional[BackgroundTasks] = None
) -> None:
    if background_tasks is not None:
        background_tasks.add_task(send_welcome_email, email, name)
    else:
        asyncio.create_task(send_welcome_email(email, name))


async def upsert_user_from_clerk(
    db: AsyncSession,
    clerk_id: str,
    email: Optional[str],
    name: Optional[str],
    is_verified: bool,
    background_tasks: Optional[BackgroundTasks] = None,
) -> Optional[User]:
    """
    Find or create a local User for a Clerk identity.
    - Matches by clerk_id first.
    - Falls back to verified email match (lazy linking for existing accounts).
    - Otherwise provisions a new User, default Project, domain whitelist, and welcome email.
    """
    result = await db.execute(select(User).where(User.clerk_id == clerk_id))
    user = result.scalars().first()

    if not user and email:
        result = await db.execute(select(User).where(func.lower(User.email) == email.lower()))
        user = result.scalars().first()
        if user:
            user.clerk_id = clerk_id
            if is_verified and not user.is_verified:
                user.is_verified = True
            if name and not user.name:
                user.name = name
            db.add(user)
            await db.commit()
            await db.refresh(user)
            logger.info("Linked existing user %s to Clerk ID %s", user.id, clerk_id)
            return user

    if not user:
        if not email:
            logger.warning("Cannot provision Clerk user %s without an email address", clerk_id)
            return None

        user = User(
            clerk_id=clerk_id,
            email=email.lower(),
            name=name,
            hashed_password=None,
            is_active=True,
            is_verified=is_verified,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)

        await _ensure_default_project(db, user.id)
        await check_and_apply_domain_whitelist(user, db)
        _schedule_welcome_email(user.email, user.name, background_tasks)
        logger.info("Provisioned new user %s from Clerk ID %s", user.id, clerk_id)
        return user

    # Sync profile updates if changed
    dirty = False
    if email and user.email.lower() != email.lower():
        user.email = email.lower()
        dirty = True
    if name and user.name != name:
        user.name = name
        dirty = True
    if is_verified and not user.is_verified:
        user.is_verified = True
        dirty = True

    if dirty:
        db.add(user)
        await db.commit()
        await db.refresh(user)

    return user


async def deactivate_user_by_clerk_id(db: AsyncSession, clerk_id: str) -> None:
    """Soft-deactivate a user when deleted in Clerk."""
    result = await db.execute(select(User).where(User.clerk_id == clerk_id))
    user = result.scalars().first()
    if user and user.is_active:
        user.is_active = False
        db.add(user)
        await db.commit()
        logger.info("Deactivated user %s for deleted Clerk ID %s", user.id, clerk_id)
