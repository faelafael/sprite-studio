'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const A = require('../animation.js');

const dir = path.join(__dirname, '..', 'examples');
const character = JSON.parse(fs.readFileSync(path.join(dir, 'demo-character.json'), 'utf8'));
const animation = JSON.parse(fs.readFileSync(path.join(dir, 'demo-animation.json'), 'utf8'));

// RGBA a partir do mapa (o exemplo nao depende de decodificar PNG).
function rgbaFromLabels(c) {
  const data = c.labelMap.data;
  const rgba = new Uint8Array(data.length * 4);
  data.forEach((label, i) => {
    rgba[i * 4] = label * 40;
    rgba[i * 4 + 3] = label ? 255 : 0;
  });
  return rgba;
}

test('exemplo oficial: personagem e animacao validam', () => {
  assert.deepEqual(A.validateAnimation(animation, character), { ok: true, errors: [] });
});

test('exemplo: olhos alternam pelos frames e o braco gira pela trilha', () => {
  const visible = (t) => A.poseAt(character, animation, t).map.groups.filter((g) => g.visible).map((g) => g.id).sort();
  assert.ok(visible(0).includes('olho_aberto'));
  assert.ok(visible(1000).includes('olho_fechado'));
  assert.equal(A.poseAt(character, animation, 600).locals.braco.rotation, 30);
});

test('exemplo: quadros em instantes diferentes sao diferentes e o contorno acompanha o braco', () => {
  const rgba = rgbaFromLabels(character);
  const f0 = A.renderFrame(character, rgba, animation, 0);
  const f600 = A.renderFrame(character, rgba, animation, 600);
  assert.notDeepEqual(Array.from(f0.data), Array.from(f600.data));
  const stage = A.fitToStage(f600, character.sprite.width, character.sprite.height);
  let opaque = 0;
  for (let i = 3; i < stage.length; i += 4) if (stage[i] === 255) opaque++;
  assert.ok(opaque > 0);
});
