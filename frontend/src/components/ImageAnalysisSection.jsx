import React, { useState, useRef } from 'react';
import { ImageIcon, UploadCloud, CheckCircle, XCircle, Loader2, FileSpreadsheet, FileBox } from 'lucide-react';
import { apiFetch } from '../api';

export default function ImageAnalysisSection() {
    const [file, setFile] = useState(null);
    const [format, setFormat] = useState('xlsx');
    const [isExtracting, setIsExtracting] = useState(false);
    const [status, setStatus] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const fileInputRef = useRef(null);

    const handleDragOver = (e) => {
        e.preventDefault();
        setIsDragging(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        setIsDragging(false);
    };

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            setFile(e.dataTransfer.files[0]);
            setStatus(null);
        }
    };

    const handleFileChange = (e) => {
        if (e.target.files && e.target.files[0]) {
            setFile(e.target.files[0]);
            setStatus(null);
        }
    };

    const handleExtract = async () => {
        if (!file) return;
        setIsExtracting(true);
        setStatus({ type: 'info', msg: 'Iniciando extração inteligente via IA...' });

        try {
            const formData = new FormData();
            formData.append('file', file);
            formData.append('output_format', format);

            const response = await apiFetch('/api/extraction/extract-to-file', {
                method: 'POST',
                body: formData,
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.detail || "Erro na extração");
            }

            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `extracao_${file.name.split('.')[0]}.${format}`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);

            setStatus({ type: 'success', msg: 'Documento processado com sucesso! O download iniciará em breve.' });
        } catch (err) {
            setStatus({ type: 'error', msg: `Falha: ${err.message}` });
        } finally {
            setIsExtracting(false);
        }
    };

    return (
        <div className="tab-content">
            <h2><ImageIcon className="text-accent-blue" /> Extração Estruturada (Imagens/PDFs)</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
                Converta fotos de documentos ou PDFs não estruturados em arquivos Excel ou Word prontos para uso através de inteligência artificial.
            </p>

            <div 
                className={`upload-zone ${isDragging ? 'dragging' : ''}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                style={{
                    border: `2px dashed ${isDragging ? 'var(--accent-blue)' : 'var(--border)'}`,
                    borderRadius: 'var(--radius-md)',
                    padding: '4rem 2rem',
                    textAlign: 'center',
                    background: isDragging ? 'rgba(59, 130, 246, 0.05)' : 'rgba(0,0,0,0.1)',
                    cursor: 'pointer',
                    transition: 'all 0.3s ease',
                    marginBottom: '2rem',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '1rem'
                }}
            >
                <div style={{
                    width: '70px', height: '70px', borderRadius: '50%',
                    background: 'rgba(59, 130, 246, 0.1)',
                    display: 'flex', justifyContent: 'center', alignItems: 'center',
                    color: 'var(--accent-blue)',
                    marginBottom: '0.5rem'
                }}>
                    <UploadCloud size={32} />
                </div>
                <div>
                    <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.1rem' }}>
                        {file ? 'Arquivo selecionado!' : 'Clique ou arraste imagens/PDFs aqui'}
                    </h3>
                    <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>
                        {file ? file.name : 'Formatos aceitos: JPG, PNG, PDF'}
                    </p>
                </div>
                <input 
                    type="file" 
                    accept="image/*,.pdf" 
                    onChange={handleFileChange} 
                    ref={fileInputRef}
                    style={{ display: 'none' }} 
                />
            </div>

            {file && (
                <div className="glass-card" style={{ padding: '2rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2rem', animate: 'fadeIn 0.3s' }}>
                    <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'center' }}>
                        <span style={{ color: 'var(--text-primary)', fontWeight: '500' }}>Formato de Saída:</span>
                        <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', borderRadius: '12px', padding: '6px' }}>
                            <button
                                onClick={() => setFormat('xlsx')}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: '8px',
                                    padding: '10px 20px',
                                    borderRadius: '8px',
                                    border: 'none',
                                    background: format === 'xlsx' ? 'var(--accent-blue)' : 'transparent',
                                    color: 'white',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s',
                                    fontWeight: '500'
                                }}
                            >
                                <FileSpreadsheet size={18} /> Excel (.xlsx)
                            </button>
                            <button
                                onClick={() => setFormat('docx')}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: '8px',
                                    padding: '10px 20px',
                                    borderRadius: '8px',
                                    border: 'none',
                                    background: format === 'docx' ? 'var(--accent-blue)' : 'transparent',
                                    color: 'white',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s',
                                    fontWeight: '500'
                                }}
                            >
                                <FileBox size={18} /> Word (.docx)
                            </button>
                        </div>
                    </div>

                    <button
                        className="btn-primary"
                        onClick={handleExtract}
                        disabled={isExtracting}
                        style={{ width: '100%', maxWidth: '400px', height: '50px', fontSize: '1.05rem' }}
                    >
                        {isExtracting ? (
                            <><Loader2 className="spinner" size={18} /> Processando com IA...</>
                        ) : (
                            <><ImageIcon size={18} /> Iniciar Extração Inteligente</>
                        )}
                    </button>
                </div>
            )}

            {status && (
                <div style={{
                    marginTop: '2rem',
                    padding: '1.2rem',
                    borderRadius: '12px',
                    textAlign: 'center',
                    background: status.type === 'error' ? 'rgba(239, 68, 68, 0.08)' : status.type === 'success' ? 'rgba(16, 185, 129, 0.08)' : 'rgba(59, 130, 246, 0.08)',
                    color: status.type === 'error' ? '#f87171' : status.type === 'success' ? '#34d399' : '#60a5fa',
                    border: `1px solid ${status.type === 'error' ? 'rgba(239, 68, 68, 0.2)' : status.type === 'success' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(59, 130, 246, 0.2)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '12px',
                    fontWeight: '500'
                }}>
                    {status.type === 'success' ? <CheckCircle size={18} />
                        : status.type === 'error' ? <XCircle size={18} />
                        : <Loader2 size={18} className="spinner" />}
                    {status.msg}
                </div>
            )}

            <style>{`
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(10px); }
                    to { opacity: 1; transform: translateY(0); }
                }
            `}</style>
        </div>
    );
}
