# Spec 02 — MVP de Estudo, Grade Semanal, Evolução e Revisão (Custo Zero)

- **Status:** Planejada (pós-fechamento da Spec 01 e da leitura `GET` / migration `0003`)
- **Alvo:** Última semana de janeiro de 2027
- **Restrições:** R$ 0 (sem banco vetorial pago, sem storage binário de PDFs, sem agentes em background), fronteira `server-only`, Supabase com RLS e TDD (Red/Green/Refactor).

---

## 1. Escopo Consolidado

| ID | Entrega | Prioridade | Dependência |
| :--- | :--- | :---: | :--- |
| **F1** | Progresso da aula (`pending`, `in_progress`, `completed`), `last_position_seconds` e `study_sessions` | P0 | Migration `0003` aplicada + UI Passo 3 |
| **F2** | Notas Markdown por aula, timestamps clicáveis `[mm:ss]` e links de recursos (PDF/Drive) | P1 | F1 |
| **F3** | Metas de estudo ("para quê"), grade semanal simples e visão **Hoje** | P1 | F1 |
| **F4** | Dashboard de evolução (`%` concluído, horas/7d, streak e previsão de término) | P1 | F1 + F3 |
| **F5** | Motor determinístico de sugestões (revisão `D+7`/`D+14`/`D+30` + próxima aula) | P2 | F1 + F2 |

**Fora de escopo:** RAG vetorial/`pgvector`, upload de PDFs no Supabase Storage, agentes autônomos, sincronização com Google Agenda e hidratação de `channel_title` (permanece `null`).

---

## 2. Regras de Negócio e Transições

### F1 — Progresso e Sessões
- Uma aula inicia como `pending`.
- Qualquer atualização de `last_position_seconds > 0` ou início de sessão move automaticamente `pending -> in_progress`.
- Marcar como `completed` grava `completed_at` (ISO UTC); reabrir para `pending` ou `in_progress` limpa `completed_at`.
- `last_position_seconds` deve ser inteiro `>= 0`; se `duration_seconds` existir, truncar no teto da duração.
- Cada sessão em `study_sessions` registra `lesson_id`, `started_at`, `ended_at` e `duration_seconds >= 0` (com validação server-side).

### F2 — Caderno por Timestamp (Notas 1:N), Deep Link e Recursos
- Cada aula pode ter **0 ou N notas** (`lesson_notes`), permitindo notas ancoradas no vídeo (`timestamp_seconds >= 0`) e notas gerais da aula (`timestamp_seconds: null`).
- Ao iniciar uma nota com o player ativo, o sistema **pausa o vídeo** e captura o segundo atual (`Math.floor(getCurrentTime())`). Não há *autoplay* forçado ao salvar; o usuário retoma quando quiser.
- **Deep link:** abrir `/lessons/[id]?t=185` (ou navegar de outra tela clicando numa nota) seleciona a aula e executa `seekTo(185)` assim que o player estiver pronto.
- **Sincronia na revisão:** durante a reprodução, o painel de notas destaca/rola automaticamente a nota mais próxima do instante atual dentro da janela configurada (ex.: `0..5s` após o timestamp ou `±2s` no *seek*).
- **Recursos da aula:** mantêm `{ title, url, kind }` (`pdf`, `link`, `repo`, `doc`), sem upload binário no MVP.

