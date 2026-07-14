import React, { useState, useEffect, useRef } from 'react';
import { FileText, RefreshCcw, CheckCircle2, Loader2, AlertTriangle, Database } from 'lucide-react';
import { apiFetch, withToken } from '../api';

const TranslatorSection = () => {
    const [documents, setDocuments] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);
    const [targetLang, setTargetLang] = useState('en');
    const [activeTasks, setActiveTasks] = useState({}); // { file_id: { progress, status, status_msg } }

    const languages = [
        { code: 'en', name: 'Inglês' },
        { code: 'es', name: 'Espanhol' },
        { code: 'fr', name: 'Francês' },
        { code: 'de', name: 'Alemão' },
        { code: 'it', name: 'Italiano' },
        { code: 'pt', name: 'Português' }
    ];

    const pollingIntervals = useRef({});

    const fetchDocuments = async () => {
        try {
            const response = await apiFetch('/api/translate/available');

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.detail || `Erro do servidor: ${response.status}`);
            }

            const data = await response.json();

            if (Array.isArray(data)) {
                setDocuments(data);
                // Resume polling for processing documents
                data.forEach(doc => {
                    if (doc.status === 'processing' && doc.task_id && !pollingIntervals.current[doc.file_id]) {
                        startPolling(doc.file_id, doc.task_id);
                    }
                });
            } else {
                console.error("Data is not an array:", data);
                setDocuments([]);
            }
        } catch (err) {
            console.error("Fetch error:", err);
            setError(err.message);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchDocuments();
        return () => {
            // Cleanup all intervals on unmount
            Object.values(pollingIntervals.current).forEach(clearInterval);
        };
    }, []);

    const startPolling = (fileId, taskId) => {
        if (pollingIntervals.current[fileId]) clearInterval(pollingIntervals.current[fileId]);

        pollingIntervals.current[fileId] = setInterval(async () => {
            try {
                const response = await apiFetch(`/api/translate/status/${taskId}`);
                if (!response.ok) throw new Error("Erro ao buscar status");

                const data = await response.json();

                // Update specific document status in the list
                setDocuments(prev => prev.map(doc =>
                    doc.file_id === fileId
                        ? { ...doc, status: data.status, progress: data.progress, status_msg: data.status_msg, task_id: data.task_id }
                        : doc
                ));

                if (data.status === "completed" || data.status === "error") {
                    clearInterval(pollingIntervals.current[fileId]);
                    delete pollingIntervals.current[fileId];
                }
            } catch (err) {
                console.error("Polling error:", err);
            }
        }, 2000);
    };

    const handleTranslate = async (fileId) => {
        try {
            // Optimistic update
            setDocuments(prev => prev.map(doc =>
                doc.file_id === fileId ? { ...doc, status: 'processing', progress: 0, status_msg: 'Iniciando...' } : doc
            ));

            const response = await apiFetch(`/api/translate/${fileId}?target_lang=${targetLang}`, { method: 'POST' });
            if (!response.ok) throw new Error("Erro ao iniciar tradução");

            const data = await response.json();
            if (data.task_id) {
                setDocuments(prev => prev.map(doc =>
                    doc.file_id === fileId ? { ...doc, task_id: data.task_id } : doc
                ));
                startPolling(fileId, data.task_id);
            }
        } catch (err) {
            setError(`Falha ao iniciar tradução: ${err.message}`);
            fetchDocuments(); // Refresh to get correct state
        }
    };

    const badgeStyle = { display: 'inline-flex', alignItems: 'center', gap: '4px' };

    const getStatusBadge = (doc) => {
        switch (doc.status) {
            case 'completed':
                return <span style={{ ...badgeStyle, color: '#10b981', fontWeight: 'bold' }}><CheckCircle2 size={12} /> Traduzido</span>;
            case 'processing':
                return <span style={{ ...badgeStyle, color: 'var(--accent-indigo)', fontStyle: 'italic' }}><Loader2 size={12} className="spinner" /> {doc.progress}%</span>;
            case 'error':
                return <span style={{ ...badgeStyle, color: '#ef4444' }}><AlertTriangle size={12} /> Erro</span>;
            default:
                return <span style={{ color: '#64748b' }}>Pendente</span>;
        }
    };

    return (
        <div className="tab-content" id="translator-section">
            <div className="section-header" style={{ marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                    <h2>Tradutor de Documentos</h2>
                    <p style={{ color: 'var(--text-secondary)' }}>Traduza seus arquivos PDF/DOCX preservando o layout original.</p>
                </div>
                <button
                    onClick={() => { setIsLoading(true); fetchDocuments(); }}
                    className="refresh-btn"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex', padding: '0.4rem' }}
                    title="Atualizar lista"
                    aria-label="Atualizar lista de documentos"
                >
                    <RefreshCcw size={18} />
                </button>
            </div>

            {error && (
                <div className="error-message" style={{
                    padding: '1rem',
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.2)',
                    borderRadius: '8px',
                    color: '#ef4444',
                    marginBottom: '1.5rem'
                }}>
                    <strong>Erro:</strong> {error}
                </div>
            )}

            <div className="documents-container" style={{ display: 'grid', gap: '1rem' }}>
                {isLoading ? (
                    <div style={{ textAlign: 'center', padding: '3rem' }}>Carregando documentos...</div>
                ) : documents.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)', background: 'rgba(255,255,255,0.03)', borderRadius: '15px' }}>
                        Nenhum documento encontrado no sistema. Vá para "Dados" e faça o upload de alguns PDFs primeiro.
                    </div>
                ) : (
                    documents.map(doc => (
                        <div key={doc.file_id} className="document-card" style={{
                            background: 'rgba(255, 255, 255, 0.05)',
                            padding: '1.2rem',
                            borderRadius: '15px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            border: '1px solid rgba(255,255,255,0.1)',
                            transition: 'all 0.3s ease'
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flex: 1 }}>
                                <div style={{
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    width: '2.25rem', height: '2.25rem', borderRadius: '10px',
                                    background: 'rgba(99,102,241,0.15)', color: 'var(--accent-indigo)', flexShrink: 0,
                                }}>
                                    <FileText size={17} />
                                </div>
                                <div style={{ overflow: 'hidden' }}>
                                    <h4 style={{ margin: 0, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{doc.filename}</h4>
                                    <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                        <span>{new Date(doc.upload_date).toLocaleDateString()} • {getStatusBadge(doc)}</span>
                                        {doc.status === 'completed' && (
                                            <span title={doc.indexed ? 'A tradução está indexada e o chat pode responder sobre ela' : 'A tradução ainda não foi indexada para busca/chat'}
                                                style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: '3px',
                                                    fontSize: '0.7rem', padding: '1px 7px', borderRadius: '10px',
                                                    background: doc.indexed ? 'rgba(16,185,129,0.12)' : 'rgba(148,163,184,0.12)',
                                                    color: doc.indexed ? '#34d399' : 'var(--text-muted)',
                                                }}>
                                                <Database size={10} /> {doc.indexed ? 'Indexado' : 'Não indexado'}
                                            </span>
                                        )}
                                    </p>
                                </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                <select
                                    value={targetLang}
                                    onChange={(e) => setTargetLang(e.target.value)}
                                    className="lang-select"
                                    style={{
                                        background: 'var(--bg-card-hover)',
                                        color: 'var(--text-primary)',
                                        border: '1px solid var(--border)',
                                        padding: '5px 10px',
                                        borderRadius: '6px',
                                        fontSize: '0.8rem',
                                        outline: 'none',
                                        cursor: doc.status === 'processing' ? 'not-allowed' : 'pointer',
                                        fontFamily: 'inherit',
                                    }}
                                    disabled={doc.status === 'processing'}
                                >
                                    {languages.map(lang => (
                                        <option key={lang.code} value={lang.code}>{lang.name}</option>
                                    ))}
                                </select>
                                {doc.status === 'processing' && (
                                    <div style={{ width: '100px', textAlign: 'right' }}>
                                        <div style={{ fontSize: '0.75rem', marginBottom: '4px' }}>{doc.status_msg}</div>
                                        <div style={{ height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', overflow: 'hidden' }}>
                                            <div style={{ width: `${doc.progress}%`, height: '100%', background: 'var(--accent-indigo)', transition: 'width 0.3s' }}></div>
                                        </div>
                                    </div>
                                )}

                                {doc.status === 'completed' ? (
                                    <a
                                        href={withToken(`/api/translate/download/${doc.task_id}`)}
                                        className="btn-download"
                                        style={{
                                            background: 'var(--accent-indigo)',
                                            color: 'white',
                                            padding: '8px 16px',
                                            borderRadius: '8px',
                                            textDecoration: 'none',
                                            fontSize: '0.9rem',
                                            fontWeight: 'bold'
                                        }}
                                    >
                                        Baixar DOCX
                                    </a>
                                ) : (
                                    <button
                                        onClick={() => handleTranslate(doc.file_id)}
                                        disabled={doc.status === 'processing'}
                                        style={{
                                            background: 'rgba(255,255,255,0.1)',
                                            color: 'white',
                                            padding: '8px 16px',
                                            borderRadius: '8px',
                                            border: 'none',
                                            cursor: doc.status === 'processing' ? 'not-allowed' : 'pointer',
                                            fontSize: '0.9rem'
                                        }}
                                    >
                                        {doc.status === 'processing' ? 'Traduzindo...' : 'Traduzir'}
                                    </button>
                                )}
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};

export default TranslatorSection;
