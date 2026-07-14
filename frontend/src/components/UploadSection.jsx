import React, { useState, useRef } from 'react';
import { UploadCloud, FileText, CheckCircle, XCircle, Loader2 } from 'lucide-react';

export default function UploadSection({ files, setFiles, uploadStatus, handleUpload, fileStatuses }) {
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
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            // Only accept PDFs
            const pdfFiles = Array.from(e.dataTransfer.files).filter(f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
            if (pdfFiles.length > 0) {
                setFiles(prev => [...prev, ...pdfFiles]);
            }
        }
    };

    const handleFileChange = (e) => {
        if (e.target.files && e.target.files.length > 0) {
            setFiles(prev => [...prev, ...Array.from(e.target.files)]);
        }
    };

    const removeFile = (indexToRemove) => {
        setFiles(files.filter((_, index) => index !== indexToRemove));
    };

    const isProcessing = uploadStatus === 'Processando arquivos...';

    return (
        <div className="tab-content" id="upload-section">
            <h2><UploadCloud className="text-accent-indigo" /> Processar Novos Documentos</h2>
            
            <div 
                className={`upload-zone ${isDragging ? 'dragging' : ''}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                style={{
                    border: `2px dashed ${isDragging ? 'var(--accent-indigo)' : 'var(--border)'}`,
                    borderRadius: 'var(--radius-md)',
                    padding: '4rem 2rem',
                    textAlign: 'center',
                    background: isDragging ? 'rgba(99, 102, 241, 0.05)' : 'rgba(0,0,0,0.1)',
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
                    width: '80px', height: '80px', borderRadius: '50%',
                    background: 'rgba(99, 102, 241, 0.1)',
                    display: 'flex', justifyContent: 'center', alignItems: 'center',
                    color: 'var(--accent-indigo)',
                    marginBottom: '1rem'
                }}>
                    <UploadCloud size={40} />
                </div>
                <div>
                    <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.2rem' }}>Clique ou arraste seus PDFs aqui</h3>
                    <p style={{ color: 'var(--text-secondary)', margin: 0 }}>Tamanho máximo de 50MB por arquivo</p>
                </div>
                <input 
                    type="file" 
                    accept=".pdf" 
                    multiple 
                    onChange={handleFileChange} 
                    ref={fileInputRef}
                    style={{ display: 'none' }} 
                />
            </div>

            {files.length > 0 && (
                <div className="file-list" style={{ marginBottom: '2rem' }}>
                    <h3 style={{ fontSize: '1rem', marginBottom: '1rem', color: 'var(--text-secondary)' }}>
                        Arquivos Selecionados ({files.length})
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                        {files.map((f, index) => {
                            const status = fileStatuses[f.name];
                            let statusIcon = null;
                            let statusColor = 'var(--text-secondary)';
                            
                            if (status) {
                                if (status.state === 'success') {
                                    statusIcon = <CheckCircle size={16} color="var(--success)" />;
                                    statusColor = 'var(--success)';
                                } else if (status.state === 'error') {
                                    statusIcon = <XCircle size={16} color="var(--error)" />;
                                    statusColor = 'var(--error)';
                                } else if (status.state === 'uploading') {
                                    statusIcon = <Loader2 size={16} className="spinner" color="var(--accent-blue)" />;
                                    statusColor = 'var(--accent-blue)';
                                }
                            }

                            return (
                                <div key={`${f.name}-${index}`} style={{
                                    background: 'rgba(0,0,0,0.2)',
                                    border: '1px solid var(--border)',
                                    borderRadius: 'var(--radius-sm)',
                                    padding: '1rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '1rem',
                                    position: 'relative'
                                }}>
                                    <div style={{ background: 'rgba(255,255,255,0.05)', padding: '0.5rem', borderRadius: '8px' }}>
                                        <FileText size={24} color="var(--text-secondary)" />
                                    </div>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ 
                                            fontWeight: '500', 
                                            whiteSpace: 'nowrap', 
                                            overflow: 'hidden', 
                                            textOverflow: 'ellipsis',
                                            fontSize: '0.95rem'
                                        }}>
                                            {f.name}
                                        </div>
                                        <div style={{ 
                                            fontSize: '0.8rem', 
                                            color: statusColor,
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '4px',
                                            marginTop: '4px'
                                        }}>
                                            {statusIcon}
                                            {status ? status.message : `${(f.size / 1024 / 1024).toFixed(2)} MB`}
                                        </div>
                                    </div>
                                    {!isProcessing && !status && (
                                        <button 
                                            onClick={(e) => { e.stopPropagation(); removeFile(index); }}
                                            style={{
                                                background: 'transparent',
                                                border: 'none',
                                                color: 'var(--text-muted)',
                                                cursor: 'pointer',
                                                padding: '4px'
                                            }}
                                            title="Remover"
                                        >
                                            <XCircle size={18} />
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {files.length > 0 && (
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button 
                        className="btn-primary" 
                        onClick={handleUpload} 
                        disabled={isProcessing}
                        style={{ padding: '0.8rem 2rem', fontSize: '1rem' }}
                    >
                        {isProcessing ? (
                            <><Loader2 className="spinner" size={18} /> Processando...</>
                        ) : (
                            <><UploadCloud size={18} /> Processar Documentos</>
                        )}
                    </button>
                </div>
            )}
        </div>
    );
}
