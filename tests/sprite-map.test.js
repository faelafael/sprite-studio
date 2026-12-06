'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../sprite-map.js');

// Sprite 3x3. Grupo 1 (corpo) = pixels 0,1,3; grupo 2 (cauda) = pixel 4; demais não atribuídos.
function makeMap(extra = {}) {
  return {
    format: 'sprite-map',
    version: 1,
    sprite: { width: 3, height: 3, filename: 'sprite.png', mimeType: 'image/png' },
    labelMap: {
      encoding: 'uint16-row-major',
      data: [1, 1, 0, 1, 2, 0, 0, 0, 0],
    },
    groups: [
      { id: 'body', name: 'Corpo', index: 1, parentId: null, pivot: { x: 1.5, y: 1.5 }, zIndex: 0, visible: true, locked: false },
      { id: 'tail', name: 'Cauda', index: 2, parentId: null, pivot: { x: 1, y: 1 }, zIndex: 1, visible: true, locked: false },
    ],
    ...extra,
  };
}

// RGBA: pixel i = (i+1, 0, 0, 255) para os pixels 0..4 e 8; transparente nos demais.
function makeRgba(map) {
  const n = map.sprite.width * map.sprite.height;
  const rgba = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const opaque = i < 5 || i === 8;
    rgba[i * 4] = i + 1;
    rgba[i * 4 + 3] = opaque ? 255 : 0;
  }
  return rgba;
}

function customMap(width, height, labels, groups) {
  return {
    format: 'sprite-map',
    version: 1,
    sprite: { width, height, filename: 's.png', mimeType: 'image/png' },
    labelMap: { encoding: 'uint16-row-major', data: labels },
    groups,
  };
}

function grp(id, index, extra = {}) {
  return { id, name: id, index, parentId: null, pivot: { x: 0, y: 0 }, zIndex: 0, visible: true, locked: false, ...extra };
}

// reds[i] vira o vermelho do pixel i, com alpha 255.
function rgbaFromReds(reds) {
  const rgba = new Uint8Array(reds.length * 4);
  reds.forEach((r, i) => {
    rgba[i * 4] = r;
    rgba[i * 4 + 3] = 255;
  });
  return rgba;
}

// Pixel no canvas (coordenadas locais do canvas).
function pixelAt(canvas, x, y) {
  const i = (y * canvas.width + x) * 4;
  return { r: canvas.data[i], a: canvas.data[i + 3] };
}

// Pixel em coordenadas do canvas original (usa originX/originY).
function globalAt(canvas, gx, gy) {
  return pixelAt(canvas, gx - canvas.originX, gy - canvas.originY);
}

function opaqueReds(data) {
  const out = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3]) out.push(data[i]);
  return out.sort((a, b) => a - b);
}

test('importMap e exportMap fazem round-trip', () => {
  const map = makeMap();
  const again = m.importMap(m.exportMap(map));
  assert.deepEqual(again, map);
});

test('validate rejeita index duplicado, pixel órfão e tamanho errado', () => {
  const dup = makeMap();
  dup.groups[1].index = 1;
  assert.throws(() => m.validate(dup), /index duplicado/);

  const orphan = makeMap();
  orphan.labelMap.data[8] = 9;
  assert.throws(() => m.validate(orphan), /inexistente/);

  const size = makeMap();
  size.labelMap.data.pop();
  assert.throws(() => m.validate(size), /width\*height/);
});

test('groupMask e groupBounds calculam máscara e bounding box', () => {
  const map = makeMap();
  assert.deepEqual(Array.from(m.groupMask(map, 'body')), [1, 1, 0, 1, 0, 0, 0, 0, 0]);
  assert.deepEqual(m.groupBounds(map, 'body'), { x: 0, y: 0, width: 2, height: 2 });
  assert.deepEqual(m.groupBounds(map, 'tail'), { x: 1, y: 1, width: 1, height: 1 });
});

test('grupo vazio não tem bounding box', () => {
  const map = makeMap();
  map.groups.push(grp('empty', 3, { zIndex: 2, pivot: { x: 0, y: 0 } }));
  assert.equal(m.groupBounds(map, 'empty'), null);
  assert.deepEqual(Array.from(m.groupMask(map, 'empty')), new Array(9).fill(0));
});

