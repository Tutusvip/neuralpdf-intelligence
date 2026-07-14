import React, { useState, useEffect, useCallback } from 'react';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import {
    UploadCloud, Database, Search, Languages,
    MessageSquare, Image as ImageIcon, Activity,
    BookOpen
} from 'lucide-react';

import UploadSection from './components/UploadSection';
import SearchSection from './components/SearchSection';
import ExtractedDataSection from './components/ExtractedDataSection';
import ChatSection from './components/ChatSection';
import TranslatorSection from './components/TranslatorSection';
import MonitoringDashboard from './components/MonitoringDashboard';
import ImageAnalysisSection from './components/ImageAnalysisSection';
import DocumentsSection from './components/DocumentsSection';
import HomeSection from './components/HomeSection';
import TopBar from './components/TopBar';
import NavRail from './components/NavRail';
import AuthScreen from './components/AuthScreen';
import ConfirmDialog from './components/ConfirmDialog';
import { apiFetch, getToken, getUsername, clearSession, verifyEmail, resendVerification, getMe } from './api';

// Parsed once at module load, before React even mounts - both verify_token
// and reset_token are one-shot query params from an email link.
const _initialParams = new URLSearchParams(window.location.search);
const _initialVerifyToken = _initialParams.get('verify_token');
const _initialResetToken = _initialParams.get('reset_token');

