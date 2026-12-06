'use strict';
// sprite-map: núcleo puro (sem dependências) de dados e geometria do editor de sprites.
// Convenções:
// - Pixel (x, y) ocupa o quadrado contínuo [x, x+1) x [y, y+1). Pixel i = y*width + x.
// - Pivô e translação estão no mesmo espaço contínuo; o centro do pixel (x,y) é (x+0.5, y+0.5).
// - Imagens são RGBA em Uint8Array (width*height*4). Decodificar o dataUrl é tarefa do chamador.
// - Rotação positiva: R = [[c, -s], [s, c]] em coordenadas de tela (y para baixo).
// - Transformação local de um grupo: p' = R(p - pivô) + pivô + translação.
// - Origem (originX, originY): posição, no canvas original, do pixel (0,0) de uma camada
//   transformada. Pode ser negativa.

const FORMAT = 'sprite-map';
const VERSION = 1;
const EPS = 1e-9;

function fail(msg) {
  throw new Error(`sprite-map: ${msg}`);
}

function snap(v) {
  return Math.abs(v) < 1e-12 ? 0 : v;
}

function validate(map) {
  if (!map || typeof map !== 'object') fail('mapa inválido');
  if (map.format !== FORMAT) fail(`format deve ser "${FORMAT}"`);
  if (map.version !== VERSION) fail(`version não suportada: ${map.version}`);

  const sprite = map.sprite || {};
  const { width, height } = sprite;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    fail('dimensões inválidas');
  }

  const labels = map.labelMap || {};
  if (labels.encoding !== 'uint16-row-major') fail('encoding não suportado');
  const data = labels.data;
  if (!Array.isArray(data) || data.length !== width * height) {
    fail('labelMap.data deve ter width*height itens');
  }
  if (!data.every((v) => Number.isInteger(v) && v >= 0 && v <= 65535)) {
    fail('labelMap contém valores fora de uint16');
  }

  if (!Array.isArray(map.groups)) fail('groups deve ser uma lista');
  const ids = new Set();
  const indexes = new Set();
  for (const g of map.groups) {
    if (typeof g.id !== 'string' || !g.id) fail('grupo sem id');
    if (ids.has(g.id)) fail(`id duplicado: ${g.id}`);
    if (!Number.isInteger(g.index) || g.index < 1 || g.index > 65535) {
      fail(`index inválido em ${g.id}`);
    }
    if (indexes.has(g.index)) fail(`index duplicado: ${g.index}`);
    if (!g.pivot || typeof g.pivot.x !== 'number' || typeof g.pivot.y !== 'number') {
      fail(`pivô inválido em ${g.id}`);
    }
    ids.add(g.id);
    indexes.add(g.index);
  }
  for (const g of map.groups) {
    if (g.parentId != null && !ids.has(g.parentId)) fail(`parentId desconhecido em ${g.id}`);
  }
  for (const v of data) {
    if (v !== 0 && !indexes.has(v)) fail(`pixel aponta para index inexistente: ${v}`);
  }
  return true;
}

function importMap(input) {
  const obj = typeof input === 'string' ? JSON.parse(input) : input;
  validate(obj);
  return JSON.parse(JSON.stringify(obj));
}

function exportMap(map) {
  validate(map);
  return JSON.stringify(map);
}

function findGroup(map, id) {
  const g = map.groups.find((grp) => grp.id === id);
  if (!g) fail(`grupo desconhecido: ${id}`);
  return g;
}

function groupMask(map, id) {
  const g = findGroup(map, id);
  const data = map.labelMap.data;
  const mask = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    if (data[i] === g.index) mask[i] = 1;
  }
  return mask;
}

// Retorna {x, y, width, height} em pixels, ou null se o grupo não tem pixels.
function groupBounds(map, id) {
  const { width } = map.sprite;
  const mask = groupMask(map, id);
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

// Camada de tamanho total do sprite contendo só os pixels do grupo (demais transparentes).
function extractLayer(map, rgba, id) {
  const { width, height } = map.sprite;
  if (!rgba || rgba.length !== width * height * 4) fail('rgba com tamanho errado');
  const g = findGroup(map, id);
  const mask = groupMask(map, id);
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    data.set(rgba.subarray(i * 4, i * 4 + 4), i * 4);
  }
  return { id, width, height, data, zIndex: g.zIndex || 0, visible: g.visible !== false };
}

// --- Afins: {a, b, c, d, e, f} representa x' = a*x + c*y + e, y' = b*x + d*y + f.

