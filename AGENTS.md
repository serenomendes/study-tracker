<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# AGENTS.md

## Regras de Git e Fluxo
- **PROIBIDO** fazer commit ou push direto na branch `main`.
- Toda tarefa deve ser feita em uma branch própria (`feat/<spec>`, `fix/<desc>`, `docs/<desc>`).
- Só considere a tarefa pronta após `npm run lint`, `npm run typecheck` e `npm test` passarem localmente.

## Fluxo Spec-Driven + TDD
1. Leia a spec correspondente em `docs/specs/` antes de escrever qualquer código.
2. Primeiro escreva/atualize os testes unitários em `tests/unit/` e apresente-os para revisão.
3. Somente após aprovação dos testes, implemente o código mínimo em `src/domain/` para fazê-los passar.
4. Não altere testes aprovados sem autorização explícita.

## Arquitetura
- Mantenha regras de negócio puras e testáveis em `src/domain/` (sem importar Supabase ou Next.js).
- Isole chamadas externas (Supabase, YouTube Data API) em `src/infra/`.