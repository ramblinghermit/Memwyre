"""Clerk JWT verification, JWKS caching, and Backend API helpers."""

import asyncio
import base64
import logging
from functools import lru_cache
from typing import Any, Dict, Optional, Tuple

import httpx
import jwt
from jwt import PyJWKClient

from app.core.config import settings

logger = logging.getLogger(__name__)


def _derive_frontend_api_from_pk(publishable_key: Optional[str]) -> Optional[str]:
    """Decode Clerk's publishable key (pk_test_... / pk_live_...) into its Frontend API host."""
    if not publishable_key or "_" not in publishable_key:
        return None
    try:
        encoded = publishable_key.split("_", 2)[-1]
        padded = encoded + "=" * (-len(encoded) % 4)
        decoded = base64.b64decode(padded).decode("utf-8").rstrip("$")
        if decoded:
            return f"https://{decoded}"
    except Exception as exc:
        logger.debug("Could not derive Clerk Frontend API from publishable key: %s", exc)
    return None


def get_clerk_issuer() -> Optional[str]:
    """Return the configured Clerk issuer URL, or derive it from CLERK_PUBLISHABLE_KEY."""
    if settings.CLERK_ISSUER:
        return settings.CLERK_ISSUER.rstrip("/")
    return _derive_frontend_api_from_pk(settings.CLERK_PUBLISHABLE_KEY)


def get_clerk_jwks_url() -> Optional[str]:
    """Return the Clerk JWKS URL from config, issuer, or publishable key."""
    if settings.CLERK_JWKS_URL:
        return settings.CLERK_JWKS_URL
    issuer = get_clerk_issuer()
    if issuer:
        return f"{issuer}/.well-known/jwks.json"
    return None


@lru_cache(maxsize=4)
def _get_jwk_client(jwks_url: str) -> PyJWKClient:
    return PyJWKClient(jwks_url, cache_keys=True, lifespan=3600)


async def verify_clerk_token(token: str) -> Dict[str, Any]:
    """Verify a Clerk RS256 session JWT and return its decoded claims."""
    jwks_url = get_clerk_jwks_url()
    if not jwks_url:
        raise jwt.InvalidTokenError("Clerk JWKS URL is not configured")

    jwk_client = _get_jwk_client(jwks_url)
    signing_key = await asyncio.to_thread(jwk_client.get_signing_key_from_jwt, token)

    decode_kwargs: Dict[str, Any] = {
        "algorithms": ["RS256"],
        "options": {"verify_aud": False},
    }
    issuer = get_clerk_issuer()
    if issuer:
        decode_kwargs["issuer"] = issuer

    payload = jwt.decode(token, signing_key.key, **decode_kwargs)

    authorized_parties = settings.clerk_authorized_party_list
    if authorized_parties:
        azp = payload.get("azp")
        if azp not in authorized_parties:
            raise jwt.InvalidTokenError(f"Unauthorized party (azp): {azp}")

    return payload


async def fetch_clerk_user(clerk_user_id: str) -> Optional[Dict[str, Any]]:
    """Fetch full user metadata from the Clerk Backend API."""
    if not settings.CLERK_SECRET_KEY:
        return None
    url = f"https://api.clerk.com/v1/users/{clerk_user_id}"
    headers = {"Authorization": f"Bearer {settings.CLERK_SECRET_KEY}"}
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(url, headers=headers)
        if resp.status_code == 200:
            return resp.json()
        logger.warning("Clerk user lookup failed (%s): %s", resp.status_code, resp.text)
        return None


def extract_clerk_profile(data: Dict[str, Any]) -> Tuple[Optional[str], Optional[str], bool]:
    """Extract (email, display_name, is_verified) from a Clerk user payload."""
    email_addresses = data.get("email_addresses") or []
    primary_id = data.get("primary_email_address_id")

    selected = next(
        (e for e in email_addresses if e.get("id") == primary_id),
        email_addresses[0] if email_addresses else None,
    )
    email = (selected.get("email_address") or "").lower() if selected else None
    is_verified = (
        selected.get("verification", {}).get("status") == "verified"
        if selected
        else False
    )

    first = (data.get("first_name") or "").strip()
    last = (data.get("last_name") or "").strip()
    full_name = " ".join(part for part in (first, last) if part).strip()
    name = full_name or data.get("username") or (email.split("@")[0] if email else None)
    return email, name, is_verified
