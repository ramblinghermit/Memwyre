from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api import deps
from app.core.config import settings
from app.core.rate_limiter import limiter
from app.models.document import Document
from app.models.memory import Memory
from app.models.project import Project
from app.models.published_space import PublishedSpace, PublishedVersion, ShareAuditLog
from app.models.user import User
from app.services.memory_service import memory_service
from app.services.public_space_service import (
    build_pack_payload,
    compute_pack_diff,
    generate_mcp_share_token,
    generate_slug,
)
from app.services.secret_scanner import secret_scanner

router = APIRouter()
public_router = APIRouter()
md_router = APIRouter()


def _require_feature_enabled() -> None:
    if not settings.ENABLE_PUBLIC_SPACES:
        raise HTTPException(status_code=404, detail="Public spaces feature is disabled")


def _check_active_space(space: Optional[PublishedSpace]) -> PublishedSpace:
    if not space or not space.is_active or space.revoked_at is not None:
        raise HTTPException(status_code=404, detail="Published space not found or revoked")
    if space.expires_at is not None:
        exp = space.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp <= datetime.now(timezone.utc):
            raise HTTPException(status_code=410, detail="Published space link has expired")
    return space


class PublishPreviewRequest(BaseModel):
    memory_ids: List[int] = Field(default_factory=list)
    document_ids: List[int] = Field(default_factory=list)
    title: Optional[str] = None
    description: Optional[str] = None
    custom_brief: Optional[str] = None
    license: str = "CC-BY-4.0"
    noindex: bool = True
    checks: Optional[List[Dict[str, str]]] = None


class PublishConfirmRequest(PublishPreviewRequest):
    expires_in_days: Optional[int] = None
    override_warnings: bool = False
    acknowledge_rights: bool = True


class ReportSpaceRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=1000)


async def _get_owned_project(db: AsyncSession, project_id: int, user_id: int) -> Project:
    res = await db.execute(
        select(Project).where(Project.id == project_id, Project.user_id == user_id)
    )
    project = res.scalars().first()
    if not project:
        raise HTTPException(status_code=404, detail="Space not found")
    return project


def _collect_scan_items(pack_json: Dict[str, Any]) -> List[Dict[str, str]]:
    items: List[Dict[str, str]] = [
        {"id": "manifest.title", "text": pack_json["manifest"].get("title", "")},
        {"id": "brief", "text": pack_json.get("brief", "")},
    ]
    for mem in pack_json.get("memories", []):
        items.append({"id": mem["id"], "text": f"{mem.get('title', '')}\n{mem.get('content', '')}"})
    for src in pack_json.get("sources", []):
        items.append({"id": src["id"], "text": f"{src.get('title', '')} {src.get('url', '')} {src.get('excerpt', '')}"})
    return items


@router.get("/{project_id}/publish/status")
async def get_publish_status(
    project_id: int,
    db: AsyncSession = Depends(deps.get_db),
    current_user: User = Depends(deps.get_current_user),
) -> Any:
    _require_feature_enabled()
    await _get_owned_project(db, project_id, current_user.id)

    res = await db.execute(
        select(PublishedSpace).where(
            PublishedSpace.project_id == project_id,
            PublishedSpace.user_id == current_user.id,
        )
    )
    space = res.scalars().first()
    if not space:
        return {"published": False, "space": None, "versions": []}

    vres = await db.execute(
        select(PublishedVersion)
        .where(PublishedVersion.published_space_id == space.id)
        .order_by(PublishedVersion.version.desc())
    )
    versions = [
        {
            "version": v.version,
            "title": v.title,
            "content_hash": v.content_hash,
            "created_at": v.created_at.isoformat() if v.created_at else None,
        }
        for v in vres.scalars().all()
    ]

    return {
        "published": bool(space.is_active and space.revoked_at is None),
        "slug": space.slug,
        "latest_version": space.latest_version,
        "noindex": space.noindex,
        "expires_at": space.expires_at.isoformat() if space.expires_at else None,
        "revoked_at": space.revoked_at.isoformat() if space.revoked_at else None,
        "versions": versions,
    }


