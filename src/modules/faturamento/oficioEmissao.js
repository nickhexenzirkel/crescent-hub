/* ══════════════════════════════════════════════════════════════════════════
   OFÍCIO DE EMISSÃO — lógica (leitura da NFS-e + geração dos PDFs)
   Porte, pro navegador, da "Solicitação de Pagamento" do app Uniko Detetive
   (Electron). Da nota saem o NÚMERO da NFS-e, o VALOR BRUTO
   (reembolso ± desconto do cliente), o PERÍODO faturado e os dados adicionais
   necessários aos modelos selecionados:

     • eusebio — o ofício atual do Uniko Detetive (papel timbrado 7SERV,
                 rúbrica, texto com contrato e objeto);
     • piaui   — "Requerimento de Pagamento" (Juazeiro do Piauí);
     • aquiraz — "Relatório de Execução dos Serviços" (Câmara de Aquiraz),
                 com papel timbrado da 7SERV.

   Medidas em pontos, origem no canto inferior esquerdo (convenção do pdf-lib).
   Fontes: o app Electron usava as do Windows (Times, Calibri, Arial); no
   navegador não há fonte do sistema, então vão as 14 padrão do PDF com
   métricas equivalentes (Times = Times New Roman, Helvetica = Arial) e a
   Open Sans Bold, que viaja junto (só pro "BENEFÍCIOS" do cabeçalho).
══════════════════════════════════════════════════════════════════════════ */
import { PDFDocument, StandardFonts, rgb, pushGraphicsState, popGraphicsState, concatTransformationMatrix } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import logoUrl from '../../assets/oficio-logo.png';
import rubricaUrl from '../../assets/assinatura-cleanderson.png';
import openSansUrl from '../../assets/OpenSans-Bold.ttf?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/* Quem assina os dois modelos (a rúbrica é a mesma da Assinatura Automática). */
export const SIGNATARIO = { nome: 'Cleanderson Pereira Batista', cpf: '605.487.433-04' };

/* ─── Texto ─── */
const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const REAIS = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatarReais = (n) => REAIS.format(n);

export const normalize = (s) => (s ? s.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toUpperCase() : '');

/* ═══ Valor por extenso (porte de extenso.ts) ═══ */
const UNIDADES = ['','um','dois','três','quatro','cinco','seis','sete','oito','nove','dez','onze','doze','treze','quatorze','quinze','dezesseis','dezessete','dezoito','dezenove'];
const DEZENAS = ['','','vinte','trinta','quarenta','cinquenta','sessenta','setenta','oitenta','noventa'];
const CENTENAS = ['','cento','duzentos','trezentos','quatrocentos','quinhentos','seiscentos','setecentos','oitocentos','novecentos'];
const ESCALAS = [['',''],['mil','mil'],['milhão','milhões'],['bilhão','bilhões'],['trilhão','trilhões']];

const grupo = (n) => {
  if (n === 100) return 'cem';
  const partes = [];
  const c = Math.floor(n / 100), resto = n % 100;
  if (c) partes.push(CENTENAS[c]);
  if (resto < 20) { if (resto) partes.push(UNIDADES[resto]); }
  else { const d = Math.floor(resto / 10), u = resto % 10; partes.push(u ? `${DEZENAS[d]} e ${UNIDADES[u]}` : DEZENAS[d]); }
  return partes.join(' e ');
};

export const inteiroPorExtenso = (valor) => {
  if (valor === 0) return 'zero';
  const grupos = [];
  let resto = Math.trunc(valor), escala = 0;
  while (resto > 0) { grupos.unshift({ n: resto % 1000, escala }); resto = Math.floor(resto / 1000); escala++; }
  const partes = grupos.filter((g) => g.n !== 0).map((g) => {
    const [singular, plural] = ESCALAS[g.escala] || ['', ''];
    if (!singular) return grupo(g.n);
    const nome = g.n === 1 ? singular : plural;
    return g.escala === 1 && g.n === 1 ? nome : `${grupo(g.n)} ${nome}`;
  });
  if (partes.length === 1) return partes[0];
  const ultimo = grupos.filter((g) => g.n !== 0).at(-1);
  const sep = ultimo.escala === 0 && (ultimo.n < 100 || ultimo.n % 100 === 0) ? ' e ' : ', ';
  return partes.slice(0, -1).join(', ') + sep + partes.at(-1);
};

