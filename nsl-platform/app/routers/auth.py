from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.accounts import (
    bearer, check_password, end_session, hash_password, require_user, start_session, verify_google,
)
from app.database import get_db
from app.models import Meeting, Participant, User
from app.schemas import AuthOut, ClaimIn, GoogleIn, LoginIn, ProfileUpdate, RegisterIn, UserOut
from app.security import check_pin

router = APIRouter(prefix="/auth", tags=["auth"])

WRONG_LOGIN = "Incorrect email or password. Please try again."


def user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id, name=user.name, name_deva=user.name_deva, email=user.email, role=user.role,
        location=user.location, picture=user.picture,
        has_password=user.password_hash is not None, google=user.google_sub is not None,
    )


def signed_in(db: Session, user: User) -> AuthOut:
    return AuthOut(token=start_session(db, user), user=user_out(user))


def by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == email.lower()))


@router.post("/register", response_model=AuthOut, status_code=201)
def register(data: RegisterIn, db: Session = Depends(get_db)):
    if by_email(db, data.email) is not None:
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")
    user = User(
        email=data.email.lower(), name=data.name, role=data.role, password_hash=hash_password(data.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return signed_in(db, user)


@router.post("/login", response_model=AuthOut)
def login(data: LoginIn, db: Session = Depends(get_db)):
    user = by_email(db, data.email)
    # Same message whether the email or the password is wrong, so emails can't be probed
    if user is None or not check_password(data.password, user.password_hash):
        if user is not None and user.password_hash is None:
            raise HTTPException(401, "This account uses Google sign-in. Continue with Google instead.")
        raise HTTPException(401, WRONG_LOGIN)
    return signed_in(db, user)


@router.post("/google", response_model=AuthOut)
def google(data: GoogleIn, db: Session = Depends(get_db)):
    info = verify_google(data.credential)
    user = db.scalar(select(User).where(User.google_sub == info["sub"]))
    if user is None:
        # Google has verified this email, so an existing password account with it is the same person
        user = by_email(db, info["email"])
        if user is None:
            user = User(email=info["email"].lower(), name=info.get("name") or info["email"].split("@")[0])
            db.add(user)
        user.google_sub = info["sub"]
    if info.get("picture"):
        user.picture = info["picture"]
    db.commit()
    db.refresh(user)
    return signed_in(db, user)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(require_user)):
    return user_out(user)


@router.patch("/me", response_model=UserOut)
def update_me(data: ProfileUpdate, user: User = Depends(require_user), db: Session = Depends(get_db)):
    changes = data.model_dump(exclude_unset=True, exclude_none=True)
    if "email" in changes:
        changes["email"] = changes["email"].lower()
        other = by_email(db, changes["email"])
        if other is not None and other.id != user.id:
            raise HTTPException(409, "Another account already uses this email.")
    for key, value in changes.items():
        setattr(user, key, value)
    db.commit()
    return user_out(user)


@router.post("/logout", status_code=204)
def logout(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    token = bearer(authorization)
    if token:
        end_session(db, token)


@router.post("/claim")
def claim(data: ClaimIn, user: User = Depends(require_user), db: Session = Depends(get_db)):
    """Links meetings created before signing in (this browser holds their PIN) to the account."""
    linked = []
    for item in data.meetings:
        meeting = db.get(Meeting, item.id)
        if meeting is None or not check_pin(item.pin, meeting.pin_hash):
            continue
        if meeting.owner_id is None:
            meeting.owner_id = user.id
        if meeting.owner_id == user.id:
            host = db.scalar(select(Participant).where(
                Participant.meeting_id == meeting.id, Participant.role == "host", Participant.user_id.is_(None),
            ))
            if host is not None:
                host.user_id = user.id
            linked.append(meeting.id)
    db.commit()
    return {"linked": linked}
