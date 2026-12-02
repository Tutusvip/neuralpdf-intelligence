import { DEMO, demoFetch } from './demo';

const TOKEN_KEY = 'neuralpdf_token';
const USER_KEY = 'neuralpdf_user';

export function getToken() {
    return localStorage.getItem(TOKEN_KEY);
}

export function getUsername() {
    return localStorage.getItem(USER_KEY);
}

export function setSession(token, username) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, username);
}

export function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
}

/** Wrapper around fetch() that attaches the JWT and reacts to an expired session. */
export async function apiFetch(path, options = {}) {
    if (DEMO) return demoFetch(path, options);
    const token = getToken();
    const headers = { ...(options.headers || {}) };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(path, { ...options, headers });

    if (res.status === 401) {
        clearSession();
        window.dispatchEvent(new Event('auth:unauthorized'));
    }

    return res;
}

// Na demonstração, a pessoa entra direto como visitante.
if (DEMO && !getToken()) setSession('demo', 'visitante');

/** Appends the current token as a query param, for <img>/<a> that can't send headers. */
export function withToken(url) {
    const token = getToken();
    if (!token) return url;
    return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}

export async function login(username, password) {
    if (DEMO) { setSession('demo', username || 'visitante'); return { access_token: 'demo', username: username || 'visitante' }; }
    const form = new URLSearchParams();
    form.set('username', username);
    form.set('password', password);

    const res = await fetch('/api/auth/login', { method: 'POST', body: form });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Usuário ou senha incorretos');
    }
    const data = await res.json();
    setSession(data.access_token, data.username);
    return data;
}

export async function register(username, email, password) {
    if (DEMO) { setSession('demo', username || 'visitante'); return { access_token: 'demo', username: username || 'visitante' }; }
    const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, email, password })
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Não foi possível criar a conta');
    }
    const data = await res.json();
    setSession(data.access_token, data.username);
    return data;
}

export async function forgotPassword(email) {
    const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || 'Não foi possível processar o pedido');
    return data;
}

export async function resetPassword(token, newPassword) {
    const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, new_password: newPassword })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || 'Não foi possível redefinir a senha');
    return data;
}

export async function verifyEmail(token) {
    const res = await fetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || 'Não foi possível verificar o e-mail');
    return data;
}

export async function resendVerification() {
    const res = await apiFetch('/api/auth/resend-verification', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || 'Não foi possível reenviar o e-mail');
    return data;
}

export async function getMe() {
    const res = await apiFetch('/api/auth/me');
    if (!res.ok) throw new Error('Não foi possível carregar o usuário');
    return res.json();
}