/** "Trinta e seis mil, quatrocentos e trinta e dois reais e setenta e cinco centavos" */
export const reaisPorExtenso = (valor) => {
  const total = Math.round(Math.abs(valor) * 100);
  const inteiros = Math.floor(total / 100), centavos = total % 100;
  const partes = [];
  if (inteiros > 0) {
    const prep = inteiros >= 1_000_000 && inteiros % 1_000_000 === 0 ? 'de ' : '';
    partes.push(`${inteiroPorExtenso(inteiros)} ${prep}${inteiros === 1 ? 'real' : 'reais'}`);
  }
  if (centavos > 0) partes.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`);
  if (!partes.length) partes.push('zero reais');
  const t = partes.join(' e ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/* ═══ Leitura da NFS-e (porte de parsing.ts + faturamento.ts, só o que o ofício usa) ═══ */
export const parseMoedaBr = (s) => {
  if (!s) return null;
  const n = Number(s.trim().replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const parseDataBr = (s) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec((s || '').trim());
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return Number.isNaN(d.getTime()) ? null : d;
};

const isNotaFiscalPdf = (texto) => normalize(texto).includes('NFS-E');

const extractNfNumber = (text) => {
  let m = /NUMERO\s+DA\s+NFS-E[\s\S]{0,220}?(\d{3,9})\s+\d{2}\/\d{2}\/\d{4}/.exec(normalize(text));
  if (m) return m[1];
  m = /ELETR[ÔO]NICA\s*-\s*NFS-e\s+(\d{3,8})/i.exec(text);
  if (m) return m[1];
  m = /N[uú]mero\s+da\s*\n?\s*NFS-e\s*\n?\s*(\d{3,8})/i.exec(text);
  return m ? m[1] : null;
};

const extractCnpjTomador = (text) => {
  const matches = [...normalize(text).matchAll(
    /(?:CNPJ(?:\s*\/\s*CPF)?|CPF\s*\/\s*CNPJ)\s*:?\s*(\d{2}\s*\.?\s*\d{3}\s*\.?\s*\d{3}\s*\/?\s*\d{4}\s*-?\s*\d{2})/g,
  )];
  const digits = matches.at(-1)?.[1].replace(/\D/g, '');
  if (digits?.length !== 14) return null;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
};

const extractPeriod = (text) => {
  const m = /PERIODO\s*:?\s*(\d{2}\/\d{2}\/\d{4})\s*A\s*(\d{2}\/\d{2}\/\d{4})/.exec(normalize(text));
  return m ? [m[1], m[2]] : null;
};
const periodoAbreviado = (norm) => {
  const m = /PERIODO\s*:?\s*(\d{2}\/\d{2})\s*A\s*(\d{2}\/\d{2})\/(\d{4})/.exec(norm);
  return m ? [`${m[1]}/${m[3]}`, `${m[2]}/${m[3]}`] : null;
};
const extractPeriodFallback = (text) => {
  const m = /Compet[êe]ncia\s+(\d{2})\/(\d{4})/i.exec(text);
  if (!m) return null;
  const mes = Number(m[1]), ano = Number(m[2]);
  if (mes < 1 || mes > 12) return null;
  const ultimo = new Date(ano, mes, 0).getDate();
  const mm = String(mes).padStart(2, '0');
  return [`01/${mm}/${ano}`, `${String(ultimo).padStart(2, '0')}/${mm}/${ano}`];
};

const extractCompetencia = (text) => {
  const m = /COMPETENCIA\s*:?\s*(\d{2})\/(\d{4})/.exec(normalize(text));
  const mes = Number(m?.[1]);
  return m && mes >= 1 && mes <= 12 ? `${MESES[mes - 1]} de ${m[2]}` : null;
};

const extractDataEmissao = (text) => {
  const norm = normalize(text).replace(/\s+/g, ' ');
  const m = /DATA(?:\s+E\s+HORA)?(?:\s+D[EA])?\s+EMISSAO[\s\S]{0,50}?(\d{2}\/\d{2}\/\d{4})/.exec(norm)
    ?? /NUMERO\s+DA\s+NFS-E[\s\S]{0,220}?\d{3,9}\s+(\d{2}\/\d{2}\/\d{4})/.exec(norm);
  const data = m?.[1];
  if (!data || !parseDataBr(data)) return null;
  const [dia, mes, ano] = data.split('/');
  return `${ano}-${mes}-${dia}`;
};

const extractQuantidadeTransacoes = (text) => {
  const m = /TRANSACAO\s*EXTERNA\s*QUANTIDADE\s*:?\s*(\d+)\b/.exec(normalize(text));
  return m ? Number(m[1]) : null;
};

/** MANUTENÇÃO / ABASTECIMENTO — mesmo critério do Uniko Detetive. */
const extractTipo = (text, filename = '') => {
  const norm = normalize(text);
  const m = /REEMBOLSO\s+DE\s+SERVICOS\s+DE\s+(MANUT|ABAST)\w*/.exec(norm);
  if (m) return m[1] === 'MANUT' ? 'MANUTENÇÃO' : 'ABASTECIMENTO';
  const f = /TOTAL\s+DA\s+FATURA\s+DE\s+CONSUMO\s+DE\s+(COMBUSTIVEIS|SERVICOS\s+DE\s+MANUT\w*)/.exec(norm);
  if (f) return f[1].startsWith('COMBUSTIVEIS') ? 'ABASTECIMENTO' : 'MANUTENÇÃO';
  const fb = norm + ' ' + normalize(filename);
  const nM = (fb.match(/MANUTENCAO/g) || []).length, nA = (fb.match(/ABASTECIMENTO/g) || []).length;
  if (nM && !nA) return 'MANUTENÇÃO';
  if (nA && !nM) return 'ABASTECIMENTO';
  if (nM && nA) return nM >= nA ? 'MANUTENÇÃO' : 'ABASTECIMENTO';
  return null;
};

/* IR retido por alíquota: também alimenta as linhas de impostos do modelo Piauí. */
const ALIQUOTAS = { peca: [1.2, 5.85], servico: [4.8, 9.45], abast: [0.24, 1.24] };
const ORDEM = ['peca', 'servico', 'abast'];
const extrairIrLinhas = (norm) => [...norm.matchAll(
  /NAO OPT(?:ANTE)?\.?\s+DO SIMPLES NACIONAL\s+([\d,]+)\s*%\s*=\s*R\$\s*([\d.,]+)/g,
)].map((m) => ({ aliquota: parseMoedaBr(m[1]), valor: parseMoedaBr(m[2]) }));

const extrairIr = (norm) => {
  const linhas = extrairIrLinhas(norm);
  const dispensado = /DISPENSADOS DA RETENCAO DO IMPOSTO/.test(norm);
  if (!linhas.length) return dispensado ? { peca: 0, servico: 0, abast: 0 } : null;
  const out = { peca: null, servico: null, abast: null };
  const sem = [];
  linhas.forEach((l, i) => {
    const nat = ORDEM.find((k) => l.aliquota !== null && ALIQUOTAS[k].includes(l.aliquota));
    if (nat && out[nat] === null) out[nat] = l.valor; else sem.push({ i, valor: l.valor });
  });
  if (linhas.length === ORDEM.length) for (const { i, valor } of sem) { const nat = ORDEM[i]; if (nat && out[nat] === null) out[nat] = valor; }
  for (const k of ORDEM) if (out[k] === null) out[k] = 0;
  return out;
};

const extrairDescontoCliente = (norm) => {
  const m = /DESCONTO\s+DO\s+CLIENTE\s*:?\s*(-?[\d,]+)\s*%\s*\(\s*R\$\s*([\d.,]+)\s*\)/.exec(norm);
  if (!m) return { percentual: null, valor: null };
  return { percentual: parseMoedaBr(m[1]), valor: parseMoedaBr(m[2]) };
};

const TOTAL = /REEMBOLSO\s+DE\s+SERVICOS\s+DE|TOTAL\s+DA\s+FATURA\s+DE\s+CONSUMO/;
const DATA = /\d{2}\/\d{2}(?:\/\d{4})?/;

const extrairDesconto = (norm, reembolso, somaIr, liquido) => {
  const mDesc = /DESCONTO\s+DO\s+CLIENTE\s*:?\s*(-?[\d,]+)\s*%\s*\(\s*R\$\s*([\d.,]+)\s*\)/.exec(norm);
  if (mDesc) {
    const pct = parseMoedaBr(mDesc[1]), valor = parseMoedaBr(mDesc[2]);
    return valor === null ? null : (pct !== null && pct < 0 ? -1 : 1) * valor;
  }
  const mTaxa = /(?:DESCONTO\s+)?TAXA\s+ADMINISTRATIVA\s*:?\s*(-?)\s*R\$\s*([\d.,]+)/.exec(norm);
  if (mTaxa) { const v = parseMoedaBr(mTaxa[2]); if (v !== null) return (mTaxa[1] === '-' ? -1 : 1) * v; }
  if (reembolso !== null && somaIr !== null && liquido !== null && Math.abs(reembolso - somaIr - liquido) < 0.02) return 0;
  return null;
};

/** Reconstrói as quebras de linha a partir do Y de cada fragmento (pdf.js entrega pedaços soltos). */
export const itemsParaTexto = (items) => {
  let out = '', lastY = null;
  for (const it of items) {
    const y = it.transform?.[5];
    if (lastY !== null && typeof y === 'number' && Math.abs(y - lastY) > 2) out += '\n';
    out += it.str ?? '';
    if (it.hasEOL) { out += '\n'; lastY = null; } else if (typeof y === 'number') lastY = y;
  }
  return out;
};

const paraCentavos = (valor) => Math.round(valor * 100);

export const calcularValoresDetran = (nota) => {
  if (!Number.isFinite(nota?.valorReembolso)
    || !Number.isFinite(nota?.valorDescontoCliente)
    || !nota?.irRetido
    || !Array.isArray(nota.irRetencoes)
    || nota.irRetencoes.some((linha) => !Number.isFinite(linha?.valor))) return null;

  const valorBruto = paraCentavos(nota.valorReembolso);
  const valorDescontoAdministrativo = paraCentavos(Math.abs(nota.valorDescontoCliente));
  const valorIrRetido = nota.irRetencoes.reduce((total, linha) => total + paraCentavos(linha.valor), 0);
  return {
    valorBruto: valorBruto / 100,
    valorDescontoAdministrativo: valorDescontoAdministrativo / 100,
    valorIrRetido: valorIrRetido / 100,
    valorLiquido: (valorBruto - valorDescontoAdministrativo - valorIrRetido) / 100,
    irRetencoes: nota.irRetencoes.map((linha) => ({
      aliquota: linha.aliquota,
      valor: paraCentavos(linha.valor) / 100,
    })),
  };
};

/** O que a nota não trouxe e o modelo escolhido precisa (lista vazia = pode gerar). */
export const faltaNoModelo = (nota, modelo) => {
  const f = [];
  if (modelo === 'piaui') {
    if (nota.valorBruto == null) f.push('Não achei o valor bruto na discriminação.');
    if (nota.valorLiquido == null) f.push('Não achei o VALOR LÍQUIDO A RECEBER DO CLIENTE na nota.');
    if (!nota.periodo) f.push('Não achei o período faturado.');
  } else if (modelo === 'aquiraz') {
    if (nota.valorBruto == null) f.push('Não achei o valor das operações na nota.');
    if (!nota.periodo) f.push('Não achei o período faturado.');
    if (!nota.competencia && !nota.mesReferencia) f.push('Não achei a competência da nota.');
    if (!nota.dataEmissao) f.push('Não achei a data de emissão da nota.');
    if (nota.quantidadeTransacoes == null) f.push('Não achei a quantidade de transações no relatório de consumo.');
  } else if (modelo === 'detran') {
    if (nota.valorReembolso == null) f.push('Não achei o valor de REEMBOLSO DE SERVIÇOS DE ABAST na discriminação.');
    if (nota.valorDescontoCliente == null) f.push('Não achei o DESCONTO DO CLIENTE na discriminação.');
    if (nota.irRetido == null) f.push('Não achei as retenções de IR na discriminação.');
    if (!nota.competencia && !nota.mesReferencia) f.push('Não achei o mês e o ano de referência da nota.');
    const valores = calcularValoresDetran(nota);
    if (valores && nota.valorLiquido != null && paraCentavos(nota.valorLiquido) !== paraCentavos(valores.valorLiquido)) {
      f.push(`O repasse final calculado (R$ ${formatarReais(valores.valorLiquido)}) não confere com o valor líquido informado na nota (R$ ${formatarReais(nota.valorLiquido)}). Confira a NFS-e.`);
    }
  } else {
    if (nota.valorBruto == null) f.push('Não achei o valor bruto na discriminação.');
    if (!nota.mesReferencia) f.push('Não achei o período faturado, então não sei o mês.');
  }
  return f;
};

/** "SECRETARIA MUNICIPAL DE SAUDE - ..." → o que vem depois do "DE" (o modelo já traz "À SECRETARIA MUNICIPAL DE"). */
const limparSecretaria = (s) => {
  if (!s) return '';
  let t = s.replace(/\s+/g, ' ').trim().replace(/[-–\s]+$/, '');
  t = t.replace(/^(SECRETARIA\s+MUNICIPAL\s+DE|SECRETARIA\s+DE|SEC\.?\s*MUN\.?\s*DE)\s+/i, '');
  return t.trim();
};

/**
 * Lê uma NFS-e (File/ArrayBuffer) e devolve o que o ofício precisa.
 * status: 'ok' | 'incompleto' | 'nao_e_nota'
 */
export const lerNota = async (arquivo) => {
  const bytes = arquivo instanceof ArrayBuffer ? arquivo : await arquivo.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
  try {
    const textos = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      textos.push(itemsParaTexto((await page.getTextContent()).items));
    }
    const texto = textos[0] || '';
    const textoCompleto = textos.join('\n');
    const nome = arquivo.name || '';
    if (!isNotaFiscalPdf(texto)) return { status: 'nao_e_nota', problemas: ['O PDF não é uma NFS-e.'] };

    const norm = normalize(texto);
    const periodo = extractPeriod(texto) ?? periodoAbreviado(norm) ?? extractPeriodFallback(texto);
    const numero = extractNfNumber(texto);
    const dataEmissao = extractDataEmissao(texto);
    const quantidadeTransacoes = extractQuantidadeTransacoes(textoCompleto);
    const competencia = extractCompetencia(texto);

    // Secretaria/setor: achada no texto sem acento (regex estável), mas devolvida do texto ORIGINAL, com acento.
    let secretaria = null;
    const posRaw = []; let normChar = '';
    for (let i = 0; i < texto.length; i++) { const pc = normalize(texto[i]); for (let k = 0; k < pc.length; k++) posRaw.push(i); normChar += pc; }
    const mSec = new RegExp(String.raw`PERIODO\s*:?\s*${DATA.source}\s*A\s*${DATA.source}\s*-?\s*([\s\S]*?)(?:${TOTAL.source})`, 'd').exec(normChar);
    if (mSec) {
      const [ini, fim] = mSec.indices[1];
      const bruto = fim > ini ? texto.slice(posRaw[ini], posRaw[fim - 1] + 1) : '';
      const l = bruto.replace(/\s+/g, ' ').trim().replace(/^-\s*/, '').toUpperCase();
      if (l) secretaria = l;
    }

    const mReembolsoAbast = /REEMBOLSO\s+DE\s+SERVICOS\s+DE\s+ABAST\w*\s*:?\s*R\$\s*([\d.,]+)/.exec(norm);
    const valorReembolso = mReembolsoAbast ? parseMoedaBr(mReembolsoAbast[1]) : null;
    const mReemb = new RegExp(`(?:${TOTAL.source})[^:]*:?\\s*R\\$\\s*([\\d.,]+)`).exec(norm);
    const reembolso = mReemb ? parseMoedaBr(mReemb[1]) : null;
    const mLiq = /VALOR\s+LIQUIDO\s+A\s+RECEBER\s+DO\s+CLIENTE\s*:?\s*R\$\s*([\d.,]+)/.exec(norm);
    const liquido = mLiq ? parseMoedaBr(mLiq[1]) : null;
    const mLiqNfse = /VALOR\s+LIQUIDO\s+DA\s+NF\s*-?\s*S\s*-?\s*E\s*:?\s*R\$\s*([\d.,]+)/.exec(norm);
    const valorLiquidoNfse = mLiqNfse ? parseMoedaBr(mLiqNfse[1]) : null;
    const irRetido = extrairIr(norm);
    const irRetencoes = extrairIrLinhas(norm);
    const descontoCliente = extrairDescontoCliente(norm);
    const somaIr = irRetido ? irRetido.peca + irRetido.servico + irRetido.abast : null;
    const desconto = extrairDesconto(norm, reembolso, somaIr, liquido);
    const valorBruto = reembolso === null ? null : Math.round((reembolso + (desconto ?? 0)) * 100) / 100;

    const ini = parseDataBr(periodo?.[0]);
    const mesReferencia = ini ? `${MESES[ini.getMonth()]} de ${ini.getFullYear()}` : null;

    // O que falta além do número depende do modelo (ver `faltaNoModelo`).
    const problemas = numero ? [] : ['Não achei o número da NFS-e no PDF.'];

    return {
      status: problemas.length ? 'incompleto' : 'ok', problemas,
      numero, periodo, mesReferencia, competencia: competencia || mesReferencia, dataEmissao, quantidadeTransacoes,
      valorBruto, valorReembolso, valorDescontoCliente: descontoCliente.valor,
      percentualDescontoCliente: descontoCliente.percentual == null ? null : Math.abs(descontoCliente.percentual),
      valorLiquido: liquido, valorLiquidoNfse, irRetido, irRetencoes,
      cnpjTomador: extractCnpjTomador(textoCompleto),
      tipo: extractTipo(texto, nome),
      secretaria: limparSecretaria(secretaria),
    };
  } finally { await doc.destroy(); }
};

/* ═══ Geração dos PDFs ═══ */
const cacheBin = {};
const baixar = async (url) => (cacheBin[url] ??= fetch(url).then((r) => r.arrayBuffer()));

const PRETO = rgb(0, 0, 0), BRANCO = rgb(1, 1, 1);

/**
 * Largura SEM kerning. O pdf-lib mede com os pares de kerning da fonte (ex.: "TÃ"), mas o drawText
 * desenha sem eles — medir com o kerning deixa as palavras mais largas na página do que no cálculo
 * (espaços colados, ")" encostando na letra). Somar letra por letra bate com o que é desenhado.
 */
const larg = (font, texto, size) => { let w = 0; for (const ch of texto) w += font.widthOfTextAtSize(ch, size); return w; };

/** Troca caracteres que a fonte padrão do PDF não codifica (WinAnsi) por "?", em vez de estourar. */
const seguro = (font, texto) => {
  const set = (font.__set ??= new Set(font.getCharacterSet()));
  return [...texto].map((ch) => (set.has(ch.codePointAt(0)) ? ch : ch === ' ' ? ' ' : '?')).join('');
};

/** Tokeniza segmentos [{t, f, c}] em palavras (uma palavra pode cruzar segmentos: ")" + ","). */
const palavrasDe = (segs, size) => {
  const palavras = [];
  let atual = null;
  for (const s of segs) {
    for (const parte of s.t.split(/(\s+)/)) {
      if (!parte) continue;
      if (/^\s+$/.test(parte)) { if (atual) { palavras.push(atual); atual = null; } continue; }
      const t = seguro(s.f, parte);
      atual ??= { partes: [], w: 0 };
      atual.partes.push({ t, f: s.f, c: s.c });
      atual.w += larg(s.f, t, size);
    }
  }
  if (atual) palavras.push(atual);
  return palavras;
};

/** O Word comprime os espaços antes de passar a palavra pra linha seguinte — sem isso as quebras divergem do modelo. */
const COMPRESSAO_MINIMA = 0.75;

/**
 * Parágrafo justificado. `y` é a linha de base da 1ª linha (coord. pdf-lib).
 * `indente` afasta só a 1ª linha. Devolve a linha de base da última linha.
 */
const paragrafo = (page, segs, { x, y, largura, entrelinha, size, indente = 0, espaco, justificar = true }) => {
  const palavras = palavrasDe(segs, size);
  const esp = espaco ?? segs[0].f.widthOfTextAtSize(' ', size);
  const linhas = [];
  let cur = [], soma = 0;
  const larguraDaLinha = () => largura - (linhas.length === 0 ? indente : 0);
  const cabe = (s, n) => (n < 2 ? s <= larguraDaLinha() : (larguraDaLinha() - s) / (n - 1) >= esp * COMPRESSAO_MINIMA);
  for (const p of palavras) {
    if (cur.length && !cabe(soma + p.w, cur.length + 1)) { linhas.push({ palavras: cur, soma, larg: larguraDaLinha() }); cur = [p]; soma = p.w; }
    else { cur.push(p); soma += p.w; }
  }
  if (cur.length) linhas.push({ palavras: cur, soma, larg: larguraDaLinha() });

  linhas.forEach((ln, i) => {
    const ultima = i === linhas.length - 1;
    const gap = justificar && !ultima && ln.palavras.length > 1 ? (ln.larg - ln.soma) / (ln.palavras.length - 1) : esp;
    let px = x + (i === 0 ? indente : 0);
    const py = y - i * entrelinha;
    for (const p of ln.palavras) {
      for (const parte of p.partes) {
        page.drawText(parte.t, { x: px, y: py, size, font: parte.f, color: parte.c });
        px += larg(parte.f, parte.t, size);
      }
      px += gap;
    }
  });
  return y - (linhas.length - 1) * entrelinha;
};

/** Texto numa linha só, comprimido horizontalmente ("escalar texto" do Word) — escala 1 = normal. */
const linhaEscalada = (page, texto, x, y, escala, font, size, cor = PRETO) => {
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(escala, 0, 0, 1, 0, 0));
  page.drawText(seguro(font, texto), { x: x / escala, y, size, font, color: cor });
  page.pushOperators(popGraphicsState());
};

/** Escreve a linha com a largura EXATA `alvo` (escala horizontal sobre a fonte de reserva). */
const linhaAjustada = (page, texto, x, y, alvo, font, size, cor) => {
  const t = seguro(font, texto);
  const natural = larg(font, t, size);
  linhaEscalada(page, t, x, y, alvo / natural, font, size, cor);
};

const abrirDoc = async (titulo) => {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(titulo);
  doc.setAuthor('7SERV GESTÃO DE BENEFÍCIOS LTDA');
  doc.setCreator('Uniko — Oficina Estelar');
  doc.setProducer('Uniko — Oficina Estelar');
  const f = {
    times: await doc.embedFont(StandardFonts.TimesRoman),
    timesB: await doc.embedFont(StandardFonts.TimesRomanBold),
    helv: await doc.embedFont(StandardFonts.Helvetica),
    helvB: await doc.embedFont(StandardFonts.HelveticaBold),
    openSans: await doc.embedFont(await baixar(openSansUrl), { subset: true }),
  };
  const logo = await doc.embedPng(await baixar(logoUrl));
  return { doc, f, logo };
};

/* ─── Modelo EUSÉBIO (ofício atual do Uniko Detetive) ─── */
const AZUL = rgb(0x13 / 255, 0x47 / 255, 0x5b / 255);
const VERDE = rgb(0x07 / 255, 0x85 / 255, 0x6a / 255);

const desenharPapelTimbradoEusebio = (p, logo, f) => {
  // Marca d'água, cabeçalho (faixa azul + quadrado verde + logo) e rodapé.
  p.drawImage(logo, { x: 189.6, y: 28.2, width: 573.05, height: 386.95 });
  p.drawRectangle({ x: 0.6, y: 766.8, width: 593.4, height: 74.4, color: AZUL });
  p.drawRectangle({ x: 46.8, y: 725.4, width: 96.6, height: 115.8, color: VERDE });
  p.drawImage(logo, { x: 24.6, y: 736.2, width: 139.8, height: 100.2 });
  p.drawText('BENEFÍCIOS', { x: 363.52, y: 789.6, size: 36, font: f.openSans, color: BRANCO });
  p.drawRectangle({ x: 0.6, y: -0.62, width: 593.4, height: 49.2, color: AZUL });
  const rodape = [
    'Rua/Street: Av. Washington Soares, Nº 3663 – Edson Queiroz – Sala/Living Room: 1416 – Torre II – CEP/ZIP Code: 60.811 - 341 –',
    'Cidade/City: Fortaleza – Estado/State: Ceará - Brazil – Fone/Phone: +55 (85) 99277-2566 – contato@7servbeneficios.com.br',
  ];
  rodape.forEach((linha, i) => {
    const largura = larg(f.helv, seguro(f.helv, linha), 10);
    const alvo = Math.min(largura, 566);
    linhaAjustada(p, linha, 299.3 - alvo / 2, i === 0 ? 28.425 : 15.225, alvo, f.helv, 10, BRANCO);
  });
};

export const gerarEusebio = async ({ mesReferencia, numeroNota, valorBruto, contrato, objeto }) => {
  const { doc, f, logo } = await abrirDoc(`Ofício - Solicitação de pagamento - NF ${numeroNota}`);
  const rubrica = await doc.embedPng(await baixar(rubricaUrl));
  const p = doc.addPage([595.4, 841.8]);
  const CORPO = { x: 36, largura: 523.6, primeiraLinha: 528.92, entrelinha: 20.7, size: 12 };

  desenharPapelTimbradoEusebio(p, logo, f);

  // Rúbrica e bloco de identificação.
  const rw = 160.8, rh = rw * (rubrica.height / rubrica.width);
  p.drawImage(rubrica, { x: 36.6, y: 214.32, width: rw, height: rh });
  [[SIGNATARIO.nome, 202.65, 0.7931], ['7SERV GESTÃO DE BENEFÍCIOS LTDA', 186.85, 0.7931], ['CNPJ nº 13.858.769/0001-97', 170.85, 0.82759]]
    .forEach(([t, y, esc]) => linhaEscalada(p, t, 36, y, esc, f.helvB, 12));

  p.drawText(seguro(f.times, `Assunto: Solicitação de pagamento referente ao mês de ${mesReferencia}.`), { x: CORPO.x, y: 643.75, size: CORPO.size, font: f.times, color: PRETO });
  p.drawText('Prezados(as) Senhores(as),', { x: CORPO.x, y: 586.35, size: CORPO.size, font: f.times, color: PRETO });

  const texto =
    'A empresa 7SERV GESTÃO DE BENEFÍCIOS LTDA, inscrita sob o CNPJ nº 13.858.769/0001-97, ' +
    `contratada por meio do Contrato nº ${contrato}, cujo objeto é ${objeto}, vem ` +
    `respeitosamente solicitar a regularização do pagamento referente ao mês de ${mesReferencia} ` +
    `( N.F ${numeroNota} ), no valor de R$ ${formatarReais(valorBruto)} (${reaisPorExtenso(valorBruto)}.)`;
  paragrafo(p, [{ t: texto, f: f.times, c: PRETO }], { x: CORPO.x, y: CORPO.primeiraLinha, largura: CORPO.largura, entrelinha: CORPO.entrelinha, size: CORPO.size });
  return doc.save();
};

const extrairReferenciaMensal = (referencia) => {
  const m = /^(.+?)\s+DE\s+(\d{4})$/.exec(normalize(referencia));
  if (!m) return null;
  const mes = MESES.findIndex((nome) => normalize(nome) === m[1]);
  return mes < 0 ? null : { mes: mes + 1, ano: m[2], nomeMes: MESES[mes] };
};

const dataOficioHojeFortaleza = () => new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Fortaleza',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
}).format(new Date());

export const gerarDetran = async ({ notas }) => {
  if (notas?.length !== 2 || notas.some((nota) => !nota.numero)) {
    throw new Error('O modelo exige exatamente duas notas fiscais com número identificado.');
  }
  const valores = notas.map(calcularValoresDetran);
  if (valores.some((item) => !item)) {
    throw new Error('Cada nota precisa trazer o valor bruto, o desconto do cliente e as retenções de IR.');
  }
  if (notas.some((nota, i) => nota.valorLiquido != null
    && paraCentavos(nota.valorLiquido) !== paraCentavos(valores[i].valorLiquido))) {
    throw new Error('O repasse final calculado não confere com o valor líquido informado em uma das notas fiscais.');
  }

  const referencias = notas.map((nota) => extrairReferenciaMensal(nota.competencia || nota.mesReferencia));
  if (referencias.some((referencia) => !referencia)) {
    throw new Error('Não consegui identificar o mês e o ano de referência das duas notas fiscais.');
  }
  if (referencias.some((referencia) => referencia.mes !== referencias[0].mes || referencia.ano !== referencias[0].ano)) {
    throw new Error('As duas notas fiscais precisam ser do mesmo mês de referência para gerar este ofício.');
  }

  const referencia = referencias[0];
  const titulo = 'OFÍCIO – COMUNICAÇÃO DE EMISSÃO DE NOTAS FISCAIS';
  const { doc, f, logo } = await abrirDoc(titulo);
  const x = 48, largura = 499, alturaPagina = 841.8, entrelinha = 16.5, tamanho = 12;
  const B = (t) => ({ t, f: f.timesB, c: PRETO });
  const R = (t) => ({ t, f: f.times, c: PRETO });
  const criarPagina = (tituloPagina) => {
    const page = doc.addPage([595.4, 841.8]);
    desenharPapelTimbradoEusebio(page, logo, f);
    const tituloLargura = larg(f.timesB, tituloPagina, 14);
    page.drawText(seguro(f.timesB, tituloPagina), {
      x: (595.4 - tituloLargura) / 2, y: alturaPagina - 165, size: 14, font: f.timesB, color: PRETO,
    });
    return page;
  };
  const linhaTexto = (page, topo, segs, espaco = 7) => {
    const y = alturaPagina - topo;
    const fim = paragrafo(page, segs, {
      x, y, largura, entrelinha, size: tamanho, justificar: false,
    });
    const linhas = Math.round((y - fim) / entrelinha) + 1;
    return topo + linhas * entrelinha + espaco;
  };
  const escreverNota = (page, topo, nota, valoresNota) => {
    topo = linhaTexto(page, topo, [B(`NOTA FISCAL Nº ${nota.numero}`)], 3);
    if (nota.periodo?.length === 2) {
      topo = linhaTexto(page, topo, [R(`Período: ${nota.periodo[0]} a ${nota.periodo[1]}`)], 3);
    }
    topo = linhaTexto(page, topo, [R(`Valor bruto — reembolso de abastecimento: R$ ${formatarReais(valoresNota.valorBruto)}`)], 3);
    const percentual = nota.percentualDescontoCliente == null ? '' : ` (${formatarReais(nota.percentualDescontoCliente)}%)`;
    topo = linhaTexto(page, topo, [R(`Desconto da taxa administrativa${percentual}: R$ ${formatarReais(valoresNota.valorDescontoAdministrativo)}`)], 3);
    const retencoesPositivas = valoresNota.irRetencoes.filter((retencao) => paraCentavos(retencao.valor) > 0);
    if (retencoesPositivas.length) {
      topo = linhaTexto(page, topo, [B('Retenções de IR da rede credenciada não optante do Simples Nacional:')], 1);
      retencoesPositivas.forEach((retencao) => {
        topo = linhaTexto(page, topo, [R(`${formatarReais(retencao.aliquota)}%: R$ ${formatarReais(retencao.valor)}`)], 1);
      });
      topo = linhaTexto(page, topo, [B(`Total retido de IR: R$ ${formatarReais(valoresNota.valorIrRetido)}`)], 3);
    }
    return linhaTexto(page, topo, [B(`REPASSE FINAL DESTA NOTA: R$ ${formatarReais(valoresNota.valorLiquido)}`)], 8);
  };
  const desenharResumoRepasse = (page, topo, itens) => {
    const larguraTabela = 499, larguraRotulo = 350, alturaLinha = 24, espaco = 4;
    itens.forEach(({ rotulo, valor, destaque = false }) => {
      const y = alturaPagina - topo - alturaLinha;
      page.drawRectangle({
        x, y, width: larguraTabela, height: alturaLinha, color: BRANCO,
        borderColor: destaque ? AZUL : PRETO, borderWidth: destaque ? 1.2 : 0.7,
      });
      page.drawLine({
        start: { x: x + larguraRotulo, y },
        end: { x: x + larguraRotulo, y: y + alturaLinha },
        thickness: destaque ? 1.2 : 0.7,
        color: destaque ? AZUL : PRETO,
      });
      const fonteValor = destaque ? f.timesB : f.times;
      const tamanhoValor = destaque ? 12.5 : 11.5;
      const rotuloLargura = larg(f.timesB, rotulo, 11.5);
      const valorTexto = `R$ ${formatarReais(valor)}`;
      const valorLargura = larg(fonteValor, valorTexto, tamanhoValor);
      page.drawText(seguro(f.timesB, rotulo), {
        x: x + (larguraRotulo - rotuloLargura) / 2,
        y: y + (alturaLinha - 11.5) / 2 + 1,
        size: 11.5,
        font: f.timesB,
        color: PRETO,
      });
      page.drawText(seguro(fonteValor, valorTexto), {
        x: x + larguraRotulo + (larguraTabela - larguraRotulo - valorLargura) / 2,
        y: y + (alturaLinha - tamanhoValor) / 2 + 1,
        size: tamanhoValor,
        font: fonteValor,
        color: PRETO,
      });
      topo += alturaLinha + espaco;
    });
    return topo + 10;
  };

  const p1 = criarPagina(titulo);
  let topo1 = 208;
  topo1 = linhaTexto(p1, topo1, [B(`Ofício Nº ${referencia.mes}/${referencia.ano}.`)], 4);
  topo1 = linhaTexto(p1, topo1, [B(`Fortaleza, ${dataOficioHojeFortaleza()}.`)], 4);
  topo1 = linhaTexto(p1, topo1, [B('DEPARTAMENTO ESTADUAL DE TRÂNSITO – DETRAN/CE.')], 4);
  topo1 = linhaTexto(p1, topo1, [B(`Assunto: Pagamento referente ao MÊS ${referencia.nomeMes.toUpperCase()}/${referencia.ano} – CTRO 163/2026.`)], 12);
  topo1 = linhaTexto(p1, topo1, [R('Prezados(as),')], 10);
  topo1 = linhaTexto(p1, topo1, [R('A empresa 7SERV GESTÃO DE BENEFÍCIOS LTDA, inscrita no CNPJ sob o nº 13.858.769/0001-97, comunica a emissão das notas fiscais referentes aos serviços prestados a este Departamento.')], 8);
  topo1 = linhaTexto(p1, topo1, [R('Abaixo estão discriminados os valores de cada nota fiscal, incluindo os descontos e as retenções aplicáveis.')], 8);
  escreverNota(p1, topo1, notas[0], valores[0]);

  const p2 = criarPagina(`${titulo} — CONTINUAÇÃO`);
  let topo2 = 208;
  topo2 = linhaTexto(p2, topo2, [B(`Ofício Nº ${referencia.mes}/${referencia.ano} — continuação.`)], 4);
  topo2 = linhaTexto(p2, topo2, [B(`Assunto: Pagamento referente ao MÊS ${referencia.nomeMes.toUpperCase()}/${referencia.ano} – CTRO 163/2026.`)], 10);
  topo2 = escreverNota(p2, topo2, notas[1], valores[1]);
  topo2 = linhaTexto(p2, topo2, [B('RESUMO FINAL DAS DUAS NOTAS')], 5);
  const totalRepasseCentavos = valores.reduce((total, item) => total + paraCentavos(item.valorBruto), 0);
  const totalTaxaCentavos = valores.reduce((total, item) => total + paraCentavos(item.valorDescontoAdministrativo), 0);
  const valorParaEmpenhoCentavos = totalRepasseCentavos - totalTaxaCentavos;
  const totalIrCentavos = valores.reduce((total, item) => total + paraCentavos(item.valorIrRetido), 0);
  const repasseFinalCentavos = valorParaEmpenhoCentavos - totalIrCentavos;
  topo2 = desenharResumoRepasse(p2, topo2, [
    { rotulo: 'VALOR DO REPASSE', valor: totalRepasseCentavos / 100 },
    { rotulo: 'DEDUÇÃO DA TAXA ADMINISTRATIVA', valor: totalTaxaCentavos / 100 },
    { rotulo: 'VALOR PARA FINS DE EMPENHO', valor: valorParaEmpenhoCentavos / 100, destaque: true },
    { rotulo: 'DEDUÇÃO DOS POSTOS (IRRF)', valor: totalIrCentavos / 100 },
    { rotulo: 'REPASSE FINAL', valor: repasseFinalCentavos / 100 },
  ]);
  topo2 = linhaTexto(p2, topo2, [R('Para empenho: valor do repasse menos a taxa administrativa; repasse final: valor para empenho menos IRRF.')], 12);
  topo2 = linhaTexto(p2, topo2, [R('Sem mais para o momento, colocamo-nos à disposição para quaisquer esclarecimentos que se façam necessários.')], 10);
  topo2 = linhaTexto(p2, topo2, [R('Atenciosamente,')], 12);

  const rubrica = await doc.embedPng(await baixar(rubricaUrl));
  const larguraRubrica = 160.8;
  const alturaRubrica = larguraRubrica * (rubrica.height / rubrica.width);
  p2.drawImage(rubrica, {
    x: 36.6, y: alturaPagina - topo2 - alturaRubrica, width: larguraRubrica, height: alturaRubrica,
  });
  topo2 += alturaRubrica + 12;

  topo2 = linhaTexto(p2, topo2, [B(SIGNATARIO.nome.toUpperCase())], 3);
  topo2 = linhaTexto(p2, topo2, [B('7SERV GESTÃO DE BENEFÍCIOS LTDA')], 3);
  linhaTexto(p2, topo2, [B('CNPJ: 13.858.769/0001-97')], 0);

  return doc.save();
};

/* ─── Modelo JUAZEIRO DO PIAUÍ (Requerimento de Pagamento) ─── */
const PAG_PIAUI = [595.6, 842];
const topo = (yTopo) => PAG_PIAUI[1] - yTopo; // coordenada "de cima pra baixo" (a do PDF do Word) → pdf-lib

/** "26/08 a 02/09/2026" a partir do par de datas da nota ("dd/mm/aaaa"). */
export const periodoCurto = (periodo) => {
  const a = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(periodo?.[0] || ''), b = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(periodo?.[1] || '');
  if (!a || !b) return periodo ? `${periodo[0]} a ${periodo[1]}` : '';
  return a[3] === b[3] ? `${a[1]}/${a[2]} a ${b[1]}/${b[2]}/${b[3]}` : `${a[0]} a ${b[0]}`;
};

export const TIPOS_PIAUI = ['Abastecimento', 'Manutenção (peças)', 'Abastecimento/ Manutenção (peças)'];
export const tipoPadraoPiaui = (tipo) => (tipo === 'MANUTENÇÃO' ? 'Manutenção (peças)' : tipo === 'ABASTECIMENTO' ? 'Abastecimento' : TIPOS_PIAUI[2]);

/** "2026-09-30" (campo de data) → "30/09/2026". */
export const dataBr = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };

const dataLongaHojeFortaleza = () => {
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Fortaleza', day: '2-digit', month: 'long', year: 'numeric',
  }).formatToParts(new Date());
  const valor = (tipo) => partes.find((parte) => parte.type === tipo)?.value || '';
  return `${valor('day')} de ${valor('month')} de ${valor('year')}`;
};

export const gerarPiaui = async ({ numeroNota, secretaria, valorBruto, valorLiquido, irRetido, tipo, periodo, vencimento, comRubrica = false }) => {
  const { doc, f, logo } = await abrirDoc(`Requerimento de Pagamento - NF ${numeroNota}`);
  const p = doc.addPage(PAG_PIAUI);
  const VAR = PRETO; // tudo em preto (no arquivo de modelo os campos variáveis vêm em vermelho; aqui não)
  const X = 77.8, LARGURA = 461, SIZE = 12;

  // Cabeçalho: faixa verde, quadrado azul-petróleo e logotipo (coordenadas do PDF do modelo).
  p.drawRectangle({ x: -3, y: topo(90.2), width: 598.5, height: 74.4, color: VERDE });
  p.drawRectangle({ x: 17.9, y: topo(126.7), width: 96.5, height: 115.8, color: AZUL });
  p.drawImage(logo, { x: -12.6, y: topo(101.6), width: 139.8, height: 100.2 });
  p.drawText('BENEFÍCIOS', { x: 270.9 + f.openSans.widthOfTextAtSize('     ', 36), y: topo(62.8), size: 36, font: f.openSans, color: BRANCO });

  // Rodapé: faixa verde e as duas linhas (a Tahoma do modelo, encaixada na largura original).
  p.drawRectangle({ x: 1.5, y: topo(806), width: 593.4, height: 49.2, color: VERDE });
  linhaAjustada(p, 'Rua/Street: Av. Washington Soares, Nº 3663 – Edson Queiroz – Sala/Living Room: 1416 - Torre II – CEP/ZIP Code: 60.811 - 341 –', 9.8, topo(776.6), 582, f.helv, 10, BRANCO);
  linhaAjustada(p, 'Cidade/City: Fortaleza – Estado/State: Ceará - Brazil – Fone/Phone: +55 (85) 9.9132.8518 – contato@7servbeneficios.com.br', 23.6, topo(789), 556, f.helv, 10, BRANCO);

  // Título centralizado entre as margens.
  const titulo = 'REQUERIMENTO DE PAGAMENTO';
  p.drawText(titulo, { x: X + (LARGURA - larg(f.helvB, titulo, SIZE)) / 2, y: topo(188.5), size: SIZE, font: f.helvB, color: PRETO });

  const B = (t, c = PRETO) => ({ t, f: f.helvB, c }), R = (t, c = PRETO) => ({ t, f: f.helv, c });
  const linha = (segs, yTopo, opts = {}) => paragrafo(p, segs, { x: X, y: topo(yTopo), largura: LARGURA, entrelinha: 13.8, size: SIZE, ...opts });

  linha([B('FORNECEDOR: '), R('7SERV GESTÃO DE BENEFÍCIOS LTDA.')], 271.3);
  linha([B('CNPJ: '), R('13.858.769/0001-97')], 298.9);
  linha([B('ENDEREÇO: '), R('Av. Washington Soares, nº 3663, Sala 1416 – Torre 2, Bairro Edson Queiroz, Fortaleza/CE.')], 326.5);
  linha([B('CONTATO: '), R('financeiro@7beneficios.com.br')], 367.9);

  // Sem prefixo: a linha é exatamente o que foi digitado (ex.: "À SECRETARIA MUNICIPAL DE SAÚDE - FUNDO ...").
  // Nome comprido quebra em mais linhas (sem justificar, é título): tudo que vem abaixo desce o mesmo tanto,
  // pra nunca ficar um texto por cima do outro.
  const fimSecretaria = linha([B(secretaria.trim(), VAR)], 423.1, { indente: 37.3, justificar: false });
  const extra = topo(423.1) - fimSecretaria; // pontos que a secretaria ocupou além da 1ª linha

  const extExt = (v) => reaisPorExtenso(v).replace(/,\s*/g, ' ').toUpperCase();
  const fimTexto = linha([
    R(`Vimos pelo presente solicitar a V. Sas., o pagamento da nota fiscal nº ${numeroNota}, do valor bruto de `),
    B('R$ '), B(`${formatarReais(valorBruto)} `, VAR), B(`(${extExt(valorBruto)})`, VAR),
    ...(irRetido ? [
      R(', com as retenções de IR de '),
      R(`1,20% (R$ ${formatarReais(irRetido.peca)}), 4,80% (R$ ${formatarReais(irRetido.servico)}) e 0,24% (R$ ${formatarReais(irRetido.abast)})`),
    ] : []),
    R(', com valor líquido de '),
    B('R$ '), B(`${formatarReais(valorLiquido)} `, VAR), B(`(${extExt(valorLiquido)})`, VAR),
    R(', CNPJ 13.858.769/0001-97, referente ao faturamento de '), R(tipo, VAR),
    R(' do período de '), B(periodoCurto(periodo), VAR), R('.'),
  ], 450.7 + extra, { indente: 37.3 });

  // Reserva espaço para o parágrafo, vencimento e assinatura sem sobrepor o texto.
  const venc0 = topo(519.7 + extra);
  const extra2 = Math.max(0, venc0 - (fimTexto - 27.6));
  const E = extra + extra2;

  linha([R('Vencimento em: '), B(`${vencimento}.`, VAR)], 519.7 + E, { indente: 37.3 });

  if (comRubrica) {
    const rubrica = await doc.embedPng(await baixar(rubricaUrl));
    const rw = 160.8, rh = rw * (rubrica.height / rubrica.width);
    p.drawImage(rubrica, { x: 77.8, y: topo(592 + E) + 2, width: rw, height: rh });
  }
  linha([B('7SERV GESTÃO DE BENEFÍCIOS LTDA')], 602.5 + E);
  linha([B(SIGNATARIO.nome.toUpperCase())], 616.3 + E);
  linha([B(`CPF Nº ${SIGNATARIO.cpf}`)], 630.2 + E);
  return doc.save();
};

/* ─── Modelo CÂMARA DE AQUIRAZ (Relatório de Execução dos Serviços) ─── */
const periodoExtenso = (periodo) => {
  const a = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(periodo?.[0] || '');
  const b = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(periodo?.[1] || '');
  if (!a || !b) return periodoCurto(periodo);
  const mesA = MESES[Number(a[2]) - 1].toLowerCase();
  const mesB = MESES[Number(b[2]) - 1].toLowerCase();
  if (a[3] === b[3] && a[2] === b[2]) return `${a[1]} a ${b[1]} de ${mesB} de ${b[3]}`;
  if (a[3] === b[3]) return `${a[1]} de ${mesA} a ${b[1]} de ${mesB} de ${b[3]}`;
  return `${a[1]} de ${mesA} de ${a[3]} a ${b[1]} de ${mesB} de ${b[3]}`;
};

const dataRelatorioHoje = () => {
  return `Fortaleza, ${dataLongaHojeFortaleza()}.`;
};

export const gerarAquiraz = async ({
  numeroNota, dataEmissao, mesReferencia, periodo, valorOperacoes, quantidadeTransacoes, incluirAssinatura = false,
}) => {
  const { doc, f, logo } = await abrirDoc(`Relatório de Execução dos Serviços - NF ${numeroNota}`);
  const p = doc.addPage(PAG_PIAUI);
  const X = 77.8, LARGURA = 461, SIZE = 12, ENTRELINHA = 16;
  const [LARGURA_PAGINA, ALTURA_PAGINA] = PAG_PIAUI;
  const ALTURA_CABECALHO = 115.8, ALTURA_FAIXA_RODAPE = 40;

  // Papel timbrado ancorado nas bordas físicas da página.
  p.drawRectangle({ x: 0, y: ALTURA_PAGINA - 74.4, width: LARGURA_PAGINA, height: 74.4, color: VERDE });
  p.drawRectangle({ x: 0, y: ALTURA_PAGINA - ALTURA_CABECALHO, width: 115.8, height: ALTURA_CABECALHO, color: AZUL });
  p.drawImage(logo, { x: 0, y: ALTURA_PAGINA - 100.2, width: 139.8, height: 100.2 });
  p.drawText('BENEFÍCIOS', {
    x: 270.9 + f.openSans.widthOfTextAtSize('     ', 36),
    y: ALTURA_PAGINA - 51, size: 36, font: f.openSans, color: BRANCO,
  });
  p.drawRectangle({ x: 0, y: 0, width: LARGURA_PAGINA, height: ALTURA_FAIXA_RODAPE, color: VERDE });
  linhaAjustada(p, 'Rua/Street: Av. Washington Soares, Nº 3663 – Edson Queiroz – Sala/Living Room: 1416 - Torre II – CEP/ZIP Code: 60.811 - 341 –', 5, 25, LARGURA_PAGINA - 10, f.helv, 9.5, BRANCO);
  linhaAjustada(p, 'Cidade/City: Fortaleza – Estado/State: Ceará - Brazil – Fone/Phone: +55 (85) 9.9132.8518 – contato@7servbeneficios.com.br', 10, 11, LARGURA_PAGINA - 20, f.helv, 9.5, BRANCO);

  const B = (t) => ({ t, f: f.helvB, c: PRETO });
  const R = (t) => ({ t, f: f.helv, c: PRETO });
  const centro = (texto, yTopo, size, font = f.helvB) => {
    const largura = larg(font, texto, size);
    p.drawText(seguro(font, texto), { x: (LARGURA_PAGINA - largura) / 2, y: topo(yTopo), size, font, color: PRETO });
  };
  centro('CÂMARA MUNICIPAL DE AQUIRAZ', 187, 14);
  centro('PODER LEGISLATIVO', 208, 12);
  centro('RELATÓRIO DE EXECUÇÃO DOS SERVIÇOS', 235, 14);
  centro('Gerenciamento de abastecimentos da frota', 256, 12, f.helv);
  centro(periodoExtenso(periodo), 276, 12, f.helv);

  let yTopo = 305;
  const texto = (segs, { gap = 4, ...opts } = {}) => {
    const y = topo(yTopo);
    const fim = paragrafo(p, segs, { x: X, y, largura: LARGURA, entrelinha: ENTRELINHA, size: SIZE, ...opts });
    const linhas = Math.round((y - fim) / ENTRELINHA) + 1;
    yTopo += linhas * ENTRELINHA + gap;
  };
  const campoDuplo = (esquerda, direita) => {
    const y = topo(yTopo);
    const larguraCampo = (LARGURA - 18) / 2;
    const fimEsquerda = paragrafo(p, esquerda, { x: X, y, largura: larguraCampo, entrelinha: ENTRELINHA, size: SIZE });
    const fimDireita = paragrafo(p, direita, { x: X + larguraCampo + 18, y, largura: larguraCampo, entrelinha: ENTRELINHA, size: SIZE });
    const linhas = Math.max(
      Math.round((y - fimEsquerda) / ENTRELINHA) + 1,
      Math.round((y - fimDireita) / ENTRELINHA) + 1,
    );
    yTopo += linhas * ENTRELINHA + 3;
  };
  campoDuplo([B('Contratada: '), R('7SERV GESTÃO DE BENEFÍCIOS LTDA')], [B('CNPJ: '), R('13.858.769/0001-97')]);
  campoDuplo([B('Contrato: '), R('20239037 — 3º Termo Aditivo')], [B('Vigência: '), R('12/10/2026 a 11/10/2027')]);
  campoDuplo([B('Nota fiscal: '), R(`${numeroNota} — emitida em ${dataBr(dataEmissao)}`)], [B('Competência: '), R(mesReferencia)]);
  texto([B('Valor das operações de abastecimento: '), R(`R$ ${formatarReais(valorOperacoes)}`)], { gap: 2 });

  yTopo += 7;
  texto([B('OBJETO E EXECUÇÃO NO PERÍODO')], { size: 12.5, gap: 3 });
  texto([R(`Controle informatizado da frota e intermediação de pagamentos para aquisição de combustíveis em rede credenciada, no âmbito do Contrato nº 20239037. O demonstrativo do período registra ${quantidadeTransacoes} ${quantidadeTransacoes === 1 ? 'transação' : 'transações'} de abastecimento, no total de R$ ${formatarReais(valorOperacoes)}.`)], { justificar: true, gap: 8 });
  texto([B('DOCUMENTOS E EVIDÊNCIAS ANEXAS')], { size: 12.5, gap: 3 });
  texto([R(`Relatório analítico das transações de ${periodoExtenso(periodo)}, com identificação dos veículos, datas, credenciados, responsáveis e valores; demonstrativo financeiro e de retenções da rede credenciada; NFS-e nº ${numeroNota}.`)], { justificar: true, gap: 8 });
  texto([B('OCORRÊNCIAS E RESPONSÁVEL PELA EXECUÇÃO')], { size: 12.5, gap: 3 });
  texto([R('Ocorrências relevantes: Não foram registradas ocorrências no período.')], { gap: 8 });
  texto([R('Declaro que as informações deste relatório e de seus anexos correspondem aos serviços efetivamente executados no período indicado.')], { justificar: true, gap: 8 });

  texto([R(dataRelatorioHoje())], { gap: 0 });
  const rubrica = await doc.embedPng(await baixar(rubricaUrl));
  const larguraRubrica = 170;
  const alturaRubrica = larguraRubrica * (rubrica.height / rubrica.width);
  const linhaAssinaturaTopo = Math.min(Math.max(yTopo + alturaRubrica + 24, 680), 736);
  const margemAssinatura = 140;
  p.drawLine({
    start: { x: margemAssinatura, y: topo(linhaAssinaturaTopo) },
    end: { x: LARGURA_PAGINA - margemAssinatura, y: topo(linhaAssinaturaTopo) },
    thickness: 0.8, color: PRETO,
  });

  if (incluirAssinatura) {
    p.drawImage(rubrica, {
      x: (LARGURA_PAGINA - larguraRubrica) / 2,
      y: topo(linhaAssinaturaTopo) + 8,
      width: larguraRubrica,
      height: alturaRubrica,
    });
  }

  centro(SIGNATARIO.nome.toUpperCase(), linhaAssinaturaTopo + 18, 11.5);
  centro('ADMINISTRADOR', linhaAssinaturaTopo + 34, 11, f.helv);
  return doc.save();
};
