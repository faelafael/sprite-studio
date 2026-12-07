'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../animation.js');

function grp(id, index, extra = {}) {
  return { id, name: id, index, parentId: null, pivot: { x: 0, y: 0 }, zIndex: 0, visible: true, locked: false, ...extra };
}

function makeCharacter(width, height, labels, groups, extra = {}) {
  return {
    format: 'sprite-map',
    version: 1,
    sprite: { width, height, filename: 't.png', mimeType: 'image/png' },
    labelMap: { encoding: 'uint16-row-major', data: labels },
    groups,
    ...extra,
  };
}

// reds[i] vira o vermelho do pixel i, alpha 255.
function rgbaFromReds(reds) {
  const rgba = new Uint8Array(reds.length * 4);
  reds.forEach((r, i) => {
    rgba[i * 4] = r;
    rgba[i * 4 + 3] = 255;
  });
  return rgba;
}

// Pixel em coordenadas do sprite original (considera a origem do canvas expandido).
function at(canvas, gx, gy) {
  const x = gx - canvas.originX;
  const y = gy - canvas.originY;
  if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return { r: 0, a: 0 };
  const i = (y * canvas.width + x) * 4;
  return { r: canvas.data[i], a: canvas.data[i + 3] };
}

function anim(extra = {}) {
  return { format: 'sprite-animation', version: 1, name: 'teste', loop: false, ...extra };
}

// Personagem de teste: corpo (pixel 0) com mao filha (pixel 1). 3x1.
function armCharacter(extraGroups = [], extra = {}) {
  return makeCharacter(3, 1, [1, 2, 0], [
    grp('body', 1),
    grp('hand', 2, { parentId: 'body', pivot: { x: 1, y: 0 } }),
    ...extraGroups,
  ], extra);
}

test('validacao aceita animacao correta', () => {
  const character = armCharacter();
  const a = anim({ duration: 1000, tracks: [{ group: 'body', property: 'rotation', keys: [{ t: 0, v: 0 }, { t: 1000, v: 90 }] }] });
  assert.deepEqual(A.validateAnimation(a, character), { ok: true, errors: [] });
});

test('validacao aponta erros: formato, grupo inexistente, propriedade, chaves e duplicidade', () => {
  const character = armCharacter();
  const bad = anim({
    format: 'outro',
    tracks: [
      { group: 'nao-existe', property: 'rotation', keys: [{ t: 0, v: 0 }] },
      { group: 'body', property: 'scale', keys: [{ t: 0, v: 1 }] },
      { group: 'body', property: 'rotation', keys: [{ t: 500, v: 0 }, { t: 200, v: 9 }] },
      { group: 'body', property: 'rotation', keys: [{ t: 0, v: 0 }] },
    ],
  });
  const result = A.validateAnimation(bad, character);
  assert.equal(result.ok, false);
  const messages = result.errors.map((e) => e.message).join('|');
  assert.match(messages, /esperado "sprite-animation"/);
  assert.match(messages, /grupo inexistente: nao-existe/);
  assert.match(messages, /propriedade nao suportada: scale/);
  assert.match(messages, /tempos devem ser crescentes/);
  assert.match(messages, /trilha duplicada para body\/rotation/);
});

test('validacao rejeita duracao menor que o ultimo keyframe e sequencia vazia', () => {
  const character = armCharacter();
  const short = anim({ duration: 100, tracks: [{ group: 'body', property: 'rotation', keys: [{ t: 0, v: 0 }, { t: 500, v: 10 }] }] });
  assert.match(A.validateAnimation(short, character).errors.map((e) => e.message).join('|'), /menor que o ultimo keyframe/);
  const empty = anim({ frames: { sequence: [] } });
  assert.match(A.validateAnimation(empty, character).errors.map((e) => e.message).join('|'), /lista nao vazia obrigatoria/);
  assert.throws(() => A.assertValid(anim({}), character), /informe frames, tracks ou ambos/);
});

test('rig: contorno inexistente e ciclo de hierarquia sao erros', () => {
  const missing = armCharacter([], { rig: { version: 1, links: [{ outline: 'x', part: 'body' }] } });
  assert.match(A.validateAnimation(anim({ duration: 10, tracks: [{ group: 'body', property: 'rotation', keys: [{ t: 0, v: 0 }] }] }), missing).errors.map((e) => e.message).join('|'), /grupo inexistente: x/);

  const cyclic = makeCharacter(1, 1, [0], [grp('a', 1, { parentId: 'b' }), grp('b', 2, { parentId: null })], {
    rig: { version: 1, links: [{ outline: 'b', part: 'a' }] },
  });
  const result = A.validateAnimation(anim({ duration: 10, tracks: [{ group: 'a', property: 'rotation', keys: [{ t: 0, v: 0 }] }] }), cyclic);
  assert.equal(result.ok, false);
  assert.match(result.errors.map((e) => e.message).join('|'), /ciclo de hierarquia/);
});

test('interpolacao linear, espera antes e depois dos keyframes, e degrau', () => {
  const keys = [{ t: 100, v: 0 }, { t: 300, v: 20 }, { t: 400, v: 0, ease: 'step' }];
  assert.equal(A.valueAt(keys, 0), 0);
  assert.equal(A.valueAt(keys, 200), 10);
  assert.equal(A.valueAt(keys, 350), 20);
  assert.equal(A.valueAt(keys, 399), 20);
  assert.equal(A.valueAt(keys, 999), 0);
});

