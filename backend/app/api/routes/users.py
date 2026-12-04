"""User and role administration."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select

from app.core.deps import DbSession, require_permission
from app.core.errors import ConflictError, NotFoundError, ValidationFailure
from app.core.pagination import paginate
from app.core.security import hash_password
from app.models.user import Role, User
from app.schemas.auth import (
    RoleResponse,
    UserCreate,
    UserResponse,
    UserUpdate,
)
from app.schemas.common import Page, page_response
from app.services.audit import record_audit

router = APIRouter(tags=["Users & Roles"])

ReadUser = Annotated[User, Depends(require_permission("users:read"))]
WriteUser = Annotated[User, Depends(require_permission("users:write"))]


@router.get("/roles", response_model=list[RoleResponse])
def list_roles(db: DbSession, _: ReadUser) -> list[RoleResponse]:
    roles = db.scalars(select(Role).order_by(Role.id)).all()
    return [RoleResponse.model_validate(role) for role in roles]


@router.get("/users", response_model=Page[UserResponse])
def list_users(
    db: DbSession,
    _: ReadUser,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    q: str | None = None,
    role_id: int | None = None,
    is_active: bool | None = None,
) -> dict:
    stmt = select(User).order_by(User.full_name)
    if q:
        pattern = f"%{q.lower()}%"
        stmt = stmt.where(
            or_(func.lower(User.full_name).like(pattern), func.lower(User.email).like(pattern))
        )
    if role_id:
        stmt = stmt.where(User.role_id == role_id)
    if is_active is not None:
        stmt = stmt.where(User.is_active.is_(is_active))
    users, total = paginate(db, stmt, page, page_size)
    return page_response(
        [UserResponse.model_validate(user) for user in users], total, page, page_size
    )


@router.post("/users", response_model=UserResponse, status_code=201)
def create_user(payload: UserCreate, db: DbSession, actor: WriteUser) -> UserResponse:
    email = payload.email.lower().strip()
    if db.scalar(select(User).where(User.email == email)):
        raise ConflictError("A user with this email already exists", code="duplicate_email")
    role = db.get(Role, payload.role_id)
    if role is None:
        raise NotFoundError("Role not found")
    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
        role_id=role.id,
        is_active=True,
    )
    db.add(user)
    db.flush()
    record_audit(
        db, actor, "user.created", "user", user.id, {"email": user.email, "role": role.name}
    )
    db.commit()
    db.refresh(user)
    return UserResponse.model_validate(user)


@router.patch("/users/{user_id}", response_model=UserResponse)
def update_user(user_id: int, payload: UserUpdate, db: DbSession, actor: WriteUser) -> UserResponse:
    user = db.get(User, user_id)
    if user is None:
        raise NotFoundError("User not found")
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.role_id is not None:
        role = db.get(Role, payload.role_id)
        if role is None:
            raise NotFoundError("Role not found")
        if user.id == actor.id and role.id != user.role_id:
            raise ValidationFailure("You cannot change your own role")
        user.role_id = role.id
    if payload.is_active is not None:
        if user.id == actor.id and not payload.is_active:
            raise ValidationFailure("You cannot deactivate your own account")
        user.is_active = payload.is_active
    if payload.password:
        user.hashed_password = hash_password(payload.password)
        user.token_version += 1
    record_audit(db, actor, "user.updated", "user", user.id, {"email": user.email})
    db.commit()
    db.refresh(user)
    return UserResponse.model_validate(user)


@router.delete("/users/{user_id}", response_model=UserResponse)
def deactivate_user(user_id: int, db: DbSession, actor: WriteUser) -> UserResponse:
    user = db.get(User, user_id)
    if user is None:
        raise NotFoundError("User not found")
    if user.id == actor.id:
        raise ValidationFailure("You cannot deactivate your own account")
    user.is_active = False
    record_audit(db, actor, "user.deactivated", "user", user.id, {"email": user.email})
    db.commit()
    db.refresh(user)
    return UserResponse.model_validate(user)
