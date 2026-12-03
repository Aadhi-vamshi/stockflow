"""Persistent, privacy-preserving login rate limiting."""

import hashlib
import hmac
import ipaddress
from datetime import UTC, datetime, timedelta

from fastapi import Request
from sqlalchemy import case, delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.login_rate_limit_error import LoginRateLimitError
from app.models.login_rate_limit import LoginRateLimit

WINDOW = timedelta(minutes=15)
BLOCK_DURATION = timedelta(minutes=15)
RETENTION = timedelta(hours=24)
EMAIL_IP_LIMIT = 5
IP_LIMIT = 30


def get_client_ip(request: Request) -> str:
    """Resolve a client IP, trusting X-Real-IP only when explicitly configured."""
    candidates = []
    if settings.trust_railway_proxy_headers:
        candidates.append(request.headers.get("x-real-ip"))
    if request.client is not None:
        candidates.append(request.client.host)

    for candidate in candidates:
        try:
            return ipaddress.ip_address(candidate or "").compressed
        except ValueError:
            continue
    return "unknown"


def _key_hash(bucket_type: str, identifier: str) -> str:
    """Create a keyed identifier without storing raw email addresses or IPs."""
    message = f"{bucket_type}:{identifier}".encode()
    return hmac.new(
        settings.jwt_secret.encode("utf-8"),
        message,
        hashlib.sha256,
    ).hexdigest()


def _bucket_keys(email: str, client_ip: str) -> tuple[str, str]:
    normalized_email = email.strip().lower()
    return (
        _key_hash("email_ip", f"{normalized_email}\x00{client_ip}"),
        _key_hash("ip", client_ip),
    )


def check_login_allowed(db: Session, email: str, client_ip: str) -> None:
    """Reject requests when either rate-limit bucket is currently blocked."""
    email_key, ip_key = _bucket_keys(email, client_ip)
    now = datetime.now(UTC)

    blocked_until_values = db.scalars(
        select(LoginRateLimit.blocked_until).where(LoginRateLimit.key_hash.in_([email_key, ip_key]))
    ).all()

    retry_seconds = [
        max(1, int((blocked_until - now).total_seconds()))
        for blocked_until in blocked_until_values
        if blocked_until is not None and blocked_until > now
    ]

    if retry_seconds:
        raise LoginRateLimitError(max(retry_seconds))


def _increment_bucket(
    db: Session,
    key_hash: str,
    bucket_type: str,
    limit: int,
    now: datetime,
) -> datetime | None:
    """Atomically increment a bucket and set its temporary block threshold."""
    expired = LoginRateLimit.window_started_at <= now - WINDOW

    statement = (
        insert(LoginRateLimit)
        .values(
            key_hash=key_hash,
            bucket_type=bucket_type,
            attempts=1,
            window_started_at=now,
            blocked_until=None,
            updated_at=now,
        )
        .on_conflict_do_update(
            index_elements=[LoginRateLimit.key_hash],
            set_={
                "attempts": case(
                    (expired, 1),
                    else_=LoginRateLimit.attempts + 1,
                ),
                "window_started_at": case(
                    (expired, now),
                    else_=LoginRateLimit.window_started_at,
                ),
                "blocked_until": case(
                    (expired, None),
                    (LoginRateLimit.attempts + 1 >= limit, now + BLOCK_DURATION),
                    else_=LoginRateLimit.blocked_until,
                ),
                "updated_at": now,
            },
        )
        .returning(LoginRateLimit.blocked_until)
    )

    return db.scalar(statement)


def record_failed_login(db: Session, email: str, client_ip: str) -> int | None:
    """Persist failed attempts and return Retry-After if a bucket becomes blocked."""
    email_key, ip_key = _bucket_keys(email, client_ip)
    now = datetime.now(UTC)

    db.execute(delete(LoginRateLimit).where(LoginRateLimit.updated_at < now - RETENTION))

    email_block = _increment_bucket(db, email_key, "email_ip", EMAIL_IP_LIMIT, now)
    ip_block = _increment_bucket(db, ip_key, "ip", IP_LIMIT, now)

    db.commit()

    retry_seconds = [
        max(1, int((blocked_until - now).total_seconds()))
        for blocked_until in (email_block, ip_block)
        if blocked_until is not None and blocked_until > now
    ]

    return max(retry_seconds) if retry_seconds else None


def clear_successful_login(db: Session, email: str, client_ip: str) -> None:
    """Clear only the matching email+IP bucket after successful authentication."""
    email_key, _ = _bucket_keys(email, client_ip)
    db.execute(delete(LoginRateLimit).where(LoginRateLimit.key_hash == email_key))
