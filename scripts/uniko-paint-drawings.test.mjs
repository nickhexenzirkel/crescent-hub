import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const sourcePath = fileURLToPath(new URL(
  '../src/modules/central-colaborador/tabs/TabUnikoPaint.jsx',
  import.meta.url,
));
const source = readFileSync(sourcePath, 'utf8');
const normalizar = value => (value || '').toLowerCase().normalize('NFD')
  .replace(/\p{Diacritic}/gu, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()
  .replace(/\s+/g, ' ');

const themesStart = source.indexOf('const THEMES = [') + 'const THEMES = '.length;
const themesEnd = source.indexOf('const GERAL', themesStart);
assert.ok(themesStart >= 0 && themesEnd > themesStart, 'Não foi possível localizar os baralhos.');
const themes = Function(`return ${source.slice(themesStart, source.lastIndexOf(';', themesEnd))}`)();

const drawingStart = source.indexOf('const desenhoDoBot =');
const drawingEndMarker = source.indexOf('const distancia =', drawingStart);
const drawingEnd = source.lastIndexOf('};', drawingEndMarker) + 2;
assert.ok(drawingStart >= 0 && drawingEndMarker > drawingStart, 'Não foi possível localizar o gerador.');
const desenhoDoBot = Function('norm', 'THEMES', `
  ${source.slice(drawingStart, drawingEnd)}
  return desenhoDoBot;
`)(normalizar, themes);

const geral = [...new Set(themes.flatMap(theme => theme.words))];
const temasParaAuditar = [...themes, { id: 'geral', words: geral }];
const tiposDeForma = new Set(['l', 'r', 'c', 's', 'tri', 'hex', 'star', 'heart']);

const validarDesenho = (word, themeId) => {
  const shapes = desenhoDoBot(word, themeId);
  assert.ok(Array.isArray(shapes) && shapes.length > 0, `${themeId}: "${word}" não gerou desenho.`);
  for (const shape of shapes) {
    assert.ok(tiposDeForma.has(shape.t), `${themeId}: "${word}" gerou forma desconhecida.`);
    const points = shape.t === 's' ? shape.pts : [shape.a, shape.b];
    for (const point of points) {
      if (!point) continue;
      assert.ok(Number.isFinite(point.x) && point.x >= 0 && point.x <= 1, `${themeId}: X inválido em "${word}".`);
      assert.ok(Number.isFinite(point.y) && point.y >= 0 && point.y <= 1, `${themeId}: Y inválido em "${word}".`);
    }
  }
  return shapes;
};

test('todo termo de cada tema e do Geral gera formas válidas', () => {
  let total = 0;
  for (const theme of temasParaAuditar) {
    for (const word of theme.words) {
      validarDesenho(word, theme.id);
      total++;
    }
  }
  assert.equal(temasParaAuditar.length, 36);
  assert.equal(geral.length, 1597);
  assert.equal(total, 3458);
});

test('palavras sem regra individual usam várias categorias de desenho', () => {
  const categorias = new Set(themes.map(theme => (
    JSON.stringify(desenhoDoBot('__termo_sem_regra__', theme.id))
  )));
  assert.ok(categorias.size >= 20, `Só existem ${categorias.size} categorias reserva.`);
});

test('Geral preserva a categoria original de termos acentuados e hifenizados', () => {
  for (const word of ['estrela-do-mar', 'cachorro-quente', 'Sunga Branca do João']) {
    const sourceTheme = themes.find(theme => theme.words.some(item => normalizar(item) === normalizar(word)));
    assert.ok(sourceTheme, `O termo "${word}" precisa existir em um tema de origem.`);
    assert.deepEqual(
      validarDesenho(word, 'geral'),
      validarDesenho(word, sourceTheme.id),
      `Geral não preservou o desenho de "${word}".`,
    );
  }
});

test('palavras que já caíram no desenho de peixe têm desenhos próprios', () => {
  const fish = JSON.stringify(desenhoDoBot('peixe', 'animais'));
  for (const [word, themeId] of [
    ['perucas', 'cagonas'],
    ['She Knows', 'cagonas'],
    ['Sunga Branca do João', 'cagonas'],
  ]) {
    const drawing = JSON.stringify(validarDesenho(word, themeId));
    assert.notEqual(drawing, fish, `"${word}" recebeu o desenho de peixe.`);
  }
});
