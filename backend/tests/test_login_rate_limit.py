"""Tests for persistent login rate limiting."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.core.login_rate_limit_error import LoginRateLimitError
from app.models.login_rate_limit import LoginRateLimit
from app.services.login_rate_limit import (
    check_login_allowed,
    clear_successful_login,
    record_failed_login,
)


def test_email_ip_bucket_blocks_on_fifth_failed_attempt(db):
    email = "limit@example.com"
    client_ip = "203.0.113.10"

    for _ in range(4):
        assert record_failed_login(db, email, client_ip) is None

    retry_after = record_failed_login(db, email, client_ip)

    assert retry_after is not None
    assert retry_after > 0

    with pytest.raises(LoginRateLimitError):
        check_login_allowed(db, email, client_ip)


def test_successful_login_clears_only_email_ip_bucket(db):
    email = "success@example.com"
    client_ip = "203.0.113.20"

    record_failed_login(db, email, client_ip)
    clear_successful_login(db, email, client_ip)

    email_ip_count = db.scalar(
        select(LoginRateLimit).where(LoginRateLimit.bucket_type == "email_ip")
    )
    ip_count = db.scalar(select(LoginRateLimit).where(LoginRateLimit.bucket_type == "ip"))

    assert email_ip_count is None
    assert ip_count is not None


def test_ip_bucket_blocks_after_thirty_failed_attempts(db):
    client_ip = "203.0.113.30"

    for attempt in range(30):
        retry_after = record_failed_login(
            db,
            f"user{attempt}@example.com",
            client_ip,
        )

        if attempt < 29:
            assert retry_after is None
        else:
            assert retry_after is not None
            assert retry_after > 0

    with pytest.raises(LoginRateLimitError):
        check_login_allowed(db, "another@example.com", client_ip)


def test_expired_window_resets_attempt_counts(db):
    email = "window@example.com"
    client_ip = "203.0.113.40"

    record_failed_login(db, email, client_ip)

    expired_at = datetime.now(UTC) - timedelta(minutes=16)
    db.execute(update(LoginRateLimit).values(window_started_at=expired_at))
    db.commit()

    assert record_failed_login(db, email, client_ip) is None

    attempts = db.scalars(select(LoginRateLimit.attempts)).all()
    assert attempts
    assert all(count == 1 for count in attempts)


def test_concurrent_failed_logins_are_counted_atomically():
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    from app.db.session import SessionLocal

    email = "concurrent@example.com"
    client_ip = "203.0.113.50"
    barrier = Barrier(5)

    def attempt(_):
        with SessionLocal() as session:
            barrier.wait(timeout=10)
            return record_failed_login(session, email, client_ip)

    with ThreadPoolExecutor(max_workers=5) as executor:
        results = list(executor.map(attempt, range(5)))

    with SessionLocal() as session:
        rows = session.scalars(select(LoginRateLimit)).all()
        assert len(rows) == 2
        attempts_by_type = {row.bucket_type: row for row in rows}
        assert attempts_by_type["email_ip"].attempts == 5
        assert attempts_by_type["ip"].attempts == 5
        assert attempts_by_type["email_ip"].blocked_until is not None
        assert attempts_by_type["ip"].blocked_until is None

        with pytest.raises(LoginRateLimitError):
            check_login_allowed(session, email, client_ip)

    assert any(result is not None for result in results)
