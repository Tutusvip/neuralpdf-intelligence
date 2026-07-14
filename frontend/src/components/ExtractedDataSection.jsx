import React, { useEffect, useState } from 'react';
import { Database, Trash2, RefreshCw, AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { apiFetch } from '../api';
import ConfirmDialog from './ConfirmDialog';

const SOURCE_LABELS = { upload: 'Upload de PDF', note: 'Nota', translation: 'Tradução' };

export default function ExtractedDataSection({ extractedData, loadExtracted, dataError, dataLoading }) {
    useEffect(() => {
        loadExtracted();
    }, [loadExtracted]);

    const [pendingAction, setPendingAction] = useState(null); // { message, run }

    const formatDate = (val) => {
        const date = new Date(val);
        return !isNaN(date) ? date.toLocaleString() : val;
    };

    const runDelete = async (file_id) => {
        try {
            const response = await apiFetch(`/api/documents/${file_id}`, {
                method: 'DELETE',
            });
            if (response.ok) {
                toast.success('Arquivo excluído com sucesso!');
                loadExtracted();
            } else {
                const data = await response.json();
                toast.error(`Erro ao excluir arquivo: ${data.detail || 'Erro desconhecido'}`);
            }
        } catch (error) {
            console.error('Erro ao excluir:', error);
            toast.error('Erro de conexão ao excluir arquivo.');
        }
    };

    const runReset = async () => {
        try {
            const response = await apiFetch('/api/database/reset', {
                method: 'DELETE',
            });
            if (response.ok) {
                toast.success('Seus documentos foram removidos com sucesso!');
                loadExtracted();
            } else {
                const data = await response.json();
                toast.error(`Erro ao limpar banco: ${data.detail || 'Erro desconhecido'}`);
            }
        } catch (error) {
            console.error('Erro ao limpar banco:', error);
            toast.error('Erro de conexão ao limpar banco.');
        }
    };

    const handleDelete = (file_id) => {
        setPendingAction({
            message: 'Tem certeza que deseja excluir este arquivo? Isso irá removê-lo de todas as bases de dados.',
            danger: true,
            run: () => runDelete(file_id),
        });
    };

    const handleReset = () => {
        setPendingAction({
            message: 'Tem certeza que deseja apagar todos os SEUS documentos? Essa ação não pode ser desfeita.',
            danger: true,
            run: runReset,
        });
    };

    const confirmPending = async () => {
        const action = pendingAction;
        setPendingAction(null);
        if (action) await action.run();
    };

    return (
        <div className="tab-content flex-col" id="data-section" style={{ padding: 0, background: 'transparent', boxShadow: 'none', border: 'none' }}>
            <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ margin: 0, padding: 0, border: 'none' }}>
                        <Database className="text-accent-blue" /> Dados Estruturados ({extractedData ? extractedData.length : 0})
                    </h2>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button onClick={handleReset} className="btn-secondary" style={{ color: 'var(--error)', borderColor: 'var(--error)' }}>
                            <AlertTriangle size={16} /> Limpar Banco
                        </button>
                        <button onClick={loadExtracted} className="btn-primary">
                            <RefreshCw size={16} /> Atualizar Tabela
                        </button>
                    </div>
                </div>
            </div>

            <div className="glass-panel" style={{ overflowX: 'auto', flex: 1 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                        <tr style={{ borderBottom: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)' }}>
                            <th style={{ padding: '15px 20px', color: 'var(--text-secondary)', fontWeight: '600' }}>Arquivo</th>
                            <th style={{ padding: '15px 20px', color: 'var(--text-secondary)', fontWeight: '600' }}>Origem</th>
                            <th style={{ padding: '15px 20px', color: 'var(--text-secondary)', fontWeight: '600' }}>Data Upload</th>
                            <th style={{ padding: '15px 20px', color: 'var(--text-secondary)', fontWeight: '600' }}>Dados Extraídos</th>
                            <th style={{ padding: '15px 20px', color: 'var(--text-secondary)', fontWeight: '600', textAlign: 'center' }}>Ações</th>
                        </tr>
                    </thead>
                    <tbody>
                        {extractedData.map((row, i) => (
                            <tr key={i} style={{ borderBottom: '1px solid var(--border)', transition: 'background 0.2s' }}
                                onMouseOver={e => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
                                onMouseOut={e => e.currentTarget.style.background = 'transparent'}>
                                <td style={{ padding: '15px 20px', color: 'var(--text-primary)', fontWeight: '500' }}>{row.filename}</td>
                                <td style={{ padding: '15px 20px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                                    {SOURCE_LABELS[row.source_type] || SOURCE_LABELS.upload}
                                </td>
                                <td style={{ padding: '15px 20px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{formatDate(row.upload_date)}</td>
                                <td style={{ padding: '15px 20px' }}>
                                    <div style={{
                                        maxHeight: '120px',
                                        overflowY: 'auto',
                                        background: 'rgba(0,0,0,0.2)',
                                        border: '1px solid var(--border)',
                                        padding: '10px',
                                        borderRadius: 'var(--radius-sm)',
                                        fontSize: '0.85em',
                                        whiteSpace: 'pre-wrap',
                                        maxWidth: '500px',
                                        color: 'var(--text-muted)',
                                        fontFamily: 'var(--font-mono)'
                                    }}>
                                        {row.source_type && row.source_type !== 'upload' && row.data?.preview
                                            ? row.data.preview
                                            : (typeof row.data === 'object' ? JSON.stringify(row.data, null, 2) : row.data)}
                                    </div>
                                </td>
                                <td style={{ padding: '15px 20px', textAlign: 'center' }}>
                                    <button
                                        onClick={() => handleDelete(row.file_id || row.gridfs_id || row._id)}
                                        className="btn-secondary"
                                        style={{ padding: '0.5rem', color: 'var(--error)', borderColor: 'transparent' }}
                                        title="Excluir Arquivo"
                                        aria-label={`Excluir arquivo ${row.filename}`}
                                    >
                                        <Trash2 size={18} />
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {dataLoading && (
                    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '4rem', color: 'var(--text-muted)', gap: '1rem' }}>
                        <Loader2 className="spinner" size={24} /> Carregando dados...
                    </div>
                )}
                {dataError && (
                    <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--error)', fontWeight: '500' }}>
                        {dataError}
                    </div>
                )}
                {!dataLoading && !dataError && extractedData.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-muted)' }}>
                        <Database size={48} opacity={0.5} style={{ display: 'block', margin: '0 auto 1rem' }} />
                        Nenhum dado estruturado encontrado no banco de dados.
                    </div>
                )}
            </div>

            <ConfirmDialog
                open={!!pendingAction}
                title="Confirmar exclusão"
                message={pendingAction?.message}
                danger={pendingAction?.danger}
                confirmLabel="Excluir"
                onConfirm={confirmPending}
                onCancel={() => setPendingAction(null)}
            />
        </div>
    );
}