@router.get("/{project_id}/publish/items")
async def list_publishable_items(
    project_id: int,
    db: AsyncSession = Depends(deps.get_db),
    current_user: User = Depends(deps.get_current_user),
) -> Any:
    """List memories & documents in the Space for explicit opt-in selection."""
    _require_feature_enabled()
    project = await _get_owned_project(db, project_id, current_user.id)
    is_default = (project.name or "").strip().lower() == "default"

    mem_proj_filter = (
        or_(Memory.project_id == project_id, Memory.project_id.is_(None))
        if is_default
        else (Memory.project_id == project_id)
    )
    mres = await db.execute(
        select(Memory)
        .where(mem_proj_filter, Memory.user_id == current_user.id)
        .order_by(Memory.created_at.desc())
        .limit(300)
    )
    memories = [
        {
            "id": m.id,
            "title": m.title or "Untitled Memory",
            "preview": (m.content or "")[:180],
            "source": m.source_app or m.source_llm or "user",
            "tags": m.tags if isinstance(m.tags, list) else [],
            "trusted": bool(m.trusted),
            "created_at": m.created_at.isoformat() if m.created_at else None,
        }
        for m in mres.scalars().all()
    ]

    doc_proj_filter = (
        or_(Document.project_id == project_id, Document.project_id.is_(None))
        if is_default
        else (Document.project_id == project_id)
    )
    dres = await db.execute(
        select(Document)
        .where(doc_proj_filter, Document.user_id == current_user.id)
        .order_by(Document.created_at.desc())
        .limit(100)
    )
    documents = [
        {
            "id": d.id,
            "title": d.title or "Untitled Document",
            "source": d.source or d.file_type or "document",
            "created_at": d.created_at.isoformat() if d.created_at else None,
        }
        for d in dres.scalars().all()
    ]

    return {"memories": memories, "documents": documents}


@router.post("/{project_id}/publish/preview")
async def preview_publish_space(
    project_id: int,
    payload: PublishPreviewRequest,
    db: AsyncSession = Depends(deps.get_db),
    current_user: User = Depends(deps.get_current_user),
) -> Any:
    _require_feature_enabled()
    project = await _get_owned_project(db, project_id, current_user.id)

    if not payload.memory_ids and not payload.document_ids:
        raise HTTPException(status_code=400, detail="Select at least one memory or source to publish")

    res = await db.execute(
        select(PublishedSpace).where(
            PublishedSpace.project_id == project_id,
            PublishedSpace.user_id == current_user.id,
        )
    )
    existing = res.scalars().first()
    next_version = (existing.latest_version + 1) if existing else 1
    preview_slug = existing.slug if existing else "preview-slug"

    pack_json, brief_md, full_md, content_hash = await build_pack_payload(
        db=db,
        project=project,
        user=current_user,
        slug=preview_slug,
        version=next_version,
        selected_memory_ids=payload.memory_ids,
        selected_document_ids=payload.document_ids,
        title_override=payload.title,
        description_override=payload.description,
        custom_brief=payload.custom_brief,
        license_name=payload.license,
        noindex=payload.noindex,
        custom_checks=payload.checks,
    )

    scan = secret_scanner.scan_texts(_collect_scan_items(pack_json))
    return {
        "version": next_version,
        "pack": pack_json,
        "brief_markdown": brief_md,
        "full_markdown": full_md,
        "content_hash": content_hash,
        "scan": scan,
    }


