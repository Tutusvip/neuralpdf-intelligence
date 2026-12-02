from slowapi import Limiter
from slowapi.util import get_remote_address

# Shared limiter instance - imported by main.py (registers the exception
# handler) and by individual endpoints (via the @limiter.limit(...) decorator).
limiter = Limiter(key_func=get_remote_address)
