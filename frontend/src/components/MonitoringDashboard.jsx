import React, { useState, useEffect, useCallback } from 'react';
import {
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
    PieChart, Pie, Cell, Legend, LineChart, Line
} from 'recharts';
import {
    Activity, Shield, Globe, Image as ImageIcon, AlertTriangle,
    RefreshCcw, Clock, BrainCog, Server, BarChart3, ScrollText
} from 'lucide-react';
import { apiFetch } from '../api';

const COLORS = ['#6366f1', '#10d3ee', '#f59e0b', '#ef4444', '#10b981', '#8b5cf6'];

const glassStyle = {
    background: 'rgba(255, 255, 255, 0.045)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    borderRadius: 'var(--radius-lg)',
    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.3)',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
};

const cardStyle = {
    ...glassStyle,
    padding: '1.75rem',
};

const kpiCardStyle = (gradient) => ({
    ...glassStyle,
    background: gradient,
    padding: '1.5rem',
    display: 'flex',
    flexDirection: 'column',
    position: 'relative',
    overflow: 'hidden',
    height: '100%',
});

const labelStyle = {
    fontSize: '0.75rem',
    color: 'rgba(255, 255, 255, 0.6)',
    textTransform: 'uppercase',
    letterSpacing: '0.1em',
    fontWeight: '600',
    marginBottom: '0.35rem',
};

const valueStyle = {
    fontSize: '2.5rem',
    fontWeight: '800',
    color: '#fff',
    fontFamily: "'Space Grotesk', sans-serif",
    lineHeight: 1.1,
};

const EXPECTED_SERVICES = [
    { key: 'mongodb', label: 'MongoDB' },
    { key: 'elasticsearch', label: 'Elasticsearch' },
    { key: 'qdrant', label: 'Qdrant' },
    { key: 'neo4j', label: 'Neo4j' },
    { key: 'redis', label: 'Redis' },
];

const statusColor = (status) => status === 'ok' ? '#10b981' : status === 'unknown' ? '#94a3b8' : '#ef4444';

const statusDot = (status) => ({
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    backgroundColor: statusColor(status),
    display: 'inline-block',
    marginRight: '12px',
    boxShadow: `0 0 12px ${statusColor(status)}`,
});

