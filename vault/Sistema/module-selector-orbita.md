---
name: module-selector-orbita
description: "Tela de seleção de módulos (ModuleSelector.jsx) — seletor circular mobile e órbita elíptica desktop"
metadata: 
  type: project
---

A tela pós-login (`src/shared/ModuleSelector.jsx`) no celular segue o mockup mobile: cabeçalho com marca, notificações e perfil; saudação personalizada com mascote; painel translúcido de módulos; resumos de tarefas e caixa de entrada; agenda com compromissos; e barra inferior fixa com Início (volta à seleção de módulos), Seu Portal, FIT, Perfil, Notificações e Config.

No cabeçalho mobile, a marca usa o componente compartilhado `UnikoBrandArt` e o mascote oficial `UNIKO_LOGO.png`. Na tela inicial, o Assistente Uniko global ocupa o espaço da antiga ilustração do hero, fica preso à âncora do destaque e usa tamanho expandido proporcional à tela; nas demais telas, mantém tamanho e posição pessoais. O carrossel mantém o círculo selecionado no centro e os vizinhos nas laterais, parcialmente sobrepostos por trás do central para deixar visíveis o ícone e parte do nome dos módulos adjacentes. Em telas estreitas, os cards de tarefas e caixa ficam empilhados; a Caixa de entrada ocupa a tela toda, mantém busca e status à vista, e recolhe categorias/período num botão "Filtros" com opções horizontais roláveis.

O painel de módulos usa um **carrossel horizontal de círculos com profundidade**, sem órbita completa: o módulo selecionado fica em destaque no centro e os vizinhos aparecem menores nas laterais, parcialmente atrás do círculo central e com perspectiva. Não há um anel decorativo maior atrás do círculo selecionado. O estilo de vidro translúcido é baseado em gradientes, blur e reflexos. Os módulos percorrem a sequência circular; o arraste horizontal desloca as bolhas em tempo real e, ao alcançar cada vizinho, ele assume o centro e a sequência continua sem os círculos saírem da tela. Gestos verticais seguem rolando a página e toques simples continuam selecionando/abrindo sem captura prematura do ponteiro. O círculo central pulsa na cor do tema ativo, respeitando a preferência de movimento reduzido do sistema. Também há setas e seleção ao tocar nos círculos laterais; os textos ficam limitados a duas linhas dentro das bolhas. As listas de atalhos e organização continuam verticais.

Os cards de tarefas, caixa e agenda reaproveitam os dados reais dos hooks existentes. Tarefas e Agenda respeitam as permissões por cargo/visitante e painéis desligados pelo RH; a caixa reutiliza a janela e as rotas do widget existente. A Agenda mostra os próximos compromissos de `calendar_events`.

No desktop é uma **órbita** — o mascote Uniko no centro, 3 anéis elípticos decorativos, e os módulos em bolhas circulares distribuídas igualmente ao redor (ângulo = `-90 + (360/N)*i`, N=nº de módulos visíveis, projetado numa elipse RX=44%/RY=35% do container).

9º módulo "Informações Adicionais" (Instalar App + Sobre o Uniko em abas, [[info-adicional-modulo]]) foi acrescentado no fim de `ORBIT_DEFAULT` — os botões flutuantes que existiam antes por cima da tela toda foram removidos.

**Duas ordens padrão diferentes coexistem** (só valem antes da pessoa reordenar manualmente):
- `allMods` (array base) = ordem "natural" da lista mobile: Portal do Colaborador primeiro.
- `ORBIT_DEFAULT` (dentro do componente) = sequência em relógio a partir do topo pra bater com o mockup desktop: Central Alexa no topo, Portal do Colaborador fica na posição upper-left (última do relógio).

Assim que o usuário usa "Mover módulos" (arrastar pra reordenar, botão do meio no card de perfil) e uma ordem fica salva em `localStorage` (chave por CPF/nome, ver `loadModuleOrder`/`saveModuleOrder`), as DUAS visões (lista mobile e órbita desktop) passam a seguir essa MESMA ordem escolhida — o `ORBIT_DEFAULT` só serve de fallback pra quem nunca mexeu.

Mesmo padrão de chave client-only por conta usado em outros lugares do app: `algumPrefixo_ + (cpf || name || 'anon').toLowerCase()`.
