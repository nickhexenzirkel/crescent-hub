import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const source = readFileSync(fileURLToPath(new URL('../public/unikowave/index.html', import.meta.url)), 'utf8')
  .replace(/\r\n/g, '\n');

function extractFunction(name, endMarker) {
  const start = source.indexOf(`function ${name}(`);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `Não foi possível localizar ${name}().`);
  return source.slice(start, end);
}

const policyStart = source.indexOf('const TEMP_UNLOCK_ALL = false;');
const policyEnd = source.indexOf('\ntry { wgChar=', policyStart);
assert.ok(policyStart >= 0 && policyEnd > policyStart, 'Não foi possível localizar a rotação temporária.');
const policy = source.slice(policyStart, policyEnd);
const charIdsStart = source.indexOf('const charIds =');
const charIdsEnd = source.indexOf('\n\n// Habilidade especial', charIdsStart);
assert.ok(charIdsStart >= 0 && charIdsEnd > charIdsStart, 'Não foi possível localizar charIds().');
const charIdsSource = source.slice(charIdsStart, charIdsEnd);
const helpers = [
  extractFunction('isUnlocked', '\nfunction unlockChar'),
  extractFunction('unlockChar', '\nfunction earnGW'),
  extractFunction('wishBanners', '\nfunction loadPity'),
  extractFunction('grantChar', '\nfunction renderWishPanel'),
].join('\n');

function createHarness() {
  const supernovaId = 'custom-supernova';
  const customChars = [{ id: supernovaId, name: ' Supernova ' }];
  const characters = {
    linnea: { name: 'Mizuki', alwaysUnlocked: true },
    [supernovaId]: { name: 'Supernova', alwaysUnlocked: false },
    venebra: { name: 'Lady Venebra', alwaysUnlocked: false },
  };
  const frames = { mizuki: {}, [supernovaId]: {}, venebra: {} };
  const unlocked = ['linnea', supernovaId, 'venebra'];
  let saved = null;
  const factory = new Function(
    'CUSTOM_WAVE_CHARS', 'CHARACTERS', 'WG_CHAR_FRAMES', 'loadUnlocked', 'saveUnlocked', 'getSaved',
    `${policy}\n${charIdsSource}\n${helpers}
      return {
        isUnlocked,
        isPlayableWgCharacter,
        wishBanners,
        charIds,
        unlockChar,
        grantChar,
        getSaved,
      };
    `,
  );
  const api = factory(customChars, characters, frames, () => unlocked, value => { saved = value; }, () => saved);
  return { api, supernovaId };
}

test('a rotação temporária libera somente Mizuki e Supernova, preservando outros desbloqueios salvos', () => {
  const { api, supernovaId } = createHarness();

  assert.equal(api.isUnlocked('linnea'), true);
  assert.equal(api.isUnlocked(supernovaId), true);
  assert.equal(api.isUnlocked('venebra'), false);
  assert.deepEqual(api.charIds(), ['linnea', supernovaId]);
  assert.deepEqual(api.wishBanners().map(banner => banner.id), [supernovaId]);
  assert.equal(api.isPlayableWgCharacter('mizuki'), true);
  assert.equal(api.isPlayableWgCharacter(supernovaId), true);
  assert.equal(api.isPlayableWgCharacter('venebra'), false);
});

test('Supernova temporariamente liberada não é gravada como desbloqueio permanente ao sortear', () => {
  const { api, supernovaId } = createHarness();

  assert.equal(api.unlockChar(supernovaId), false);
  assert.equal(api.grantChar(supernovaId), false);
  assert.equal(api.getSaved(), null);
});