function App() {
    // Auth state
    const [username, setUsername] = useState(() => getUsername());
    const [authed, setAuthed] = useState(() => !!getToken());
    const [email, setEmail] = useState(null);
    const [emailVerified, setEmailVerified] = useState(true); // assume true until /auth/me says otherwise
    const [resetToken, setResetToken] = useState(_initialResetToken);

    useEffect(() => {
        const onUnauthorized = () => {
            setAuthed(false);
            setUsername(null);
            toast.error('Sua sessão expirou. Faça login novamente.');
        };
        window.addEventListener('auth:unauthorized', onUnauthorized);
        return () => window.removeEventListener('auth:unauthorized', onUnauthorized);
    }, []);

    // One-shot: consume ?verify_token= from an email link on first mount.
    useEffect(() => {
        if (!_initialVerifyToken) return;
        verifyEmail(_initialVerifyToken)
            .then(() => {
                toast.success('E-mail confirmado com sucesso!');
                setEmailVerified(true);
            })
            .catch((err) => toast.error(err.message || 'Não foi possível confirmar o e-mail'))
            .finally(() => {
                const url = new URL(window.location.href);
                url.searchParams.delete('verify_token');
                window.history.replaceState({}, '', url);
            });
    }, []);

    useEffect(() => {
        if (!authed) return;
        getMe()
            .then((data) => {
                setEmail(data.email);
                setEmailVerified(!!data.email_verified);
            })
            .catch(() => {});
    }, [authed]);

    const handleResendVerification = async () => {
        try {
            const data = await resendVerification();
            toast.success(data.message || 'E-mail reenviado');
        } catch (err) {
            toast.error(err.message || 'Não foi possível reenviar o e-mail');
        }
    };

    const handleLogout = () => {
        clearSession();
        setAuthed(false);
        setUsername(null);
    };

    // State for View Management
    const [activeTab, setActiveTab] = useState(() => localStorage.getItem('activeTab') || 'home');
    const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');

    // Persist activeTab and Theme
    useEffect(() => {
        localStorage.setItem('activeTab', activeTab);
    }, [activeTab]);

    useEffect(() => {
        localStorage.setItem('theme', theme);
        if (theme === 'light') {
            document.documentElement.setAttribute('data-theme', 'light');
        } else {
            document.documentElement.removeAttribute('data-theme');
        }
    }, [theme]);

    const toggleTheme = () => setTheme(prev => prev === 'dark' ? 'light' : 'dark');

    const [railExpanded, setRailExpanded] = useState(() => localStorage.getItem('railExpanded') === 'true');
    useEffect(() => {
        localStorage.setItem('railExpanded', String(railExpanded));
    }, [railExpanded]);

    // Data State
    const [files, setFiles] = useState([]);
    const [uploadStatus, setUploadStatus] = useState('');
    const [fileStatuses, setFileStatuses] = useState({});
    const [query, setQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [extractedData, setExtractedData] = useState([]);
    const [chatMessage, setChatMessage] = useState('');
    const [chatHistory, setChatHistory] = useState(() => {
        try {
            const saved = localStorage.getItem('chatHistory');
            return saved ? JSON.parse(saved) : [{ role: 'agent', content: 'Olá! Sou seu agente de inteligência artificial. Estou à sua inteira disposição para analisar seus documentos e responder suas perguntas. Como posso ajudar você hoje?' }];
        } catch (e) {
            console.error("Failed to parse chatHistory:", e);
            return [{ role: 'agent', content: 'Olá! Sou seu agente de inteligência artificial. Estou à sua inteira disposição para analisar seus documentos e responder suas perguntas. Como posso ajudar você hoje?' }];
        }
    });

    useEffect(() => {
        localStorage.setItem('chatHistory', JSON.stringify(chatHistory));
    }, [chatHistory]);

    const [chatLoading, setChatLoading] = useState(false);

    // -- Handlers --
    const handleUpload = async () => {
        if (!files || files.length === 0) {
            toast.warn("Por favor, selecione arquivos para enviar.");
            return;
        }

        const initialStatuses = {};
        files.forEach(f => initialStatuses[f.name] = { state: 'pending', message: 'Aguardando...' });
        setFileStatuses(initialStatuses);
        setUploadStatus('Processando arquivos...');
        
        // Show a global toast for ongoing upload
        const toastId = toast.loading(`Enviando ${files.length} documento(s)...`);

        let hasError = false;

        for (const file of files) {
            setFileStatuses(prev => ({
                ...prev,
                [file.name]: { state: 'uploading', message: 'Enviando e extraindo...' }
            }));

            const formData = new FormData();
            formData.append('files', file);

            try {
                const res = await apiFetch('/api/upload', { method: 'POST', body: formData });
                const data = await res.json();

                if (res.ok) {
                    setFileStatuses(prev => ({
                        ...prev,
                        [file.name]: { state: 'success', message: 'Sucesso!' }
                    }));
                } else {
                    hasError = true;
                    let msg = data.detail || 'Erro no processamento';
                    if (res.status === 400 && msg.includes("already exists")) {
                        msg = "Documento já existe no banco.";
                    }
                    setFileStatuses(prev => ({
                        ...prev,
                        [file.name]: { state: 'error', message: msg }
                    }));
                }
            } catch (e) {
                hasError = true;
                setFileStatuses(prev => ({
                    ...prev,
                    [file.name]: { state: 'error', message: `Erro de conexão: ${e.message}` }
                }));
            }
        }

        setUploadStatus('Processamento concluído.');
        
        if (hasError) {
            toast.update(toastId, { render: "Processamento finalizado com alguns erros.", type: "warning", isLoading: false, autoClose: 4000 });
        } else {
            toast.update(toastId, { render: "Todos os documentos foram processados com sucesso!", type: "success", isLoading: false, autoClose: 3000 });
            setFiles([]); // Clear queue on complete success
        }

        setTimeout(() => {
            loadExtracted();
        }, 500);
    };

    const [searchMode, setSearchMode] = useState('elastic');

    const handleSearch = async (queryOverride) => {
        const q = (typeof queryOverride === 'string' ? queryOverride : query).trim();
        if (!q) {
            toast.info("Digite uma busca para começar.");
            return;
        }

        const searchToast = toast.loading("Realizando busca profunda...");
        try {
            const res = await apiFetch(`/api/search?q=${q}&mode=${searchMode}`);
            const data = await res.json();
            setSearchResults(data.hits || []);
            
            if (data.hits && data.hits.length > 0) {
                toast.update(searchToast, { render: `Encontrados ${data.hits.length} resultados.`, type: "success", isLoading: false, autoClose: 2000 });
            } else {
                toast.update(searchToast, { render: `Nenhum resultado encontrado.`, type: "info", isLoading: false, autoClose: 2000 });
            }
        } catch (e) {
            console.error(e);
            toast.update(searchToast, { render: `Erro ao buscar: ${e.message}`, type: "error", isLoading: false, autoClose: 3000 });
        }
    };

    const [dataLoading, setDataLoading] = useState(false);
    const [dataError, setDataError] = useState(null);

    const loadExtracted = useCallback(async () => {
        setDataError(null);
        setDataLoading(true);
        try {
            const res = await apiFetch(`/api/extracted?_t=${new Date().getTime()}`, {
                headers: {
                    'Cache-Control': 'no-cache, no-store, must-revalidate',
                    'Pragma': 'no-cache',
                    'Expires': '0'
                }
            });

            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data)) {
                    setExtractedData(data);
                } else {
                    console.error("Format data invalid:", data);
                    setExtractedData([]);
                    setDataError("Formato de dados inválido recebido do servidor.");
                }
            } else {
                console.error("Error fetching data:", res.status);
                setDataError(`Erro ao buscar dados: ${res.status}`);
            }
        } catch (e) {
            console.error(e);
            setDataError(`Erro de conexão: ${e.message}`);
        } finally {
            setDataLoading(false);
        }
    }, []);

    const [confirmClearChat, setConfirmClearChat] = useState(false);
    const clearChatHistory = () => setConfirmClearChat(true);
    const confirmClearChatHistory = () => {
        setChatHistory([{ role: 'agent', content: 'Olá! Histórico limpo. Como posso ajudar?' }]);
        toast.success("Histórico limpo com sucesso!");
        setConfirmClearChat(false);
    };

    const handleChat = async () => {
        if (!chatMessage.trim() || chatLoading) return;

        const msg = chatMessage;
        setChatMessage('');
        setChatLoading(true);

        setChatHistory(prev => [
            ...prev,
            { role: 'user', content: msg },
            { role: 'agent', content: '' }
        ]);

        try {
            const response = await apiFetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: msg })
            });

            if (!response.ok) throw new Error('Falha na resposta do servidor');

            const contentType = response.headers.get('content-type');
            if (contentType && contentType.includes('application/json')) {
                const data = await response.json();
                setChatHistory(prev => {
                    const newHist = [...prev];
                    newHist[newHist.length - 1].content = data.response;
                    return newHist;
                });
            } else {
                const reader = response.body.getReader();
                const decoder = new TextDecoder();
                let accumulated = "";

                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;

                    accumulated += decoder.decode(value, { stream: true });

                    setChatHistory(prev => {
                        const newHist = [...prev];
                        newHist[newHist.length - 1].content = accumulated;
                        return newHist;
                    });
                }
            }
        } catch (e) {
            console.error("Chat error:", e);
            toast.error("Erro na comunicação com o agente.");
            setChatHistory(prev => {
                const newHist = [...prev];
                newHist[newHist.length - 1].content = "⚠️ Não consegui falar com o assistente agora. Tente novamente em instantes.";
                return newHist;
            });
        } finally {
            setChatLoading(false);
        }
    };

    const navItems = [
        { id: 'search', label: 'Busca', icon: Search },
        { id: 'chat', label: 'Chat IA', icon: MessageSquare },
        { id: 'upload', label: 'Upload', icon: UploadCloud },
        { id: 'image_analysis', label: 'Extração Visual', icon: ImageIcon },
        { id: 'translator', label: 'Tradutor', icon: Languages },
        { id: 'documents', label: 'Documentos', icon: BookOpen },
        { id: 'monitoring', label: 'Monitor', icon: Activity },
        { id: 'data', label: 'Dados', icon: Database },
    ];

    if (!authed) {
        return (
            <>
                <ToastContainer
                    position="top-right"
                    autoClose={4000}
                    theme={theme === 'dark' ? 'dark' : 'light'}
                    toastStyle={{ borderRadius: '12px', background: 'var(--bg-card)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
                />
                <AuthScreen
                    onAuthenticated={(user) => { setUsername(user); setAuthed(true); }}
                    initialMode={resetToken ? 'reset' : 'login'}
                    resetToken={resetToken}
                    onResetHandled={() => {
                        setResetToken(null);
                        const url = new URL(window.location.href);
                        url.searchParams.delete('reset_token');
                        window.history.replaceState({}, '', url);
                    }}
                />
            </>
        );
    }

    return (
        <div className="app-layout">
            {/* Global Toaster */}
            <ToastContainer
                position="top-right"
                autoClose={4000}
                theme={theme === 'dark' ? 'dark' : 'light'}
                toastStyle={{ borderRadius: '12px', background: 'var(--bg-card)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
            />

            {!emailVerified && (
                <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem',
                    padding: '0.5rem 1rem', fontSize: '0.85rem',
                    background: 'var(--accent-amber, #d97706)', color: '#1a1200',
                }}>
                    <span>Confirme seu e-mail{email ? ` (${email})` : ''} para garantir acesso total à sua conta.</span>
                    <button
                        type="button"
                        onClick={handleResendVerification}
                        style={{ background: 'none', border: 'none', textDecoration: 'underline', cursor: 'pointer', font: 'inherit', color: 'inherit', padding: 0 }}
                    >
                        Reenviar e-mail
                    </button>
                </div>
            )}

            <TopBar
                username={username}
                theme={theme}
                toggleTheme={toggleTheme}
                onLogout={handleLogout}
                onGoHome={() => setActiveTab('home')}
                onQuickSearch={(q) => { setQuery(q); setActiveTab('search'); handleSearch(q); }}
            />

            <div className="app-body">
            <NavRail
                navItems={navItems}
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                expanded={railExpanded}
                onToggleRail={() => setRailExpanded(r => !r)}
            />

            {/* Main Content Area */}
            <main className="main-content">
                {activeTab === 'home' && (
                    <HomeSection
                        username={username}
                        navItems={navItems}
                        onNavigate={setActiveTab}
                    />
                )}
                {activeTab === 'upload' && (
                    <UploadSection
                        files={files}
                        setFiles={setFiles}
                        uploadStatus={uploadStatus}
                        handleUpload={handleUpload}
                        fileStatuses={fileStatuses}
                    />
                )}
                {activeTab === 'data' && (
                    <ExtractedDataSection
                        extractedData={extractedData}
                        loadExtracted={loadExtracted}
                        dataError={dataError}
                        dataLoading={dataLoading}
                    />
                )}
                {activeTab === 'search' && (
                    <SearchSection
                        query={query}
                        setQuery={setQuery}
                        handleSearch={handleSearch}
                        searchResults={searchResults}
                        searchMode={searchMode}
                        setSearchMode={setSearchMode}
                    />
                )}
                {activeTab === 'translator' && (
                    <TranslatorSection />
                )}
                {activeTab === 'chat' && (
                    <ChatSection
                        chatMessage={chatMessage}
                        setChatMessage={setChatMessage}
                        chatHistory={chatHistory}
                        handleChat={handleChat}
                        chatLoading={chatLoading}
                        clearChatHistory={clearChatHistory}
                    />
                )}
                {activeTab === 'image_analysis' && (
                    <ImageAnalysisSection />
                )}
                {activeTab === 'monitoring' && (
                    <MonitoringDashboard />
                )}
                {activeTab === 'documents' && (
                    <DocumentsSection />
                )}
            </main>
            </div>

            <ConfirmDialog
                open={confirmClearChat}
                title="Limpar conversa"
                message="Deseja apagar todo o histórico de conversa? Essa ação não pode ser desfeita."
                danger
                confirmLabel="Limpar"
                onConfirm={confirmClearChatHistory}
                onCancel={() => setConfirmClearChat(false)}
            />
        </div>
    );
}

export default App;
