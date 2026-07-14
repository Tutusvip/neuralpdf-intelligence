import logging
import httpx
from app.core.config import settings

logger = logging.getLogger(__name__)


def _send(to_email: str, subject: str, html: str, log_fallback_link: str):
    """Sends via Resend if RESEND_API_KEY is configured, otherwise logs the
    link - the only line that changes once a real provider is plugged in."""
    if not settings.RESEND_API_KEY:
        logger.info("[email:%s] Para %s: %s", subject, to_email, log_fallback_link)
        return

    try:
        resp = httpx.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
            json={"from": settings.EMAIL_FROM, "to": [to_email], "subject": subject, "html": html},
            timeout=10.0,
        )
        resp.raise_for_status()
    except Exception as e:
        logger.error("Falha ao enviar e-mail via Resend para %s: %s", to_email, e)
        logger.info("[email:%s] Para %s: %s", subject, to_email, log_fallback_link)


def send_verification_email(to_email: str, username: str, token: str):
    link = f"{settings.FRONTEND_URL}/?verify_token={token}"
    html = f"<p>Olá {username},</p><p>Confirme seu e-mail clicando <a href='{link}'>aqui</a>.</p>"
    _send(to_email, "Confirme seu e-mail - NeuralPDF Intelligence", html, link)


def send_reset_email(to_email: str, username: str, token: str):
    link = f"{settings.FRONTEND_URL}/?reset_token={token}"
    html = f"<p>Olá {username},</p><p>Clique <a href='{link}'>aqui</a> para redefinir sua senha. Esse link expira em 1 hora.</p>"
    _send(to_email, "Redefinição de senha - NeuralPDF Intelligence", html, link)
