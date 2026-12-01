---
name: unikowave-temp-unlock-all
description: Rotação temporária do Uniko Wave — Mizuki e Supernova disponíveis sem apagar progresso anterior
metadata:
  type: project
---

`TEMP_CHARACTER_ROTATION` em `public/unikowave/index.html` liga a rotação limitada. Enquanto estiver `true`, todos veem e podem selecionar somente Mizuki (`linnea`) e a personagem da Oficina cujo nome é Supernova. A Audição mostra somente o banner da Supernova.

Os dois personagens são disponibilizados por regra no cliente; a rotação **não grava** Supernova em `dw_unlocked` nem apaga os desbloqueios antigos. Sorteios da Supernova durante esse período contam como duplicata. Desligar `TEMP_CHARACTER_ROTATION` restaura a seleção e os banners conforme os dados salvos. A flag antiga `TEMP_UNLOCK_ALL` continua `false` e só serve ao modo de debug quando a rotação está desligada.
