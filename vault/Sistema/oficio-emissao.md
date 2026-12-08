---
name: oficio-emissao
description: Aba "Ofício de Emissão" na Oficina Estelar — porte da Solicitação de Pagamento do Uniko Detetive (Electron) e modelos de ofícios por município
metadata:
  type: project
---

Criada em 07/out/2026: aba `oficio-emissao` (Oficina Estelar, id interno faturamento). Lógica em `src/modules/faturamento/oficioEmissao.js` (leitura da NFS-e com pdfjs + geração de PDF com pdf-lib/fontkit), UI em `tabs/TabOficioEmissao.jsx`. Porte de `C:\Users\finan\Videos\uniko detetive` (`src/main/core/solicitacao.ts`, `oficio.ts`, `extenso.ts`, `faturamento.ts`, `parsing.ts`).

Modelos atuais: **Eusébio** (o ofício atual do Uniko Detetive: contrato nº + objeto), **Juazeiro do Piauí** (Requerimento de Pagamento, do .docx `MODELO DE REQUERIMENTO DE PAGAMENTO- PIAUI.docx`: secretaria, tipo de faturamento, período, vencimento; campos variáveis em vermelho como no modelo, com toggle), **Câmara de Aquiraz** (Relatório de Execução dos Serviços) e **DETRAN** (Comunicação de Emissão de Notas Fiscais para duas notas).

**Modelo DETRAN (03/dez/2026; cabeçalho mensal atualizado em 04/dez/2026):** gera um único ofício para exatamente duas NFS-e carregadas, que devem pertencer ao mesmo mês de referência. O topo informa `Ofício Nº MM/AAAA`, a data atual (`Fortaleza, D de mês de AAAA.` no fuso `America/Fortaleza`), o destinatário **DEPARTAMENTO ESTADUAL DE TRÂNSITO – DETRAN/CE** e o assunto `Pagamento referente ao MÊS MÊS/AAAA – CTRO 163/2026`. O número do ofício e o mês do assunto vêm da competência/período identificado nas notas; o contrato `CTRO 163/2026` permanece fixo. Para cada NFS-e, o valor bruto vem de `REEMBOLSO DE SERVIÇOS DE ABAST`, o desconto vem de `DESCONTO DO CLIENTE` e as retenções são somadas de todas as linhas de IR da rede credenciada, mas as linhas zeradas não são exibidas. O repasse final de cada nota é calculado em centavos como bruto − desconto da taxa administrativa − retenções de IR e comparado com `VALOR LÍQUIDO A RECEBER DO CLIENTE`; se faltarem os dados necessários ou houver divergência, a geração fica bloqueada. O PDF tem uma página de detalhes por nota e termina com um quadro somando as duas: `VALOR DO REPASSE`, `DEDUÇÃO DA TAXA ADMINISTRATIVA`, `VALOR PARA FINS DE EMPENHO` (em destaque, antes do IRRF), `DEDUÇÃO DOS POSTOS (IRRF)` e `REPASSE FINAL`. Reproduz a marca d'água, o rodapé e a rúbrica manuscrita de Cleanderson do modelo Eusébio, seguida pela identificação da 7SERV. Não usa assinatura digital nem exige SQL ou deploy.

**IR retido no modelo Juazeiro do Piauí:** o parágrafo do pagamento informa o número da nota fiscal, o valor bruto, as retenções de IR (1,20%, 4,80% e 0,24%, cada uma com seu valor), o valor líquido e o período. Os impostos são extraídos separadamente da discriminação da NFS-e; sem linhas de IR nem indicação explícita de dispensa, a frase das retenções é omitida.

**Why:** o time fazia esses ofícios à mão/no app Electron; agora roda no navegador.

**How to apply:** liberada pra TODOS (07/out/2026, junto com a Carta de Correção); gate removido de Sidebar/index/TabInicio. Assinante dos dois modelos = Cleanderson Pereira Batista (rúbrica `assets/assinatura-cleanderson.png`, CPF 605.487.433-04 no Piauí; constante `SIGNATARIO`). Armadilha: pdf-lib MEDE com kerning mas DESENHA sem — medir letra por letra (`larg()`), senão espaços colam. Corrigi typos do docx (CNPJ 13.858.769, "Torrre"→"Torre"). Veja [[oficina-estelar-modulo]].

**Leitura de Empenho (07/out/2026):** aba `empenho` na Oficina Estelar, mesmo acesso do Ofício (todos, menos cargos Comercial e Pós Venda — `TABS_BLOQUEADAS_POR_CARGO` em faturamento/index.jsx). Porte de `empenho.ts`/`empenho-leitura.ts`/`excel.ts` do Uniko Detetive: `faturamento/empenho.js` + `tabs/TabEmpenho.jsx`. PDF sem texto vai pra OCR (tesseract.js, idioma `public/tessdata/por.traineddata`; worker/core do Tesseract vêm do CDN jsdelivr → precisa de internet). Planilha com `exceljs` (import dinâmico). Cargo é bloqueado pelo NOME (Comercial/Pós Venda).
