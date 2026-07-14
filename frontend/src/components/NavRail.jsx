import React from 'react';
import { Menu } from 'lucide-react';

/**
 * Persistent left navigation rail. Collapsed by default (icon-only, still
 * fully clickable); expands to show labels when the hamburger item (first
 * in the list) is clicked. Never auto-closes on outside click — only that
 * toggle controls it.
 */
export default function NavRail({ navItems, activeTab, setActiveTab, expanded, onToggleRail }) {
    return (
        <nav className={`nav-rail ${expanded ? 'expanded' : ''}`}>
            <button
                className="nav-item"
                onClick={onToggleRail}
                title="Expandir ou recolher o menu"
                aria-label="Expandir ou recolher o menu"
            >
                <Menu size={20} />
                {expanded && <span>Menu</span>}
            </button>

            {navItems.map(item => {
                const Icon = item.icon;
                return (
                    <button
                        key={item.id}
                        className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                        onClick={() => setActiveTab(item.id)}
                        title={item.label}
                        aria-label={item.label}
                    >
                        <Icon size={20} />
                        {expanded && <span>{item.label}</span>}
                    </button>
                );
            })}
        </nav>
    );
}
