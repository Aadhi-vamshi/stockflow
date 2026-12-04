"""Authentication endpoints."""

from datetime import UTC, datetime

from fastapi import APIRouter, Request, Response, status
from sqlalchemy import select

from app.core.deps import CurrentUser, DbSession
from app.core.errors import AuthError, ConflictError
from app.core.login_rate_limit_error import LoginRateLimitError
from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    ProfileUpdate,
    TokenResponse,
    UserResponse,
)
from app.schemas.common import Message
from app.services.audit import record_audit
from app.services.login_rate_limit import (
    check_login_allowed,
    clear_successful_login,
    get_client_ip,
    record_failed_login,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

# Verified for unknown emails so response timing does not reveal whether an
# address is registered.
DUMMY_PASSWORD_HASH = hash_password("stockflow-dummy-password")


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: DbSession, request: Request) -> TokenResponse:
    client_ip = get_client_ip(request)
    check_login_allowed(db, payload.email, client_ip)

    user = db.scalar(select(User).where(User.email == payload.email.lower().strip()))
    password_ok = verify_password(
        payload.password,
        user.hashed_password if user is not None else DUMMY_PASSWORD_HASH,
    )
    if user is None or not password_ok or not user.is_active:
        retry_after = record_failed_login(db, payload.email, client_ip)
        if retry_after is not None:
            raise LoginRateLimitError(retry_after)
        raise AuthError("Incorrect email or password")

    clear_successful_login(db, payload.email, client_ip)
    user.last_login_at = datetime.now(UTC)
    record_audit(db, user, "auth.login", "user", user.id, {"email": user.email})
    db.commit()
    token = create_access_token(str(user.id), {"role": user.role.name, "ver": user.token_version})
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.get("/me", response_model=UserResponse)
def me(user: CurrentUser) -> UserResponse:
    return UserResponse.model_validate(user)


@router.patch("/profile", response_model=UserResponse)
def update_profile(payload: ProfileUpdate, user: CurrentUser, db: DbSession) -> UserResponse:
    user.full_name = payload.full_name.strip()
    record_audit(db, user, "auth.profile_updated", "user", user.id, {})
    db.commit()
    db.refresh(user)
    return UserResponse.model_validate(user)


@router.post("/change-password", response_model=Message)
def change_password(payload: ChangePasswordRequest, user: CurrentUser, db: DbSession) -> Message:
    if not verify_password(payload.current_password, user.hashed_password):
        raise AuthError("Current password is incorrect")
    if payload.current_password == payload.new_password:
        raise ConflictError("New password must be different from the current password")
    user.hashed_password = hash_password(payload.new_password)
    user.token_version += 1
    record_audit(db, user, "auth.password_changed", "user", user.id, {})
    db.commit()
    return Message(message="Password updated successfully")


@router.post("/logout", response_model=Message, status_code=status.HTTP_200_OK)
def logout(user: CurrentUser, db: DbSession, response: Response) -> Message:
    record_audit(db, user, "auth.logout", "user", user.id, {})
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    return Message(message="Signed out")
