/**
 * Modo demonstração (build com VITE_DEMO=true).
 *
 * Usado na versão publicada no GitHub Pages, que não tem backend. Responde às
 * chamadas /api/* em memória com documentos fictícios de exemplo, para quem
 * visita poder navegar pela interface. Nada sai do navegador.
 * Para a versão completa (RAG real, LLM local, bancos), rode com Docker Compose.
 */

export const DEMO = import.meta.env.VITE_DEMO === 'true';

const now = Date.now();
const day = 86400000;
const iso = (offsetDays) => new Date(now - offsetDays * day).toISOString();

const DOCS = [
    {
        file_id: 'demo-1',
        filename: 'Manual de Boas Práticas em Engenharia de Dados.pdf',
        upload_date: iso(6),
        description: 'Guia interno fictício sobre pipelines, camadas de dados e qualidade.',
        content:
            'Este manual descreve boas práticas para pipelines de dados. Recomenda-se organizar o armazenamento em camadas: ' +
            'raw (dados brutos, como chegam da origem), trusted (dados limpos e validados) e refined (dados prontos para consumo analítico). ' +
            'Toda carga deve ser idempotente e permitir reprocessamento. Cargas incrementais usam uma coluna de controle, como data de atualização. ' +
            'A qualidade dos dados deve ser monitorada com checagens de volume, nulos e duplicidade, com alertas automáticos quando um limite for violado. ' +
            'Padrões de nomenclatura: tabelas em snake_case, prefixo dt_ para datas e vl_ para valores. Evite SELECT * nas consultas de origem.',
    },
    {
        file_id: 'demo-2',
        filename: 'Relatório Trimestral de Operações - Exemplo.pdf',
        upload_date: iso(3),
        description: 'Relatório fictício com indicadores de operação logística.',
        content:
            'No trimestre, o volume de entregas cresceu 12% em relação ao trimestre anterior. O prazo médio de entrega caiu de 4,1 para 3,6 dias. ' +
            'A taxa de devoluções ficou em 2,3%, abaixo da meta de 3%. O principal gargalo identificado foi o tempo de separação no centro de distribuição, ' +
            'que responde por 38% do prazo total. Recomenda-se automatizar a conferência de pedidos e revisar a rota da região Norte, ' +
            'onde o custo por entrega é 21% maior que a média.',
    },
    {
        file_id: 'demo-3',
        filename: 'Modelo de Contrato de Prestação de Serviços.pdf',
        upload_date: iso(1),
        description: 'Modelo fictício de contrato de serviços de TI.',
        content:
            'O presente contrato tem por objeto a prestação de serviços de desenvolvimento e sustentação de software. ' +
            'O prazo de vigência é de 12 meses, renovável por igual período mediante aditivo. O pagamento será mensal, até o 10º dia útil, ' +
            'mediante emissão de nota fiscal. O nível de serviço (SLA) prevê atendimento de incidentes críticos em até 4 horas. ' +
            'A rescisão pode ocorrer por qualquer das partes com aviso prévio de 30 dias. As partes se comprometem a cumprir a LGPD no tratamento de dados pessoais.',
    },
];

let extracted = DOCS.map((d, i) => ({
    _id: `row-${i + 1}`,
    file_id: d.file_id,
    filename: d.filename,
    source_type: 'upload',
    upload_date: d.upload_date,
    data: { paginas: 3 + i, palavras: d.content.split(/\s+/).length, idioma: 'pt-BR', resumo: d.description },
}));

let notes = [
    {
        id: 'note-1',
        title: 'Pontos de atenção do relatório trimestral',
        category: 'Análise',
        date: iso(2).slice(0, 10),
        fileName: DOCS[1].filename,
        content: '- Gargalo na separação (38% do prazo)\n- Rota Norte 21% mais cara\n- Devoluções abaixo da meta',
    },
];

const translations = {};

