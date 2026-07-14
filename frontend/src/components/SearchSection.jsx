import React, { useState } from 'react';
import { Search as SearchIcon, Settings2, FileText, ExternalLink, Zap, Brain, Shield, SearchCode, Network, Database, Hexagon, X } from 'lucide-react';
import { withToken } from '../api';

export default function SearchSection({ query, setQuery, handleSearch, searchResults, searchMode, setSearchMode }) {
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [previewDoc, setPreviewDoc] = useState(null);

    const handleSuperSearch = () => {
        setSearchMode('all');
        setTimeout(() => handleSearch(), 50);
    };

    const searchEngines = [
        { id: 'all', label: 'Tudo (IA)', icon: <Zap size={16} /> },
        { id: 'hybrid', label: 'Híbrida', icon: <SearchIcon size={16} /> },
        { id: 'graph_rag', label: 'Graph RAG', icon: <Network size={16} /> },
        { id: 'crag', label: 'CRAG', icon: <Shield size={16} /> },
        { id: 'elastic', label: 'Elastic', icon: <SearchCode size={16} /> },
        { id: 'neo4j', label: 'Neo4j', icon: <Hexagon size={16} /> },
        { id: 'qdrant', label: 'Qdrant', icon: <Brain size={16} /> },
        { id: 'mongo', label: 'Mongo', icon: <Database size={16} /> }
    ];

    return (
        <div className="tab-content flex-col" id="search-section" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 100px)', padding: 0, background: 'transparent', boxShadow: 'none', border: 'none' }}>
            <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                    <h2 style={{ margin: 0, padding: 0, border: 'none' }}><SearchIcon className="text-accent-blue" /> Inteligência Documental</h2>
                    <button
                        onClick={() => setShowAdvanced(!showAdvanced)}
                        className="btn-secondary"
                        style={{ fontSize: '0.85rem' }}
                    >
                        <Settings2 size={16} /> {showAdvanced ? 'Ocultar Opções' : 'Opções Avançadas'}
                    </button>
                </div>

                <div style={{
                    background: 'rgba(255,255,255,0.02)',
                    padding: '8px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    gap: '10px',
                    alignItems: 'center'
                }}>
                    <input
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder="Faça uma pergunta ou procure por arquivos..."
                        aria-label="Buscar documentos"
                        onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                        style={{
                            flex: 1,
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-primary)',
                            fontSize: '1.1rem',
                            outline: 'none',
                            padding: '10px 15px'
                        }}
                    />
                    <button
                        onClick={handleSuperSearch}
                        className="btn-primary"
                        style={{ padding: '12px 24px' }}
                    >
                        <Zap size={18} fill="currentColor" /> Super Busca
                    </button>
                    <button
                        onClick={handleSearch}
                        className="btn-secondary"
                        style={{ padding: '12px 16px' }}
                        title="Busca Padrão"
                    >
                        <SearchIcon size={18} />
                    </button>
                </div>

                {showAdvanced && (
                    <div style={{
                        marginTop: '1rem',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                        animation: 'fadeSlideUp 0.3s ease'
                    }}>
                        {searchEngines.map(mode => (
                            <button
                                key={mode.id}
                                onClick={() => {
                                    setSearchMode(mode.id);
                                    handleSearch();
                                }}
                                style={{
                                    padding: '0.5rem 1rem',
                                    border: '1px solid',
                                    borderColor: searchMode === mode.id ? 'var(--accent-indigo)' : 'var(--border)',
                                    borderRadius: 'var(--radius-sm)',
                                    background: searchMode === mode.id ? 'rgba(99, 102, 241, 0.1)' : 'transparent',
                                    color: searchMode === mode.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                                    cursor: 'pointer',
                                    fontSize: '0.85rem',
                                    fontWeight: '500',
                                    transition: 'all 0.2s ease',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px'
                                }}
                            >
                                {mode.icon} {mode.label}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            <div style={{ display: 'flex', gap: '1.5rem', flex: 1, minHeight: 0 }}>
                {/* Search Results List */}
                <div style={{ 
                    flex: previewDoc ? '1' : '1', 
                    overflowY: 'auto', 
                    paddingRight: '0.5rem',
                    transition: 'all 0.3s ease'
                }}>
                    {searchResults.length === 0 && (
                        <div className="glass-panel" style={{ 
                            padding: '4rem 2rem', 
                            textAlign: 'center', 
                            color: 'var(--text-muted)',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '1rem'
                        }}>
                            <SearchIcon size={48} opacity={0.5} />
                            <p>Digite algo acima para iniciar a busca documental.</p>
                        </div>
                    )}
                    
                    {searchResults.map((hit, i) => (
                        <div key={i} className="glass-panel" style={{
                            padding: '1.5rem',
                            marginBottom: '1rem',
                            cursor: 'pointer',
                            borderLeft: previewDoc === hit ? '3px solid var(--accent-indigo)' : '1px solid var(--border)'
                        }} onClick={() => setPreviewDoc(hit)}>
                            <div style={{ display: 'flex', gap: '1.5rem' }}>
                                {hit.metadata.cover_id ? (
                                    <img
                                        src={withToken(`/api/images/${hit.metadata.cover_id}`)}
                                        alt="Capa"
                                        style={{
                                            width: '80px', height: '110px', objectFit: 'cover',
                                            borderRadius: '6px', boxShadow: 'var(--shadow-sm)'
                                        }}
                                    />
                                ) : (
                                    <div style={{
                                        width: '80px', height: '110px',
                                        background: 'rgba(255,255,255,0.05)',
                                        borderRadius: '6px',
                                        display: 'flex', justifyContent: 'center', alignItems: 'center'
                                    }}>
                                        <FileText size={32} color="var(--text-muted)" />
                                    </div>
                                )}
                                <div style={{ flex: 1 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                        <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.1rem', color: 'var(--text-primary)' }}>{hit.filename}</h3>
                                        <span style={{
                                            fontSize: '0.75rem',
                                            background: 'rgba(255,255,255,0.05)',
                                            padding: '4px 8px',
                                            borderRadius: '4px',
                                            color: 'var(--text-secondary)'
                                        }}>
                                            Score: {hit.score.toFixed(3)}
                                        </span>
                                    </div>
                                    <div style={{ marginBottom: '0.75rem', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                        {hit.metadata.graph_rag_status && (
                                            <span style={{
                                                fontSize: '0.7rem',
                                                background: 'rgba(139, 92, 246, 0.15)',
                                                color: '#a78bfa',
                                                padding: '2px 8px',
                                                borderRadius: '4px',
                                                border: '1px solid rgba(139, 92, 246, 0.3)',
                                                fontWeight: 'bold',
                                                display: 'flex', alignItems: 'center', gap: '4px'
                                            }}>
                                                <Network size={10} /> Graph Verified
                                            </span>
                                        )}
                                        {hit.metadata.engines?.map(engine => (
                                            <span key={engine} style={{
                                                fontSize: '0.7rem',
                                                background: 'rgba(255,255,255,0.05)',
                                                color: 'var(--text-secondary)',
                                                padding: '2px 8px',
                                                borderRadius: '4px',
                                                border: '1px solid var(--border)'
                                            }}>
                                                {engine}
                                            </span>
                                        ))}
                                    </div>
                                    <div style={{
                                        fontSize: '0.9rem',
                                        color: 'var(--text-secondary)',
                                        lineHeight: '1.5',
                                        display: '-webkit-box',
                                        WebkitLineClamp: 3,
                                        WebkitBoxOrient: 'vertical',
                                        overflow: 'hidden'
                                    }}>
                                        {hit.metadata.description || hit.content || "Nenhuma descrição disponível para este documento."}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                {/* PDF Preview Pane */}
                {previewDoc && (
                    <div className="glass-panel" style={{
                        flex: '1',
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden',
                        animation: 'fadeSlideUp 0.3s ease'
                    }}>
                        <div style={{ 
                            padding: '1rem 1.5rem', 
                            borderBottom: '1px solid var(--border)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            background: 'rgba(0,0,0,0.2)'
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <FileText size={18} className="text-accent-blue" />
                                <h3 style={{ margin: 0, fontSize: '1rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '300px' }}>
                                    {previewDoc.filename}
                                </h3>
                            </div>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button className="btn-secondary" style={{ padding: '0.4rem', borderRadius: '4px' }} title="Abrir arquivo original" onClick={() => window.open(`/api/download/${previewDoc.filename}`, '_blank')}>
                                    <ExternalLink size={16} />
                                </button>
                                <button className="btn-secondary" style={{ padding: '0.4rem', borderRadius: '4px' }} onClick={() => setPreviewDoc(null)}>
                                    <X size={16} />
                                </button>
                            </div>
                        </div>
                        <div style={{ flex: 1, padding: '1.5rem', overflowY: 'auto' }}>
                            <h4 style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '1rem' }}>Conteúdo Extraído</h4>
                            <div style={{ 
                                background: 'rgba(255,255,255,0.02)',
                                padding: '1.5rem',
                                borderRadius: 'var(--radius-sm)',
                                fontSize: '0.95rem',
                                lineHeight: '1.7',
                                color: 'var(--text-primary)',
                                whiteSpace: 'pre-wrap',
                                fontFamily: 'var(--font-mono)'
                            }}>
                                {previewDoc.content || previewDoc.metadata.description || "Sem conteúdo indexado visível."}
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
