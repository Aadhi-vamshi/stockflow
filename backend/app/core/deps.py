"""Shared FastAPI dependencies."""

from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AuthError, PermissionDenied
from app.core.permissions import user_has_permission
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)

DbSession = Annotated[Session, Depends(get_db)]


def get_current_user(
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)] = None,
) -> User:
    if credentials is None or not credentials.credentials:
        raise AuthError("Authentication required")
    payload = decode_access_token(credentials.credentials)
    subject = payload.get("sub")
    if not subject or not str(subject).isdigit():
        raise AuthError("Invalid authentication token")
    user = db.scalar(select(User).where(User.id == int(subject)))
    if user is None:
        raise AuthError("Account no longer exists")
    if not user.is_active:
        raise PermissionDenied("This account has been deactivated")
    if payload.get("ver", 0) != user.token_version:
        raise AuthError("Session expired. Please sign in again.")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_permission(permission: str):
    """Dependency factory enforcing a permission on the server."""

    def _checker(user: CurrentUser) -> User:
        if not user_has_permission(user, permission):
            raise PermissionDenied("You do not have permission to perform this action")
        return user

    return _checker
