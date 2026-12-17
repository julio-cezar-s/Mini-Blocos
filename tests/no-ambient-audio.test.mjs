import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../js/audio/sound.js', import.meta.url), 'utf8');

test('sons ambientes de pássaros e grilos permanecem desativados', () => {
  assert.doesNotMatch(source, /ambT|passarinhos de dia|grilos à noite/);
  assert.doesNotMatch(source, /f:4300,d:\.03,v:\.035/);
  assert.doesNotMatch(source, /f=2600\+rnd\(\)\*1600/);
});

test('efeitos de jogo e sons de animais continuam disponíveis', () => {
  assert.match(source, /function blockSnd\(/);
  assert.match(source, /function cry\(/);
  assert.match(source, /function hoof\(/);
  assert.match(source, /function splash\(/);
  assert.match(source, /const _damage=damage/);
});
