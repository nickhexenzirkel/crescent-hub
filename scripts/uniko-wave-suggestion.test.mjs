import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const readSource = relativePath => readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8')
  .replace(/\r\n/g, '\n');
const gameSource = readSource('../public/unikowave/index.html');
const tabSource = readSource('../src/modules/central-colaborador/tabs/TabUnikoWave.jsx');

function extract(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `Não foi possível localizar "${startMarker}".`);
  return source.slice(start, end);
}

const ytParserStart = gameSource.indexOf('function getYTId(url){');
const ytParserEnd = gameSource.indexOf('\n', ytParserStart);
assert.ok(ytParserStart >= 0 && ytParserEnd > ytParserStart, 'Não foi possível localizar getYTId().');
const getYTId = new Function(`${gameSource.slice(ytParserStart, ytParserEnd)}
  return getYTId;
`)();

const suggestionParserSource = extract(
  gameSource,
  'function getSuggestionVideoId(value){',
  '\nfunction submitWaveSongSuggestion()',
);
const getSuggestionVideoId = new Function('getYTId', `${suggestionParserSource}
  return getSuggestionVideoId;
`)(getYTId);

const gameSubmitSource = extract(
  gameSource,
  'function submitWaveSongSuggestion(){',
  '\nwindow.addEventListener(\'message\',event=>',
);
const reactSubmitSource = extract(
  tabSource,
  'const submitSongSuggestion = async (value) => {',
  '\n\n    const handler =',
);

function submitFromGame(url) {
  const input = { value: url };
  const button = { disabled: false, textContent: 'ENVIAR SUGESTÃO' };
  const status = { textContent: '', style: {} };
  const messages = [];
  const elements = {
    waveSuggestionUrl: input,
    waveSuggestionBtn: button,
    waveSuggestionStatus: status,
  };
  const document = { getElementById: id => elements[id] || null };
  const window = {
    parent: { postMessage: (data, origin) => messages.push({ data, origin }) },
    location: { origin: 'https://portal.example' },
  };
  const submit = new Function('document', 'getSuggestionVideoId', 'window', `${gameSubmitSource}
    return submitWaveSongSuggestion;
  `)(document, getSuggestionVideoId, window);

  submit();
  return { input, button, status, messages };
}

function createFeedbackSubmission({ databaseError = null } = {}) {
  const inserted = [];
  const replies = [];
  const supabase = {
    from(table) {
      assert.equal(table, 'feedbacks');
      return {
        async insert(row) {
          inserted.push(row);
          return { error: databaseError };
        },
      };
    },
  };
  const pending = { current: false };
  const submit = new Function(
    'supabase', 'playerName', 'songSuggestionPending', 'replyToGame', 'console',
    `${reactSubmitSource}
      return submitSongSuggestion;
    `,
  )(
    supabase,
    () => 'Colaboradora Teste',
    pending,
    (ok, message) => replies.push({ ok, message }),
    { error() {} },
  );
  return { submit, inserted, replies, pending };
}

test('aceita links de vídeo do YouTube e rejeita outros domínios', () => {
  assert.equal(getSuggestionVideoId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(getSuggestionVideoId('youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(getSuggestionVideoId('https://example.com/watch?v=dQw4w9WgXcQ'), '');
  assert.equal(getSuggestionVideoId('não é um link'), '');
});

test('o formulário envia o ID validado ao Portal sem iniciar uma partida', () => {
  const result = submitFromGame('https://youtu.be/dQw4w9WgXcQ');
  assert.equal(result.messages.length, 1);
  assert.deepEqual(result.messages[0], {
    data: { type: 'UNIKO_WAVE_SONG_SUGGESTION', videoId: 'dQw4w9WgXcQ' },
    origin: 'https://portal.example',
  });
  assert.equal(result.button.disabled, true);
});

test('a sugestão vira feedback não lido na Caixa de Entrada dos administradores', async () => {
  const result = createFeedbackSubmission();
  await result.submit('dQw4w9WgXcQ');
  assert.deepEqual(result.inserted[0], {
    employee_name: 'Colaboradora Teste',
    category: 'Sugestão',
    message: 'Sugestão de música para o Uniko Wave:\nhttps://www.youtube.com/watch?v=dQw4w9WgXcQ',
    anonymous: false,
    read: false,
    created_at: result.inserted[0].created_at,
  });
  assert.ok(Number.isFinite(Date.parse(result.inserted[0].created_at)));
  assert.equal(result.replies[0].ok, true);
  assert.equal(result.pending.current, false);
});

test('ID inválido não grava feedback e retorna uma mensagem de erro', async () => {
  const result = createFeedbackSubmission();
  await result.submit('url-invalida');
  assert.equal(result.inserted.length, 0);
  assert.equal(result.replies[0].ok, false);
  assert.equal(result.pending.current, false);
});

test('falha no Supabase é comunicada e permite tentar novamente', async () => {
  const result = createFeedbackSubmission({ databaseError: new Error('offline') });
  await result.submit('dQw4w9WgXcQ');
  assert.equal(result.replies[0].ok, false);
  assert.equal(result.pending.current, false);
});
