import React from 'react';

const DESCRIPTIONS = {
    search: 'Pesquise em todos os seus documentos com busca híbrida, semântica e por grafo.',
    chat: 'Converse com um assistente que conhece seus documentos e o estado do sistema.',
    upload: 'Envie PDFs e Markdown para processamento, extração e indexação automática.',
    image_analysis: 'Extraia dados estruturados de imagens e PDFs direto para Excel ou Word.',
    translator: 'Traduza seus documentos PDF/DOCX preservando o layout original.',
    documents: 'Crie e organize suas próprias anotações em Markdown.',
    monitoring: 'Acompanhe a saúde do sistema e as métricas de uso em tempo real.',
    data: 'Veja os dados estruturados que a IA extraiu de cada documento.',
};

export default function HomeSection({ username, navItems, onNavigate }) {
    return (
        <div className="tab-content">
            <h2 style={{ margin: '0 0 0.4rem' }}>Bem-vindo, {username}!</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
                Escolha uma funcionalidade para começar.
            </p>

            <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                gap: '1.25rem',
            }}>
                {navItems.map(item => {
                    const Icon = item.icon;
                    return (
                        <button
                            key={item.id}
                            className="glass-panel"
                            onClick={() => onNavigate(item.id)}
                            style={{
                                display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
                                gap: '0.75rem', padding: '1.5rem', textAlign: 'left',
                                cursor: 'pointer', border: '1px solid var(--border)',
                                background: 'var(--bg-card)', color: 'inherit', font: 'inherit',
                            }}
                        >
                            <div style={{
                                width: 44, height: 44, borderRadius: 'var(--radius-sm)',
                                background: 'linear-gradient(135deg, var(--accent-indigo), var(--accent-purple))',
                                display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff',
                            }}>
                                <Icon size={22} />
                            </div>
                            <div style={{ fontWeight: 700, fontSize: '1rem' }}>{item.label}</div>
                            <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: 1.5 }}>
                                {DESCRIPTIONS[item.id] || ''}
                            </div>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
