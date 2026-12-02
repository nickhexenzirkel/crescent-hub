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

export function gerarComprovanteMensagens({ contactName, contactPhone, messages }) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('Selecione pelo menos uma mensagem para gerar o comprovante.');
  }

  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const footerY = pageHeight - 10;
  const maxBubbleWidth = Math.min(145, pageWidth - margin * 2 - 8);
  const lineHeight = 3.6;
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
    doc.rect(0, 0, pageWidth, 16, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(title, margin, 10);

    doc.setTextColor(...CORES.texto);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    const contactLines = doc.splitTextToSize(chatName, pageWidth - margin * 2);
    let headerY = 22;
    doc.text(contactLines, margin, headerY);
    headerY += contactLines.length * 4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    if (phone) {
      doc.text(phone, margin, headerY);
      headerY += 4;
    }

    doc.setTextColor(...CORES.secundario);
    const selectionLabel = messages.length === 1 ? '1 mensagem selecionada' : `${messages.length} mensagens selecionadas`;
    doc.text(`${selectionLabel}  |  Período: ${period}`, margin, headerY + 1);
    headerY += 4;
    doc.setDrawColor(...CORES.borda);
    doc.line(margin, headerY + 1, pageWidth - margin, headerY + 1);
    y = headerY + 6;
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
      if (y + 9 > footerY) addPage();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...CORES.secundario);
      doc.text(dayLabel, pageWidth / 2, y, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      y += 4.5;
      previousDay = dayKey;
    }

    const fromMe = Boolean(message.fromMe);
    const sender = normalizarTextoPdf(fromMe ? 'Você' : (message.sender || chatName));
    const body = textoDaMensagem(message);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const lines = doc.splitTextToSize(body, maxBubbleWidth - 10);
    const widestBodyLine = lines.reduce((widest, line) => Math.max(widest, doc.getTextWidth(line)), 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const senderLines = doc.splitTextToSize(sender, maxBubbleWidth - 10);
    const widestSenderLine = senderLines.reduce((widest, line) => Math.max(widest, doc.getTextWidth(line)), 0);
    const bubbleWidth = Math.min(maxBubbleWidth, Math.max(48, widestBodyLine + 10, widestSenderLine + 10));
    let lineOffset = 0;

    while (lineOffset < lines.length) {
      const availableHeight = footerY - y;
      const topPadding = 2.7;
      const bottomPadding = 2.7;
      const timeHeight = 2.5;
      const headerHeight = lineOffset === 0 ? senderLines.length * 2.8 + 0.5 : 0;
      const fixedHeight = topPadding + bottomPadding + timeHeight + headerHeight;
      const maxLinesHere = Math.floor((availableHeight - fixedHeight) / lineHeight);
      if (maxLinesHere < 1) {
        addPage();
        continue;
      }

      const chunk = lines.slice(lineOffset, lineOffset + maxLinesHere);
      const firstChunk = lineOffset === 0;
      const bubbleHeight = topPadding + bottomPadding + timeHeight + (firstChunk ? headerHeight : 0) + chunk.length * lineHeight;
      const x = fromMe ? pageWidth - margin - bubbleWidth : margin;

      doc.setDrawColor(...CORES.borda);
      doc.setFillColor(...(fromMe ? CORES.enviado : CORES.recebido));
      doc.roundedRect(x, y, bubbleWidth, bubbleHeight, 3, 3, 'FD');
      let textY = y + topPadding;

      if (firstChunk) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(...(fromMe ? CORES.cabecalho : CORES.secundario));
        doc.text(senderLines, x + 5, textY);
        textY += headerHeight;
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...CORES.texto);
      doc.text(chunk, x + 5, textY, { lineHeightFactor: 1.05 });
      const time = formatarHora(message.timestamp);
      if (time && lineOffset + chunk.length >= lines.length) {
        doc.setFontSize(6.5);
        doc.setTextColor(...CORES.secundario);
        doc.text(time, x + bubbleWidth - 5, y + bubbleHeight - 1.2, { align: 'right' });
      }

      y += bubbleHeight + 2;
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
    doc.text(`Emitido em ${formatarDataHora(emittedAt)}.`, margin, footerY);
    doc.text(`${page}/${pageCount}`, pageWidth - margin, footerY, { align: 'right' });
  }

  doc.save(`Comprovante de Mensagens - ${nomeArquivoSeguro(chatName)}.pdf`);
}
