import hashlib
import logging
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr
from app.db.mongodb import mongo_client
from app.core.security import (
    hash_password, verify_password, create_access_token, get_current_user,
    create_action_token, decode_action_token,
)
from app.core.rate_limit import limiter
from app.services import email_service

logger = logging.getLogger(__name__)
router = APIRouter()

_users = mongo_client.get_db()["users"]

VERIFY_EMAIL_EXPIRE_MINUTES = 60 * 24  # 24h
RESET_PASSWORD_EXPIRE_MINUTES = 60  # 1h


def _pwd_fingerprint(password_hash: str) -> str:
    """Short fingerprint of the current password hash, embedded in reset
    tokens so a link stops working the moment the password actually changes
    - no revoked-token table needed."""
    return hashlib.sha256(password_hash.encode("utf-8")).hexdigest()[:12]


class RegisterRequest(BaseModel):
    username: str
    email: EmailStr
    password: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


@router.post("/auth/register")
@limiter.limit("5/minute")
async def register(request: Request, req: RegisterRequest):
    username = req.username.strip()
    email = req.email.lower().strip()
    if len(username) < 3 or len(req.password) < 6:
        raise HTTPException(status_code=400, detail="Usuário precisa de 3+ caracteres e senha de 6+ caracteres")

    if _users.find_one({"username": username}):
        raise HTTPException(status_code=400, detail="Esse usuário já existe")
    if _users.find_one({"email": email}):
        raise HTTPException(status_code=400, detail="Esse e-mail já está cadastrado")

    _users.insert_one({
        "username": username,
        "email": email,
        "password_hash": hash_password(req.password),
        "email_verified": False,
    })

    verify_token = create_action_token(username, "verify_email", VERIFY_EMAIL_EXPIRE_MINUTES)
    email_service.send_verification_email(email, username, verify_token)

    return {
        "access_token": create_access_token(username), "token_type": "bearer",
        "username": username, "email": email, "email_verified": False,
    }


@router.post("/auth/login")
@limiter.limit("10/minute")
async def login(request: Request, form: OAuth2PasswordRequestForm = Depends()):
    user = _users.find_one({"username": form.username})
    if not user or not verify_password(form.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Usuário ou senha incorretos")

    return {
        "access_token": create_access_token(form.username), "token_type": "bearer",
        "username": form.username, "email": user.get("email"),
        "email_verified": user.get("email_verified", False),
    }


@router.get("/auth/me")
async def me(current_user: str = Depends(get_current_user)):
    user = _users.find_one({"username": current_user}) or {}
    return {
        "username": current_user,
        "email": user.get("email"),
        "email_verified": user.get("email_verified", False),
    }


@router.get("/auth/verify-email")
async def verify_email(token: str):
    payload = decode_action_token(token, "verify_email")
    _users.update_one({"username": payload["sub"]}, {"$set": {"email_verified": True}})
    return {"verified": True}


@router.post("/auth/resend-verification")
@limiter.limit("5/minute")
async def resend_verification(request: Request, current_user: str = Depends(get_current_user)):
    user = _users.find_one({"username": current_user})
    if not user:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    if user.get("email_verified"):
        return {"message": "E-mail já verificado"}

    verify_token = create_action_token(current_user, "verify_email", VERIFY_EMAIL_EXPIRE_MINUTES)
    email_service.send_verification_email(user["email"], current_user, verify_token)
    return {"message": "E-mail de verificação reenviado"}


@router.post("/auth/forgot-password")
@limiter.limit("5/minute")
async def forgot_password(request: Request, req: ForgotPasswordRequest):
    generic_response = {"message": "Se esse e-mail estiver cadastrado, enviamos um link de redefinição."}

    user = _users.find_one({"email": req.email.lower().strip()})
    if not user:
        return generic_response

    reset_token = create_action_token(
        user["username"], "reset_password", RESET_PASSWORD_EXPIRE_MINUTES,
        extra_claims={"pwd_fp": _pwd_fingerprint(user["password_hash"])},
    )
    email_service.send_reset_email(user["email"], user["username"], reset_token)
    return generic_response


@router.post("/auth/reset-password")
@limiter.limit("5/minute")
async def reset_password(request: Request, req: ResetPasswordRequest):
    payload = decode_action_token(req.token, "reset_password")
    if len(req.new_password) < 6:
        raise HTTPException(status_code=400, detail="Senha precisa de 6+ caracteres")

    user = _users.find_one({"username": payload["sub"]})
    if not user:
        raise HTTPException(status_code=400, detail="Link inválido ou expirado")

    if payload.get("pwd_fp") != _pwd_fingerprint(user["password_hash"]):
        raise HTTPException(status_code=400, detail="Link inválido ou expirado")

    _users.update_one({"username": user["username"]}, {"$set": {"password_hash": hash_password(req.new_password)}})
    return {"message": "Senha redefinida com sucesso"}
