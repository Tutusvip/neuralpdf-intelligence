import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { Brain, Lock, User, Mail } from 'lucide-react';
import { login, register, forgotPassword, resetPassword } from '../api';

const fieldWrapStyle = { display: 'flex', alignItems: 'center', gap: '0.5rem', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '0.6rem 0.85rem' };
const inputStyle = { border: 'none', outline: 'none', background: 'transparent', color: 'var(--text-primary)', width: '100%', font: 'inherit' };
const labelCaptionStyle = { fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' };

const TITLES = {
    login: { heading: 'NeuralPDF Intelligence', subtitle: 'Entre para ver seus documentos' },
    register: { heading: 'NeuralPDF Intelligence', subtitle: 'Crie uma conta para começar' },
    forgot: { heading: 'Esqueceu a senha?', subtitle: 'Informe seu e-mail para receber um link de redefinição' },
    reset: { heading: 'Nova senha', subtitle: 'Defina uma nova senha para sua conta' },
};

export default function AuthScreen({ onAuthenticated, initialMode = 'login', resetToken = null, onResetHandled }) {
    const [mode, setMode] = useState(initialMode); // 'login' | 'register' | 'forgot' | 'reset'
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);

    const handleLoginOrRegister = async (e) => {
        e.preventDefault();
        if (loading) return;
        setLoading(true);
        try {
            const data = mode === 'login'
                ? await login(username.trim(), password)
                : await register(username.trim(), email.trim(), password);
            toast.success(mode === 'login' ? `Bem-vindo de volta, ${data.username}!` : 'Conta criada com sucesso! Verifique seu e-mail para confirmar.');
            onAuthenticated(data.username);
        } catch (err) {
            toast.error(err.message || 'Algo deu errado');
        } finally {
            setLoading(false);
        }
    };

    const handleForgot = async (e) => {
        e.preventDefault();
        if (loading) return;
        setLoading(true);
        try {
            const data = await forgotPassword(email.trim());
            toast.success(data.message || 'Se esse e-mail estiver cadastrado, enviamos um link.');
            setMode('login');
        } catch (err) {
            toast.error(err.message || 'Algo deu errado');
        } finally {
            setLoading(false);
        }
    };

    const handleReset = async (e) => {
        e.preventDefault();
        if (loading) return;
        setLoading(true);
        try {
            await resetPassword(resetToken, password);
            toast.success('Senha redefinida com sucesso! Faça login com a nova senha.');
            onResetHandled?.();
            setMode('login');
        } catch (err) {
            toast.error(err.message || 'Algo deu errado');
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = mode === 'forgot' ? handleForgot : mode === 'reset' ? handleReset : handleLoginOrRegister;
    const { heading, subtitle } = TITLES[mode];

    return (
        <div style={{
            minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '1.5rem',
        }}>
            <div className="glass-panel" style={{ width: '100%', maxWidth: '380px', padding: '2.5rem' }}>
                <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
                    <div style={{
                        width: '56px', height: '56px', borderRadius: '16px', margin: '0 auto 1rem',
                        background: 'linear-gradient(135deg, var(--accent-indigo), var(--accent-purple))',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                        <Brain size={28} color="#fff" />
                    </div>
                    <h2 style={{ margin: 0, color: 'var(--text-primary)' }}>{heading}</h2>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.4rem' }}>
                        {subtitle}
                    </p>
                </div>

                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    {(mode === 'login' || mode === 'register') && (
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            <span style={labelCaptionStyle}>Usuário</span>
                            <div style={fieldWrapStyle}>
                                <User size={16} color="var(--text-muted)" />
                                <input
                                    type="text" required autoFocus value={username}
                                    onChange={(e) => setUsername(e.target.value)}
                                    placeholder="seu usuário"
                                    style={inputStyle}
                                />
                            </div>
                        </label>
                    )}

                    {(mode === 'register' || mode === 'forgot') && (
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            <span style={labelCaptionStyle}>E-mail</span>
                            <div style={fieldWrapStyle}>
                                <Mail size={16} color="var(--text-muted)" />
                                <input
                                    type="email" required autoFocus={mode === 'forgot'} value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="seu@email.com"
                                    style={inputStyle}
                                />
                            </div>
                        </label>
                    )}

                    {(mode === 'login' || mode === 'register' || mode === 'reset') && (
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            <span style={labelCaptionStyle}>{mode === 'reset' ? 'Nova senha' : 'Senha'}</span>
                            <div style={fieldWrapStyle}>
                                <Lock size={16} color="var(--text-muted)" />
                                <input
                                    type="password" required minLength={mode !== 'login' ? 6 : undefined} value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="••••••••"
                                    style={inputStyle}
                                />
                            </div>
                        </label>
                    )}

                    <button type="submit" className="btn-primary" disabled={loading} style={{ marginTop: '0.5rem' }}>
                        {loading ? 'Aguarde...' :
                            mode === 'login' ? 'Entrar' :
                            mode === 'register' ? 'Criar conta' :
                            mode === 'forgot' ? 'Enviar link' : 'Redefinir senha'}
                    </button>
                </form>

                {mode === 'login' && (
                    <p style={{ textAlign: 'center', marginTop: '1rem', fontSize: '0.85rem' }}>
                        <button
                            type="button"
                            onClick={() => setMode('forgot')}
                            style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: 0, font: 'inherit', textDecoration: 'underline' }}
                        >
                            Esqueci minha senha
                        </button>
                    </p>
                )}

                {(mode === 'login' || mode === 'register') && (
                    <p style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        {mode === 'login' ? 'Ainda não tem conta?' : 'Já tem uma conta?'}{' '}
                        <button
                            type="button"
                            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
                            style={{ background: 'none', border: 'none', color: 'var(--accent-indigo)', cursor: 'pointer', fontWeight: 600, padding: 0, font: 'inherit' }}
                        >
                            {mode === 'login' ? 'Criar conta' : 'Entrar'}
                        </button>
                    </p>
                )}

                {(mode === 'forgot' || mode === 'reset') && (
                    <p style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        <button
                            type="button"
                            onClick={() => setMode('login')}
                            style={{ background: 'none', border: 'none', color: 'var(--accent-indigo)', cursor: 'pointer', fontWeight: 600, padding: 0, font: 'inherit' }}
                        >
                            Voltar para o login
                        </button>
                    </p>
                )}
            </div>
        </div>
    );
}
