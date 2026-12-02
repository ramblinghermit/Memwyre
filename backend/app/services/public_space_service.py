import hashlib
import json
import secrets
import string
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.document import Chunk, Document
from app.models.fact import Fact
from app.models.memory import Memory
from app.models.project import Project
from app.models.user import User

BASE62_ALPHABET = string.ascii_lowercase + string.ascii_uppercase + string.digits
BRIEF_MAX_BYTES = 14 * 1024  # ~14 KiB bounded agent/human brief


def generate_slug(length: int = 12) -> str:
    """Generate an unguessable random base62 URL slug."""
    return "".join(secrets.choice(BASE62_ALPHABET) for _ in range(length))


def generate_mcp_share_token() -> Tuple[str, str]:
    """Return (raw_token, sha256_hash) for a read-only space MCP token."""
    raw = f"mw_pub_{secrets.token_urlsafe(24)}"
    return raw, hashlib.sha256(raw.encode("utf-8")).hexdigest()


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def safe_publisher_handle(user: User) -> str:
    """Return a non-PII display handle for the publisher."""
    if getattr(user, "name", None) and user.name.strip():
        return user.name.strip()
    email = getattr(user, "email", "") or ""
    if "@" in email:
        return email.split("@", 1)[0]
    return "memwyre-researcher"


def _truncate_utf8(text: str, max_bytes: int) -> str:
    encoded = text.encode("utf-8")
    if len(encoded) <= max_bytes:
        return text
    truncated = encoded[: max_bytes - 32].decode("utf-8", errors="ignore")
    return truncated.rstrip() + "\n\n...(truncated to 14 KiB brief limit)"


def _excerpt(text: str, max_chars: int = 280) -> str:
    clean = " ".join((text or "").split())
    if len(clean) <= max_chars:
        return clean
    return clean[: max_chars - 3].rstrip() + "..."


def build_brief_markdown(
    title: str,
    description: Optional[str],
    publisher_handle: str,
    version: int,
    memories_payload: List[Dict[str, Any]],
    facts_payload: List[Dict[str, Any]],
    sources_payload: List[Dict[str, Any]],
    custom_brief: Optional[str] = None,
) -> str:
    """Build a bounded (~14 KiB) human- and agent-readable brief."""
    if custom_brief and custom_brief.strip():
        header = f"# {title} (v{version})\n\nPublisher: {publisher_handle}\n\n"
        return _truncate_utf8(header + custom_brief.strip(), BRIEF_MAX_BYTES)

    lines: List[str] = [
        f"# {title} (v{version})",
        "",
        f"- **Publisher:** {publisher_handle}",
        f"- **Memories:** {len(memories_payload)} | **Facts:** {len(facts_payload)} | **Sources:** {len(sources_payload)}",
        "",
    ]
    if description:
        lines.extend([description.strip(), ""])

    if facts_payload:
        lines.append("## Key Facts")
        for f in facts_payload[:25]:
            lines.append(f"- {f['subject']} — *{f['predicate']}* — {f['object']}")
        lines.append("")

    if memories_payload:
        lines.append("## Highlights")
        for m in memories_payload[:20]:
            m_title = m.get("title") or "Memory"
            lines.append(f"### {m_title}")
            lines.append(_excerpt(m.get("content", ""), 500))
            lines.append("")

    if sources_payload:
        lines.append("## Sources")
        for s in sources_payload[:15]:
            url_part = f" ({s['url']})" if s.get("url") else ""
            lines.append(f"- **{s['title']}**{url_part}: {s['excerpt']}")
        lines.append("")

    return _truncate_utf8("\n".join(lines), BRIEF_MAX_BYTES)