export default function MonitoringDashboard() {
    const [metrics, setMetrics] = useState(null);
    const [health, setHealth] = useState(null);
    const [logs, setLogs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [autoRefresh, setAutoRefresh] = useState(true);
    const [lastUpdated, setLastUpdated] = useState(null);
    const [connectionLost, setConnectionLost] = useState(false);

    const fetchData = useCallback(async () => {
        try {
            const [metricsRes, healthRes, logsRes] = await Promise.all([
                apiFetch('/api/monitoring/metrics'),
                apiFetch('/api/monitoring/health'),
                apiFetch('/api/monitoring/logs?limit=20'),
            ]);

            if (!metricsRes.ok || !healthRes.ok || !logsRes.ok) {
                throw new Error('Resposta não-OK do backend de monitoramento');
            }

            setMetrics(await metricsRes.json());
            setHealth(await healthRes.json());
            const data = await logsRes.json();
            setLogs(data.logs || []);
            setLastUpdated(new Date());
            setConnectionLost(false);
        } catch (e) {
            console.error('Erro ao buscar dados de monitoramento:', e);
            // Mantém os últimos dados bons na tela, só sinaliza que a conexão caiu
            setConnectionLost(true);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchData();
        if (autoRefresh) {
            const interval = setInterval(fetchData, 10000);
            return () => clearInterval(interval);
        }
    }, [fetchData, autoRefresh]);

    const latencyChartData = metrics?.latency
        ? Object.entries(metrics.latency).map(([stage, data]) => ({
            name: stage.replace(/_/g, ' '),
            avg_ms: Math.round((data.avg || 0) * 1000),
            calls: data.count || 0,
        }))
        : [];

    const healthData = EXPECTED_SERVICES.map(({ key, label }) => {
        const info = health?.[key];
        return {
            service: label,
            status: info?.status || 'unknown',
            message: info?.message || 'Sem dados retornados pelo backend',
        };
    });

    if (loading) {
        return (
            <div className="tab-content" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '400px' }}>
                <div style={{ textAlign: 'center' }}>
                    <RefreshCcw size={32} className="spinner" color="#6366f1" style={{ marginBottom: '1rem' }} />
                    <p style={{ color: '#94a3b8' }}>Carregando métricas...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="tab-content" id="monitoring-section">
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <h2 style={{ margin: 0 }}>
                    <BrainCog size={22} color="#818cf8" />
                    Painel de Observabilidade
                </h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#94a3b8', fontSize: '0.85rem', cursor: 'pointer' }}>
                        <input
                            type="checkbox"
                            checked={autoRefresh}
                            onChange={(e) => setAutoRefresh(e.target.checked)}
                            style={{ accentColor: '#6366f1' }}
                        />
                        Auto-refresh (10s)
                    </label>
                    <button
                        onClick={fetchData}
                        style={{
                            background: 'rgba(99,102,241,0.15)',
                            border: '1px solid rgba(99,102,241,0.3)',
                            color: '#818cf8',
                            padding: '0.4rem 1rem',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            fontSize: '0.85rem',
                            transition: 'all 0.2s',
                        }}
                        onMouseOver={e => e.target.style.background = 'rgba(99,102,241,0.3)'}
                        onMouseOut={e => e.target.style.background = 'rgba(99,102,241,0.15)'}
                    >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                            <RefreshCcw size={13} />
                            Atualizar
                        </span>
                    </button>
                </div>
            </div>

            {connectionLost && (
                <div style={{
                    display: 'flex', alignItems: 'center', gap: '0.6rem',
                    background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)',
                    color: '#f87171', borderRadius: '12px', padding: '0.75rem 1.1rem',
                    fontSize: '0.85rem', marginBottom: '1.5rem',
                }}>
                    <AlertTriangle size={16} />
                    Conexão perdida com o backend de monitoramento — exibindo última leitura
                    {lastUpdated ? ` de ${lastUpdated.toLocaleTimeString('pt-BR')}` : ''}.
                </div>
            )}

            {/* KPI Cards Row */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
                <div style={kpiCardStyle('linear-gradient(135deg, rgba(99,102,241,0.1) 0%, rgba(99,102,241,0.02) 100%)')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                            <span style={labelStyle}>Documentos Ingeridos</span>
                            <div style={valueStyle}>{(metrics?.total_files || 0).toLocaleString()}</div>
                        </div>
                        <div style={{ background: 'rgba(99,102,241,0.2)', padding: '0.75rem', borderRadius: '12px', color: '#818cf8' }}>
                            <Server size={24} />
                        </div>
                    </div>
                </div>

                <div style={kpiCardStyle('linear-gradient(135deg, rgba(16,185,129,0.1) 0%, rgba(16,185,129,0.02) 100%)')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                            <span style={labelStyle}>Traduções Realizadas</span>
                            <div style={valueStyle}>{(metrics?.translated_files || 0).toLocaleString()}</div>
                        </div>
                        <div style={{ background: 'rgba(16,185,129,0.2)', padding: '0.75rem', borderRadius: '12px', color: '#34d399' }}>
                            <Globe size={24} />
                        </div>
                    </div>
                </div>

                <div style={kpiCardStyle('linear-gradient(135deg, rgba(168,85,247,0.1) 0%, rgba(168,85,247,0.02) 100%)')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                            <span style={labelStyle}>Extrações IA (Imagens)</span>
                            <div style={valueStyle}>{(metrics?.image_extractions || 0).toLocaleString()}</div>
                        </div>
                        <div style={{ background: 'rgba(168,85,247,0.2)', padding: '0.75rem', borderRadius: '12px', color: '#c084fc' }}>
                            <ImageIcon size={24} />
                        </div>
                    </div>
                </div>

                <div style={kpiCardStyle(metrics?.requests?.errors > 0 ? 'linear-gradient(135deg, rgba(239,68,68,0.15) 0%, rgba(239,68,68,0.02) 100%)' : 'linear-gradient(135deg, rgba(59,130,246,0.1) 0%, rgba(59,130,246,0.02) 100%)')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                            <span style={labelStyle}>Erros do Sistema</span>
                            <div style={{ ...valueStyle, color: metrics?.requests?.errors > 0 ? '#ef4444' : '#fff' }}>
                                {(metrics?.requests?.errors || 0).toLocaleString()}
                            </div>
                        </div>
                        <div style={{ 
                            background: metrics?.requests?.errors > 0 ? 'rgba(239,68,68,0.2)' : 'rgba(59,130,246,0.2)', 
                            padding: '0.75rem', 
                            borderRadius: '12px', 
                            color: metrics?.requests?.errors > 0 ? '#f87171' : '#60a5fa' 
                        }}>
                            <AlertTriangle size={24} />
                        </div>
                    </div>
                </div>
            </div>

            {/* Charts Row */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: '1.5rem', marginBottom: '1.5rem' }}>
                {/* Latency Chart */}
                <div style={cardStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem' }}>
                        <Clock size={20} color="#f59e0b" />
                        <h3 style={{ color: '#e2e8f0', fontSize: '1.1rem', margin: 0 }}>Latência do Pipeline (ms)</h3>
                    </div>
                    {latencyChartData.length > 0 ? (
                        <ResponsiveContainer width="100%" height={250}>
                            <BarChart data={latencyChartData} layout="vertical">
                                <defs>
                                    <linearGradient id="latencyGradient" x1="0" y1="0" x2="1" y2="0">
                                        <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.4} />
                                        <stop offset="100%" stopColor="#f59e0b" stopOpacity={1} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" horizontal={false} />
                                <XAxis type="number" stroke="#64748b" fontSize={11} axisLine={false} tickLine={false} />
                                <YAxis dataKey="name" type="category" stroke="#e2e8f0" fontSize={11} width={120} axisLine={false} tickLine={false} />
                                <Tooltip
                                    contentStyle={{
                                        background: 'rgba(15,15,25,0.9)',
                                        border: '1px solid rgba(255,255,255,0.1)',
                                        borderRadius: '12px',
                                        backdropFilter: 'blur(8px)',
                                        color: '#fff'
                                    }}
                                    formatter={(val) => [`${val}ms`, "Média"]}
                                    cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                                />
                                <Bar dataKey="avg_ms" fill="url(#latencyGradient)" radius={[0, 6, 6, 0]} barSize={24} />
                            </BarChart>
                        </ResponsiveContainer>
                    ) : (
                        <div style={{ height: 250, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.75rem', color: '#475569', textAlign: 'center', padding: '0 1rem' }}>
                            <BarChart3 size={28} color="#334155" />
                            <span style={{ fontSize: '0.85rem' }}>Ainda sem dados de latência — aparece aqui após o uso do chat/busca.</span>
                        </div>
                    )}
                </div>

                {/* Health Overview */}
                <div style={cardStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <Shield size={20} color="#10b981" />
                            <h3 style={{ color: '#e2e8f0', fontSize: '1.1rem', margin: 0 }}>Saúde dos Serviços</h3>
                        </div>
                        {lastUpdated && (
                            <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                                atualizado {lastUpdated.toLocaleTimeString('pt-BR')}
                            </span>
                        )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        {healthData.map((svc, i) => (
                            <div key={i} style={{
                                background: 'rgba(255,255,255,0.055)',
                                borderRadius: '14px',
                                padding: '0.85rem 1.25rem',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                border: `1px solid ${statusColor(svc.status)}1a`,
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center' }}>
                                    <span style={statusDot(svc.status)} />
                                    <span style={{ color: '#e2e8f0', fontWeight: '500', fontSize: '0.9rem' }}>{svc.service}</span>
                                </div>
                                <span title={svc.message} style={{
                                    fontSize: '0.7rem',
                                    color: statusColor(svc.status),
                                    background: `${statusColor(svc.status)}1a`,
                                    padding: '2px 8px',
                                    borderRadius: '20px',
                                    textTransform: 'uppercase',
                                    fontWeight: 'bold'
                                }}>
                                    {svc.status}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Activity Row */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1.5rem', marginBottom: '1.5rem' }}>
                {/* Activity Feed / Logs Simplified */}
                <div style={cardStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem' }}>
                        <Activity size={20} color="#6366f1" />
                        <h3 style={{ color: '#e2e8f0', fontSize: '1.1rem', margin: 0 }}>Últimos Registros (RAGAS)</h3>
                    </div>
                    {logs.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '220px', overflowY: 'auto', paddingRight: '10px' }}>
                            {logs.map((log, i) => (
                                <div key={i} style={{
                                    background: 'rgba(255,255,255,0.055)',
                                    borderRadius: '12px',
                                    padding: '0.75rem',
                                    border: '1px solid rgba(255,255,255,0.09)',
                                }}>
                                    <div style={{ color: '#818cf8', fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 'bold', marginBottom: '2px' }}>
                                        {log.model} • {log.latency_ms.toFixed(0)}ms
                                    </div>
                                    <div style={{ color: '#cbd5e1', fontSize: '0.85rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {log.query}
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div style={{ height: '220px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#475569' }}>
                            Nenhuma atividade recente.
                        </div>
                    )}
                </div>
            </div>

            {/* Recent RAGAS Logs */}
            <div style={cardStyle}>
                <h3 style={{ color: '#e2e8f0', fontSize: '1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <ScrollText size={17} color="#94a3b8" />
                    Últimas Interações (RAGAS Log)
                </h3>
                {logs.length > 0 ? (
                    <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                            <thead>
                                <tr style={{ borderBottom: '1px solid #334155' }}>
                                    <th style={{ textAlign: 'left', padding: '0.5rem', color: '#94a3b8' }}>Query</th>
                                    <th style={{ textAlign: 'center', padding: '0.5rem', color: '#94a3b8' }}>Modelo</th>
                                    <th style={{ textAlign: 'center', padding: '0.5rem', color: '#94a3b8' }}>Tokens</th>
                                    <th style={{ textAlign: 'center', padding: '0.5rem', color: '#94a3b8' }}>Latência</th>
                                    <th style={{ textAlign: 'center', padding: '0.5rem', color: '#94a3b8' }}>Data</th>
                                </tr>
                            </thead>
                            <tbody>
                                {logs.map((log, i) => (
                                    <tr key={i} style={{ borderBottom: '1px solid rgba(51,65,85,0.5)', transition: 'background 0.2s' }}
                                        onMouseOver={e => e.currentTarget.style.background = 'rgba(99,102,241,0.05)'}
                                        onMouseOut={e => e.currentTarget.style.background = 'transparent'}>
                                        <td style={{ padding: '0.6rem 0.5rem', color: '#cbd5e1', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {log.query}
                                        </td>
                                        <td style={{ textAlign: 'center', padding: '0.6rem 0.5rem' }}>
                                            <span style={{ background: 'rgba(99,102,241,0.15)', color: '#818cf8', padding: '2px 8px', borderRadius: '4px', fontSize: '0.75rem' }}>
                                                {log.model}
                                            </span>
                                        </td>
                                        <td style={{ textAlign: 'center', color: '#94a3b8', padding: '0.6rem 0.5rem' }}>{log.total_tokens}</td>
                                        <td style={{ textAlign: 'center', color: '#94a3b8', padding: '0.6rem 0.5rem' }}>{Math.round(log.latency_ms)}ms</td>
                                        <td style={{ textAlign: 'center', color: '#64748b', padding: '0.6rem 0.5rem', fontSize: '0.75rem' }}>
                                            {log.created_at ? new Date(log.created_at).toLocaleString('pt-BR') : '-'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div style={{ padding: '2rem', textAlign: 'center', color: '#475569' }}>
                        Nenhuma interação registrada ainda. As interações aparecerão aqui conforme o sistema processa queries.
                    </div>
                )}
            </div>
        </div>
    );
}