const ANSWERS = [
    {
        match: /camada|raw|trusted|refined|medallion|arquitetura/i,
        text:
            'Segundo o **Manual de Boas Práticas em Engenharia de Dados**, os dados devem ser organizados em três camadas:\n\n' +
            '1. **raw**: dados brutos, como chegam da origem;\n2. **trusted**: dados limpos e validados;\n3. **refined**: dados prontos para consumo analítico.\n\n' +
            'O manual também recomenda cargas idempotentes, com reprocessamento.\n\n_Fonte: Manual de Boas Práticas em Engenharia de Dados.pdf_',
    },
    {
        match: /qualidade|monitor|alerta|nulo|duplic/i,
        text:
            'O manual recomenda monitorar a qualidade com checagens de **volume**, **nulos** e **duplicidade**, disparando **alertas automáticos** quando um limite for violado.\n\n' +
            '_Fonte: Manual de Boas Práticas em Engenharia de Dados.pdf_',
    },
    {
        match: /entrega|prazo|gargalo|log[ií]stic|devolu|trimestr|rota|norte/i,
        text:
            'Resumo do **Relatório Trimestral de Operações**:\n\n' +
            '- Volume de entregas: **+12%** no trimestre\n- Prazo médio: de **4,1 para 3,6 dias**\n- Devoluções: **2,3%** (meta de 3%)\n' +
            '- Principal gargalo: **tempo de separação**, que é 38% do prazo total\n- Rota Norte: custo por entrega **21% acima** da média\n\n' +
            'Recomendação do relatório: automatizar a conferência de pedidos e revisar a rota Norte.\n\n_Fonte: Relatório Trimestral de Operações - Exemplo.pdf_',
    },
    {
        match: /contrato|prazo de vig|vig[eê]ncia|rescis|pagamento|sla|lgpd/i,
        text:
            'Pontos principais do **Modelo de Contrato de Prestação de Serviços**:\n\n' +
            '- Vigência: **12 meses**, renovável por aditivo\n- Pagamento: mensal, até o **10º dia útil**\n' +
            '- SLA: incidentes críticos em até **4 horas**\n- Rescisão: aviso prévio de **30 dias**\n- Compromisso com a **LGPD**\n\n' +
            '_Fonte: Modelo de Contrato de Prestação de Serviços.pdf_',
    },
    {
        match: /sistema|servi[cç]o|sa[uú]de|status|lat[eê]ncia|banco/i,
        text:
            'Todos os serviços estão **OK**: MongoDB, Elasticsearch, Qdrant, Neo4j e Redis. A latência média do pipeline de busca está em torno de **180 ms**.\n\n' +
            '_Fonte: painel de monitoramento_',
    },
];

const FALLBACK =
    'Esta é uma **demonstração**: respondo sobre os 3 documentos de exemplo. Experimente perguntar:\n\n' +
    '- "Quais são as camadas de dados recomendadas?"\n- "Qual foi o principal gargalo do trimestre?"\n- "Qual o prazo de rescisão do contrato?"\n\n' +
    'Na versão completa, as respostas vêm de um LLM local (Ollama) com busca híbrida e reranking sobre os seus próprios PDFs.';

