"""Supabase JWT authentication for write/history endpoints."""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient

try:
    from .config import (
        SUPABASE_JWT_AUDIENCE,
        SUPABASE_JWT_ISSUER,
        SUPABASE_JWT_SECRET,
        SUPABASE_URL,
    )
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from config import (  # type: ignore[no-redef]
        SUPABASE_JWT_AUDIENCE,
        SUPABASE_JWT_ISSUER,
        SUPABASE_JWT_SECRET,
        SUPABASE_URL,
    )

logger = logging.getLogger(__name__)

bearer_scheme = HTTPBearer(auto_error=False)


class AuthNotConfigured(RuntimeError):
    """Raised when neither Supabase JWKS nor a JWT secret is configured."""


@dataclass(frozen=True, slots=True)
class AuthUser:
    id: uuid.UUID
    email: str | None
    claims: dict[str, Any]


def _is_configured() -> bool:
    return bool(SUPABASE_JWT_SECRET or SUPABASE_URL)


def _jwks_url() -> str:
    if not SUPABASE_URL:
        raise AuthNotConfigured("SUPABASE_URL is not configured")
    return f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json"


@lru_cache(maxsize=4)
def _jwks_client(url: str) -> PyJWKClient:
    return PyJWKClient(url, cache_keys=True, lifespan=300)


def _decode_token(token: str) -> dict[str, Any]:
    decode_kwargs: dict[str, Any] = {
        "options": {"verify_aud": bool(SUPABASE_JWT_AUDIENCE)},
    }
    if SUPABASE_JWT_AUDIENCE:
        decode_kwargs["audience"] = SUPABASE_JWT_AUDIENCE
    if SUPABASE_JWT_ISSUER:
        decode_kwargs["issuer"] = SUPABASE_JWT_ISSUER

    if SUPABASE_JWT_SECRET:
        return jwt.decode(
            token,
            SUPABASE_JWT_SECRET,
            algorithms=["HS256"],
            **decode_kwargs,
        )

    if not SUPABASE_URL:
        raise AuthNotConfigured(
            "Set SUPABASE_URL or SUPABASE_JWT_SECRET to enable authentication"
        )

    signing_key = _jwks_client(_jwks_url()).get_signing_key_from_jwt(token)
    return jwt.decode(
        token,
        signing_key.key,
        algorithms=["RS256", "ES256"],
        **decode_kwargs,
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthUser:
    if not _is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Authentication is not configured. Set SUPABASE_URL or "
                "SUPABASE_JWT_SECRET."
            ),
        )

    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        claims = _decode_token(credentials.credentials)
    except AuthNotConfigured as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        logger.warning("Rejected invalid Supabase JWT: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    subject = claims.get("sub")
    role = claims.get("role")
    if not subject or role != "authenticated":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token does not represent an authenticated user",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        user_id = uuid.UUID(str(subject))
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token subject is not a valid user id",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    email = claims.get("email")
    return AuthUser(
        id=user_id,
        email=str(email) if email else None,
        claims=claims,
    )
