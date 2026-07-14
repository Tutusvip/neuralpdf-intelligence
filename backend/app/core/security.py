import bcrypt
import jwt
from datetime import datetime, timedelta, timezone
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from app.core.config import settings

ALGORITHM = "HS256"

# auto_error=False so we can fall back to a ?token= query param for
# <img src>/<a href> navigations that can't send an Authorization header.
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def create_access_token(username: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    return jwt.encode({"sub": username, "exp": expire}, settings.SECRET_KEY, algorithm=ALGORITHM)


def create_action_token(username: str, purpose: str, expire_minutes: int, extra_claims: dict | None = None) -> str:
    """JWT for a single-purpose action link (email verification, password reset).

    Stateless by design - no DB-backed token table. `purpose` stops a
    verification link from being replayed as a reset link and vice versa.
    """
    expire = datetime.now(timezone.utc) + timedelta(minutes=expire_minutes)
    payload = {"sub": username, "purpose": purpose, "exp": expire, **(extra_claims or {})}
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=ALGORITHM)


def decode_action_token(token: str, expected_purpose: str) -> dict:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])
    except Exception:
        raise HTTPException(status_code=400, detail="Link inválido ou expirado")

    if payload.get("purpose") != expected_purpose or not payload.get("sub"):
        raise HTTPException(status_code=400, detail="Link inválido ou expirado")

    return payload


async def get_current_user(request: Request, header_token: str = Depends(oauth2_scheme)) -> str:
    token = header_token or request.query_params.get("token")
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Não autenticado")

    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])
        username = payload.get("sub")
        if not username:
            raise ValueError("Token sem usuário")
        return username
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sessão inválida ou expirada")


def owner_filter(owner: str | None) -> dict:
    """Mongo filter: docs owned by `owner`, plus legacy docs uploaded before auth existed."""
    if not owner:
        return {}
    return {"$or": [{"owner": owner}, {"owner": {"$exists": False}}]}
