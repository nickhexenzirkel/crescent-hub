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
- Ideias, comentários, Sprints, tarefas próprias das Sprints e eventos são persistidos no Supabase. As tarefas são criadas e acompanhadas dentro de cada Sprint, sem vínculo com cartões do KanBan.
- O progresso das Sprints usa os status das tarefas próprias (`pendente`, `em_andamento`, `concluida`). Alterações nas tarefas são registradas nas atividades da respectiva Sprint.
- O Painel prioriza a Sprint ativa, seu progresso e poucas contagens úteis; perfis podem ser editados numa seção recolhida. As atividades de uma Sprint são filtradas pelo tipo e pelo ID da entidade.
- O perfil do segundo integrante começa como **Integrante 2** / **A definir** e pode ser configurado no Painel. O nome da segunda pessoa e sua autorização não foram presumidos; somente o CPF solicitado pode abrir a central.
- O quadro no módulo é uma exibição embutida do `ConexaoSetorial`, preservando cartões, colunas, edição, movimentação e arquivamento. Ele é independente das tarefas das Sprints.
- O KanBan agrupa e ordena cartões por coluna com memoização, evitando refazer o trabalho em cada atualização visual de arraste.
- Enquanto Desenvolvimento está aberto, o App suspende o fundo animado e widgets globais com consultas/intervalos frequentes; eles voltam ao navegar para outras telas.
- `development_sprint_cards` é mantida na migração para preservar dados existentes, mas a interface não lê nem altera esses vínculos antigos. Tarefas antigas associadas pelo KanBan não são importadas automaticamente para a nova lista.
- Depois de atualizar o front, rodar novamente `supabase_desenvolvimento.sql` no Supabase principal para criar a tabela `development_sprint_tasks` e atualizar a função de encerramento da Sprint.
