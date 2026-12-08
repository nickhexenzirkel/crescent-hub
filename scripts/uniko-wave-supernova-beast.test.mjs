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
const strikeStart = source.indexOf('function wgSupernovaStrike(');
const strikeEnd = source.indexOf('\nfunction wgSupernovaTeleportPosition', strikeStart);
assert.ok(strikeStart >= 0 && strikeEnd > strikeStart, 'Não foi possível localizar wgSupernovaStrike().');
const supernovaStrike = source.slice(strikeStart, strikeEnd);
const teleportStart = source.indexOf('function wgSupernovaTeleportPosition(');
const teleportEnd = source.indexOf('\nfunction updateMisses', teleportStart);
assert.ok(teleportStart >= 0 && teleportEnd > teleportStart, 'Não foi possível localizar wgSupernovaTeleportPosition().');
const teleportPosition = source.slice(teleportStart, teleportEnd);
const spriteFrameStart = source.indexOf('const WG_SUPERNOVA_BEAST_FRAME_WIDTH =');
const spriteFrameEnd = source.indexOf('\nconst WG_SUPERNOVA_BEAST_IMG', spriteFrameStart);
assert.ok(spriteFrameStart >= 0 && spriteFrameEnd > spriteFrameStart, 'Não foi possível localizar o atlas da Supernova.');
const spriteFrameCode = source.slice(spriteFrameStart, spriteFrameEnd);
const spriteFrameHarness = new Function(`${spriteFrameCode}
  return {
    frameAt: wgSupernovaBeastFrameAt,
    drawFrame: wgDrawSupernovaBeastFrame,
    frameCount: WG_SUPERNOVA_BEAST_FRAME_COUNT,
    fps: WG_SUPERNOVA_BEAST_FPS,
  };
`)();

