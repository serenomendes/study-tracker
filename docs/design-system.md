# Design System — Study Tracker (Aprendendo Tecnologia)

## 1. Visão e Propósito
O **Study Tracker** é um *workspace* técnico de conhecimento ancorado em playlists e aulas do YouTube, projetado para evoluir de um rastreador de progresso para um caderno de engenharia com:
- Anotações em Markdown e fórmulas matemáticas (LaTeX) com *timestamps* clicáveis.
- Cards de lembretes (fórmulas e conceitos) para consulta rápida e revisão ativa.
- Acervo de documentos e links complementares por aula/playlist, preparado para indexação RAG e *insights* com citações verificáveis.

A identidade visual parte da marca **Aprendendo Tecnologia** (azul-marinho profundo como âncora, ciano como ação principal e superfícies claras de alta legibilidade para leitura prolongada).

## 2. Tokens Visuais (Base CSS / Tailwind v4)

@theme {
  /* Cores da marca e superfícies */
  --color-brand-navy: #0f2942;
  --color-brand-cyan: #0284c7;
  --color-brand-cyan-hover: #0369a1;
  --color-surface-app: #f8fafc;
  --color-surface-card: #ffffff;
  --color-surface-muted: #f1f5f9;
  --color-border-subtle: #e2e8f0;

  /* Texto */
  --color-text-primary: #0f172a;
  --color-text-secondary: #475569;
  --color-text-muted: #64748b;

  /* Estados semânticos */
  --color-status-success-bg: #ecfdf5;
  --color-status-success-text: #047857;
  --color-status-conflict-bg: #fffbeb;
  --color-status-conflict-text: #b45309;
  --color-status-error-bg: #fef2f2;
  --color-status-error-text: #b91c1c;

  /* Tipografia */
  --font-sans: "Inter", "Geist", system-ui, -apple-system, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;

  /* Geometria e espaçamento */
  --radius-sm: 0.375rem;
  --radius-md: 0.5rem;
  --radius-card: 0.75rem;
}

Regras tipográficas:
- Use `tabular-nums` em durações, posições de aula, contadores e percentuais.
- Evite sombras pesadas; priorize bordas de `1px` (`--color-border-subtle`) e respiro consistente.

## 3. Arquitetura de Layout (3 Zonas + Dock Contextual)

+---------------------------------------------------------------------------------+
| [Logo Aprendendo Tecnologia]  Busca global (⌘K)   [409/Sync Status]  [+ Import] |
+--------+--------------------+----------------------------------+----------------+
| Rail   | Coluna Secundária | Canvas Principal (Aula ativa)   | Dock Contextual|
| (64px) | (280–340px)        |                                  | (340–400px)    |
|        |                    | Header: Playlist > Aula + badge  | Abas:          |
| [Play] | Filtro: Todas/Nota | [Player / Resumo + timestamp]    | • Cards/Fórmulas|
| [Notas]| • 01 Intro  [N]    |                                  | • Docs (RAG)   |
| [Cards]| • 02 RLS    [N][C] | Editor Markdown + LaTeX          | • Links        |
| [Acerv]| • 03 TDD    [D]    | • Autosave: Salvo / Salvando     | • Insights IA  |
| [RAG]  | • 04 API    [L]    | • Slash: /formula /card /doc     |   [CitationChip] |
+--------+--------------------+----------------------------------+----------------+

- **Desktop (`>= 1280px`):** Rail + Coluna Secundária + Canvas + Dock colapsável.
- **Tablet (`768px–1279px`):** Rail e lista em *drawer*; Canvas central e Dock deslizante.
- **Mobile (`< 768px`):** navegação inferior compacta (`Playlists`, `Notas`, `Cards`, `Acervo`).

## 4. Componentes Essenciais e Estados
- **`ConflictBanner` (`409 / ALREADY_EXISTS`):** aviso âmbar sem sobrescrever dados, com atalho para abrir a playlist já cadastrada.
- **`SourceBadge` (RAG):** estados `Enviado`, `Indexando`, `Pronto p/ RAG` e `Falha`, com escopo (`Aula` ou `Playlist`).
- **`FormulaCard`:** modo compacto de consulta e modo de revisão (frente/verso).
- **`ResourceDock`:** documentos anexados e links externos (*Artigo*, *Repo*, *Docs*, *Vídeo*) com status `Lido / A ler`.
- **`CitationChip`:** âncora de evidência para respostas da IA (ex.: `Doc: Arquitetura.pdf · p. 4` ou `Nota: Aula 04`).

## 5. Fronteiras Next.js e Prontidão para Próximas Specs
- Componentes de UI permanecem *client-safe*; chamadas ao YouTube e ao Supabase com `SUPABASE_SECRET_KEY` ficam exclusivamente no servidor (`server-only`).
- Na Spec 01, os painéis de Notas, Cards, Acervo e RAG entram como slots/estados vazios com CTA para `02-lesson-notes`, `03-formula-cards`, `04-sources-vault` e `05-rag-insights`.