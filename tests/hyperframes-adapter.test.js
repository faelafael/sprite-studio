'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('../hyperframes-adapter.js');

const dir = path.join(__dirname, '..', 'examples');
const character = JSON.parse(fs.readFileSync(path.join(dir, 'demo-character.json'), 'utf8'));
const animation = JSON.parse(fs.readFileSync(path.join(dir, 'demo-animation.json'), 'utf8'));

test('amostra a animacao com fps fixo e grava visibilidade e transformacoes', () => {
  const timeline = H.toHyperframesTimeline(character, animation, { fps: 10 });
  assert.equal(timeline.format, 'sprite-animation-export');
  assert.equal(timeline.durationMs, 1200);
  assert.equal(timeline.frames.length, 12);
  assert.equal(timeline.frames[6].timeMs, 600);
  assert.ok(timeline.frames[0].visible.includes('olho_aberto'));
  assert.equal(timeline.frames[6].transforms.braco.rotation, 30);
  assert.equal(timeline.frames[6].transforms.braco.translateX, 0);
});

test('o contrato fica marcado como nao validado', () => {
  assert.equal(H.CONTRACT.status, 'unverified');
});

test('animacao invalida e fps invalido sao recusados', () => {
  assert.throws(() => H.toHyperframesTimeline(character, { format: 'x' }, { fps: 10 }), /animacao invalida/);
  assert.throws(() => H.toHyperframesTimeline(character, animation, { fps: 0 }), /fps deve ser/);
});
