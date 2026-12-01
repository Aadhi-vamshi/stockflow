"""Authentication endpoints."""

from datetime import UTC, datetime

from fastapi import APIRouter, Response, status
from sqlalchemy import select

from app.core.deps import CurrentUser, DbSession
from app.core.errors import AuthError, ConflictError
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

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: DbSession) -> TokenResponse:
    user = db.scalar(select(User).where(User.email == payload.email.lower().strip()))
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise AuthError("Incorrect email or password")
    if not user.is_active:
        raise AuthError("This account has been deactivated. Contact an administrator.")
    user.last_login_at = datetime.now(UTC)
    record_audit(db, user, "auth.login", "user", user.id, {"email": user.email})
    db.commit()
    token = create_access_token(str(user.id), {"role": user.role.name})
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
    record_audit(db, user, "auth.password_changed", "user", user.id, {})
    db.commit()
    return Message(message="Password updated successfully")


@router.post("/logout", response_model=Message, status_code=status.HTTP_200_OK)
def logout(user: CurrentUser, db: DbSession, response: Response) -> Message:
    record_audit(db, user, "auth.logout", "user", user.id, {})
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    return Message(message="Signed out")