function createHarness(isSupernova) {
  let time = 10.4;
  const chart = [{ state: 'pending', hitTime: 11, lane: 0, holdDur: 0 }];
  const WG = {
    phase: 'play',
    attack: null,
    laserAttack: null,
    laserMissWindow: null,
    abilityKind: 'auto',
    abilityUntil: 20,
    abilityStartedAt: 10,
    hitX: 200,
    charX: 160,
    charH: 120,
    airNoteY: 100,
    groundNoteY: 300,
    feetY: 300,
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
    wgTimeX(noteTime, now) {
      return WG.hitX + ((noteTime - now) / 1.7) * (1000 * 1.06 - WG.hitX);
    },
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
  const factory = new Function(...names, `${supernovaStrike}
    ${updateMisses}
    return {
      updateMisses,
      setTime: setHarnessTime,
      state: getHarnessState,
    };
  `);
  return factory(...names.map(name => globals[name]));
}

test('a Supernova aguarda a transformação e teletransporta até o minion antes do tempo de acerto', () => {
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
  const expectedMinionX=state.WG.hitX+((11-10.75)/1.7)*(1000*1.06-state.WG.hitX);
  assert.equal(state.WG.supernovaAttackX, expectedMinionX);
  assert.equal(state.WG.supernovaAttackY, state.WG.groundNoteY);
});

test('notas que passam durante a transformação são resolvidas sem penalidade', () => {
  const harness = createHarness(true);
  const state = harness.state();
  state.chart[0].hitTime=10.1;

  harness.updateMisses();
  assert.equal(state.chart[0].state, 'pending');
  assert.equal(state.misses, 0);

  harness.setTime(10.76);
  harness.updateMisses();
  assert.equal(state.chart[0].state, 'perfect');
  assert.equal(state.hits.length, 1);
  assert.equal(state.misses, 0);
});

test('notas que atravessam a janela do raio rosa não viram erro depois da animação', () => {
  const harness = createHarness(false);
  const state = harness.state();
  state.chart[0].hitTime=10.1;
  state.WG.laserMissWindow={from:10,until:13.05};
  state.WG.laserAttack={endSongTime:13.05};
  harness.setTime(10.4);

  harness.updateMisses();
  assert.equal(state.chart[0].state, 'pending');
  assert.equal(state.misses, 0);

  state.WG.laserAttack=null;
  harness.setTime(13.2);
  harness.updateMisses();
  assert.equal(state.chart[0].state, 'gone');
  assert.equal(state.misses, 0);
});

test('a transição continua protegida se uma fase de ataque interromper a ação automática', () => {
  const harness = createHarness(true);
  const state = harness.state();
  state.chart[0].hitTime=10.1;
  state.WG.attack={};

  harness.updateMisses();

  assert.equal(state.chart[0].state, 'gone');
  assert.equal(state.misses, 0);
});

test('as outras habilidades automáticas continuam sem atraso de transformação', () => {
  const harness = createHarness(false);
  const state = harness.state();
  state.chart[0].hitTime=10.1;

  harness.setTime(10.11);
  harness.updateMisses();

  assert.equal(state.chart[0].state, 'perfect');
  assert.equal(state.hits.length, 1);
  assert.equal(state.WG.supernovaAttackT, 0);
});

test('a Supernova retorna à posição inicial após o teleporte e o golpe', () => {
  const globals = {
    WG_SUPERNOVA_ATTACK_DURATION: 0.46,
    WG_SUPERNOVA_TELEPORT_DURATION: 0.06,
    WG_SUPERNOVA_STRIKE_END: 0.27,
  };
  const names=Object.keys(globals);
  const factory=new Function(...names,`${teleportPosition}\nreturn wgSupernovaTeleportPosition;`);
  const position=factory(...names.map(name=>globals[name]));

  assert.deepEqual(position(0,100,200,300,400),{x:100,feet:200});
  assert.deepEqual(position(0.15,100,200,300,400),{x:300,feet:400});
  const returning=position(0.36,100,200,300,400);
  assert.ok(returning.x>100&&returning.x<300);
  assert.ok(returning.feet>200&&returning.feet<400);
  assert.deepEqual(position(0.46,100,200,300,400),{x:100,feet:200});
});

test('os quadros do lobo avançam a 24 fps e repetem sem depender de WebP animado', () => {
  assert.equal(spriteFrameHarness.frameAt(0), 0);
  assert.equal(spriteFrameHarness.frameAt(0.04), 0);
  assert.equal(spriteFrameHarness.frameAt(0.05), 1);
  assert.equal(spriteFrameHarness.frameAt(spriteFrameHarness.frameCount / spriteFrameHarness.fps), 0);
  assert.equal(spriteFrameHarness.frameAt(-1), 0);

  const calls = [];
  spriteFrameHarness.drawFrame({ drawImage: (...args) => calls.push(args) }, 'atlas', 54, -50, -80, 100, 80);
  assert.deepEqual(calls, [['atlas', 2560, 3600, 640, 360, -50, -80, 100, 80]]);
});

test('a forma feral usa atlas transparente com duração de 2,29s nas transformações e nos golpes', () => {
  const atlasPath = fileURLToPath(new URL('../public/unikowave/images/supernova_beast_atlas.webp', import.meta.url));
  const atlas = readFileSync(atlasPath);
  assert.equal(atlas.toString('ascii', 0, 4), 'RIFF');
  assert.equal(atlas.toString('ascii', 8, 12), 'WEBP');

  const chunks = [];
  for (let offset = 12; offset + 8 <= atlas.length;) {
    const type = atlas.toString('ascii', offset, offset + 4);
    const size = atlas.readUInt32LE(offset + 4);
    const data = atlas.subarray(offset + 8, offset + 8 + size);
    chunks.push({ type, data });
    offset += 8 + size + (size & 1);
  }

  const extension = chunks.find(({ type }) => type === 'VP8X');
  const width = extension?.data.readUIntLE(4, 3) + 1;
  const height = extension?.data.readUIntLE(7, 3) + 1;
  const durationMs = spriteFrameHarness.frameCount / spriteFrameHarness.fps * 1000;

  assert.ok(extension && (extension.data[0] & 0x10) === 0x10, 'O atlas WebP deve conter canal alpha.');
  assert.equal(extension.data[0] & 0x02, 0, 'O atlas deve ser estático para o canvas controlar os quadros.');
  assert.equal(chunks.some(({ type }) => type === 'ANMF'), false);
  assert.deepEqual([width, height], [3200, 3960]);
  assert.equal(spriteFrameHarness.frameCount, 55);
  assert.ok(durationMs >= 2250 && durationMs <= 2350, 'A duração deve corresponder ao vídeo acelerado em 3x.');
  assert.ok(source.includes('const WG_SUPERNOVA_ATTACK_IMG = WG_SUPERNOVA_BEAST_IMG;'));
  assert.ok(source.includes("WG_SUPERNOVA_BEAST_IMG.src = 'images/supernova_beast_atlas.webp';"));
  assert.ok(source.includes('drawCharacterSprite(attackImage,beastHeight,transformProgress<1?transformProgress:1,feet,beastFrame);'));
  assert.ok(existsSync(fileURLToPath(new URL('../public/unikowave/images/supernova_beast_attack.png', import.meta.url))));
});
