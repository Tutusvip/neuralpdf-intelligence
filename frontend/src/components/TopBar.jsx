import React, { useEffect, useRef, useState } from 'react';
import { Zap, Search, UserCircle, ChevronDown, Sun, Moon, LogOut } from 'lucide-react';

function useClickOutside(ref, onClose) {
    useEffect(() => {
        const onMouseDown = (e) => {
            if (ref.current && !ref.current.contains(e.target)) onClose();
        };
        const onKeyDown = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('mousedown', onMouseDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onMouseDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [ref, onClose]);
}

export default function TopBar({
    username, theme, toggleTheme, onLogout,
    onGoHome, onQuickSearch,
}) {
    const [profileOpen, setProfileOpen] = useState(false);
    const [quickQuery, setQuickQuery] = useState('');

    const profileRef = useRef(null);
    useClickOutside(profileRef, () => setProfileOpen(false));

    const submitQuickSearch = () => {
        if (!quickQuery.trim()) return;
        onQuickSearch(quickQuery);
    };

    return (
        <header className="topbar">
            <div className="topbar-left">
                <button className="topbar-logo" onClick={onGoHome} aria-label="Ir para o início">
                    <Zap size={18} />
                </button>
            </div>

            <div className="topbar-search">
                <Search size={16} />
                <input
                    value={quickQuery}
                    onChange={(e) => setQuickQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && submitQuickSearch()}
                    placeholder="Pesquisar nos seus documentos..."
                    aria-label="Pesquisar nos seus documentos"
                />
            </div>

            <div className="topbar-right" ref={profileRef}>
                <button
                    className="profile-trigger"
                    onClick={() => setProfileOpen(o => !o)}
                    aria-expanded={profileOpen}
                >
                    <UserCircle size={20} />
                    <span>{username}</span>
                    <ChevronDown size={14} />
                </button>

                {profileOpen && (
                    <div className="dropdown-panel profile-dropdown">
                        <div className="dropdown-header">
                            <UserCircle size={28} />
                            <span>{username}</span>
                        </div>
                        <button className="nav-item" onClick={() => { toggleTheme(); }}>
                            {theme === 'dark' ? (<><Sun size={18} /> <span>Modo Claro</span></>) : (<><Moon size={18} /> <span>Modo Escuro</span></>)}
                        </button>
                        <button className="nav-item" onClick={() => { setProfileOpen(false); onLogout(); }}>
                            <LogOut size={18} /> <span>Sair</span>
                        </button>
                    </div>
                )}
            </div>
        </header>
    );
}