#### Tabela `lesson_notes` (1:N — migration `0004`)
- `id uuid primary key default gen_random_uuid()`
- `lesson_id uuid not null references lessons(id) on delete cascade`
- `timestamp_seconds integer null check (timestamp_seconds >= 0)`
- `content_md text not null check (char_length(trim(content_md)) > 0)`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`
- Índice sugerido: `(lesson_id, timestamp_seconds nulls last, created_at asc)`.

#### Rotas `server-only` de notas
- `GET /api/lessons/[id]/notes` -> `{ items: LessonNoteDto[] }` (ordenadas por `timestamp_seconds` asc, `nulls last`, depois `created_at`).
- `GET /api/notes?playlistId=<uuid>&lessonId?=<uuid>&q?=<texto>&limit?=<1..100>&cursor?=<token>` lista notas da trilha ou de uma aula; retorna `{ playlistId, scope, totalCount, nextCursor, items: PlaylistNoteDto[] }`. O cursor opaco base64url representa `(lessonPosition, timestampSeconds, createdAt, id)` para paginação estável; a ordenação é por posição da aula, timestamp ascendente com nulos por último, criação e ID.
- `POST /api/lessons/[id]/notes` -> `{ contentMd, timestampSeconds?: number | null }` -> `201`.
- `PATCH /api/notes/[noteId]` -> `{ contentMd?, timestampSeconds?: number | null }` -> `200`.
- `DELETE /api/notes/[noteId]` -> `200` / `204`.
- Query inválida retorna `400`; playlist ou aula fora do escopo retorna `404`; erros internos retornam `500` mascarado.
- Ao criar ou editar uma nota, marcadores `#topico` e `@referencia` são extraídos do Markdown e sincronizados com `topics`/`note_topics`; URLs, e-mails e código inline ou fenced são ignorados. A sincronização substitui os vínculos anteriores da nota de forma idempotente; apagar a nota remove os vínculos via `ON DELETE CASCADE`.

### F3 — Metas e Grade Semanal ("Hoje")
- Uma **meta** (`study_goals`) agrupa o "para quê" (ex.: *Backend*, *Concurso*) e pode vincular uma ou mais playlists.
- A **grade semanal** (`weekly_plan_blocks`) define blocos simples por `day_of_week` (0–6), `target_minutes` e `goal_id` (ou `playlist_id` opcional).
- A visão **Hoje** exibe: (1) blocos agendados para o dia da semana atual, (2) aulas `in_progress` para retomada imediata, (3) próximas aulas `pending` dentro da meta.
- Revisões vencem deterministicamente em `1`, `3`, `7`, `14` e `30` dias após `completed_at`; um `last_reviewed_at` posterior ao marco considera esse marco revisado.
- A fila prioriza retomadas (`in_progress`, com a sessão mais antiga primeiro), revisões vencidas e depois aulas `pending`.
- `GET /api/today-queue?playlistId=<uuid>` usa a playlist solicitada quando ela existe; caso contrário, usa a playlist da sessão mais recente, desempata sessões simultâneas por `lessons.updated_at` e, sem atividade registrada, inclui pendentes de todas as playlists ordenadas por posição e criação.
- Cada item da fila inclui `lessonId`, `playlistId`, `title`, `progressStatus`, `lastPositionSeconds`, `reason` e `deepLinkUrl`; posições salvas positivas entram no deep link como `?t=<segundos>`.
- A meta global configurável mantém alvos positivos de minutos por dia e semana. O progresso agrega sessões pela data UTC e pela semana UTC iniciada na segunda-feira.

### F4 — Dashboard de Evolução
- `% concluído`: `aulas completed / total de aulas` (se total = 0, retornar `0`).
- **Horas na semana:** soma de `duration_seconds` em `study_sessions` nos últimos 7 dias / 3600.
- **Streak:** dias consecutivos com pelo menos 1 sessão `>= 60s` ou 1 aula marcada como `completed`.
- **Previsão de término:** `tempo restante estimado / média diária dos últimos 7 dias` (retornar `null` se média = 0).

### F5 — Sugestões Determinísticas (0 LLM)
- Aulas `completed` com `completed_at` há `7`, `14` ou `30` dias (sem revisão posterior registrada) entram na fila de **Revisão de Hoje**.
- Se o usuário tem tempo restante no bloco do dia, sugerir a próxima aula `pending` cuja `duration_seconds` caiba nesse tempo.

---

## 3. Modelo de Dados Mínimo (Migrations *forward-only*)

> Todas as tabelas mantêm RLS habilitado, `anon`/`authenticated`/`public` revogados e acesso mínimo ao `service_role` via rotas `server-only`.

- **Extensão de `lessons` (migration `0004`):**
  - `progress_status text not null default 'pending'` (`check in ('pending', 'in_progress', 'completed')`)
  - `last_position_seconds integer not null default 0 check (last_position_seconds >= 0)`
  - `completed_at timestamptz null`
  - `last_reviewed_at timestamptz null`
