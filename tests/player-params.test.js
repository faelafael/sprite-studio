'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolvePlayerSource } = require('../player-params.js');

test('projeto salvo: usa a API de projetos e a animacao por caminho', () => {
  const r = resolvePlayerSource('?project=elf-princess&animation=animations/piscar.json');
  assert.equal(r.characterUrl, '/api/projects/elf-princess');
  assert.equal(r.animationUrl, '/animations/piscar.json');
  assert.equal(r.error, undefined);
});

test('personagem por caminho em examples/ ou animations/', () => {
  const r = resolvePlayerSource('?character=examples/demo-character.json&animation=examples/demo-animation.json');
  assert.equal(r.characterUrl, '/examples/demo-character.json');
  assert.equal(r.animationUrl, '/examples/demo-animation.json');
});

test('rejeita caminhos com "..", pastas fora da lista e nomes invalidos', () => {
  assert.ok(resolvePlayerSource('?project=ok&animation=../server.py').error);
  assert.ok(resolvePlayerSource('?project=ok&animation=projects/x.json').error);
  assert.ok(resolvePlayerSource('?character=../projects/x.json&animation=examples/a.json').error);
  assert.ok(resolvePlayerSource('?project=../etc&animation=examples/a.json').error);
  assert.ok(resolvePlayerSource('?animation=examples/a.json').error);
  assert.ok(resolvePlayerSource('').error);
});
