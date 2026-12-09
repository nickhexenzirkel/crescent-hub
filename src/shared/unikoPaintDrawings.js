import { supabase } from '../contexts/user';

export const PAINT_DRAWING_ID_PREFIX = 'paint-drawing-';

export const normalizePaintWord = (word) => String(word || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

const drawingId = (word) => `${PAINT_DRAWING_ID_PREFIX}${normalizePaintWord(word)}`;

export const loadPaintDrawing = async (word) => {
  const { data, error } = await supabase.from('uniko_paint_state')
    .select('state').eq('id', drawingId(word)).maybeSingle();
  if (error) throw error;
  const state = data?.state;
  if (Array.isArray(state?.actions) || (state?.kind === 'bot-image' && /^https:\/\//i.test(state.imageUrl || ''))) {
    return state;
  }
  return null;
};

export const loadPaintDrawings = async () => {
  const { data, error } = await supabase.from('uniko_paint_state')
    .select('id, state').like('id', `${PAINT_DRAWING_ID_PREFIX}%`);
  if (error) throw error;
  return (data || []).reduce((drawings, row) => {
    const key = row.id.slice(PAINT_DRAWING_ID_PREFIX.length);
    if (key && (Array.isArray(row.state?.actions)
      || (row.state?.kind === 'bot-image' && /^https:\/\//i.test(row.state.imageUrl || '')))) {
      drawings[key] = row.state;
    }
    return drawings;
  }, {});
};

export const savePaintDrawing = async (word, actions) => {
  if (!normalizePaintWord(word)) throw new Error('Escolha uma palavra válida.');
  if (!Array.isArray(actions) || !actions.length) throw new Error('Faça o desenho antes de salvar.');
  const { error } = await supabase.from('uniko_paint_state').upsert({
    id: drawingId(word),
    state: { kind: 'bot-drawing', word, actions },
    updated_at: new Date().toISOString(),
  }, { onConflict: 'id' });
  if (error) throw error;
};

export const savePaintImage = async (word, image) => {
  if (!normalizePaintWord(word)) throw new Error('Escolha uma palavra válida.');
  if (!/^https:\/\//i.test(image?.imageUrl || '') || !/^https:\/\//i.test(image?.sourceUrl || '')) {
    throw new Error('A imagem precisa ter endereços seguros e uma fonte identificada.');
  }
  const { error } = await supabase.from('uniko_paint_state').upsert({
    id: drawingId(word),
    state: { kind: 'bot-image', word, ...image },
    updated_at: new Date().toISOString(),
  }, { onConflict: 'id' });
  if (error) throw error;
};

export const isPaintDrawingId = (id) => String(id || '').startsWith(PAINT_DRAWING_ID_PREFIX);
