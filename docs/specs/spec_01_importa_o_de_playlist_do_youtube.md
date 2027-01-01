# Spec 01 — Importação de Playlist do YouTube

* **Status:** Rascunho
* **Responsável:** [Nome]
* **Data:** 2026-12-31
* **Issue / PR:** [#numero](link)

## 1. Objetivo e Contexto

Permitir que a pessoa usuária importe uma playlist pública do YouTube para o **study-tracker** a partir de uma URL (ou ID da playlist). O sistema deve buscar os metadados da playlist e a lista ordenada de vídeos (aulas) via YouTube Data API v3 e persistir tudo no banco de dados (Supabase), servindo como ponto de partida para o acompanhamento de progresso e sessões de estudo.

## 2. Escopo

### Dentro do escopo (MVP)

* [ ] Extrair e validar o `playlistId` a partir de URLs comuns do YouTube (`youtube.com/playlist?list=...`, `youtube.com/watch?v=...&list=...`) ou ID direto.
* [ ] Buscar metadados da playlist (título, descrição, thumbnail, canal) na YouTube Data API v3.
* [ ] Buscar todos os itens (vídeos) da playlist, lidando com paginação (`nextPageToken`) e mantendo a ordem original (`position`).
* [ ] Persistir a playlist na tabela `playlists` e suas aulas na tabela `lessons`.
* [ ] Retornar feedback claro para URL inválida, playlist privada/inexistente ou playlist já importada.

### Fora do escopo

* Sincronização automática periódica (cron/webhook) de novos vídeos adicionados à playlist.
* Importação de playlists privadas ou não listadas via OAuth do Google.
* Download ou transcrição automática de legendas/vídeos.
* Reordenação manual de aulas dentro da aplicação.

## 3. Regras de Negócio

1. **RN-01 (Extração e validação):** Aceitar apenas URLs válidas do YouTube contendo o parâmetro `list=` (ou o próprio ID da playlist, composto por caracteres alfanuméricos, `_` e `-`). Entradas vazias ou de outros domínios devem ser rejeitadas antes de chamar a API externa.
2. **RN-02 (Duplicidade):** Não permitir duplicar a mesma playlist (`youtube_playlist_id` único). Caso a playlist já exista, retornar erro semântico de conflito (`409 / ALREADY_EXISTS`) com o ID da playlist existente para redirecionamento. Uma violação de unique constraint do Postgres (`23505`) decorrente de corrida deve ser mapeada para o mesmo conflito. Não fazer upsert nem sobrescrever registros existentes.
3. **RN-03 (Ordem das aulas):** Cada vídeo salvo em `lessons` deve preservar a posição original (`position`) retornada pela API do YouTube.
4. **RN-04 (Vídeos indisponíveis):** Vídeos marcados como `"Private video"` ou `"Deleted video"` na playlist devem ser ignorados sem quebrar a importação. As aulas restantes mantêm a posição original retornada pelo YouTube, inclusive com lacunas; não reindexar.
5. **RN-05 (Atomicidade lógica):** Se a busca dos itens falhar no meio da paginação, não iniciar persistência. Se o insert de `lessons` falhar após criar a playlist, tentar remover a playlist recém-criada (com exclusão em cascata das aulas) e retornar erro sem deixar uma playlist órfã.

## 4. Contrato Técnico

### Entrada / Saída (API ou Server Action)

* **Endpoint / Ação:** `POST /api/playlists/import` (ou Server Action `importPlaylistAction(formData)`)
* **Entrada esperada:**

```ts
type ImportPlaylistInput = {
  urlOrId: string; // Ex.: "https://www.youtube.com/playlist?list=PL..."
};
```

* **Saída de sucesso (`201 Created`):**

```ts
type ImportPlaylistOutput = {
  playlist: {
    id: string;
    youtubePlaylistId: string;
    title: string;
    channelTitle: string | null;
    thumbnailUrl: string | null;
    totalLessons: number;
  };
};
```

* **Erros esperados:**
  * `400 / VALIDATION_ERROR`: URL vazia, malformada ou sem parâmetro `list`.
  * `404 / NOT_FOUND`: Playlist inexistente, privada ou sem vídeos públicos.
  * `409 / ALREADY_EXISTS`: Playlist já foi importada anteriormente.
  * `429 / QUOTA_EXCEEDED`: Quota diária da YouTube Data API excedida, inclusive erro `403` com motivo de quota.
  * `429 / RATE_LIMITED`: Limite temporário de requisições da YouTube Data API.
  * `502 / YOUTUBE_UNAVAILABLE`: Falha de rede ou resposta `5xx` da YouTube Data API.
  * `504 / UPSTREAM_TIMEOUT`: Timeout da YouTube Data API.
  * `500 / INTERNAL_ERROR`: Falha inesperada de configuração ou banco de dados.

### Consultas server-side

* `GET /api/playlists`: retorna `200` com `{ "playlists": [...] }`, ordenadas por `created_at DESC`. Cada item contém `id`, `youtubePlaylistId`, `title`, `channelTitle`, `lessonCount` e `createdAt` em ISO 8601. `channelTitle` é `null` porque não é persistido no schema atual; lista vazia retorna `200` com `playlists: []`.
* `GET /api/playlists/[id]/lessons`: valida `id` como UUID antes de consultar o banco; retorna `400 / INVALID_PLAYLIST_ID` se inválido e `404 / PLAYLIST_NOT_FOUND` se a playlist não existir. Retorna playlist e aulas em `position ASC`, preservando posições originais/lacunas. `channelTitle` é `null` e cada aula tem `status: "available"`.
* Falhas de leitura do Supabase retornam `500 / INTERNAL_ERROR`; detalhes brutos não são enviados na resposta.

### Impacto no Banco de Dados (Supabase)

* **Tabelas afetadas:** `playlists`, `lessons`
* **Requer migrations?** Sim. `0002_playlists_import_service_role_grants.sql` concede ao papel `service_role` somente as permissões de escrita necessárias ao importador; `0003_playlists_lessons_read_grants.sql` concede leitura de playlists e aulas. A constraint `UNIQUE` em `playlists.youtube_playlist_id` já é definida em `0001_initial_schema.sql`.
* **Políticas RLS / Permissões:** RLS permanece habilitado em `playlists` e `lessons`, sem policies client-side. Revogar privilégios de `PUBLIC`, `anon` e `authenticated`; `service_role` recebe `USAGE` no schema `public`, `SELECT`, `INSERT`, `DELETE` em `playlists` e `INSERT` em `lessons` para importação, além de `SELECT` em ambas para leitura. `SELECT` em `playlists` também dá suporte ao `INSERT ... RETURNING`; `DELETE` dá suporte à limpeza após falha na inserção de aulas. `study_sessions` não é alterada. `SUPABASE_SECRET_KEY` permanece exclusivamente no servidor.
* Tratar `23505` como `409 / ALREADY_EXISTS`.
* **Verificação de permissões:** após aplicar a migration, confirmar `USAGE` de `service_role` com `has_schema_privilege`, os privilégios de tabela com `has_table_privilege`, a ausência de acesso para `anon`/`authenticated` e RLS ativo em `pg_class.relrowsecurity`.

### Variáveis de Ambiente Necessárias

* `YOUTUBE_API_KEY`: Chave da YouTube Data API v3 (uso exclusivamente no servidor).
* `NEXT_PUBLIC_SUPABASE_URL` e `SUPABASE_SECRET_KEY`: Conexão server-side com o Supabase.
* `SUPABASE_SECRET_KEY` e `YOUTUBE_API_KEY` não podem usar prefixo `NEXT_PUBLIC_` nem ser incluídas em respostas, logs de request ou código client-side.

## 5. Casos de Borda (Edge Cases)

* URL com parâmetros extras (ex.: `watch?v=abc&list=PL123&index=4&t=30s`) → deve extrair corretamente `PL123`.
* Playlist com mais de 50 vídeos → deve iterar `nextPageToken` até o fim.
* Playlist contendo mistura de vídeos públicos e vídeos removidos/privados → importa os públicos e contabiliza corretamente `totalLessons`.
* Timeout ou resposta `5xx` da API do YouTube → retornar erro amigável sem gravar registro órfão.
* Duplo clique no botão "Importar" → constraint `UNIQUE` no banco + `409` evitam duplicação.
* Corrida entre imports concorrentes → erro Postgres `23505` vira `409 / ALREADY_EXISTS`.
* Falha ao inserir aulas após a playlist → remover a playlist recém-criada; confirmar que não sobra playlist órfã.

## 6. Plano de Testes (TDD)

* [ ] **Unitário (Parser de URL):**
  * Extrai ID de `youtube.com/playlist?list=PL123`.
  * Extrai ID de `youtube.com/watch?v=xyz&list=PL123&index=2`.
  * Aceita ID puro válido.
  * Rejeita string vazia, URL sem `list=` e domínio inválido.
* [ ] **Unitário (Transformação de dados):**
  * Filtra vídeos deletados/privados e preserva a ordem (`position`).
  * Mapeia corretamente `title`, `thumbnailUrl` e `duration`/`videoId`.
* [ ] **Integração (Mock da YouTube API + Supabase):**
  * Importa playlist com 2 páginas (`nextPageToken`) e salva todos os itens.
  * Retorna `409 / ALREADY_EXISTS` ao tentar importar a mesma playlist duas vezes, sem inserir nem sobrescrever registros.
  * Mapeia corrida com unique constraint `23505` para `409 / ALREADY_EXISTS`.
  * Remove a playlist recém-criada se a inserção de aulas falhar.
  * Retorna `404` quando a API do YouTube devolve lista vazia.
* [ ] **Leitura server-side (Vitest):**
  * Lista playlists preenchida e vazia, incluindo contagem de aulas e ordenação por criação decrescente.
  * Rejeita UUID inválido antes de consultar o Supabase e retorna `404` para playlist inexistente.
  * Retorna aulas em `position ASC` sem reindexar lacunas.
  * Mascara falhas do Supabase como `500 / INTERNAL_ERROR`.
* [ ] **Validação manual / Smoke test:**
  * Importar uma playlist pública real via UI/endpoint e conferir os registros em `playlists` e `lessons` no painel do Supabase.

## 7. Critérios de Aceite (Definition of Done)

* [ ] Todos os testes definidos na seção 6 estão passando.
* [ ] Tipos TypeScript sem erros (`tsc --noEmit` / build).
* [ ] Lint limpo.
* [ ] `YOUTUBE_API_KEY` e `SUPABASE_SECRET_KEY` não vazam para o bundle do cliente.
* [ ] Migration aplicada via CI na `main` (se aplicável).
* [ ] PR revisado e aprovado.