- **Nova tabela `lesson_notes`:** `lesson_id uuid primary key references lessons(id) on delete cascade`, `content_md text not null default ''`, `updated_at timestamptz not null default now()`.
- **Nova tabela `lesson_resources`:** `id uuid pk`, `lesson_id uuid fk cascade`, `title text`, `url text`, `kind text`, `created_at timestamptz`.
- **Nova tabela `study_goals`:** `id uuid pk`, `title text not null`, `description text`, `target_date date null`, `created_at timestamptz`.
- **Nova tabela `weekly_plan_blocks`:** `id uuid pk`, `goal_id uuid fk cascade`, `playlist_id uuid null fk set null`, `day_of_week smallint check (0..6)`, `target_minutes integer check (> 0)`.
- **Reuso de `study_sessions` (já existente na `0001`):** garantir `GRANT SELECT, INSERT, UPDATE` mínimo para `service_role` na migration `0004`.
- **Migration `0006` (F3):** adicionar `lessons.updated_at` com atualização automática e a tabela singleton `weekly_study_goals` para os alvos diários/semanais; RLS permanece habilitado e o acesso fica restrito ao `service_role`.

---

## 4. Contratos de API (`server-only`)

| Método / Rota | Entrada | Retorno `200/201` | Erros |
| :--- | :--- | :--- | :--- |
| `GET /api/lessons/[id]/progress` | — | `{ lessonId, status, lastPositionSeconds, completedAt }` | `400`, `404`, `500` |
| `PATCH /api/lessons/[id]/progress` | `{ status?, lastPositionSeconds? }` | `{ lessonId, status, lastPositionSeconds, completedAt }` | `400`, `404`, `500` |
| `POST /api/study-sessions` | `{ lessonId, durationSeconds, startedAt?, endedAt? }` | `{ id, lessonId, durationSeconds, startedAt }` | `400`, `404`, `500` |
| `GET /api/today-queue?playlistId=<uuid>` | — | `{ items, goalProgress }` | `500` |
| `GET /api/weekly-goal` | — | `{ goal, progress }` | `500` |
| `PUT /api/weekly-goal` | `{ dailyTargetMinutes, weeklyTargetMinutes }` | `{ goal, progress }` | `400`, `500` |
| `GET / PUT /api/lessons/[id]/note` | `{ contentMd }` | `{ lessonId, contentMd, updatedAt }` | `400`, `404`, `500` |
| `GET / POST / DELETE /api/lessons/[id]/resources` | `{ title, url, kind }` | lista ou item criado | `400`, `404`, `500` |
| `GET / POST /api/goals` | `{ title, description?, targetDate? }` | metas com `%` concluído | `400`, `500` |
| `GET / POST / DELETE /api/plan/blocks` | `{ goalId, playlistId?, dayOfWeek, targetMinutes }` | blocos semanais | `400`, `404`, `500` |
| `GET /api/dashboard/summary` | — | `{ todayBlocks, resumeLessons, dueReviews, weekHours, streakDays, completionByPlaylist }` | `500` |

*Todos os handlers retornam erro mascarado (`{ code: "INTERNAL_ERROR" }`) em falhas do Supabase, sem vazar SQL ou segredos.*

---

## 5. Critérios de Aceite (TDD)

### Unitários / Domínio
- [ ] Transições de status (`pending -> in_progress -> completed -> in_progress`) atualizam e limpam `completed_at` corretamente.
- [ ] `last_position_seconds` nunca fica negativo e respeita o teto de `duration_seconds`.
- [ ] Parser de timestamps reconhece `[mm:ss]` e `[hh:mm:ss]` e ignora formatos inválidos.
- [ ] Cálculo de `%`, `weekHours`, `streakDays` e previsão de término trata divisão por zero e lista vazia.
- [ ] Motor de revisão seleciona corretamente aulas em `D+7`, `D+14` e `D+30` sem duplicar itens já revisados.

### Segurança / SQL
- [ ] Migration `0004` mantém `anon`, `authenticated` e `public` revogados em todas as tabelas.
- [ ] Nenhum módulo `src/infra/` ou `SUPABASE_SECRET_KEY` é importado em componentes client.

### UI (`workspace-shell`)
- [ ] Usuário marca aula como concluída, recarrega a página e o estado + minuto permanecem.
- [ ] Visão **Hoje** exibe blocos do dia, retomada e sugestões de revisão sem exigir múltiplas ferramentas.