def build_full_markdown(pack: Dict[str, Any]) -> str:
    """Render the complete portable pack as clean Markdown for `<slug>.md`."""
    m = pack["manifest"]
    lines: List[str] = [
        f"<!-- memwyre-pack: {pack['schema_version']} | untrusted shared data -->",
        f"# {m['title']}",
        "",
        f"- **Version:** v{m['version']}",
        f"- **Publisher:** {m['publisher']['display_name']}",
        f"- **Created:** {m['created_at']}",
        f"- **License:** {m['license']}",
        f"- **Slug:** `{m['slug']}`",
        "",
        "## Brief",
        pack["brief"],
        "",
    ]

    if pack.get("facts"):
        lines.append("## Extracted Facts")
        for f in pack["facts"]:
            lines.append(f"- **{f['subject']}** {f['predicate']} **{f['object']}**")
        lines.append("")

    if pack.get("memories"):
        lines.append("## Memories")
        for mem in pack["memories"]:
            tags = f" `{'` `'.join(mem['tags'])}`" if mem.get("tags") else ""
            lines.append(f"### {mem.get('title') or 'Untitled'}{tags}")
            lines.append(mem.get("content", ""))
            lines.append("")

    if pack.get("sources"):
        lines.append("## Sources")
        for src in pack["sources"]:
            ref = f"[{src['title']}]({src['url']})" if src.get("url") else src["title"]
            lines.append(f"- {ref}: {src['excerpt']}")
        lines.append("")

    if pack.get("checks"):
        lines.append("## Verification Checks")
        for chk in pack["checks"]:
            lines.append(f"- **Q:** {chk['question']}")
            lines.append(f"  - **Expected:** {chk['expected_answer']}")
        lines.append("")

    lines.extend([
        "---",
        "Published with Memwyre · `npx -y install-memwyre`",
    ])
    return "\n".join(lines)


