import React, { useState, useRef, useCallback, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import { toast } from 'react-toastify';
import {
    FileText, Download, Upload, Trash2, Plus, BookOpen,
    Eye, Edit3, CheckCircle, AlertCircle, Database
} from 'lucide-react';
import { apiFetch } from '../api';
import ConfirmDialog from './ConfirmDialog';

// ─── PDF template: replicates exactly the .html output ───────────────────────
const PDF_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Segoe+UI&display=swap');
  @page { margin: 2cm; size: A4; }
  * { box-sizing: border-box; }
  body {
    font-family: 'Segoe UI', Arial, sans-serif;
    font-size: 13px;
    line-height: 1.6;
    color: #1a1a1a;
    max-width: 960px;
    margin: 0 auto;
    padding: 20px;
  }
  .doc-header {
    background: linear-gradient(135deg, #003366 0%, #005599 100%);
    color: white;
    padding: 24px 32px;
    margin: -20px -20px 32px;
    border-radius: 0 0 12px 12px;
  }
  .doc-header h1 { margin: 0 0 6px; font-size: 20px; font-weight: 700; color: white; border: none; }
  .doc-header .meta { opacity: 0.8; font-size: 11px; }
  h1 { font-size: 22px; color: #003366; border-bottom: 3px solid #003366; padding-bottom: 8px; margin-top: 0; }
  h2 { font-size: 17px; color: #003366; border-bottom: 1px solid #ccc; padding-bottom: 4px; margin-top: 30px; }
  h3 { font-size: 14px; color: #005599; margin-top: 20px; }
  h4 { font-size: 13px; color: #333; margin-top: 15px; }
  pre {
    background: #f4f4f4; border: 1px solid #ddd; border-radius: 4px;
    padding: 12px 16px; font-size: 11px; overflow-x: auto;
    white-space: pre-wrap; word-wrap: break-word;
    font-family: 'Consolas', 'Courier New', monospace;
  }
  code {
    background: #f0f0f0; padding: 1px 5px; border-radius: 3px;
    font-size: 11px; font-family: 'Consolas', 'Courier New', monospace; color: #003366;
  }
  pre code { background: none; padding: 0; color: inherit; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 12px; }
  th { background-color: #003366; color: white; padding: 8px 12px; text-align: left; }
  td { padding: 7px 12px; border-bottom: 1px solid #ddd; }
  tr:nth-child(even) td { background-color: #f9f9f9; }
  blockquote {
    border-left: 4px solid #003366; padding: 8px 16px; margin: 12px 0;
    background: #f0f5ff; color: #1a1a1a; border-radius: 0 4px 4px 0;
  }
  hr { border: none; border-top: 1px solid #ccc; margin: 20px 0; }
  strong { color: #003366; }
  ul, ol { margin: 8px 0; padding-left: 24px; }
  li { margin: 3px 0; }
  @media print {
    pre, table, blockquote { page-break-inside: avoid; }
    h2 { page-break-after: avoid; }
  }
`;

// ─── Render HTML into hidden iframe, capture with html2canvas → jsPDF ────────
async function downloadAsPDF(title, markdownHtml, onProgress) {
    const { jsPDF } = window.jspdf;
    const date = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });

    // Build full HTML in a hidden iframe
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:900px;height:1px;border:none;';
    document.body.appendChild(iframe);

    const htmlContent = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <style>
    ${PDF_CSS}
    body { margin: 0; padding: 20px; background: #fff; }
  </style>
</head>
<body>
  <div class="doc-header">
    <h1>${title}</h1>
    <div class="meta">Gerado em ${date}</div>
  </div>
  ${markdownHtml}
</body>
</html>`;

    iframe.contentDocument.open();
    iframe.contentDocument.write(htmlContent);
    iframe.contentDocument.close();

    // Wait for fonts/layout
    await new Promise(r => setTimeout(r, 600));

    const body = iframe.contentDocument.body;
    const fullHeight = Math.max(body.scrollHeight, body.offsetHeight, 1200);
    iframe.style.height = fullHeight + 'px';

    await new Promise(r => setTimeout(r, 200));

    try {
        onProgress(true);
        const canvas = await window.html2canvas(iframe.contentDocument.body, {
            scale: 2,
            useCORS: true,
            backgroundColor: '#ffffff',
            width: 900,
            height: fullHeight,
            windowWidth: 900,
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.92);
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();
        const imgW = pageW;
        const imgH = (canvas.height * pageW) / canvas.width;

        let y = 0;
        let remaining = imgH;
        while (remaining > 0) {
            pdf.addImage(imgData, 'JPEG', 0, -y, imgW, imgH);
            remaining -= pageH;
            y += pageH;
            if (remaining > 0) pdf.addPage();
        }

        const fileName = title.replace(/[^a-z0-9\s-]/gi, '').trim().replace(/\s+/g, '_') || 'documento';
        pdf.save(`${fileName}.pdf`);
    } finally {
        document.body.removeChild(iframe);
        onProgress(false);
    }
}

// ─── Simple MD → HTML for the PDF window ─────────────────────────────────────
// (react-markdown renders inside React; for the print window we need raw HTML)
function mdToHtmlString(md) {
    let html = md
        // fenced code blocks
        .replace(/```[\w]*\n([\s\S]*?)```/gm, (_, code) =>
            `<pre><code>${code.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</code></pre>`)
        // headings
        .replace(/^#### (.+)$/gm, '<h4>$1</h4>')
        .replace(/^### (.+)$/gm, '<h3>$1</h3>')
        .replace(/^## (.+)$/gm, '<h2>$1</h2>')
        .replace(/^# (.+)$/gm, '<h1>$1</h1>')
        // bold / italic
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        // inline code
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        // blockquote
        .replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>')
        // hr
        .replace(/^---$/gm, '<hr>')
        // tables — header row detection via separator row |---|
        .replace(/((?:^\|.+\|\n?)+)/gm, (block) => {
            const rows = block.trim().split('\n').filter(r => !/^\|[-| :]+\|$/.test(r));
            if (rows.length === 0) return block;
            const header = '<tr>' + rows[0].split('|').filter((_, i, a) => i > 0 && i < a.length - 1)
                .map(c => `<th>${c.trim()}</th>`).join('') + '</tr>';
            const body = rows.slice(1).map(r =>
                '<tr>' + r.split('|').filter((_, i, a) => i > 0 && i < a.length - 1)
                    .map(c => `<td>${c.trim()}</td>`).join('') + '</tr>'
            ).join('');
            return `<table>${header}${body}</table>`;
        })
        // lists
        .replace(/^- (.+)$/gm, '<li>$1</li>')
        .replace(/(<li>[\s\S]*?<\/li>)/g, '<ul>$1</ul>')
        // paragraphs
        .replace(/\n\n([^<\n].+)/g, '\n\n<p>$1</p>');

    return html;
}

// ─── Preview styles (document look — white bg, professional) ─────────────────
const PREVIEW_STYLES = `
  .doc-preview {
    font-family: 'Segoe UI', Arial, sans-serif;
    font-size: 13.5px;
    line-height: 1.7;
    color: #1a1a2e;
    background: #ffffff;
    padding: 40px 48px;
    min-height: 100%;
  }
  .doc-preview h1 {
    font-size: 22px; color: #003366;
    border-bottom: 3px solid #003366; padding-bottom: 10px; margin-top: 0;
  }
  .doc-preview h2 {
    font-size: 17px; color: #003366;
    border-bottom: 1px solid #d0d7e3; padding-bottom: 5px; margin-top: 32px;
  }
  .doc-preview h3 { font-size: 14px; color: #005599; margin-top: 22px; font-weight: 700; }
  .doc-preview h4 { font-size: 13px; color: #333; margin-top: 16px; font-weight: 700; }
  .doc-preview p { color: #2d3748; margin: 10px 0; }
  .doc-preview strong { color: #003366; font-weight: 700; }
  .doc-preview em { color: #555; font-style: italic; }
  .doc-preview code {
    background: #f0f4ff; color: #003366; padding: 2px 6px;
    border-radius: 4px; font-size: 12px; font-family: 'Consolas', monospace;
  }
  .doc-preview pre {
    background: #f6f8fa; border: 1px solid #d0d7e3; border-radius: 6px;
    padding: 14px 18px; font-size: 12px; overflow-x: auto;
    white-space: pre-wrap; word-break: break-all;
    font-family: 'Consolas', 'Courier New', monospace; color: #1a1a2e;
  }
  .doc-preview pre code { background: none; padding: 0; color: inherit; }
  .doc-preview table { border-collapse: collapse; width: 100%; margin: 14px 0; font-size: 12.5px; }
  .doc-preview th { background: #003366; color: #fff; padding: 9px 14px; text-align: left; font-weight: 700; }
  .doc-preview td { padding: 8px 14px; border-bottom: 1px solid #e2e8f0; color: #2d3748; }
  .doc-preview tr:nth-child(even) td { background: #f8fafc; }
  .doc-preview blockquote {
    border-left: 4px solid #003366; padding: 10px 18px; margin: 14px 0;
    background: #f0f5ff; color: #1a1a2e; border-radius: 0 6px 6px 0;
  }
  .doc-preview hr { border: none; border-top: 1px solid #e2e8f0; margin: 24px 0; }
  .doc-preview ul, .doc-preview ol { color: #2d3748; padding-left: 24px; margin: 8px 0; }
  .doc-preview li { margin: 4px 0; }
  .doc-preview a { color: #0066cc; text-decoration: none; }
  .doc-preview a:hover { text-decoration: underline; }
`;

// ─── Category badges ──────────────────────────────────────────────────────────
const CATS = {
    'Técnico':   { bg: 'rgba(99,102,241,.15)',  fg: '#818cf8' },
    'Segurança': { bg: 'rgba(16,185,129,.15)',  fg: '#34d399' },
    'Negócio':   { bg: 'rgba(245,158,11,.15)',  fg: '#fbbf24' },
    'Processo':  { bg: 'rgba(239,68,68,.15)',   fg: '#f87171' },
    'Geral':     { bg: 'rgba(148,163,184,.15)', fg: '#94a3b8' },
};
const catStyle = (c) => CATS[c] || CATS['Geral'];

// ─── Main Component ───────────────────────────────────────────────────────────
export default function DocumentsSection() {
    const [docs, setDocs]           = useState([]);
    const [selected, setSelected]   = useState(null);
    const [mode, setMode]           = useState('empty'); // 'empty' | 'view' | 'edit' | 'new'
    const [editContent, setEditContent] = useState('');
    const [editTitle, setEditTitle] = useState('');
    const [editCat, setEditCat]     = useState('Geral');
    const [dragging, setDragging]   = useState(false);
    const [uploadMsg, setUploadMsg] = useState(null); // { type, text }
    const [pdfLoading, setPdfLoading] = useState(false);
    const [loading, setLoading] = useState(true);
    const fileInputRef              = useRef();

    // ── Load notes from backend ──────────────────────────────────────────────
    const loadNotes = useCallback(async () => {
        setLoading(true);
        try {
            const res = await apiFetch('/api/notes');
            if (!res.ok) throw new Error('Falha ao carregar documentos');
            setDocs(await res.json());
        } catch (e) {
            toast.error('Não foi possível carregar seus documentos.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { loadNotes(); }, [loadNotes]);

    // ── File reader ──────────────────────────────────────────────────────────
    const readFile = useCallback((file) => {
        const ext = file.name.split('.').pop().toLowerCase();
        if (!['md', 'txt', 'markdown'].includes(ext)) {
            setUploadMsg({ type: 'error', text: `Formato não suportado: .${ext}. Use .md ou .txt` });
            return;
        }
        const reader = new FileReader();
        reader.onload = async (e) => {
            const content = e.target.result;
            const title = file.name.replace(/\.(md|txt|markdown)$/i, '').replace(/[-_]/g, ' ');
            try {
                const res = await apiFetch('/api/notes', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ title, category: 'Geral', content, file_name: file.name }),
                });
                if (!res.ok) throw new Error('Falha ao salvar documento');
                const newDoc = await res.json();
                setDocs(prev => [newDoc, ...prev]);
                setSelected(newDoc);
                setMode('view');
                setUploadMsg({ type: 'success', text: `"${file.name}" importado com sucesso!` });
                setTimeout(() => setUploadMsg(null), 3000);
            } catch (err) {
                setUploadMsg({ type: 'error', text: 'Erro ao salvar o documento no servidor.' });
            }
        };
        reader.readAsText(file, 'UTF-8');
    }, []);

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        setDragging(false);
        [...e.dataTransfer.files].forEach(readFile);
    }, [readFile]);

    const handleFileInput = (e) => {
        [...e.target.files].forEach(readFile);
        e.target.value = '';
    };

    // ── CRUD ─────────────────────────────────────────────────────────────────
    const startNew = () => {
        setSelected(null);
        setEditTitle('Novo Documento');
        setEditContent('# Título\n\nEscreva aqui em **Markdown**.\n\n## Seção\n\n- Item 1\n- Item 2\n');
        setEditCat('Geral');
        setMode('new');
    };

    const startEdit = () => {
        setEditTitle(selected.title);
        setEditContent(selected.content);
        setEditCat(selected.category);
        setMode('edit');
    };

    const save = async () => {
        try {
            if (mode === 'new') {
                const res = await apiFetch('/api/notes', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ title: editTitle, category: editCat, content: editContent }),
                });
                if (!res.ok) throw new Error('Falha ao criar documento');
                const doc = await res.json();
                setDocs(prev => [doc, ...prev]);
                setSelected(doc);
            } else {
                const res = await apiFetch(`/api/notes/${selected.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ title: editTitle, category: editCat, content: editContent, file_name: selected.fileName }),
                });
                if (!res.ok) throw new Error('Falha ao atualizar documento');
                const updated = await res.json();
                setDocs(prev => prev.map(d => d.id === selected.id ? updated : d));
                setSelected(updated);
            }
            setMode('view');
        } catch (e) {
            toast.error('Não foi possível salvar o documento.');
        }
    };

    const [pendingDeleteId, setPendingDeleteId] = useState(null);

    const del = (id) => setPendingDeleteId(id);

    const confirmDelete = async () => {
        const id = pendingDeleteId;
        setPendingDeleteId(null);
        try {
            const res = await apiFetch(`/api/notes/${id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error('Falha ao excluir documento');
            setDocs(prev => prev.filter(d => d.id !== id));
            if (selected?.id === id) { setSelected(null); setMode('empty'); }
        } catch (e) {
            toast.error('Não foi possível excluir o documento.');
        }
    };

    const downloadPDF = async () => {
        if (pdfLoading) return;
        const html = mdToHtmlString(selected.content);
        if (window.html2canvas && window.jspdf) {
            await downloadAsPDF(selected.title, html, setPdfLoading);
        } else {
            toast.warn('Geração de PDF indisponível no momento — baixando como HTML (abra e use Ctrl+P > Salvar como PDF).');
            // Fallback: download styled HTML file (open in browser → Ctrl+P → Save PDF)
            const date = new Date().toLocaleDateString('pt-BR', { day:'2-digit', month:'long', year:'numeric' });
            const blob = new Blob([`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>${selected.title}</title><style>${PDF_CSS}</style></head><body><div class="doc-header"><h1>${selected.title}</h1><div class="meta">Gerado em ${date}</div></div>${html}</body></html>`], { type: 'text/html' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `${selected.title.replace(/[^a-z0-9\s]/gi,'').trim()}.html`;
            a.click();
        }
    };

    // ─────────────────────────────────────────────────────────────────────────
    return (
        <div style={{ display:'flex', gap:20, height:'calc(100vh - 40px)', overflow:'hidden' }}>
            <style>{PREVIEW_STYLES}</style>

            {/* ── LEFT: list + upload ── */}
            <div style={{
                width:280, flexShrink:0,
                background:'var(--bg-card)', backdropFilter:'blur(20px)',
                border:'1px solid var(--border)', borderRadius:16,
                display:'flex', flexDirection:'column', overflow:'hidden',
            }}>
                {/* Header */}
                <div style={{ padding:'16px 14px 12px', borderBottom:'1px solid var(--border)' }}>
                    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:10 }}>
                        <div style={{ display:'flex', alignItems:'center', gap:7 }}>
                            <BookOpen size={15} color="var(--accent-indigo)" />
                            <span style={{ fontWeight:700, fontSize:14 }}>Documentos</span>
                        </div>
                        <span style={{
                            background:'rgba(99,102,241,.15)', color:'#818cf8',
                            borderRadius:20, padding:'2px 8px', fontSize:11, fontWeight:700,
                        }}>{docs.length}</span>
                    </div>

                    {/* Upload drop zone */}
                    <div
                        onDragOver={e => { e.preventDefault(); setDragging(true); }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={handleDrop}
                        onClick={() => fileInputRef.current.click()}
                        style={{
                            border: `2px dashed ${dragging ? 'var(--accent-indigo)' : 'var(--border)'}`,
                            borderRadius:10, padding:'14px 10px', textAlign:'center',
                            cursor:'pointer', marginBottom:8, transition:'all .2s',
                            background: dragging ? 'rgba(99,102,241,.08)' : 'transparent',
                        }}
                    >
                        <Upload size={18} color={dragging ? 'var(--accent-indigo)' : 'var(--text-muted)'}
                            style={{ marginBottom:4 }} />
                        <div style={{ fontSize:11, color:'var(--text-muted)', lineHeight:1.4 }}>
                            Arraste <strong style={{color:'var(--text-secondary)'}}>arquivos .md</strong> aqui<br/>
                            ou clique para selecionar
                        </div>
                        <input
                            ref={fileInputRef} type="file" multiple
                            accept=".md,.txt,.markdown"
                            style={{ display:'none' }}
                            onChange={handleFileInput}
                        />
                    </div>

                    {/* Upload feedback */}
                    {uploadMsg && (
                        <div style={{
                            display:'flex', alignItems:'center', gap:6, padding:'6px 10px',
                            borderRadius:8, fontSize:11, marginBottom:8,
                            background: uploadMsg.type === 'success' ? 'rgba(16,185,129,.12)' : 'rgba(239,68,68,.12)',
                            color: uploadMsg.type === 'success' ? '#34d399' : '#f87171',
                            border: `1px solid ${uploadMsg.type === 'success' ? 'rgba(16,185,129,.25)' : 'rgba(239,68,68,.25)'}`,
                        }}>
                            {uploadMsg.type === 'success'
                                ? <CheckCircle size={12} />
                                : <AlertCircle size={12} />}
                            {uploadMsg.text}
                        </div>
                    )}

                    {/* New doc button */}
                    <button onClick={startNew} style={{
                        width:'100%', padding:'7px 0',
                        background:'linear-gradient(135deg, var(--accent-indigo), var(--accent-purple))',
                        border:'none', borderRadius:8, color:'white',
                        fontSize:12, fontWeight:700, cursor:'pointer',
                        display:'flex', alignItems:'center', justifyContent:'center', gap:5,
                    }}>
                        <Plus size={13} /> Criar do zero
                    </button>
                </div>

                {/* Document list */}
                <div style={{ overflowY:'auto', flex:1, padding:'8px' }}>
                    {loading && (
                        <div style={{ color:'var(--text-muted)', fontSize:12, textAlign:'center', padding:'28px 12px' }}>
                            Carregando documentos...
                        </div>
                    )}
                    {!loading && docs.length === 0 && (
                        <div style={{ color:'var(--text-muted)', fontSize:12, textAlign:'center', padding:'28px 12px', lineHeight:1.5 }}>
                            Nenhum documento ainda.<br/>Faça upload de um <strong>.md</strong> ou crie do zero.
                        </div>
                    )}
                    {docs.map(doc => (
                        <div key={doc.id} onClick={() => { setSelected(doc); setMode('view'); }}
                            style={{
                                padding:'10px 11px', borderRadius:10, cursor:'pointer', marginBottom:4,
                                background: selected?.id === doc.id
                                    ? 'linear-gradient(135deg, rgba(99,102,241,.2), rgba(139,92,246,.12))'
                                    : 'transparent',
                                border: selected?.id === doc.id
                                    ? '1px solid rgba(99,102,241,.4)'
                                    : '1px solid transparent',
                                transition:'all .15s',
                            }}
                        >
                            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:6 }}>
                                <div style={{ display:'flex', alignItems:'flex-start', gap:7 }}>
                                    <FileText size={13} color="var(--accent-indigo)" style={{ marginTop:2, flexShrink:0 }} />
                                    <span style={{ fontSize:12.5, fontWeight:500, lineHeight:1.4 }}>{doc.title}</span>
                                </div>
                                <button onClick={e => { e.stopPropagation(); del(doc.id); }}
                                    aria-label={`Excluir documento ${doc.title}`}
                                    style={{ background:'none', border:'none', cursor:'pointer', color:'var(--text-muted)', padding:2, flexShrink:0 }}>
                                    <Trash2 size={11} />
                                </button>
                            </div>
                            <div style={{ display:'flex', gap:5, marginTop:6, paddingLeft:20 }}>
                                <span style={{
                                    fontSize:10, fontWeight:700, padding:'1px 7px', borderRadius:10,
                                    background: catStyle(doc.category).bg, color: catStyle(doc.category).fg,
                                }}>{doc.category}</span>
                                <span style={{ fontSize:10, color:'var(--text-muted)' }}>{doc.date}</span>
                                {doc.fileName && (
                                    <span style={{ fontSize:10, color:'var(--text-muted)', opacity:.6 }}>.md</span>
                                )}
                                {doc.indexed !== null && doc.indexed !== undefined && (
                                    <span title={doc.indexed ? 'Indexado - o chat pode responder sobre esta nota' : 'Ainda não indexado para busca/chat'}
                                        style={{
                                            display:'inline-flex', alignItems:'center', gap:3, fontSize:9,
                                            color: doc.indexed ? '#34d399' : 'var(--text-muted)', opacity: doc.indexed ? 1 : .7,
                                        }}>
                                        <Database size={9} /> {doc.indexed ? 'Indexado' : 'Não indexado'}
                                    </span>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* ── RIGHT: viewer / editor ── */}
            <div style={{
                flex:1,
                background:'var(--bg-card)', backdropFilter:'blur(20px)',
                border:'1px solid var(--border)', borderRadius:16,
                display:'flex', flexDirection:'column', overflow:'hidden',
            }}>

                {/* Toolbar */}
                {mode !== 'empty' && (
                    <div style={{
                        padding:'10px 18px', borderBottom:'1px solid var(--border)',
                        display:'flex', alignItems:'center', justifyContent:'space-between',
                        background:'var(--bg-card)', flexShrink:0,
                    }}>
                        {/* Left: title / inputs */}
                        {mode === 'view' ? (
                            <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                                <span style={{ fontWeight:700, fontSize:15 }}>{selected?.title}</span>
                                <span style={{
                                    fontSize:11, fontWeight:700, padding:'2px 8px', borderRadius:10,
                                    background: catStyle(selected?.category).bg,
                                    color: catStyle(selected?.category).fg,
                                }}>{selected?.category}</span>
                            </div>
                        ) : (
                            <div style={{ display:'flex', alignItems:'center', gap:8, flex:1, marginRight:12 }}>
                                <input value={editTitle} onChange={e => setEditTitle(e.target.value)}
                                    style={inputStyle()} placeholder="Título do documento" />
                                <select value={editCat} onChange={e => setEditCat(e.target.value)} style={selectStyle()}>
                                    {Object.keys(CATS).map(c => <option key={c}>{c}</option>)}
                                </select>
                            </div>
                        )}

                        {/* Right: actions */}
                        <div style={{ display:'flex', gap:7, flexShrink:0 }}>
                            {mode === 'view' ? (
                                <>
                                    <Btn variant="ghost" onClick={startEdit}><Edit3 size={12} /> Editar</Btn>
                                    <Btn variant="primary" onClick={downloadPDF} disabled={pdfLoading}>
                                        <Download size={12} />
                                        {pdfLoading ? 'Gerando...' : 'Download PDF'}
                                    </Btn>
                                </>
                            ) : (
                                <>
                                    <Btn variant="ghost" onClick={() => setMode(selected ? 'view' : 'empty')}>Cancelar</Btn>
                                    <Btn variant="primary" onClick={save}>Salvar</Btn>
                                </>
                            )}
                        </div>
                    </div>
                )}

                {/* Content */}
                <div style={{ flex:1, overflow:'auto', display:'flex', background: mode === 'view' ? '#f0f2f5' : 'transparent' }}>

                    {/* Empty state */}
                    {mode === 'empty' && (
                        <div style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:14, color:'var(--text-muted)' }}>
                            <Upload size={52} style={{ opacity:.2 }} />
                            <div style={{ textAlign:'center', fontSize:14, lineHeight:1.6 }}>
                                <strong style={{ display:'block', color:'var(--text-secondary)', marginBottom:4 }}>
                                    Nenhum documento selecionado
                                </strong>
                                Faça upload de um arquivo <code style={{ fontSize:12, background:'rgba(255,255,255,.06)', padding:'1px 5px', borderRadius:4 }}>.md</code> no painel esquerdo<br/>
                                ou crie um novo documento do zero.
                            </div>
                        </div>
                    )}

                    {/* VIEW — document paper look */}
                    {mode === 'view' && selected && (
                        <div style={{ flex:1, display:'flex', justifyContent:'center', padding:'24px', overflowY:'auto' }}>
                            <div style={{
                                width:'100%', maxWidth:860,
                                background:'#ffffff',
                                borderRadius:8,
                                boxShadow:'0 4px 24px rgba(0,0,0,0.15)',
                                overflow:'hidden',
                            }}>
                                {/* Doc header bar */}
                                <div style={{
                                    background:'linear-gradient(135deg, #003366 0%, #005599 100%)',
                                    padding:'24px 36px', color:'white',
                                }}>
                                    <div style={{ fontSize:20, fontWeight:700, marginBottom:4 }}>{selected.title}</div>
                                    <div style={{ fontSize:11, opacity:.8 }}>
                                        {selected.date} &nbsp;·&nbsp; {selected.category}
                                        {selected.fileName && <span> &nbsp;·&nbsp; {selected.fileName}</span>}
                                    </div>
                                </div>
                                {/* Markdown content */}
                                <div className="doc-preview">
                                    <ReactMarkdown>
                                        {selected.content}
                                    </ReactMarkdown>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* EDIT — split pane */}
                    {(mode === 'edit' || mode === 'new') && (
                        <div style={{ flex:1, display:'flex' }}>
                            {/* Editor */}
                            <div style={{ flex:1, display:'flex', flexDirection:'column', borderRight:'1px solid var(--border)' }}>
                                <div style={paneHeader()}><Edit3 size={11} /> MARKDOWN</div>
                                <textarea
                                    value={editContent}
                                    onChange={e => setEditContent(e.target.value)}
                                    spellCheck={false}
                                    style={{
                                        flex:1, background:'transparent', border:'none', outline:'none',
                                        color:'var(--text-primary)', fontSize:12.5, padding:'16px 18px',
                                        resize:'none', fontFamily:"'Roboto Mono','Consolas',monospace",
                                        lineHeight:1.75,
                                    }}
                                    placeholder="Escreva em Markdown..."
                                />
                            </div>
                            {/* Preview */}
                            <div style={{ flex:1, display:'flex', flexDirection:'column', background:'#f0f2f5', overflow:'auto' }}>
                                <div style={paneHeader()}><Eye size={11} /> PREVIEW</div>
                                <div style={{ flex:1, overflowY:'auto', padding:'16px' }}>
                                    <div style={{ background:'#fff', borderRadius:8, boxShadow:'0 2px 12px rgba(0,0,0,.1)', overflow:'hidden' }}>
                                        <div style={{ background:'linear-gradient(135deg,#003366,#005599)', padding:'14px 22px', color:'white', fontSize:13, fontWeight:700 }}>
                                            {editTitle}
                                        </div>
                                        <div className="doc-preview" style={{ padding:'20px 24px' }}>
                                            <ReactMarkdown>{editContent}</ReactMarkdown>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <ConfirmDialog
                open={!!pendingDeleteId}
                title="Excluir documento"
                message="Tem certeza que deseja excluir este documento? Essa ação não pode ser desfeita."
                danger
                confirmLabel="Excluir"
                onConfirm={confirmDelete}
                onCancel={() => setPendingDeleteId(null)}
            />
        </div>
    );
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function Btn({ children, onClick, variant = 'ghost', disabled = false }) {
    return (
        <button onClick={onClick} disabled={disabled} style={{
            display:'flex', alignItems:'center', gap:5,
            padding:'6px 13px', borderRadius:8, fontSize:12, fontWeight:600,
            cursor: disabled ? 'not-allowed' : 'pointer',
            border:'none', transition:'all .15s',
            opacity: disabled ? 0.6 : 1,
            ...(variant === 'primary'
                ? { background:'linear-gradient(135deg,#003366,#005599)', color:'#fff' }
                : { background:'var(--bg-card-hover)', border:'1px solid var(--border)', color:'var(--text-secondary)' }),
        }}>{children}</button>
    );
}
function inputStyle() {
    return {
        background:'var(--bg-card-hover)', border:'1px solid var(--border)', borderRadius:8,
        padding:'6px 12px', color:'var(--text-primary)', fontSize:13, fontWeight:600,
        flex:1, outline:'none', fontFamily:'inherit',
    };
}
function selectStyle() {
    return {
        background:'var(--bg-card-hover)', border:'1px solid var(--border)', borderRadius:8,
        padding:'6px 10px', color:'var(--text-primary)', fontSize:12,
        outline:'none', cursor:'pointer', fontFamily:'inherit',
    };
}
function paneHeader() {
    return {
        padding:'6px 14px', borderBottom:'1px solid var(--border)',
        fontSize:10, color:'var(--text-muted)', fontWeight:700, letterSpacing:1,
        flexShrink:0, display:'flex', alignItems:'center', gap:6,
    };
}