test('extractLayer preserva pixels exatos e deixa o resto transparente', () => {
  const map = makeMap();
  const rgba = makeRgba(map);
  const layer = m.extractLayer(map, rgba, 'body');
  assert.deepEqual(Array.from(layer.data.subarray(0, 4)), [1, 0, 0, 255]);
  assert.deepEqual(Array.from(layer.data.subarray(4, 8)), [2, 0, 0, 255]);
  assert.deepEqual(Array.from(layer.data.subarray(12, 16)), [4, 0, 0, 255]);
  assert.equal(layer.data[4 * 4 + 3], 0);
});

test('rotação de 90 graus em torno do centro do sprite é exata', () => {
  const map = makeMap();
  const layer = m.extractLayer(map, makeRgba(map), 'body');
  const rotated = m.transformLayer(layer, { pivot: { x: 1.5, y: 1.5 }, rotation: 90 });
  const alphaAt = (x, y) => rotated.data[(y * 3 + x) * 4 + 3];
  const redAt = (x, y) => rotated.data[(y * 3 + x) * 4];
  assert.equal(redAt(2, 0), 1);
  assert.equal(redAt(2, 1), 2);
  assert.equal(redAt(1, 0), 4);
  assert.equal(alphaAt(1, 1), 0);
  assert.equal(alphaAt(0, 0), 0);
  let r = layer;
  for (let k = 0; k < 4; k++) r = m.transformLayer(r, { pivot: { x: 1.5, y: 1.5 }, rotation: 90 });
  assert.deepEqual(Array.from(r.data), Array.from(layer.data));
});

test('translação inteira desloca sem borrar e descarta o que sai', () => {
  const map = makeMap();
  const layer = m.extractLayer(map, makeRgba(map), 'body');
  const moved = m.transformLayer(layer, { translate: { x: 1, y: 0 } });
  assert.equal(moved.data[(0 * 3 + 1) * 4], 1);
  assert.equal(moved.data[(0 * 3 + 2) * 4], 2);
  assert.equal(moved.data[(0 * 3 + 0) * 4 + 3], 0);
  const reds = new Set();
  for (let i = 0; i < 9; i++) if (moved.data[i * 4 + 3]) reds.add(moved.data[i * 4]);
  assert.deepEqual([...reds].sort(), [1, 2, 4]);
});

test('compose sem transformação reproduz o sprite nos pixels atribuídos', () => {
  const map = makeMap();
  const rgba = makeRgba(map);
  const layers = map.groups.map((g) => m.extractLayer(map, rgba, g.id));
  const out = m.compose(layers, 3, 3);
  for (let i = 0; i < 9; i++) {
    const assigned = map.labelMap.data[i] !== 0;
    const expectedA = assigned ? rgba[i * 4 + 3] : 0;
    assert.equal(out[i * 4 + 3], expectedA, `alpha pixel ${i}`);
    if (expectedA) assert.equal(out[i * 4], rgba[i * 4], `cor pixel ${i}`);
  }
});

test('compose respeita zIndex e ignora camadas invisíveis', () => {
  const a = { width: 1, height: 1, data: new Uint8Array([10, 0, 0, 255]), zIndex: 2, visible: true };
  const b = { width: 1, height: 1, data: new Uint8Array([20, 0, 0, 255]), zIndex: 1, visible: true };
  const hidden = { width: 1, height: 1, data: new Uint8Array([30, 0, 0, 255]), zIndex: 3, visible: false };
  assert.equal(m.compose([a, b, hidden], 1, 1)[0], 10);
});

test('alpha parcial faz composição sem sair de 0..255', () => {
  const bottom = { width: 1, height: 1, data: new Uint8Array([0, 0, 0, 255]), zIndex: 0 };
  const top = { width: 1, height: 1, data: new Uint8Array([255, 255, 255, 128]), zIndex: 1 };
  const out = m.compose([bottom, top], 1, 1);
  assert.ok(out[0] >= 0 && out[0] <= 255);
  assert.equal(out[3], 255);
  assert.ok(Math.abs(out[0] - 128) <= 1);
});

test('transformLayerExpanded: braço girado 90° não é recortado', () => {
  // Braço horizontal de 4 pixels a partir do canto (0,0); girar 90° o põe para baixo, à esquerda de x=0.
  const map = customMap(4, 1, [1, 1, 1, 1], [grp('arm', 1)]);
  const layer = m.extractLayer(map, rgbaFromReds([1, 2, 3, 4]), 'arm');
  const out = m.transformLayerExpanded(layer, { pivot: { x: 0, y: 0 }, rotation: 90 });
  assert.equal(out.originX, -1);
  assert.equal(out.originY, 0);
  assert.equal(out.width, 1);
  assert.equal(out.height, 4);
  assert.deepEqual(opaqueReds(out.data), [1, 2, 3, 4]);
  for (let y = 0; y < 4; y++) assert.equal(pixelAt(out, 0, y).r, y + 1);
});

