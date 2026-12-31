# Spec XX — [Nome da Feature]

- **Status:** Rascunho | Em revisão | Aprovada | Implementada
- **Responsável:** [Nome]
- **Data:** YYYY-MM-DD
- **Issue / PR:** [#numero](link)

---

## 1. Objetivo e Contexto
Descreva de forma objetiva qual problema esta feature resolve e por que ela existe no **study-tracker**.

## 2. Escopo

### Dentro do escopo (MVP)
- [ ] Item 1
- [ ] Item 2

### Fora do escopo
- Item explicitamente adiado para evitar aumento de escopo.

## 3. Regras de Negócio
Liste as invariantes e comportamentos obrigatórios:
1. **RN-01:** ...
2. **RN-02:** ...

## 4. Contrato Técnico

### Entrada / Saída (API, Server Action ou Função)
- **Endpoint / Ação:** `POST /api/...` ou `nomeDaServerAction()`
- **Entrada esperada:**
```ts
type Input = {
  // campos e tipos
};
```
- **Saída de sucesso:**
```ts
type Output = {
  // campos e tipos
};
```
- **Erros esperados:**
  - `400 / VALIDATION_ERROR`: ...
  - `404 / NOT_FOUND`: ...
  - `500 / INTERNAL_ERROR`: ...

### Impacto no Banco de Dados (Supabase)
- **Tabelas afetadas:** `playlists` | `lessons` | `study_sessions` | nenhuma
- **Requer nova migration?** Sim (`supabase/migrations/000X_descricao.sql`) | Não
- **Políticas RLS / Permissões:** descrever se há alteração.

## 5. Casos de Borda (Edge Cases)
- Entrada vazia, inválida ou malformada.
- Recurso já existente (idempotência / duplicidade).
- Falha de serviço externo (ex.: timeout ou quota excedida).

## 6. Plano de Testes (TDD)
Marque os cenários que devem nascer como testes antes da implementação:
- [ ] **Unitário:** ...
- [ ] **Integração:** ...
- [ ] **Validação manual / Smoke test:** ...

## 7. Critérios de Aceite (Definition of Done)
- [ ] Todos os testes definidos na seção 6 estão passando.
- [ ] Tipos TypeScript sem erros (`tsc --noEmit` / build).
- [ ] Lint limpo.
- [ ] Migration aplicada via CI na `main` (se aplicável).
- [ ] PR revisado e aprovado.