// Matriz de uma transformação local: R(p - pivô) + pivô + t.
function localMatrix(opts = {}) {
  const pivot = opts.pivot || { x: 0, y: 0 };
  const t = opts.translate || { x: 0, y: 0 };
  const rad = ((opts.rotation || 0) * Math.PI) / 180;
  const c = snap(Math.cos(rad));
  const s = snap(Math.sin(rad));
  return {
    a: c,
    b: s,
    c: -s,
    d: c,
    e: pivot.x + t.x - (c * pivot.x - s * pivot.y),
    f: pivot.y + t.y - (s * pivot.x + c * pivot.y),
  };
}

// P ∘ L: aplica L primeiro e depois P.
function multiply(P, L) {
  return {
    a: P.a * L.a + P.c * L.b,
    b: P.b * L.a + P.d * L.b,
    c: P.a * L.c + P.c * L.d,
    d: P.b * L.c + P.d * L.d,
    e: P.a * L.e + P.c * L.f + P.e,
    f: P.b * L.e + P.d * L.f + P.f,
  };
}

function invert(M) {
  const det = M.a * M.d - M.b * M.c;
  if (det === 0) fail('transformação não inversível');
  return {
    a: M.d / det,
    b: -M.b / det,
    c: -M.c / det,
    d: M.a / det,
    e: (M.c * M.f - M.d * M.e) / det,
    f: (M.b * M.e - M.a * M.f) / det,
  };
}

function applyMatrix(M, x, y) {
  return { x: M.a * x + M.c * y + M.e, y: M.b * x + M.d * y + M.f };
}

// Retângulo (coordenadas contínuas) que envolve os cantos dos pixels opacos da camada após M.
// Retorna null se a camada não tem pixels opacos.
function boundsOfLayer(layer, M) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let y = 0; y < layer.height; y++) {
    for (let x = 0; x < layer.width; x++) {
      if (layer.data[(y * layer.width + x) * 4 + 3] === 0) continue;
      for (const [cx, cy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
        const p = applyMatrix(M, cx, cy);
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
  }
  if (minX === Infinity) return null;
  return { minX, minY, maxX, maxY };
}

// Converte um retângulo contínuo no menor canvas inteiro que o contém por completo.
function toCanvas(b) {
  const originX = Math.floor(b.minX + EPS);
  const originY = Math.floor(b.minY + EPS);
  const width = Math.ceil(b.maxX - EPS) - originX;
  const height = Math.ceil(b.maxY - EPS) - originY;
  return { originX, originY, width, height };
}

// Desenha a camada no canvas dado, com amostragem nearest-neighbor pela inversa de M.
// Preserva id, zIndex e visible da camada de origem.
function warp(layer, M, canvas) {
  const inv = invert(M);
  const out = new Uint8Array(canvas.width * canvas.height * 4);
  for (let Y = 0; Y < canvas.height; Y++) {
    for (let X = 0; X < canvas.width; X++) {
      const p = applyMatrix(inv, canvas.originX + X + 0.5, canvas.originY + Y + 0.5);
      const sx = Math.floor(p.x);
      const sy = Math.floor(p.y);
      if (sx < 0 || sy < 0 || sx >= layer.width || sy >= layer.height) continue;
      const si = (sy * layer.width + sx) * 4;
      const di = (Y * canvas.width + X) * 4;
      out[di] = layer.data[si];
      out[di + 1] = layer.data[si + 1];
      out[di + 2] = layer.data[si + 2];
      out[di + 3] = layer.data[si + 3];
    }
  }
  return { ...layer, ...canvas, data: out };
}

// Transforma a camada com canvas expandido: nenhum pixel opaco é cortado.
// Aceita as mesmas opções de transformLayer (pivot, rotation, translate) e devolve
// width/height/originX/originY do novo canvas, que pode ser maior que o original.
function transformLayerExpanded(layer, opts = {}) {
  const M = localMatrix(opts);
  const b = boundsOfLayer(layer, M);
  if (!b) return { ...layer, width: 0, height: 0, originX: 0, originY: 0, data: new Uint8Array(0) };
  return warp(layer, M, toCanvas(b));
}

// Matriz mundial de cada grupo: mundo(pai) ∘ local(grupo), ou seja, o filho é transformado
// no espaço do pai. locals: { [groupId]: { pivot?, rotation?, translate? } } sobrescreve a local.
// Lança erro em parentId inexistente (via validate) e em ciclos de hierarquia.
function worldMatrices(map, locals = {}) {
  validate(map);
  const byId = new Map(map.groups.map((g) => [g.id, g]));
  const world = new Map();

  const resolve = (id, stack) => {
    if (world.has(id)) return world.get(id);
    if (stack.includes(id)) fail(`ciclo de hierarquia em ${id}`);
    const g = byId.get(id);
    const local = localMatrix({ pivot: g.pivot, ...(locals[id] || {}) });
    const M = g.parentId == null ? local : multiply(resolve(g.parentId, [...stack, id]), local);
    world.set(id, M);
    return M;
  };

  for (const g of map.groups) resolve(g.id, []);
  return world;
}

// Compõe os grupos visíveis com suas transformações mundiais.
// zIndex decide a sobreposição (menor é desenhado primeiro, empates pela ordem dos grupos);
// a hierarquia só define a posição. Retorna um canvas expandido com origem no canvas original
// e drawOrder (ids na ordem de desenho).
function composeHierarchy(map, rgba, locals = {}) {
  const world = worldMatrices(map, locals);
  const placed = [];
  for (const g of map.groups) {
    if (g.visible === false) continue;
    const layer = extractLayer(map, rgba, g.id);
    const M = world.get(g.id);
    const b = boundsOfLayer(layer, M);
    if (b) placed.push({ layer, M, b });
  }
  if (placed.length === 0) {
    return { width: 0, height: 0, originX: 0, originY: 0, data: new Uint8Array(0), drawOrder: [] };
  }

  const union = placed.reduce(
    (acc, { b }) => ({
      minX: Math.min(acc.minX, b.minX),
      minY: Math.min(acc.minY, b.minY),
      maxX: Math.max(acc.maxX, b.maxX),
      maxY: Math.max(acc.maxY, b.maxY),
    }),
    placed[0].b,
  );
  const canvas = toCanvas(union);
  const layers = placed.map(({ layer, M }) => warp(layer, M, canvas));
  const data = compose(layers, canvas.width, canvas.height);
  const drawOrder = layers
    .map((l, n) => ({ id: l.id, z: l.zIndex || 0, n }))
    .sort((a, b) => a.z - b.z || a.n - b.n)
    .map((l) => l.id);
  return { ...canvas, data, drawOrder };
}

// Transformação simples, sem expansão de canvas (mesmo comportamento da v1).
function transformLayer(layer, opts = {}) {
  const pivot = opts.pivot || { x: 0, y: 0 };
  const t = opts.translate || { x: 0, y: 0 };
  const rad = ((opts.rotation || 0) * Math.PI) / 180;
  const c = snap(Math.cos(rad));
  const s = snap(Math.sin(rad));
  const { width, height, data: src } = layer;
  const out = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Inversa: para cada pixel de destino, descobre de onde veio na origem.
      const dx = x + 0.5 - pivot.x - t.x;
      const dy = y + 0.5 - pivot.y - t.y;
      const sx = Math.floor(c * dx + s * dy + pivot.x);
      const sy = Math.floor(-s * dx + c * dy + pivot.y);
      if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
      const si = (sy * width + sx) * 4;
      const di = (y * width + x) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = src[si + 3];
    }
  }
  return { ...layer, data: out };
}