@router.post("/{project_id}/publish")
async def publish_space(
    project_id: int,
    payload: PublishConfirmRequest,
    request: Request,
    db: AsyncSession = Depends(deps.get_db),
    current_user: User = Depends(deps.get_current_user),
) -> Any:
    _require_feature_enabled()
    project = await _get_owned_project(db, project_id, current_user.id)

    if not payload.acknowledge_rights:
        raise HTTPException(status_code=400, detail="Publisher rights attestation is required")
    if not payload.memory_ids and not payload.document_ids:
        raise HTTPException(status_code=400, detail="Select at least one memory or source to publish")

    res = await db.execute(
        select(PublishedSpace).where(
            PublishedSpace.project_id == project_id,
            PublishedSpace.user_id == current_user.id,
        )
    )
    space = res.scalars().first()
    if space:
        next_version = space.latest_version + 1
        slug = space.slug
    else:
        next_version = 1
        slug = generate_slug()

    pack_json, brief_md, full_md, content_hash = await build_pack_payload(
        db=db,
        project=project,
        user=current_user,
        slug=slug,
        version=next_version,
        selected_memory_ids=payload.memory_ids,
        selected_document_ids=payload.document_ids,
        title_override=payload.title,
        description_override=payload.description,
        custom_brief=payload.custom_brief,
        license_name=payload.license,
        noindex=payload.noindex,
        custom_checks=payload.checks,
    )

    scan = secret_scanner.scan_texts(_collect_scan_items(pack_json))
    if scan["has_blocking"]:
        raise HTTPException(
            status_code=422,
            detail={
                "message": "Publishing blocked: secret or credential detected in selected items.",
                "scan": scan,
            },
        )
    if scan["warnings"] and not payload.override_warnings:
        raise HTTPException(
            status_code=422,
            detail={
                "message": "PII or instruction-like text detected. Review and confirm override to publish.",
                "scan": scan,
            },
        )

    expires_at = (
        datetime.now(timezone.utc) + timedelta(days=payload.expires_in_days)
        if payload.expires_in_days and payload.expires_in_days > 0
        else None
    )

    if not space:
        space = PublishedSpace(
            project_id=project.id,
            user_id=current_user.id,
            slug=slug,
            latest_version=next_version,
            is_active=True,
            noindex=payload.noindex,
            expires_at=expires_at,
        )
        db.add(space)
        await db.flush()
    else:
        space.latest_version = next_version
        space.is_active = True
        space.revoked_at = None
        space.noindex = payload.noindex
        space.expires_at = expires_at

    raw_mcp_token, mcp_token_hash = generate_mcp_share_token()
    version_row = PublishedVersion(
        published_space_id=space.id,
        version=next_version,
        title=pack_json["manifest"]["title"],
        description=pack_json["manifest"].get("description"),
        publisher_handle=pack_json["manifest"]["publisher"]["display_name"],
        license=pack_json["manifest"]["license"],
        pack_json=pack_json,
        brief_markdown=brief_md,
        full_markdown=full_md,
        content_hash=content_hash,
        mcp_token_hash=mcp_token_hash,
    )
    db.add(version_row)
    db.add(
        ShareAuditLog(
            published_space_id=space.id,
            action="publish",
            actor_user_id=current_user.id,
            ip_address=request.client.host if request.client else None,
            metadata_json={"version": next_version, "content_hash": content_hash},
        )
    )
    await db.commit()

    return {
        "published": True,
        "slug": space.slug,
        "version": next_version,
        "public_path": f"/p/{space.slug}",
        "pinned_path": f"/p/{space.slug}/v/{next_version}",
        "md_path": f"/p/{space.slug}.md",
        "mcp_token": raw_mcp_token,
        "mcp_path": f"/mcp/p/{raw_mcp_token}",
        "noindex": space.noindex,
        "expires_at": space.expires_at.isoformat() if space.expires_at else None,
    }


