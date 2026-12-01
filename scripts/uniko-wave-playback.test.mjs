import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const sourcePath = fileURLToPath(new URL(
  '../public/unikowave/index.html',
  import.meta.url,
));
const source = readFileSync(sourcePath, 'utf8');

function extractFunction(name, endMarker) {
  const start = source.indexOf(`function ${name}(){`);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `Não foi possível localizar ${name}().`);
  return source.slice(start, end);
}

const countdownSource = extractFunction('runCountdown', '\nfunction songTime()');
const videoSyncSource = extractFunction('syncVideoBg', '\n// ─── FULLSCREEN ───');

function runCountdownWith(audioBuffer) {
  const queue = [];
  const overlay = { classList: { remove() {}, add() {} }, innerHTML: '' };
  const bufferOverlay = { style: {} };
  const watchdogCounter = { calls: 0 };
  const globals = {
    document: {
      getElementById(id) {
        return id === 'countdownOverlay' ? overlay : bufferOverlay;
      },
    },
    bufferOverlay,
    setTimeout(callback) {
      queue.push(callback);
      return queue.length;
    },
    audioBuffer,
    bgMode: 'video',
    lastVideoUrl: 'clip-test-id',
    _vbAudioPlayer: null,
    _vbPlayer: null,
    _videoStartPending: false,
    _audioReleasePending: false,
    _bufferPaused: false,
    _bufferPrevState: 'playing',
    pauseStartWallMs: 0,
    gameState: 'countdown',
    watchdogCounter,
    window: { YT: { PlayerState: { PLAYING: 1 } } },
    YT: { PlayerState: { PLAYING: 1 } },
    LANE_COLORS: ['#00f0ff', '#ff2d92', '#a855f7', '#ffd700'],
    performance: { now: () => 1000 },
    _applyAudioRelease() {},
    audioIframeCmd() {},
    _bufferOverlayEl: () => bufferOverlay,
    _armBufferWatchdog: () => { watchdogCounter.calls++; },
  };
  const names = Object.keys(globals);
  const harness = new Function(...names, `${countdownSource}
    return {
      run: runCountdown,
      state: () => ({
        gameState,
        _bufferPaused,
        watchdogCalls: watchdogCounter.calls,
        overlay: bufferOverlay.style.display,
      }),
    };
  `)(...names.map(name => globals[name]));

  harness.run();
  while (queue.length) queue.shift()();
  return harness.state();
}

function runVideoSyncWith(audioBuffer) {
  let endCalls = 0;
  const globals = {
    bgMode: 'video',
    _videoBgActive: true,
    _videoBgEnding: false,
    gameState: 'playing',
    audioBuffer,
    _vbAudioPlayer: { getCurrentTime: () => 9, getDuration: () => 10 },
    _vbPlayer: null,
    _vbVisibleGivenUp: true,
    _endByVideo() { endCalls++; },
  };
  const names = Object.keys(globals);
  const sync = new Function(...names, `${videoSyncSource}
    return () => syncVideoBg();
  `)(...names.map(name => globals[name]));

  sync();
  return endCalls;
}

test('MP3 oficial não espera o clipe para liberar a partida', () => {
  const state = runCountdownWith({});
  assert.equal(state.gameState, 'playing');
  assert.equal(state._bufferPaused, false);
  assert.equal(state.watchdogCalls, 0);
});

test('partida antiga sem MP3 continua aguardando o vídeo tocar', () => {
  const state = runCountdownWith(null);
  assert.equal(state.gameState, 'paused');
  assert.equal(state._bufferPaused, true);
  assert.equal(state.watchdogCalls, 1);
});

test('MP3 oficial não encerra quando o clipe chega ao fim', () => {
  assert.equal(runVideoSyncWith({}), 0);
});

test('partida antiga sem MP3 continua encerrando junto com o vídeo', () => {
  assert.equal(runVideoSyncWith(null), 1);
});
