'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createDraftCoordinator } = require('../draft-coordinator.js');

// Relogio falso: setTimer agenda, advance() dispara o que venceu.
function fakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    setTimer(fn, ms) {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
    advance(ms) {
      now += ms;
      for (const [id, t] of [...timers]) {
        if (t.at <= now && timers.has(id)) {
          timers.delete(id);
          t.fn();
        }
      }
    },
    pending: () => timers.size,
  };
}

// Armazenamento falso com escritas que podem ser seguradas (simula IndexedDB lento).
function fakeStore() {
  let value = null;
  let gate = null;
  const log = [];
  return {
    log,
    value: () => value,
    async write(record) {
      log.push('write');
      if (gate) await gate;
      value = record;
    },
    async remove() {
      log.push('remove');
      value = null;
    },
    holdWrites() {
      let release;
      gate = new Promise((r) => (release = r));
      return () => {
        gate = null;
        release();
      };
    },
  };
}

function setup(overrides = {}) {
  const clock = fakeClock();
  const store = fakeStore();
  const statuses = [];
  let content = 0;
  const coord = createDraftCoordinator({
    store,
    hasSprite: () => true,
    buildRecord: () => ({ content }),
    onStatus: (msg) => statuses.push(msg),
    delayMs: 1000,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    ...overrides,
  });
  return {
    coord,
    store,
    clock,
    statuses,
    edit() {
      content += 1;
      coord.markDirty();
    },
    setContent(v) {
      content = v;
    },
  };
}

test('duas alteracoes dentro da janela geram uma gravacao, depois da ultima', async () => {
  const t = setup();
  t.edit();
  t.clock.advance(500);
  t.edit();
  t.clock.advance(999);
  await t.coord.idle();
  assert.deepEqual(t.store.log, []);
  t.clock.advance(1);
  await t.coord.idle();
  assert.deepEqual(t.store.log, ['write']);
  assert.deepEqual(t.store.value(), { content: 2 });
});

test('sem sprite nao grava rascunho', async () => {
  const t = setup({ hasSprite: () => false });
  t.edit();
  t.clock.advance(1000);
  await t.coord.idle();
  assert.deepEqual(t.store.log, []);
});

test('conteudo ja gravado nao e regravado sem nova alteracao', async () => {
  const t = setup();
  t.edit();
  t.clock.advance(1000);
  await t.coord.idle();
  await t.coord.flush();
  await t.coord.flush();
  assert.deepEqual(t.store.log, ['write']);
});

test('limpeza com gravacao atrasada nao deixa rascunho residual nem status antigo', async () => {
  const t = setup();
  const release = t.store.holdWrites();
  t.edit();
  t.clock.advance(1000); // flush 1 em andamento (segurado)
  await new Promise((r) => setImmediate(r)); // a escrita 1 ja comecou e esta presa no armazenamento
  t.edit();
  t.clock.advance(1000); // flush 2 na fila, com a geracao antiga
  const cleared = t.coord.clear(); // remove na fila, depois das gravacoes ja enfileiradas
  release();
  await cleared;
  await t.coord.idle();
  assert.equal(t.store.value(), null);
  assert.deepEqual(t.store.log, ['write', 'remove']);
  assert.deepEqual(t.statuses, []);
});

test('edicao durante o POST do salvamento manual mantem dirty e regrava o rascunho', async () => {
  const t = setup();
  t.edit();
  const token = t.coord.beginSave(); // snapshot com conteudo 1
  t.edit(); // conteudo 2, durante o POST
  const clean = t.coord.completeSave(token);
  assert.equal(clean, false);
  t.clock.advance(1000);
  await t.coord.idle();
  assert.deepEqual(t.store.value(), { content: 2 });
});

test('salvamento sem edicoes posteriores limpa o rascunho', async () => {
  const t = setup();
  t.edit();
  t.clock.advance(1000);
  await t.coord.idle();
  const token = t.coord.beginSave();
  const clean = t.coord.completeSave(token);
  assert.equal(clean, true);
  await t.coord.idle();
  assert.equal(t.store.value(), null);
  assert.equal(t.clock.pending(), 0);
});

test('erro de gravacao vira status e nao quebra as proximas', async () => {
  let fail = true;
  const t = setup();
  const store = t.store;
  const original = store.write;
  store.write = async (record) => {
    if (fail) {
      fail = false;
      throw new Error('cota excedida');
    }
    return original(record);
  };
  t.edit();
  t.clock.advance(1000);
  await t.coord.idle();
  assert.match(t.statuses.join('|'), /cota excedida/);
  t.edit();
  t.clock.advance(1000);
  await t.coord.idle();
  assert.deepEqual(store.value(), { content: 2 });
});
