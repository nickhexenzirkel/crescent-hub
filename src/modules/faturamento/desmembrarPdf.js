import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const TIPOS = [
  { id: 'nota-fiscal', nome: 'NOTA FISCAL', titulo: 'Nota fiscal' },
  { id: 'consumo', nome: 'RELATORIO DE CONSUMO', titulo: 'Relatório de consumo' },
  { id: 'retencao', nome: 'RELATORIO DE RETENCAO', titulo: 'Relatório de retenção' },
];

const normalizar = (texto) => texto
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toUpperCase()
  .replace(/\s+/g, ' ')
  .trim();

export const classificarPaginaPdf = (texto) => {
  const normalizado = normalizar(texto);
  if (/\bRELATORIO\s+(?:ANALITICO\s+)?DE\s+CONSUMO\b|\bDEMONSTRATIVO\s+DE\s+CONSUMO\b/.test(normalizado)) return 'consumo';
  if (/\b(?:RESUMO|RELATORIO|DEMONSTRATIVO)\s+DE\s+(?:RETENCAO|RETENCOES)\b/.test(normalizado)) return 'retencao';
  if (/\bNFS[\s-]?E\b|\bNOTA FISCAL(?: DE SERVICO)?(?: ELETRONICA)?\b/.test(normalizado)) return 'nota-fiscal';
  if (
    normalizado.includes('ID CLIENTE CREDENCIADO CNPJ SIMPLES')
    && normalizado.includes('TAXA ADM')
    && normalizado.includes('VL RETIDO')
    && normalizado.includes('VL LIQUIDO')
  ) return 'retencao';
  if (
    normalizado.includes('CNPJ DO CREDENCIADO')
    && normalizado.includes('VALOR RETIDO TOTAL')
  ) return 'retencao';
  if (
    normalizado.includes('ID DO ORCAMENTO')
    && normalizado.includes('PATRIMONIO')
    && normalizado.includes('HODOMETRO')
  ) return 'consumo';
  return null;
};

const nomeSeguro = (nome) => nome
  .replace(/\.pdf$/i, '')
  .replace(/[<>:"/\\|?*]/g, '_')
  .replace(/\s+/g, ' ')
  .replace(/[. ]+$/g, '')
  .slice(0, 100) || 'documento';

const extrairTextoPagina = async (pdf, pagina) => {
  const page = await pdf.getPage(pagina);
  const conteudo = await page.getTextContent();
  return conteudo.items.map((item) => item.str || '').join(' ');
};

export const gerarPacoteDesmembrado = async (arquivos, onProgresso = () => {}) => {
  if (!arquivos.length) throw new Error('Selecione pelo menos um PDF.');

  const zip = new JSZip();
  const resultados = [];

  for (const [indice, arquivo] of arquivos.entries()) {
    onProgresso(indice + 1, arquivos.length, arquivo.name);
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const documento = await PDFDocument.load(bytes.slice(), { ignoreEncryption: true });
    const pdfjs = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    const paginas = new Map(TIPOS.map((tipo) => [tipo.id, []]));
    const naoIdentificadas = [];

    try {
      for (let pagina = 1; pagina <= pdfjs.numPages; pagina += 1) {
        const tipo = classificarPaginaPdf(await extrairTextoPagina(pdfjs, pagina));
        if (tipo) paginas.get(tipo).push(pagina - 1);
        else naoIdentificadas.push(pagina);
      }
    } finally {
      await pdfjs.destroy();
    }

    const pasta = zip.folder(`${String(indice + 1).padStart(2, '0')} - ${nomeSeguro(arquivo.name)}`);
    for (const tipo of TIPOS) {
      const indices = paginas.get(tipo.id);
      if (!indices.length) continue;
      const separado = await PDFDocument.create();
      const copiadas = await separado.copyPages(documento, indices);
      copiadas.forEach((pagina) => separado.addPage(pagina));
      const pdfBytes = await separado.save();
      pasta.file(`${tipo.nome} - ${nomeSeguro(arquivo.name)}.pdf`, pdfBytes);
    }

    if (naoIdentificadas.length) {
      const separado = await PDFDocument.create();
      const copiadas = await separado.copyPages(documento, naoIdentificadas.map((pagina) => pagina - 1));
      copiadas.forEach((pagina) => separado.addPage(pagina));
      const pdfBytes = await separado.save();
      pasta.file(`PAGINAS NAO IDENTIFICADAS - ${nomeSeguro(arquivo.name)}.pdf`, pdfBytes);
    }

    resultados.push({
      nome: arquivo.name,
      paginas: Object.fromEntries([...paginas].map(([tipo, indices]) => [tipo, indices.length])),
      naoIdentificadas,
    });
  }

  return { blob: await zip.generateAsync({ type: 'blob' }), resultados };
};

export const tiposDocumentoPdf = TIPOS;
