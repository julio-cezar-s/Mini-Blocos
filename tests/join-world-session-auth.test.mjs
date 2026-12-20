import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync('supabase/functions/join-world-session/index.ts', 'utf8');
const line = source.split('\n').find(value => value.includes('authorization.match'));

test('join-world-session aceita Authorization Bearer padrão', () => {
  assert.ok(line, 'a função deve validar o cabeçalho Authorization');
  const literal = line.match(/authorization\.match\((\/.*\/i)\)/)?.[1];
  assert.ok(literal, 'a validação deve usar uma expressão regular explícita');
  const matcher = vm.runInNewContext(literal);
  assert.equal(matcher.test('Bearer token-de-teste'), true);
  assert.equal(matcher.test('Bearer\ttoken-de-teste'), true);
  assert.equal(matcher.test('Basic token-de-teste'), false);
});