// Compõe camadas de mesmo tamanho na ordem de zIndex (menor primeiro, empates pela ordem recebida).
// Usa "source over" com aritmética inteira aproximada; alpha 0 e 255 ficam exatos.
function compose(layers, width, height) {
  const out = new Uint8Array(width * height * 4);
  const ordered = layers
    .map((l, n) => ({ l, n }))
    .filter(({ l }) => l.visible !== false)
    .sort((a, b) => (a.l.zIndex || 0) - (b.l.zIndex || 0) || a.n - b.n)
    .map(({ l }) => l);

  for (const layer of ordered) {
    const src = layer.data;
    for (let p = 0; p < width * height; p++) {
      const si = p * 4;
      const sa = src[si + 3];
      if (sa === 0) continue;
      if (sa === 255) {
        out[si] = src[si];
        out[si + 1] = src[si + 1];
        out[si + 2] = src[si + 2];
        out[si + 3] = 255;
        continue;
      }
      const da = out[si + 3];
      const outA = sa + (da * (255 - sa)) / 255;
      for (let k = 0; k < 3; k++) {
        const v = (src[si + k] * sa + out[si + k] * da * (255 - sa) / 255) / outA;
        out[si + k] = Math.round(v);
      }
      out[si + 3] = Math.round(outA);
    }
  }
  return out;
}

const api = {
  FORMAT,
  VERSION,
  validate,
  importMap,
  exportMap,
  groupMask,
  groupBounds,
  extractLayer,
  transformLayer,
  transformLayerExpanded,
  worldMatrices,
  composeHierarchy,
  compose,
};

if (typeof module !== "undefined" && module.exports) module.exports = api;
if (typeof window !== "undefined") window.SpriteMap = api;
