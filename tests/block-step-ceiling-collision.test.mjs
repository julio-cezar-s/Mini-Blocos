import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const loop = fs.readFileSync('js/core/loop.js', 'utf8');
const player = fs.readFileSync('js/player/player.js', 'utf8');

const hitStart = player.indexOf('function hit(px,py,pz){');
const hitEnd = player.indexOf('\n', player.indexOf('return false;}', hitStart)) + 1;
assert.ok(hitStart >= 0 && hitEnd > hitStart, 'a função real de colisão deve existir');
const hitSource = player.slice(hitStart, hitEnd);

const movementStart = loop.indexOf('let stepped=false;');
const movementEnd = loop.indexOf('const gnd0=P.ground,prevY=P.y;', movementStart);
assert.ok(movementStart >= 0 && movementEnd > movementStart, 'o trecho real de subida em blocos deve existir');
const movementSource = loop.slice(movementStart, movementEnd);

const cameraStart = loop.indexOf('stepOff=Math.max(-.75,Math.min(PH-EY-.1,stepOff));');
const cameraEnd = loop.indexOf('camera.rotation.y=', cameraStart);
assert.ok(cameraStart >= 0 && cameraEnd > cameraStart, 'o trecho real de posicionamento da câmera deve existir');
const cameraSource = loop.slice(cameraStart, cameraEnd);

function simulateStep(ceilingY) {
  const P = { x: .5, y: 0, z: .5, vx: 2, vy: 0, vz: 0, ground: true };
  const context = {
    P,
    dt: .1,
    stepOff: 0,
    PRAD: .35,
    PH: 1.79 / .6,
    PLAYER_STEP_UP: 1.001,
    solid: (x, y, z) => x === 1 && z === 0 && (y === 0 || y === ceilingY),
    rampWall: () => false
  };
  vm.runInNewContext(hitSource, context);
  vm.runInNewContext(movementSource, context);
  return context;
}

test('bloco comum não permite subir quando o teto ocupa o espaço da cabeça', () => {
  const context = simulateStep(3);
  assert.equal(context.P.y, 0, 'o jogador deve permanecer no nível original');
  assert.equal(context.P.x, .5, 'o jogador não deve avançar para dentro do bloco');
});

test('bloco comum permite subir quando há espaço físico suficiente sob o teto', () => {
  const context = simulateStep(4);
  assert.ok(context.P.y >= 1 && context.P.y < 1.01, 'a subida deve ser de um bloco, sem atravessar o teto');
  assert.ok(context.P.x > .5, 'o jogador deve conseguir avançar');
});

test('a câmera permanece dentro do volume do jogador após a suavização do degrau', () => {
  const context = simulateStep(4);
  const camera = { position: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } } };
  context.camera = camera;
  context.EY = 1.6 / .6;
  context.PH = 1.79 / .6;
  context.dt = 1 / 60;
  vm.runInNewContext(cameraSource, context);
  const relativeY = camera.position.y - context.P.y;
  assert.ok(relativeY >= .1, 'a câmera não pode ficar abaixo dos pés');
  assert.ok(relativeY <= context.PH - .1, 'a câmera não pode ultrapassar o topo físico do jogador');
});
