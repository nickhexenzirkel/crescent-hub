import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const pageUrl = new URL('../public/unikowave/index.html', import.meta.url);
const source = readFileSync(fileURLToPath(pageUrl), 'utf8').replace(/\r\n/g, '\n');
const start = source.indexOf('function updateMisses(){');
const end = source.indexOf('\nfunction drawEffects', start);
assert.ok(start >= 0 && end > start, 'Não foi possível localizar updateMisses().');
const updateMisses = source.slice(start, end);

function createHarness(isSupernova) {
  let time = 10.4;
  const chart = [{ state: 'pending', hitTime: 10.1, lane: 0, holdDur: 0 }];
  const WG = {
    phase: 'play',
    attack: null,
    laserAttack: null,
    abilityKind: 'auto',
    abilityUntil: 20,
    abilityStartedAt: 10,
    hitX: 200,
    charH: 120,
    airNoteY: 100,
    groundNoteY: 300,
    supernovaAttackT: 0,
    supernovaAttackX: 0,
    supernovaAttackY: 0,
  };
  const hits = [];
  let misses = 0;
  const globals = {
    gameState: 'playing',
    songTime: () => time,
    gameMode: 'wargame',
    WG,
    chart,
    WG_SUPERNOVA_TRANSFORM_DURATION: 0.75,
    WG_SUPERNOVA_ATTACK_DURATION: 0.46,
    WIN_GOOD: 0.08,
    wgAbilityActive: () => WG.abilityUntil > time,
    wgIsSupernovaAbility: () => isSupernova,
    wgIsAir: note => note.lane >= 2,
    commitHit: note => hits.push(note),
    wgHitFx() {},
    spawnBurst() {},
    rings: [],
    wgSfx() {},
    spawnDeadMinion() {},
    scoreMiss() { misses++; },
    C_AIR: '#72ddff',
    C_GROUND: '#ffcf58',
    setHarnessTime: value => { time = value; },
    getHarnessState: () => ({ WG, chart, hits, misses }),
  };
  const names = Object.keys(globals);
  const factory = new Function(...names, `${updateMisses}
    return {
      updateMisses,
      setTime: setHarnessTime,
      state: getHarnessState,
    };
  `);
  return factory(...names.map(name => globals[name]));
}

test('a Supernova protege os minions durante a transformação e os ataca depois', () => {
  const harness = createHarness(true);
  const state = harness.state();

  harness.updateMisses();
  assert.equal(state.chart[0].state, 'pending');
  assert.equal(state.misses, 0);
  assert.equal(state.hits.length, 0);
  assert.equal(state.WG.supernovaAttackT, 0);

  harness.setTime(10.75);
  harness.updateMisses();
  assert.equal(state.chart[0].state, 'perfect');
  assert.equal(state.hits.length, 1);
  assert.equal(state.WG.supernovaAttackT, 0.46);
  assert.equal(state.WG.supernovaAttackX, state.WG.hitX + state.WG.charH * 0.48);
  assert.equal(state.WG.supernovaAttackY, state.WG.groundNoteY);
});

test('as outras habilidades automáticas continuam sem atraso de transformação', () => {
  const harness = createHarness(false);
  const state = harness.state();

  harness.setTime(10.11);
  harness.updateMisses();

  assert.equal(state.chart[0].state, 'perfect');
  assert.equal(state.hits.length, 1);
  assert.equal(state.WG.supernovaAttackT, 0);
});

test('as duas artes de forma animal e golpe estão presentes no jogo', () => {
  assert.ok(existsSync(fileURLToPath(new URL('../public/unikowave/images/supernova_beast_form.png', import.meta.url))));
  assert.ok(existsSync(fileURLToPath(new URL('../public/unikowave/images/supernova_beast_attack.png', import.meta.url))));
});
