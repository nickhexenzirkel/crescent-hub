import { jsPDF } from 'jspdf';

const CORES = {
  cabecalho: [7, 94, 84],
  enviado: [220, 248, 198],
  recebido: [255, 255, 255],
  texto: [36, 45, 50],
  secundario: [103, 113, 119],
  borda: [220, 226, 229],
};

const normalizarTextoPdf = (value) => Array.from(String(value ?? '')
  .replace(/\r\n?/g, '\n')
  .replace(/[‘’]/g, "'")
  .replace(/[“”]/g, '"')
  .replace(/[–—]/g, '-')
  .replace(/…/g, '...'))
  .map(character => character.charCodeAt(0) > 255 && character !== '\n' && character !== '\t' ? '?' : character)
  .join('');

const dataValida = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatarData = (value, options) => {
  const date = dataValida(value);
  return date ? date.toLocaleDateString('pt-BR', options) : 'Data não informada';
};

const formatarHora = (value) => {
  const date = dataValida(value);
  return date ? date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
};

const formatarDataHora = (value) => {
  const date = dataValida(value);
  return date ? date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
};

const nomeArquivoSeguro = (value) => normalizarTextoPdf(value)
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9_-]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 60) || 'conversa';

const textoDaMensagem = (message) => {
  const typeNames = {
    image: 'Imagem',
    audio: 'Áudio',
    video: 'Vídeo',
    document: 'Documento',
    sticker: 'Figurinha',
    location: 'Localização',
  };
  const text = normalizarTextoPdf(message.text).trim();
  const typeName = typeNames[message.mediaType];
  if (!typeName) return text || '[mensagem sem texto]';
  const placeholder = `[${typeName.toLowerCase()}]`;
  return text.toLowerCase() === placeholder ? `[${typeName}]` : `[${typeName}]${text ? `\n${text}` : ''}`;
};

export function gerarComprovanteMensagens({ moduleName, contactName, contactPhone, messages }) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('Selecione pelo menos uma mensagem para gerar o comprovante.');
  }

  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const footerY = pageHeight - 14;
  const maxBubbleWidth = Math.min(145, pageWidth - margin * 2 - 8);
  const lineHeight = 4.5;
  const emittedAt = new Date();
  const validDates = messages.map(message => dataValida(message.timestamp)).filter(Boolean);
  const rangeStart = validDates.reduce((earliest, date) => !earliest || date < earliest ? date : earliest, null);
  const rangeEnd = validDates.reduce((latest, date) => !latest || date > latest ? date : latest, null);
  const period = rangeStart && rangeEnd
    ? `${rangeStart.toLocaleDateString('pt-BR')} a ${rangeEnd.toLocaleDateString('pt-BR')}`
    : 'Período não informado';
  const title = 'Comprovante de Mensagens';
  const chatName = normalizarTextoPdf(contactName || 'Contato').trim() || 'Contato';
  const phone = normalizarTextoPdf(contactPhone).trim();
  let y = 0;

  const addPageHeader = () => {
    doc.setFillColor(...CORES.cabecalho);
    doc.rect(0, 0, pageWidth, 23, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(title, margin, 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(normalizarTextoPdf(moduleName || 'Uniko'), margin, 17);

    doc.setTextColor(...CORES.texto);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(chatName, margin, 32);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    if (phone) doc.text(phone, margin, 37);
    doc.setTextColor(...CORES.secundario);
    const selectionLabel = messages.length === 1 ? '1 mensagem selecionada' : `${messages.length} mensagens selecionadas`;
    doc.text(`${selectionLabel}  |  Período: ${period}`, margin, 44);
    doc.setDrawColor(...CORES.borda);
    doc.line(margin, 49, pageWidth - margin, 49);
    y = 56;
  };

  const addPage = () => {
    doc.addPage();
    addPageHeader();
  };

  addPageHeader();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);

  let previousDay = '';
  messages.forEach((message) => {
    const date = dataValida(message.timestamp);
    const dayKey = date ? `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}` : '';
    const dayLabel = date
      ? formatarData(message.timestamp, { day: '2-digit', month: 'long', year: 'numeric' })
      : 'Data não informada';

    if (dayKey !== previousDay) {
      if (y + 11 > footerY) addPage();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...CORES.secundario);
      doc.text(dayLabel, pageWidth / 2, y, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      y += 7;
      previousDay = dayKey;
    }

    const fromMe = Boolean(message.fromMe);
    const sender = normalizarTextoPdf(fromMe ? 'Você' : (message.sender || chatName));
    const body = textoDaMensagem(message);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const lines = doc.splitTextToSize(body, maxBubbleWidth - 12);
    const widestLine = lines.reduce((widest, line) => Math.max(widest, doc.getTextWidth(line)), 0);
    const bubbleWidth = Math.min(maxBubbleWidth, Math.max(48, widestLine + 12));
    let lineOffset = 0;

    while (lineOffset < lines.length) {
      const availableHeight = footerY - y;
      const maxLinesHere = Math.floor((availableHeight - 17) / lineHeight);
      if (maxLinesHere < 1) {
        addPage();
        continue;
      }

      const chunk = lines.slice(lineOffset, lineOffset + maxLinesHere);
      const firstChunk = lineOffset === 0;
      const headerHeight = firstChunk ? 4 : 0;
      const bubbleHeight = 8 + headerHeight + chunk.length * lineHeight + 4;
      const x = fromMe ? pageWidth - margin - bubbleWidth : margin;

      doc.setDrawColor(...CORES.borda);
      doc.setFillColor(...(fromMe ? CORES.enviado : CORES.recebido));
      doc.roundedRect(x, y, bubbleWidth, bubbleHeight, 3, 3, 'FD');
      let textY = y + 5;

      if (firstChunk) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...(fromMe ? CORES.cabecalho : CORES.secundario));
        doc.text(sender, x + 6, textY);
        textY += headerHeight;
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...CORES.texto);
      doc.text(chunk, x + 6, textY, { lineHeightFactor: 1.2 });
      const time = formatarHora(message.timestamp);
      if (time && lineOffset + chunk.length >= lines.length) {
        doc.setFontSize(7);
        doc.setTextColor(...CORES.secundario);
        doc.text(time, x + bubbleWidth - 6, y + bubbleHeight - 2, { align: 'right' });
      }

      y += bubbleHeight + 3;
      lineOffset += chunk.length;
      if (lineOffset < lines.length) addPage();
    }
  });

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...CORES.borda);
    doc.line(margin, footerY - 4, pageWidth - margin, footerY - 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...CORES.secundario);
    doc.text(`Gerado pelo ${normalizarTextoPdf(moduleName || 'Uniko')} em ${formatarDataHora(emittedAt)}.`, margin, footerY);
    doc.text(`${page}/${pageCount}`, pageWidth - margin, footerY, { align: 'right' });
  }

  doc.save(`Comprovante de Mensagens - ${nomeArquivoSeguro(chatName)}.pdf`);
}
