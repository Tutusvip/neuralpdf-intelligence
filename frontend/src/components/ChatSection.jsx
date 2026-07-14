import React, { useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import { Send, Bot, User, Trash2, Loader2, Sparkles } from 'lucide-react';

export default function ChatSection({ chatMessage, setChatMessage, chatHistory, handleChat, chatLoading, clearChatHistory }) {
    const endOfMessagesRef = useRef(null);

    useEffect(() => {
        endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [chatHistory, chatLoading]);

    return (
        <div className="tab-content flex-col" id="chat-section" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 150px)', padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <h2 style={{ margin: 0, padding: 0, border: 'none' }}><Bot className="text-accent-indigo" /> Agente IA de PDF</h2>
                <button 
                    onClick={clearChatHistory} 
                    className="btn-secondary"
                    style={{ fontSize: '0.85rem', padding: '0.4rem 0.8rem' }}
                >
                    <Trash2 size={16} /> Limpar Conversa
                </button>
            </div>

            <div className="chat-history" style={{
                flex: 1,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '1.5rem',
                border: '1px solid var(--border)',
                background: 'rgba(0,0,0,0.15)',
                borderRadius: 'var(--radius-md)',
                padding: '1.5rem',
                marginBottom: '1.5rem',
                boxShadow: 'inset 0 2px 10px rgba(0,0,0,0.2)'
            }}>
                {chatHistory.map((msg, i) => {
                    const isUser = msg.role === 'user';
                    const isTyping = !msg.content && msg.role === 'agent' && chatLoading && i === chatHistory.length - 1;

                    if (!msg.content && !isTyping) return null;

                    return (
                        <div key={i} style={{
                            alignSelf: isUser ? 'flex-end' : 'flex-start',
                            maxWidth: '85%',
                            display: 'flex',
                            gap: '1rem',
                            flexDirection: isUser ? 'row-reverse' : 'row',
                            animation: 'fadeSlideUp 0.3s ease-out'
                        }}>
                            <div style={{
                                width: '36px', height: '36px',
                                borderRadius: '50%',
                                background: isUser ? 'linear-gradient(135deg, var(--accent-indigo), var(--accent-purple))' : 'var(--bg-card)',
                                border: isUser ? 'none' : '1px solid var(--border)',
                                display: 'flex', justifyContent: 'center', alignItems: 'center',
                                flexShrink: 0,
                                boxShadow: isUser ? '0 4px 10px rgba(99, 102, 241, 0.4)' : 'none'
                            }}>
                                {isUser ? <User size={18} color="white" /> : <Bot size={18} color="var(--accent-indigo)" />}
                            </div>
                            <div style={{
                                background: isUser ? 'var(--bg-card)' : 'rgba(255,255,255,0.05)',
                                border: '1px solid var(--border)',
                                borderRadius: isUser ? '16px 4px 16px 16px' : '4px 16px 16px 16px',
                                padding: '1rem 1.5rem',
                                color: 'var(--text-primary)',
                                fontSize: '0.95rem',
                                lineHeight: '1.6',
                                overflowX: 'auto',
                                boxShadow: '0 2px 5px rgba(0,0,0,0.1)'
                            }}>
                                {isTyping ? (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--accent-blue)' }}>
                                        <Loader2 size={16} className="spinner" /> Processando os PDFs...
                                    </div>
                                ) : (
                                    <div className="markdown-body">
                                        <ReactMarkdown>{msg.content}</ReactMarkdown>
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
                <div ref={endOfMessagesRef} />
            </div>

            <div style={{
                display: 'flex', gap: '1rem',
                background: 'var(--bg-card)',
                padding: '0.5rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                boxShadow: '0 4px 15px rgba(0,0,0,0.2)'
            }}>
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingLeft: '1rem'
                }}>
                    <Sparkles size={20} color="var(--text-muted)" />
                </div>
                <input
                    value={chatMessage}
                    onChange={e => setChatMessage(e.target.value)}
                    placeholder={chatLoading ? "Aguardando resposta..." : "Faça uma pergunta sobre seus documentos..."}
                    onKeyDown={(e) => e.key === 'Enter' && !chatLoading && handleChat()}
                    disabled={chatLoading}
                    style={{
                        flex: 1,
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-primary)',
                        fontSize: '1rem',
                        outline: 'none',
                        padding: '0.5rem'
                    }}
                />
                <button 
                    onClick={handleChat} 
                    disabled={chatLoading || !chatMessage.trim()}
                    className="btn-primary"
                    style={{ borderRadius: 'var(--radius-sm)' }}
                >
                    {chatLoading ? <Loader2 size={18} className="spinner" /> : <><Send size={18} /> Enviar</>}
                </button>
            </div>

            <style>{`
                .markdown-body pre {
                    background: rgba(0,0,0,0.4);
                    padding: 1rem;
                    border-radius: 8px;
                    overflow-x: auto;
                    border: 1px solid var(--border);
                }
                .markdown-body code {
                    background: rgba(0,0,0,0.3);
                    padding: 0.2rem 0.4rem;
                    border-radius: 4px;
                    font-family: 'Roboto Mono', monospace;
                    font-size: 0.85em;
                }
                .markdown-body p:last-child {
                    margin-bottom: 0;
                }
                .markdown-body p:first-child {
                    margin-top: 0;
                }
                [data-theme='light'] .markdown-body pre { background: rgba(0,0,0,0.05); }
                [data-theme='light'] .markdown-body code { background: rgba(0,0,0,0.05); }
            `}</style>
        </div>
    );
}
