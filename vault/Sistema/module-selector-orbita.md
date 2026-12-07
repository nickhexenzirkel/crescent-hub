---
name: module-selector-orbita
description: "Tela de seleção de módulos (ModuleSelector.jsx) — seletor circular mobile e órbita elíptica desktop"
metadata: 
  type: project
---

A tela pós-login (`src/shared/ModuleSelector.jsx`) no celular usa um **carrossel horizontal de círculos com profundidade**, sem órbita completa: o módulo selecionado fica em destaque no centro e os vizinhos aparecem menores e recuados nas laterais. Os módulos percorrem a sequência circular; há gesto horizontal, setas, seleção ao tocar nos círculos laterais e abertura ao tocar no círculo central. As listas de atalhos e organização continuam verticais.

Abaixo do carrossel, os acessos rápidos mostram Tarefas de hoje, Caixa de entrada, Agenda e Configurações. Tarefas e Agenda respeitam as permissões por cargo/visitante e os painéis desligados pelo RH; a caixa reutiliza a janela e as rotas do widget existente. A Agenda resume os próximos eventos consultados em `calendar_events`.

No desktop é uma **órbita** — o mascote Uniko no centro, 3 anéis elípticos decorativos, e os módulos em bolhas circulares distribuídas igualmente ao redor (ângulo = `-90 + (360/N)*i`, N=nº de módulos visíveis, projetado numa elipse RX=44%/RY=35% do container).

9º módulo "Informações Adicionais" (Instalar App + Sobre o Uniko em abas, [[info-adicional-modulo]]) foi acrescentado no fim de `ORBIT_DEFAULT` — os botões flutuantes que existiam antes por cima da tela toda foram removidos.

**Duas ordens padrão diferentes coexistem** (só valem antes da pessoa reordenar manualmente):
- `allMods` (array base) = ordem "natural" da lista mobile: Portal do Colaborador primeiro.
- `ORBIT_DEFAULT` (dentro do componente) = sequência em relógio a partir do topo pra bater com o mockup desktop: Central Alexa no topo, Portal do Colaborador fica na posição upper-left (última do relógio).

Assim que o usuário usa "Mover módulos" (arrastar pra reordenar, botão do meio no card de perfil) e uma ordem fica salva em `localStorage` (chave por CPF/nome, ver `loadModuleOrder`/`saveModuleOrder`), as DUAS visões (lista mobile e órbita desktop) passam a seguir essa MESMA ordem escolhida — o `ORBIT_DEFAULT` só serve de fallback pra quem nunca mexeu.

Mesmo padrão de chave client-only por conta usado em outros lugares do app: `algumPrefixo_ + (cpf || name || 'anon').toLowerCase()`.
