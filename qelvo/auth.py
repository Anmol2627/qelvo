import hashlib
import os
import re
import secrets
import time
from collections.abc import Iterator

import httpx
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import select
from sqlalchemy.orm import Session as DB

from .db import AUTH, PUBLIC, Login, Member, Project, Session, Space, User

router = APIRouter(prefix="/api")
hasher = PasswordHasher()


def session() -> Iterator[DB]:
    with Session() as db:
        yield db


def digest(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


def identity(request: Request, db: DB = Depends(session)) -> User:
    if AUTH:
        token = request.headers.get("authorization", "")
        if not token.startswith("Bearer "):
            raise HTTPException(401, "Sign in first")
        try:
            r = httpx.get(
                AUTH + "/auth/v1/user",
                headers={"apikey": PUBLIC, "Authorization": token},
                timeout=8,
            )
        except httpx.HTTPError:
            raise HTTPException(503, "Auth service unavailable") from None
        if r.status_code != 200 or not r.json().get("email_confirmed_at"):
            raise HTTPException(401, "Verify your email or sign in again")
        profile = r.json()
        user = db.get(User, profile["id"])
        if user is None:
            user = User(id=profile["id"], email=profile["email"].lower())
            db.add(user)
            db.commit()
        return user
    login = db.get(Login, digest(request.cookies.get("qsession", "")))
    if login and login.expires > time.time():
        user = db.get(User, login.user)
        if user:
            return user
    raise HTTPException(401, "Session expired. Sign in again.")


class Credentials(BaseModel):
    email: str = Field(max_length=200)
    password: SecretStr = Field(min_length=10, max_length=256)
    signup: bool = Field(False, alias="register")


@router.post("/session")
def login(body: Credentials, response: Response, db: DB = Depends(session)) -> dict:
    if AUTH:
        raise HTTPException(403, "Use Supabase")
    email = body.email.lower().strip()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(422, "Enter a valid email")
    user = db.scalar(select(User).where(User.email == email))
    password = body.password.get_secret_value()
    if body.signup:
        if user:
            raise HTTPException(409, "Email already registered")
        user = User(email=email, password=hasher.hash(password))
        db.add(user)
        db.flush()
    else:
        try:
            if (
                not user
                or not user.password
                or not hasher.verify(user.password, password)
            ):
                raise HTTPException(401, "Invalid credentials")
        except VerificationError:
            raise HTTPException(401, "Invalid credentials") from None
    token = secrets.token_urlsafe(32)
    db.add(Login(id=digest(token), user=user.id, expires=time.time() + 604800))
    db.commit()
    response.set_cookie(
        "qsession", token, max_age=604800, httponly=True, samesite="strict"
    )
    return {"email": email}


@router.delete("/session")
def logout(request: Request, response: Response, db: DB = Depends(session)) -> bool:
    item = db.get(Login, digest(request.cookies.get("qsession", "")))
    if item:
        db.delete(item)
    db.commit()
    response.delete_cookie("qsession")
    return True


@router.delete("/account")
def remove_account(user: User = Depends(identity), db: DB = Depends(session)) -> bool:
    if AUTH:
        key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        if not key:
            raise HTTPException(
                503, "Account removal requires a server-side Supabase admin key"
            )
        r = httpx.delete(
            f"{AUTH}/auth/v1/admin/users/{user.id}",
            headers={"apikey": key, "Authorization": f"Bearer {key}"},
        )
        if not r.is_success:
            raise HTTPException(502, "Account deletion failed")
    db.delete(user)
    db.commit()
    return True


def access(
    db: DB, user: User, space: str, write: bool = False, owner: bool = False
) -> Member:
    member = db.scalar(
        select(Member).where(Member.space == space, Member.user == user.id)
    )
    if not member:
        raise HTTPException(404, "Workspace unavailable")
    if owner and member.role != "owner" or write and member.role == "viewer":
        raise HTTPException(403, "Insufficient permissions")
    return member


def project(
    pid: str,
    request: Request,
    user: User = Depends(identity),
    db: DB = Depends(session),
) -> Project:
    p = db.get(Project, pid)
    if not p:
        raise HTTPException(404, "Project unavailable")
    access(db, user, p.space, request.method != "GET")
    return p


class Name(BaseModel):
    name: str = Field(min_length=1, max_length=80, pattern=r"\S")


@router.get("/me")
def me(user: User = Depends(identity), db: DB = Depends(session)) -> dict:
    spaces = []
    for space, member in db.execute(
        select(Space, Member)
        .join(Member, Member.space == Space.id)
        .where(Member.user == user.id)
    ):
        spaces.append(
            {
                "id": space.id,
                "name": space.name,
                "role": member.role,
                "projects": [
                    {"id": p.id, "name": p.name}
                    for p in db.scalars(
                        select(Project).where(Project.space == space.id)
                    )
                ],
            }
        )
    return {"email": user.email, "spaces": spaces}


@router.post("/spaces")
def create_space(
    body: Name, user: User = Depends(identity), db: DB = Depends(session)
) -> str:
    s = Space(name=body.name, owner=user.id)
    db.add(s)
    db.flush()
    db.add(Member(space=s.id, user=user.id, role="owner"))
    db.commit()
    return s.id


@router.post("/spaces/{sid}/projects")
def create_project(
    sid: str, body: Name, user: User = Depends(identity), db: DB = Depends(session)
) -> str:
    access(db, user, sid, True)
    p = Project(space=sid, name=body.name)
    db.add(p)
    db.commit()
    return p.id


@router.post("/spaces/{sid}/members")
def membership(
    sid: str,
    email: str,
    role: str,
    user: User = Depends(identity),
    db: DB = Depends(session),
) -> bool:
    access(db, user, sid, owner=True)
    target = db.scalar(select(User).where(User.email == email.lower()))
    if not target or role not in ("viewer", "editor", "remove"):
        raise HTTPException(422, "Choose a registered user and role")
    member = db.scalar(
        select(Member).where(Member.space == sid, Member.user == target.id)
    )
    if member and member.role == "owner":
        raise HTTPException(403, "Owner cannot be changed")
    if member:
        db.delete(member)
    db.flush()
    if role != "remove":
        db.add(Member(space=sid, user=target.id, role=role))
    db.commit()
    return True


@router.delete("/projects/{pid}")
def remove_project(
    p: Project = Depends(project),
    user: User = Depends(identity),
    db: DB = Depends(session),
) -> bool:
    access(db, user, p.space, owner=True)
    db.delete(p)
    db.commit()
    return True
