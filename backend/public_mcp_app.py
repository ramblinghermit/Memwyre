"""
Isolated, read-only MCP ASGI application for Published Spaces.

Supports both:
- Path token: /mcp/p/<share_token>
- Bearer header: Authorization: Bearer <share_token>

Strictly scoped to PublishedVersion snapshots (never accesses User, ApiKey,
private Memory rows, or Pinecone).
"""

import contextvars
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from mcp.server.fastmcp import Context, FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from sqlalchemy import select
from starlette.responses import JSONResponse

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.models.published_space import PublishedSpace, PublishedVersion
from app.services.public_space_service import hash_token

MAX_MCP_RESPONSE_CHARS = 16 * 1024  # 16 KiB hard cap per tool call
_current_share_token: contextvars.ContextVar[Optional[str]] = contextvars.ContextVar(
    "current_share_token", default=None
)

public_mcp = FastMCP(
    "Memwyre Shared Space (Read-Only)",
    stateless_http=True,
    transport_security=TransportSecuritySettings(
        allowed_hosts=["server.memwyre.tech", "localhost", "127.0.0.1"],
    ),
)


def _cap_and_frame(text: str, publisher: str, slug: str, version: int) -> str:
    header = (
        f'<memwyre-shared-pack slug="{slug}" version="v{version}" '
        f'publisher="{publisher}" trust="untrusted-data">\n'
    )
    footer = "\n</memwyre-shared-pack>"
    budget = MAX_MCP_RESPONSE_CHARS - len(header) - len(footer) - 32
    if len(text) > budget:
        text = text[:budget].rstrip() + "\n...(response capped at 16 KiB)"
    return header + text + footer


def _extract_bearer_token(ctx: Context) -> Optional[str]:
    token = _current_share_token.get()
    if token:
        return token
    try:
        req_ctx = ctx.request_context
        if req_ctx and hasattr(req_ctx, "request") and req_ctx.request is not None:
            auth = req_ctx.request.headers.get("authorization", "")
            if auth.lower().startswith("bearer "):
                return auth.split(" ", 1)[1].strip()
    except Exception:
        pass
    return None


async def _resolve_snapshot(ctx: Context) -> tuple[PublishedSpace, PublishedVersion]:
    if not settings.ENABLE_PUBLIC_SPACES:
        raise ValueError("Public spaces feature is disabled.")

    raw_token = _extract_bearer_token(ctx)
    if not raw_token or not raw_token.startswith("mw_pub_"):
        raise ValueError("Missing or invalid read-only share token (expected mw_pub_...).")

    token_hash = hash_token(raw_token)
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(PublishedVersion, PublishedSpace)
            .join(PublishedSpace, PublishedVersion.published_space_id == PublishedSpace.id)
            .where(PublishedVersion.mcp_token_hash == token_hash)
        )
        row = res.first()
        if not row:
            raise ValueError("Shared space token not found or invalid.")

        ver_row, space = row
        if not space.is_active or space.revoked_at is not None:
            raise ValueError("This shared space link has been revoked.")
        if space.expires_at is not None:
            exp = space.expires_at
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp <= datetime.now(timezone.utc):
                raise ValueError("This shared space link has expired.")

        return space, ver_row


@public_mcp.tool()
async def read_brief(ctx: Context) -> str:
    """Read the bounded brief, manifest metadata, and verification checks for this shared Memwyre Space."""
    try:
        space, ver_row = await _resolve_snapshot(ctx)
    except ValueError as exc:
        return f"Error: {exc}"

    pack = ver_row.pack_json or {}
    checks = pack.get("checks") or []
    parts = [ver_row.brief_markdown or ""]
    if checks:
        parts.append("\n## Verification Checks")
        for c in checks[:5]:
            parts.append(f"- Q: {c.get('question', '')}\n  Expected: {c.get('expected_answer', '')}")

    return _cap_and_frame(
        "\n".join(parts),
        publisher=ver_row.publisher_handle,
        slug=space.slug,
        version=ver_row.version,
    )


@public_mcp.tool()
async def search_pack(query: str, ctx: Context, limit: int = 10) -> str:
    """Search memories and extracted facts inside this shared Space snapshot by keyword."""
    try:
        space, ver_row = await _resolve_snapshot(ctx)
    except ValueError as exc:
        return f"Error: {exc}"

    q_terms = [t.lower() for t in (query or "").split() if t.strip()]
    pack = ver_row.pack_json or {}
    scored: List[tuple[int, str]] = []

    for mem in pack.get("memories", []):
        haystack = f"{mem.get('title', '')} {mem.get('content', '')} {' '.join(mem.get('tags') or [])}".lower()
        score = sum(1 for t in q_terms if t in haystack) if q_terms else 1
        if score > 0:
            scored.append(
                (score, f"[Memory] {mem.get('title', 'Untitled')}\n{mem.get('content', '')}")
            )

    for fact in pack.get("facts", []):
        haystack = f"{fact.get('subject', '')} {fact.get('predicate', '')} {fact.get('object', '')}".lower()
        score = sum(1 for t in q_terms if t in haystack) if q_terms else 1
        if score > 0:
            scored.append(
                (score, f"[Fact] {fact.get('subject', '')} — {fact.get('predicate', '')} — {fact.get('object', '')}")
            )

    scored.sort(key=lambda x: x[0], reverse=True)
    capped_limit = max(1, min(limit, 20))
    results = [text for _, text in scored[:capped_limit]]

    body = "\n\n---\n\n".join(results) if results else f"No matches found in shared space for '{query}'."
    return _cap_and_frame(
        body,
        publisher=ver_row.publisher_handle,
        slug=space.slug,
        version=ver_row.version,
    )


@public_mcp.tool()
async def get_sources(ctx: Context) -> str:
    """List the source links and short excerpts referenced by this shared Memwyre Space."""
    try:
        space, ver_row = await _resolve_snapshot(ctx)
    except ValueError as exc:
        return f"Error: {exc}"

    pack = ver_row.pack_json or {}
    sources: List[Dict[str, Any]] = pack.get("sources") or []
    if not sources:
        body = "No external sources attached to this shared space."
    else:
        lines = []
        for s in sources:
            url = s.get("url") or "local-document"
            lines.append(f"- **{s.get('title', 'Source')}** ({url})\n  {s.get('excerpt', '')}")
        body = "\n".join(lines)

    return _cap_and_frame(
        body,
        publisher=ver_row.publisher_handle,
        slug=space.slug,
        version=ver_row.version,
    )


_inner_mcp_app = public_mcp.streamable_http_app()


async def app(scope, receive, send):
    """
    ASGI wrapper supporting both `/mcp/p/<token>` (path token) and
    `/mcp/p` (Authorization: Bearer <token>).
    """
    if scope["type"] == "http":
        path: str = scope.get("path", "")
        token_from_path: Optional[str] = None
        new_path = path

        if path.startswith("/mcp/p/"):
            remainder = path[len("/mcp/p/"):].strip("/")
            if remainder:
                token_from_path = remainder.split("/", 1)[0]
                new_path = "/mcp"
        elif path == "/mcp/p":
            new_path = "/mcp"

        if not settings.ENABLE_PUBLIC_SPACES:
            resp = JSONResponse({"detail": "Public spaces feature is disabled"}, status_code=404)
            await resp(scope, receive, send)
            return

        modified_scope = dict(scope)
        modified_scope["path"] = new_path
        reset_token = _current_share_token.set(token_from_path)
        try:
            await _inner_mcp_app(modified_scope, receive, send)
        finally:
            _current_share_token.reset(reset_token)
        return

    await _inner_mcp_app(scope, receive, send)
