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

const constantStart = source.indexOf('const WG_LASER_INTERVAL =');
const constantEnd = source.indexOf('const WG_AIR_HOLD =', constantStart);
assert.ok(constantStart >= 0 && constantEnd > constantStart, 'Não foi possível localizar as constantes dos itens.');
const constants = source.slice(constantStart, constantEnd);
const helpers = [
  extractFunction('wgStartLaserAttack', '\nfunction wgResolveLaserBlast'),
  extractFunction('wgResolveLaserBlast', '\nfunction wgUpdateLaserPower'),
  extractFunction('wgUpdateLaserPower', '\nfunction wgSpikeHit'),
  extractFunction('wgSpikeHit', '\nfunction wgUpdateSpikeObstacle'),
  extractFunction('wgUpdateSpikeObstacle', '\n// Ação (keydown)'),
].join('\n');

function createHarness() {
  const chart = [];
  const rings = [];
  const score = { health: 100 };
  const WG = {
    phase: 'play',
    attack: null,
    bossDefeated: false,
    holds: { air: null, ground: null },
    laserItem: null,
    laserAttack: null,
    nextLaserItemAt: 30,
    spikeObstacle: null,
    nextSpikeAt: 10,
    hitX: 100,
    charH: 300,
    noteR: 90,
    airFeet: 320,
    feetY: 500,
    airNoteY: 40,
    groundNoteY: 80,
    deadMinions: [],
    bossMaxHp: 100,
    bossHp: 100,
    bossHitFx: 0,
    bossShake: 0,
    bossK: 1.7,
    bossX: 800,
    floorFeet: 500,
    dmgNums: [],
    hurtT: 0,
  };
  let gameState = 'playing';
  let gameOverCalls = 0;
  const globals = {
    WG,
    chart,
    rings,
    score,
    gameState,
    CW: 1000,
    CH: 600,
    WG_SPIKE_IMG: { naturalWidth: 100, naturalHeight: 70 },
    wgHoldSfxStop() {},
    wgSyncHoldSfx() {},
    wgSfx() {},
    wgIsAir: note => !!note.air,
    wgTimeX(time, st) {
      const progress = (time - st) / 1.7;
      return WG.hitX + progress * (1000 * 1.06 - WG.hitX);
    },
    spawnBurst() {},
    wgBossCY: () => 200,
    updateLifeBar() {},
    updateHUD() {},
    gameOver() { gameOverCalls++; },
  };
  const names = Object.keys(globals);
  const factory = new Function(...names, `${constants}\n${helpers}
    return {
      updateLaser: (st, dt) => wgUpdateLaserPower(st, dt),
      updateSpikes: (st, dt, airborne) => wgUpdateSpikeObstacle(st, dt, airborne),
      resolveLaser: st => wgResolveLaserBlast(st),
      state: () => ({ WG, chart, rings, score }),
      setGameState: value => { gameState = value; },
    };
  `);
  return factory(...names.map(name => globals[name]));
}

test('o medalhão surge a cada 30 segundos, aparece antes de se mover e dispara ao chegar à personagem', () => {
  const harness = createHarness();
  harness.updateLaser(29.9, 0.05);
  assert.equal(harness.state().WG.laserItem, null);

  harness.updateLaser(30, 0.05);
  const spawned = harness.state().WG.laserItem;
  assert.ok(spawned);
  assert.ok(spawned.x >= 740 && spawned.x <= 860);
  const initialX = spawned.x;
  assert.equal(harness.state().WG.nextLaserItemAt, 60);
  harness.updateLaser(30.05, 0.05);
  assert.equal(spawned.x, initialX);

  let time = 30.05;
  for(let i=0;i<100&&!harness.state().WG.laserAttack;i++){
    time += 0.05;
    harness.updateLaser(time, 0.05);
  }
  assert.ok(harness.state().WG.laserAttack);
  assert.equal(harness.state().WG.laserItem, null);
});

test('o disparo elimina minions da janela, causa 35% de dano e respeita a vida mínima do boss', () => {
  const harness = createHarness();
  const state = harness.state();
  state.WG.laserAttack = { t: 1.35, fired: false, endSongTime: 18.7 };
  state.chart.push(
    { state: 'pending', hitTime: 18, holdDur: 0, air: false },
    { state: 'pending', hitTime: 20.5, holdDur: 0, air: true },
    { state: 'pending', hitTime: 18.72, holdDur: 0, air: true },
  );

  harness.resolveLaser(17);
  assert.equal(state.chart[0].state, 'gone');
  assert.equal(state.chart[1].state, 'pending');
  assert.equal(state.chart[2].state, 'gone');
  assert.equal(state.WG.deadMinions.length, 2);
  assert.equal(state.WG.bossHp, 65);
  assert.equal(state.WG.dmgNums[0].val, '-35%');

  state.WG.bossHp = 12;
  state.WG.laserAttack = { fired: false };
  harness.resolveLaser(17);
  assert.equal(state.WG.bossHp, 10);
});

test('o laser continua acertando minions que entram na tela durante o feixe', () => {
  const harness = createHarness();
  const state = harness.state();
  state.WG.laserAttack = { t: 1.4, fired: true, endSongTime: 17.5 };
  state.chart.push({ state: 'pending', hitTime: 18.8, holdDur: 0, air: true });

  harness.updateLaser(17.2, 0.05);

  assert.equal(state.chart[0].state, 'gone');
  assert.equal(state.WG.deadMinions.length, 1);
  assert.equal(state.WG.bossHp, 100);
});

test('espinhos não apagam minions visíveis e removem os que cruzariam sua zona antes de aparecer', () => {
  const harness = createHarness();
  const state = harness.state();
  state.WG.nextSpikeAt = 10;

  harness.updateSpikes(9.9, 0.05, false);
  assert.equal(state.WG.spikeObstacle, null);
  harness.updateSpikes(10, 0.05, false);
  assert.ok(state.WG.spikeObstacle);

  const visibleMinion = { state: 'pending', hitTime: 10.1, holdDur: 0, air: true };
  const approachingMinion = { state: 'pending', hitTime: 12, holdDur: 0, air: false };
  const distantMinion = { state: 'pending', hitTime: 15, holdDur: 0, air: false };
  state.chart.push(visibleMinion, approachingMinion, distantMinion);
  state.WG.spikeObstacle = { x: 900, width: 100, speed: 250, phase: 0 };
  harness.updateSpikes(10.05, 0.05, false);
  assert.equal(visibleMinion.state, 'pending');
  assert.equal(approachingMinion.state, 'gone');
  assert.equal(distantMinion.state, 'pending');
  assert.equal(state.score.health, 100);
});

test('a colisão dos espinhos exige sobreposição real e o salto evita o dano', () => {
  const harness = createHarness();
  const state = harness.state();
  state.WG.nextSpikeAt = 100;
  state.WG.spikeObstacle = { x: state.WG.hitX + 120, width: 100, speed: 0, phase: 0 };
  harness.updateSpikes(10, 0.05);
  assert.equal(state.score.health, 100);
  assert.ok(state.WG.spikeObstacle);

  state.WG.spikeObstacle = { x: state.WG.hitX + 50, width: 100, speed: 0, phase: 0 };
  state.WG.feetY = state.WG.airFeet;
  harness.updateSpikes(10.1, 0.05);
  assert.equal(state.score.health, 100);
  assert.ok(state.WG.spikeObstacle);

  state.WG.feetY = state.WG.floorFeet;
  harness.updateSpikes(10.2, 0.05);
  assert.equal(state.score.health, 80);
  assert.equal(state.WG.spikeObstacle, null);
});