test('sem loop, o tempo fica preso no fim; com loop, volta ao inicio', () => {
  const character = armCharacter();
  const track = [{ group: 'body', property: 'rotation', keys: [{ t: 0, v: 0 }, { t: 1000, v: 90 }] }];
  const once = anim({ duration: 1000, tracks: track });
  assert.equal(A.poseAt(character, once, 2000).locals.body.rotation, 90);

  const looping = anim({ loop: true, duration: 1000, tracks: track });
  assert.equal(A.poseAt(character, looping, 1000).locals.body.rotation, 0);
  assert.equal(A.poseAt(character, looping, 1500).locals.body.rotation, 45);
});

test('duracao e calculada quando nao informada', () => {
  const a = anim({ frames: { sequence: [{ duration: 300 }, { duration: 200 }] }, tracks: [{ group: 'body', property: 'translateX', keys: [{ t: 0, v: 0 }, { t: 700, v: 3 }] }] });
  assert.equal(A.duration(a), 700);
});

test('frames discretos: visibilidade troca e faz loop; sem loop prende no ultimo frame', () => {
  const character = armCharacter([grp('eyeA', 3), grp('eyeB', 4, { visible: false })], {});
  const frames = {
    sequence: [
      { duration: 300, show: ['eyeA'], hide: ['eyeB'] },
      { duration: 200, show: ['eyeB'], hide: ['eyeA'] },
    ],
  };
  const visibleIds = (pose) => pose.map.groups.filter((g) => g.visible).map((g) => g.id).sort().join(',');
  const looping = anim({ loop: true, frames });
  assert.equal(visibleIds(A.poseAt(character, looping, 0)), 'body,eyeA,hand');
  assert.equal(visibleIds(A.poseAt(character, looping, 350)), 'body,eyeB,hand');
  assert.equal(visibleIds(A.poseAt(character, looping, 500)), 'body,eyeA,hand');
  const once = anim({ loop: false, frames });
  assert.equal(visibleIds(A.poseAt(character, once, 9999)), 'body,eyeB,hand');
});

test('hierarquia: filho acompanha a rotacao do pai', () => {
  const character = armCharacter();
  const a = anim({ duration: 1000, tracks: [{ group: 'body', property: 'rotation', keys: [{ t: 0, v: 0 }, { t: 1000, v: 90 }] }] });
  const canvas = A.renderFrame(character, rgbaFromReds([10, 20, 0]), a, 1000);
  assert.equal(at(canvas, -1, 0).r, 10); // corpo girado
  assert.equal(at(canvas, -1, 1).r, 20); // mao acompanha o corpo
});

test('contorno ligado por rig.links segue a parte; sem o link, nao', () => {
  const base = [
    grp('body', 1),
    grp('outline', 2),
  ];
  const a = anim({ duration: 1000, tracks: [{ group: 'body', property: 'rotation', keys: [{ t: 0, v: 0 }, { t: 1000, v: 90 }] }] });
  const reds = rgbaFromReds([10, 20]);

  const unlinked = makeCharacter(2, 1, [1, 2], base);
  const freeCanvas = A.renderFrame(unlinked, reds, a, 1000);
  assert.equal(at(freeCanvas, -1, 1).a, 0);
  assert.equal(at(freeCanvas, 1, 0).r, 20);

  const linked = makeCharacter(2, 1, [1, 2], base, { rig: { version: 1, links: [{ outline: 'outline', part: 'body' }] } });
  const linkedCanvas = A.renderFrame(linked, reds, a, 1000);
  assert.equal(at(linkedCanvas, -1, 1).r, 20);
  assert.equal(at(linkedCanvas, 1, 0).a, 0);
});

test('combina trilha livre com troca de frames na mesma animacao', () => {
  const character = armCharacter([grp('eye', 3)], {});
  const a = anim({
    loop: true,
    duration: 1000,
    frames: { sequence: [{ duration: 500, show: ['eye'] }, { duration: 500, hide: ['eye'] }] },
    tracks: [{ group: 'body', property: 'translateX', keys: [{ t: 0, v: 0 }, { t: 1000, v: 1 }] }],
  });
  const pose = A.poseAt(character, a, 600);
  assert.equal(pose.locals.body.translate.x, 0.6);
  assert.equal(pose.map.groups.find((g) => g.id === 'eye').visible, false);
});

test('renderizacao e nearest: alpha so 0 ou 255 e o encaixe recorta o que sai do quadro', () => {
  const character = armCharacter();
  const a = anim({ duration: 1000, tracks: [{ group: 'body', property: 'rotation', keys: [{ t: 0, v: 0 }, { t: 1000, v: 90 }] }] });
  const canvas = A.renderFrame(character, rgbaFromReds([10, 20, 0]), a, 1000);
  const stage = A.fitToStage(canvas, 3, 1);
  for (let i = 3; i < stage.length; i += 4) assert.ok(stage[i] === 0 || stage[i] === 255);
  // (-1,0) fica fora do quadro 3x1 em x=0..2 e nao aparece
  assert.equal(stage[3], 0);
});

test('poseAt nao altera o personagem original', () => {
  const character = armCharacter([], { rig: { version: 1, links: [] } });
  const snapshot = JSON.stringify(character);
  const a = anim({ duration: 1000, tracks: [{ group: 'body', property: 'rotation', keys: [{ t: 0, v: 0 }, { t: 1000, v: 90 }] }] });
  A.poseAt(character, a, 500);
  A.renderFrame(character, rgbaFromReds([10, 20, 0]), a, 500);
  assert.equal(JSON.stringify(character), snapshot);
});