async def build_pack_payload(
    db: AsyncSession,
    project: Project,
    user: User,
    slug: str,
    version: int,
    selected_memory_ids: List[int],
    selected_document_ids: Optional[List[int]] = None,
    title_override: Optional[str] = None,
    description_override: Optional[str] = None,
    custom_brief: Optional[str] = None,
    license_name: str = "CC-BY-4.0",
    noindex: bool = True,
    custom_checks: Optional[List[Dict[str, str]]] = None,
) -> Tuple[Dict[str, Any], str, str, str]:
    """
    Assemble (pack_json, brief_markdown, full_markdown, content_hash)
    from explicitly selected Space items.
    """
    is_default = (project.name or "").strip().lower() == "default"
    mem_rows: List[Memory] = []
    if selected_memory_ids:
        mem_proj_filter = (
            or_(Memory.project_id == project.id, Memory.project_id.is_(None))
            if is_default
            else (Memory.project_id == project.id)
        )
        res = await db.execute(
            select(Memory)
            .where(
                mem_proj_filter,
                Memory.user_id == user.id,
                Memory.id.in_(selected_memory_ids),
            )
            .order_by(Memory.created_at.asc())
        )
        mem_rows = list(res.scalars().all())

    doc_rows: List[Document] = []
    if selected_document_ids:
        doc_proj_filter = (
            or_(Document.project_id == project.id, Document.project_id.is_(None))
            if is_default
            else (Document.project_id == project.id)
        )
        dres = await db.execute(
            select(Document)
            .where(
                doc_proj_filter,
                Document.user_id == user.id,
                Document.id.in_(selected_document_ids),
            )
            .order_by(Document.created_at.asc())
        )
        doc_rows = list(dres.scalars().all())

    # Fetch non-superseded facts linked to selected memories
    facts_payload: List[Dict[str, Any]] = []
    if mem_rows:
        mem_ids = [m.id for m in mem_rows]
        fres = await db.execute(
            select(Fact).where(
                Fact.project_id == project.id,
                Fact.user_id == user.id,
                Fact.source_memory_id.in_(mem_ids),
                Fact.is_superseded.is_(False),
            )
        )
        for f in fres.scalars().all():
            facts_payload.append({
                "id": f"fact_{f.id}",
                "subject": f.subject,
                "predicate": f.predicate,
                "object": f.object,
                "confidence": f.confidence,
            })

    # Extract up to 5 Q&A verification checks from existing Chunk.generated_qas if none provided
    checks_payload: List[Dict[str, str]] = list(custom_checks or [])
    if not checks_payload and mem_rows:
        mem_ids = [m.id for m in mem_rows]
        cres = await db.execute(
            select(Chunk).where(Chunk.memory_id.in_(mem_ids)).limit(20)
        )
        for ch in cres.scalars().all():
            qas = ch.generated_qas or []
            if isinstance(qas, list):
                for qa in qas:
                    if isinstance(qa, dict) and qa.get("question") and qa.get("answer"):
                        checks_payload.append({
                            "question": str(qa["question"]),
                            "expected_answer": str(qa["answer"]),
                        })
                    elif isinstance(qa, str) and "?" in qa:
                        checks_payload.append({
                            "question": qa,
                            "expected_answer": _excerpt(ch.summary or ch.text, 200),
                        })
                    if len(checks_payload) >= 5:
                        break
            if len(checks_payload) >= 5:
                break

    sources_payload: List[Dict[str, Any]] = []
    source_map: Dict[str, str] = {}
    for d in doc_rows:
        src_id = f"src_doc_{d.id}"
        url = d.source if (d.source or "").startswith(("http://", "https://")) else None
        sources_payload.append({
            "id": src_id,
            "title": d.title or "Document",
            "url": url,
            "source_type": d.file_type or d.doc_type or "document",
            "excerpt": _excerpt(d.content or "", 280),
        })

    memories_payload: List[Dict[str, Any]] = []
    for m in mem_rows:
        src_label = m.source_app or m.source_llm or "memwyre"
        if src_label not in source_map and (m.source_app or "").startswith(("http://", "https://")):
            src_id = f"src_mem_{m.id}"
            source_map[src_label] = src_id
            sources_payload.append({
                "id": src_id,
                "title": m.title or src_label,
                "url": m.source_app,
                "source_type": "link",
                "excerpt": _excerpt(m.content or "", 200),
            })
        tags = m.tags if isinstance(m.tags, list) else []
        memories_payload.append({
            "id": f"mem_{m.id}",
            "title": m.title or "Untitled Memory",
            "content": m.content or "",
            "tags": [str(t) for t in tags],
            "source": src_label,
            "created_at": m.created_at.isoformat() if m.created_at else None,
        })

    publisher = safe_publisher_handle(user)
    title = (title_override or project.name or "Published Space").strip()
    description = (description_override if description_override is not None else project.description)

    brief_md = build_brief_markdown(
        title=title,
        description=description,
        publisher_handle=publisher,
        version=version,
        memories_payload=memories_payload,
        facts_payload=facts_payload,
        sources_payload=sources_payload,
        custom_brief=custom_brief,
    )

    pack_json: Dict[str, Any] = {
        "schema_version": "memwyre-pack/v1",
        "manifest": {
            "slug": slug,
            "title": title,
            "description": description,
            "publisher": {
                "display_name": publisher,
            },
            "version": version,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "license": license_name or "CC-BY-4.0",
            "noindex": noindex,
        },
        "brief": brief_md,
        "memories": memories_payload,
        "facts": facts_payload,
        "sources": sources_payload,
        "checks": checks_payload,
    }

    full_md = build_full_markdown(pack_json)
    content_hash = hashlib.sha256(
        json.dumps(pack_json, sort_keys=True, ensure_ascii=False).encode("utf-8")
    ).hexdigest()

    return pack_json, brief_md, full_md, content_hash


def compute_pack_diff(from_pack: Dict[str, Any], to_pack: Dict[str, Any]) -> Dict[str, Any]:
    """Compute a concise diff between two pinned pack versions."""
    old_mems = {m["id"]: m for m in from_pack.get("memories", [])}
    new_mems = {m["id"]: m for m in to_pack.get("memories", [])}

    added = [new_mems[k]["title"] for k in new_mems if k not in old_mems]
    removed = [old_mems[k]["title"] for k in old_mems if k not in new_mems]
    updated = [
        new_mems[k]["title"]
        for k in new_mems
        if k in old_mems and new_mems[k].get("content") != old_mems[k].get("content")
    ]

    return {
        "from_version": from_pack.get("manifest", {}).get("version"),
        "to_version": to_pack.get("manifest", {}).get("version"),
        "added_count": len(added),
        "removed_count": len(removed),
        "updated_count": len(updated),
        "added_titles": added[:20],
        "removed_titles": removed[:20],
        "updated_titles": updated[:20],
    }
