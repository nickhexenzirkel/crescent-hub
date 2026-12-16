---
name: desenvolvimento
description: Central interna de Desenvolvimento, visível apenas ao CPF autorizado; reúne painel, ideias, Sprints e o KanBan existente.
metadata:
  type: project
---

# Central de Desenvolvimento

O módulo **Desenvolvimento** (`src/modules/desenvolvimento/`) reúne Painel, Banco de ideias, Sprints e Quadro KanBan numa única área interna. Não adicionar Sprints ou Ideias como módulos separados.

- A entrada e a tela são liberadas somente para o CPF autorizado em `src/modules/desenvolvimento/access.js`. A migração `supabase_desenvolvimento.sql` aplica a mesma restrição via `current_cpf()` nas tabelas do módulo, na sala KanBan e no bucket privado de imagens.
- **Aplicar no Supabase principal:** depois de `supabase_seguranca_auth_helper.sql` e `supabase_conexao_setorial_salas.sql`, rodar `supabase_desenvolvimento.sql`. A migração cria uma sala separada “Desenvolvimento” usando os componentes e as tabelas já existentes do KanBan; não altera a sala Financeiro.
- Ideias, comentários, Sprints, vínculos de tarefas e eventos são persistidos no Supabase. O progresso das Sprints usa as tarefas reais do KanBan; não duplica cartões.
- Gráficos e linha do tempo combinam eventos da central com o histórico já gravado nos cartões. O resumo “desde a última visita” usa `localStorage` do navegador.
- O perfil do segundo integrante começa como **Integrante 2** / **A definir** e pode ser configurado no Painel. O nome da segunda pessoa e sua autorização não foram presumidos; somente o CPF solicitado pode abrir a central.
- O quadro no módulo é uma exibição embutida do `ConexaoSetorial`, preservando cartões, colunas, edição, movimentação e arquivamento. Filtros adicionais usam os vínculos de Sprint e responsáveis.
