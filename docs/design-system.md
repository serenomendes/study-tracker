# Design System — Aprendendo Tecnologia (study-tracker V1)

## Tokens de Cor
- `--brand-ink: #002537;` (títulos, ícones principais, bordas de alto contraste)
- `--brand-primary: #066E9A;` (CTAs primários, links ativos, indicadores de trilha)
- `--brand-accent: #54C3F0;` (destaques, chips/badges de `#`/`@`, foco de teclado)
- `--surface-canvas: #F7FAFC;` (fundo principal claro, uso preferencial da marca)
- `--surface-card: #FFFFFF;` (cards, painéis, superfícies de leitura)
- `--surface-subtle: #EBF3F7;` (faixas secundárias, cabeçalhos de lista)
- `--border-subtle: #CBDCE6;` (divisores e contornos)

## Tipografia
- Fonte principal: `Kanit` (via `next/font/google`, pesos `400`, `600` e itálico `300` quando aplicável).
- Monospace para timestamps e código: `var(--font-mono, ui-monospace, SFMono-Regular, monospace)`.
- Assinatura da marca: `APRENDENDO` em peso forte (`600`), `TECNOLOGIA` em caixa alta/itálico apenas em marca/cabeçalho institucional; notas e UI em leitura limpa.

## Regras de Aplicação no Workspace
- Manter o layout denso do `workspace-shell` e a largura da sidebar/drawer de notas.
- Preservar o botão de timestamp (`seek` sem reload) separado dos links de tópico (`/topics/[slug]`).
- Em `/topics/[slug]`, usar `--brand-accent` para chips `#`/`@` e `--brand-ink` para contraste de leitura.
- Aplicar variantes monocromáticas/negativas de `public/brand/` apenas em contextos de contraste especial.