"""Accounts: password hashing, session tokens, the current user, and Google ID token checks.

The browser keeps an opaque bearer token; the database keeps only its sha256, so a leaked database
does not leak usable sessions. Signing out deletes the session row.
"""
import hashlib
import os
import secrets
from datetime import timedelta

import bcrypt
from dotenv import load_dotenv
from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AuthSession, User, utcnow

load_dotenv()

SESSION_DAYS = 30


def hash_password(password: str) -> str:
    # bcrypt only uses the first 72 bytes; longer passwords are refused by the schema
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def check_password(password: str, password_hash: str | None) -> bool:
    if not password_hash:
        return False
    return bcrypt.checkpw(password.encode(), password_hash.encode())


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def start_session(db: Session, user: User) -> str:
    token = secrets.token_urlsafe(32)
    db.add(AuthSession(user_id=user.id, token_hash=_token_hash(token), expires_at=utcnow() + timedelta(days=SESSION_DAYS)))
    db.commit()
    return token


def end_session(db: Session, token: str):
    row = db.scalar(select(AuthSession).where(AuthSession.token_hash == _token_hash(token)))
    if row is not None:
        db.delete(row)
        db.commit()


def user_for_token(db: Session, token: str | None) -> User | None:
    if not token:
        return None
    row = db.scalar(select(AuthSession).where(AuthSession.token_hash == _token_hash(token)))
    if row is None:
        return None
    expires = row.expires_at if row.expires_at.tzinfo else row.expires_at.replace(tzinfo=utcnow().tzinfo)
    if expires < utcnow():
        db.delete(row)
        db.commit()
        return None
    return db.get(User, row.user_id)


def bearer(authorization: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip() or None
    return None


def current_user(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> User | None:
    """The signed-in user, or None. Routes that also allow guests use this."""
    return user_for_token(db, bearer(authorization))


def require_user(user: User | None = Depends(current_user)) -> User:
    if user is None:
        raise HTTPException(401, "Please sign in.")
    return user


def verify_google(credential: str) -> dict:
    """Checks the ID token from Google's sign-in button: signature, audience (our client id), expiry, issuer."""
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    client_id = os.getenv("GOOGLE_CLIENT_ID")
    if not client_id:
        raise HTTPException(503, "Google sign-in isn't configured on the server (GOOGLE_CLIENT_ID is not set).")
    try:
        info = id_token.verify_oauth2_token(credential, google_requests.Request(), client_id)
    except ValueError:
        raise HTTPException(401, "Google sign-in failed. Please try again.")
    if not info.get("email") or not info.get("email_verified"):
        raise HTTPException(401, "Your Google account has no verified email address.")
    return info