@router.post("/{project_id}/publish/revoke")
async def revoke_published_space(
    project_id: int,
    request: Request,
    db: AsyncSession = Depends(deps.get_db),
    current_user: User = Depends(deps.get_current_user),
) -> Any:
    _require_feature_enabled()
    await _get_owned_project(db, project_id, current_user.id)

    res = await db.execute(
        select(PublishedSpace).where(
            PublishedSpace.project_id == project_id,
            PublishedSpace.user_id == current_user.id,
        )
    )
    space = res.scalars().first()
    if not space:
        raise HTTPException(status_code=404, detail="No published link found for this Space")

    space.is_active = False
    space.revoked_at = datetime.now(timezone.utc)
    db.add(
        ShareAuditLog(
            published_space_id=space.id,
            action="revoke",
            actor_user_id=current_user.id,
            ip_address=request.client.host if request.client else None,
        )
    )
    await db.commit()
    return {"revoked": True, "slug": space.slug}


# ---------------------------------------------------------------------------
# Public unauthenticated read endpoints (isolated from private User/Memory)
# ---------------------------------------------------------------------------

async def _fetch_public_version(
    db: AsyncSession, slug: str, version: Optional[int] = None
) -> tuple[PublishedSpace, PublishedVersion, Optional[PublishedVersion]]:
    res = await db.execute(select(PublishedSpace).where(PublishedSpace.slug == slug))
    space = _check_active_space(res.scalars().first())

    target_v = version or space.latest_version
    vres = await db.execute(
        select(PublishedVersion).where(
            PublishedVersion.published_space_id == space.id,
            PublishedVersion.version == target_v,
        )
    )
    ver_row = vres.scalars().first()
    if not ver_row:
        raise HTTPException(status_code=404, detail="Published version not found")

    latest_row = ver_row
    if target_v != space.latest_version:
        lres = await db.execute(
            select(PublishedVersion).where(
                PublishedVersion.published_space_id == space.id,
                PublishedVersion.version == space.latest_version,
            )
        )
        latest_row = lres.scalars().first() or ver_row

    return space, ver_row, latest_row


@public_router.get("/{slug}")
@limiter.limit("60/minute")
async def get_public_space(
    slug: str,
    request: Request,
    v: Optional[int] = Query(default=None, ge=1),
    db: AsyncSession = Depends(deps.get_db),
) -> Any:
    _require_feature_enabled()
    space, ver_row, latest_row = await _fetch_public_version(db, slug, v)

    update_available = ver_row.version < space.latest_version
    diff = (
        compute_pack_diff(ver_row.pack_json, latest_row.pack_json)
        if update_available and latest_row
        else None
    )

    return {
        "slug": space.slug,
        "version": ver_row.version,
        "latest_version": space.latest_version,
        "is_pinned": v is not None,
        "update_available": update_available,
        "diff": diff,
        "noindex": space.noindex,
        "pack": ver_row.pack_json,
        "brief_markdown": ver_row.brief_markdown,
        "full_markdown": ver_row.full_markdown,
    }


@public_router.get("/{slug}/diff")
@limiter.limit("60/minute")
async def get_public_space_diff(
    slug: str,
    request: Request,
    from_v: int = Query(..., ge=1),
    to_v: Optional[int] = Query(default=None, ge=1),
    db: AsyncSession = Depends(deps.get_db),
) -> Any:
    _require_feature_enabled()
    space, from_row, latest_row = await _fetch_public_version(db, slug, from_v)
    if to_v is not None:
        _, to_row, _ = await _fetch_public_version(db, slug, to_v)
    else:
        to_row = latest_row

    return compute_pack_diff(from_row.pack_json, to_row.pack_json)


@public_router.post("/{slug}/report")
@limiter.limit("10/hour")
async def report_public_space(
    slug: str,
    payload: ReportSpaceRequest,
    request: Request,
    db: AsyncSession = Depends(deps.get_db),
) -> Any:
    _require_feature_enabled()
    res = await db.execute(select(PublishedSpace).where(PublishedSpace.slug == slug))
    space = _check_active_space(res.scalars().first())

    db.add(
        ShareAuditLog(
            published_space_id=space.id,
            action="report",
            ip_address=request.client.host if request.client else None,
            metadata_json={"reason": payload.reason},
        )
    )
    await db.commit()
    return {"reported": True}