function json(body, status = 200) {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function streamText(text) {
    const encoder = new TextEncoder();
    const parts = text.match(/.{1,6}/gs) || [];
    const stream = new ReadableStream({
        async start(controller) {
            for (const p of parts) {
                controller.enqueue(encoder.encode(p));
                await new Promise((r) => setTimeout(r, 18));
            }
            controller.close();
        },
    });
    return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

const notAvailable = (what) =>
    json({ detail: `${what} não está disponível na demonstração. Rode a versão completa com Docker Compose.` }, 403);

function search(q) {
    const terms = q.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
    return DOCS.map((d) => {
        const text = `${d.filename} ${d.content}`.toLowerCase();
        const hits = terms.reduce((n, t) => n + (text.split(t).length - 1), 0);
        return { d, hits };
    })
        .filter((x) => x.hits > 0)
        .sort((a, b) => b.hits - a.hits)
        .map(({ d, hits }) => ({
            filename: d.filename,
            score: Math.min(0.99, 0.55 + hits * 0.08),
            content: d.content,
            metadata: { description: d.description, engines: ['elasticsearch', 'qdrant'], graph_rag_status: 'ok' },
        }));
}

export async function demoFetch(path, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const url = new URL(path, 'http://demo.local');
    const p = url.pathname;
    await new Promise((r) => setTimeout(r, 250));

    if (p === '/api/auth/me') return json({ username: 'visitante', email: 'visitante@demo', email_verified: true });

    if (p === '/api/search') return json({ hits: search(url.searchParams.get('q') || '') });

    if (p === '/api/extracted') return json(extracted);

    if (p === '/api/upload' && method === 'POST') {
        const file = options.body?.get?.('files');
        const name = file?.name || 'documento.pdf';
        extracted = [
            ...extracted,
            {
                _id: `row-${Date.now()}`,
                file_id: `up-${Date.now()}`,
                filename: name,
                source_type: 'upload',
                upload_date: new Date().toISOString(),
                data: { aviso: 'Demonstração: o arquivo não é enviado nem processado. Na versão completa ele é extraído e indexado.' },
            },
        ];
        return json({ message: 'ok' });
    }

    if (p.startsWith('/api/documents/') && method === 'DELETE') {
        const id = decodeURIComponent(p.split('/').pop());
        extracted = extracted.filter((r) => r.file_id !== id && r._id !== id);
        return json({ message: 'Removido' });
    }

    if (p === '/api/database/reset') return notAvailable('Apagar a base');
    if (p.startsWith('/api/extraction')) return notAvailable('A extração de dados de imagens');

    if (p === '/api/chat' && method === 'POST') {
        let msg = '';
        try { msg = JSON.parse(options.body).message || ''; } catch { /* corpo inválido */ }
        const hit = ANSWERS.find((a) => a.match.test(msg));
        return streamText(hit ? hit.text : FALLBACK);
    }

    if (p === '/api/monitoring/metrics') {
        return json({
            total_files: extracted.length,
            translated_files: Object.values(translations).filter((t) => t.done).length,
            image_extractions: 0,
            requests: { errors: 0 },
            latency: {
                ingestao_pdf: { avg: 0.82, count: 12 },
                embeddings: { avg: 0.21, count: 40 },
                busca_hibrida: { avg: 0.18, count: 57 },
                reranking: { avg: 0.09, count: 57 },
                resposta_llm: { avg: 1.45, count: 23 },
            },
        });
    }
    if (p === '/api/monitoring/health') {
        const ok = { status: 'ok', message: 'Operacional (demonstração)' };
        return json({ mongodb: ok, elasticsearch: ok, qdrant: ok, neo4j: ok, redis: ok });
    }
    if (p === '/api/monitoring/logs') {
        return json({
            logs: [
                { created_at: iso(0.01), query: 'principal gargalo do trimestre', model: 'llama3', latency_ms: 1380.4, total_tokens: 512 },
                { created_at: iso(0.03), query: 'camadas de dados recomendadas', model: 'llama3', latency_ms: 1122.9, total_tokens: 431 },
                { created_at: iso(0.08), query: 'prazo de rescisão do contrato', model: 'llama3', latency_ms: 964.2, total_tokens: 377 },
            ],
        });
    }

    if (p === '/api/translate/available') {
        return json(
            DOCS.map((d) => {
                const t = translations[d.file_id];
                return {
                    file_id: d.file_id,
                    filename: d.filename,
                    upload_date: d.upload_date,
                    indexed: true,
                    status: t ? (t.done ? 'completed' : 'processing') : 'pending',
                    progress: t ? (t.done ? 100 : t.progress) : 0,
                    status_msg: t?.done ? 'Tradução simulada (demonstração)' : '',
                    task_id: t?.task_id,
                };
            })
        );
    }
    if (p.startsWith('/api/translate/status/')) {
        const task = decodeURIComponent(p.split('/').pop());
        const t = Object.values(translations).find((x) => x.task_id === task);
        if (!t) return json({ detail: 'Tarefa não encontrada' }, 404);
        t.progress = Math.min(100, t.progress + 34);
        t.done = t.progress >= 100;
        return json({
            task_id: task,
            status: t.done ? 'completed' : 'processing',
            progress: t.progress,
            status_msg: t.done ? 'Tradução simulada (demonstração)' : 'Traduzindo...',
        });
    }
    if (p.startsWith('/api/translate/') && method === 'POST') {
        const id = decodeURIComponent(p.split('/').pop());
        const task_id = `task-${id}-${Date.now()}`;
        translations[id] = { task_id, progress: 0, done: false };
        return json({ task_id });
    }

    if (p === '/api/notes' && method === 'GET') return json(notes);
    if (p === '/api/notes' && method === 'POST') {
        const { file_name, ...body } = JSON.parse(options.body || '{}');
        const note = { id: `note-${Date.now()}`, date: new Date().toISOString().slice(0, 10), fileName: file_name, ...body };
        notes = [...notes, note];
        return json(note);
    }
    if (p.startsWith('/api/notes/')) {
        const id = decodeURIComponent(p.split('/').pop());
        if (method === 'DELETE') {
            notes = notes.filter((n) => n.id !== id);
            return json({ message: 'Removida' });
        }
        const { file_name, ...body } = JSON.parse(options.body || '{}');
        notes = notes.map((n) => (n.id === id ? { ...n, ...body, fileName: file_name ?? n.fileName } : n));
        return json(notes.find((n) => n.id === id) || {});
    }

    return notAvailable('Esta função');
}
