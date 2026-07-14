import React, { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';

/**
 * Themed replacement for window.confirm(), consistent with the glassmorphism UI.
 * Controlled: parent owns `open` state and passes onConfirm/onCancel.
 */
export default function ConfirmDialog({
    open,
    title = 'Confirmar ação',
    message,
    confirmLabel = 'Confirmar',
    cancelLabel = 'Cancelar',
    danger = false,
    onConfirm,
    onCancel,
}) {
    useEffect(() => {
        if (!open) return;
        const onKeyDown = (e) => { if (e.key === 'Escape') onCancel(); };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [open, onCancel]);

    if (!open) return null;

    return (
        <div
            role="presentation"
            onClick={onCancel}
            style={{
                position: 'fixed', inset: 0, zIndex: 1000,
                background: 'rgba(0,0,0,0.5)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                padding: '1.5rem',
            }}
        >
            <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="confirm-dialog-title"
                onClick={(e) => e.stopPropagation()}
                className="glass-panel"
                style={{ width: '100%', maxWidth: '420px', padding: '1.75rem' }}
            >
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                    {danger && <AlertTriangle size={20} color="var(--error)" style={{ flexShrink: 0, marginTop: 2 }} />}
                    <h3 id="confirm-dialog-title" style={{ margin: 0, fontSize: '1.05rem', color: 'var(--text-primary)' }}>
                        {title}
                    </h3>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5, margin: '0 0 1.5rem' }}>
                    {message}
                </p>
                <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
                    <button className="btn-secondary" onClick={onCancel}>{cancelLabel}</button>
                    <button
                        className="btn-primary"
                        onClick={onConfirm}
                        style={danger ? { background: 'var(--error)', boxShadow: '0 4px 15px rgba(239,68,68,0.4)' } : undefined}
                        autoFocus
                    >
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}