@public_router.post("/{slug}/duplicate")
async def duplicate_public_space(
    slug: str,
    request: Request,
    v: Optional[int] = Query(default=None, ge=1),
    db: AsyncSession = Depends(deps.get_db),
    current_user: User = Depends(deps.get_current_user),
) -> Any:
    """
    Duplicate a published Space snapshot into the authenticated user's own Memwyre account,
    feeding items through Memwyre's existing ingestion engine untouched.
    """
    _require_feature_enabled()
    space, ver_row, _ = await _fetch_public_version(db, slug, v)
    pack = ver_row.pack_json
    base_name = pack["manifest"]["title"][:80]
    candidate_name = f"{base_name} (Imported v{ver_row.version})"

    # Ensure unique active project name for recipient
    existing_q = await db.execute(
        select(Project).where(
            Project.user_id == current_user.id,
            Project.name == candidate_name,
            Project.archived_at.is_(None),
        )
    )
    if existing_q.scalars().first():
        candidate_name = f"{base_name} (Imported v{ver_row.version} #{generate_slug(4)})"

    new_project = Project(
        user_id=current_user.id,
        name=candidate_name,
        description=f"Imported from memwyre.tech/p/{space.slug} (v{ver_row.version}) by {ver_row.publisher_handle}",
    )
    db.add(new_project)
    await db.flush()

    created_count = 0
    import_tag = f"imported:{space.slug}:v{ver_row.version}"
    for mem in pack.get("memories", []):
        tags = list(mem.get("tags") or [])
        if import_tag not in tags:
            tags.append(import_tag)
        await memory_service.create_memory(
            db=db,
            user=current_user,
            content=mem.get("content", ""),
            title=mem.get("title") or "Imported Memory",
            source="user",
            tags=tags,
            project_id=new_project.id,
            interaction_type="note",
            source_app=f"pack:{space.slug}",
        )
        created_count += 1

    db.add(
        ShareAuditLog(
            published_space_id=space.id,
            action="duplicate",
            actor_user_id=current_user.id,
            ip_address=request.client.host if request.client else None,
            metadata_json={"version": ver_row.version, "target_project_id": new_project.id},
        )
    )
    await db.commit()

    return {
        "duplicated": True,
        "project_id": new_project.id,
        "project_name": new_project.name,
        "memories_imported": created_count,
        "source_slug": space.slug,
        "source_version": ver_row.version,
    }


# ---------------------------------------------------------------------------
# Raw Markdown surfaces: /p/{slug}.md and /p/{slug}/v/{version}.md
# ---------------------------------------------------------------------------

@md_router.get("/p/{slug}.md")
@limiter.limit("60/minute")
async def get_public_space_markdown(
    slug: str,
    request: Request,
    db: AsyncSession = Depends(deps.get_db),
) -> PlainTextResponse:
    _require_feature_enabled()
    space, ver_row, _ = await _fetch_public_version(db, slug, None)
    headers = {"X-Robots-Tag": "noindex, nofollow"} if space.noindex else {}
    return PlainTextResponse(ver_row.full_markdown, media_type="text/markdown; charset=utf-8", headers=headers)


@md_router.get("/p/{slug}/v/{version}.md")
@limiter.limit("60/minute")
async def get_public_space_version_markdown(
    slug: str,
    version: int,
    request: Request,
    db: AsyncSession = Depends(deps.get_db),
) -> PlainTextResponse:
    _require_feature_enabled()
    space, ver_row, _ = await _fetch_public_version(db, slug, version)
    headers = {"X-Robots-Tag": "noindex, nofollow"} if space.noindex else {}
    return PlainTextResponse(ver_row.full_markdown, media_type="text/markdown; charset=utf-8", headers=headers)