test('transformLayerExpanded: 90° com pivô inteiro preserva os pixels', () => {
  const map = makeMap();
  const layer = m.extractLayer(map, makeRgba(map), 'body');
  const once = m.transformLayerExpanded(layer, { pivot: { x: 1, y: 1 }, rotation: 90 });
  assert.deepEqual(opaqueReds(once.data), [1, 2, 4]);
  let r = layer;
  for (let k = 0; k < 4; k++) r = m.transformLayerExpanded(r, { pivot: { x: 1, y: 1 }, rotation: 90 });
  assert.deepEqual(opaqueReds(r.data), [1, 2, 4]);
});

test('transformLayerExpanded: camada sem pixels opacos fica vazia', () => {
  const map = makeMap();
  const layer = m.extractLayer(map, new Uint8Array(9 * 4), 'body');
  const out = m.transformLayerExpanded(layer, { rotation: 90 });
  assert.equal(out.width, 0);
  assert.equal(out.height, 0);
  assert.equal(out.data.length, 0);
});

test('composeHierarchy: filho acompanha a rotação do pai', () => {
  const map = customMap(2, 1, [1, 2], [grp('p', 1), grp('c', 2, { parentId: 'p' })]);
  const out = m.composeHierarchy(map, rgbaFromReds([10, 20]), { p: { rotation: 90 } });
  assert.equal(out.originX, -1);
  assert.equal(out.originY, 0);
  assert.equal(out.width, 1);
  assert.equal(out.height, 2);
  assert.equal(pixelAt(out, 0, 0).r, 10);
  assert.equal(pixelAt(out, 0, 1).r, 20);
  assert.deepEqual(out.drawOrder, ['p', 'c']);
});

test('composeHierarchy: três níveis acumulam as translações', () => {
  const map = customMap(3, 1, [1, 2, 3], [
    grp('g1', 1),
    grp('g2', 2, { parentId: 'g1' }),
    grp('g3', 3, { parentId: 'g2' }),
  ]);
  const out = m.composeHierarchy(map, rgbaFromReds([1, 2, 3]), {
    g1: { translate: { x: 1, y: 0 } },
    g2: { translate: { x: 0, y: 1 } },
    g3: { translate: { x: 1, y: 1 } },
  });
  // g1 em (1,0); g2 em (2,1); g3 em (4,2).
  assert.equal(out.originX, 1);
  assert.equal(out.originY, 0);
  assert.equal(out.width, 4);
  assert.equal(out.height, 3);
  assert.equal(globalAt(out, 1, 0).r, 1);
  assert.equal(globalAt(out, 2, 1).r, 2);
  assert.equal(globalAt(out, 4, 2).r, 3);
  assert.deepEqual(opaqueReds(out.data), [1, 2, 3]);
});

test('composeHierarchy: ciclo de hierarquia é erro', () => {
  const map = customMap(1, 1, [1], [grp('a', 1, { parentId: 'b' }), grp('b', 2, { parentId: 'a' })]);
  assert.throws(() => m.composeHierarchy(map, rgbaFromReds([5])), /ciclo de hierarquia/);
});

test('composeHierarchy: parentId inexistente é erro', () => {
  const map = customMap(1, 1, [1], [grp('a', 1, { parentId: 'nao-existe' })]);
  assert.throws(() => m.composeHierarchy(map, rgbaFromReds([5])), /parentId desconhecido/);
});

test('composeHierarchy: zIndex decide a sobreposição entre grupos', () => {
  // c é filho de p e, transladado 1 pixel à esquerda, cai sobre o pixel de p.
  const build = (zP, zC) => customMap(2, 1, [1, 2], [
    grp('p', 1, { zIndex: zP }),
    grp('c', 2, { parentId: 'p', zIndex: zC }),
  ]);
  const locals = { c: { translate: { x: -1, y: 0 } } };

  const cOnTop = m.composeHierarchy(build(0, 5), rgbaFromReds([10, 20]), locals);
  assert.equal(cOnTop.width, 1);
  assert.equal(pixelAt(cOnTop, 0, 0).r, 20);

  const pOnTop = m.composeHierarchy(build(9, 0), rgbaFromReds([10, 20]), locals);
  assert.equal(pOnTop.width, 1);
  assert.equal(pixelAt(pOnTop, 0, 0).r, 10);
  assert.deepEqual(pOnTop.drawOrder, ['c', 'p']);
});
