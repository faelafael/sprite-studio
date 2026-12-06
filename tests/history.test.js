'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHistory, isTextEntry } = require('../history.js');

function makeDoc(size = 16) {
  return {
    labels: new Uint16Array(size * size),
    groups: [{ id: 'g1', name: 'G1', index: 1, parentId: null, visible: true, locked: false, zIndex: 0, pivot: { x: 0, y: 0 } }],
    selectedId: 'g1',
  };
}

function labelsOf(doc) {
  return Array.from(doc.labels).filter((v) => v !== 0).length;
}

test('pincelada com muitos pixels vira uma unica acao; undo e redo revertem e restauram tudo', () => {
  const h = createHistory();
  const d = makeDoc();
  assert.equal(h.begin(d, 'Pincelada'), true);
  for (let i = 0; i < 50; i++) d.labels[i] = 1; // muitos movimentos dentro da mesma pincelada
  h.commit(d);
  assert.equal(h.stats().entries, 1);
  assert.equal(h.undo(d), 'Pincelada');
  assert.equal(labelsOf(d), 0);
  assert.equal(h.redo(d), 'Pincelada');
  assert.equal(labelsOf(d), 50);
});

test('pintar, apagar e balde sao acoes separadas com undo e redo em ordem', () => {
  const h = createHistory();
  const d = makeDoc();
  h.begin(d, 'Pincelada'); d.labels[0] = 1; h.commit(d);
  h.begin(d, 'Borracha'); d.labels[0] = 0; h.commit(d);
  h.begin(d, 'Balde'); for (let i = 1; i <= 5; i++) d.labels[i] = 1; h.commit(d);
  assert.equal(h.stats().entries, 3);
  assert.equal(h.undo(d), 'Balde');
  assert.equal(labelsOf(d), 0); // o balde foi desfeito; o rotulo 0 segue apagado
  assert.equal(h.undo(d), 'Borracha');
  assert.equal(d.labels[0], 1);
  assert.equal(h.undo(d), 'Pincelada');
  assert.equal(labelsOf(d), 0);
  assert.equal(h.redo(d), 'Pincelada');
  assert.equal(h.redo(d), 'Borracha');
  assert.equal(h.redo(d), 'Balde');
  assert.equal(labelsOf(d), 5);
});

test('criar, remover grupo, visibilidade e selecao voltam e vao com undo/redo', () => {
  const h = createHistory();
  const d = makeDoc();
  h.begin(d, 'Criar grupo');
  d.groups.push({ id: 'g2', name: 'G2', index: 2, parentId: null, visible: true, locked: false, zIndex: 1, pivot: { x: 0, y: 0 } });
  d.selectedId = 'g2';
  h.commit(d);
  assert.equal(h.undo(d), 'Criar grupo');
  assert.equal(d.groups.length, 1);
  assert.equal(d.selectedId, 'g1');
  assert.equal(h.redo(d), 'Criar grupo');
  assert.equal(d.groups.length, 2);
  assert.equal(d.selectedId, 'g2');

  h.begin(d, 'Ocultar grupo');
  d.groups[0].visible = false;
  h.commit(d);
  h.undo(d);
  assert.equal(d.groups[0].visible, true);
  h.redo(d);
  assert.equal(d.groups[0].visible, false);
});

test('remover grupo limpa os rotulos e o undo os restaura', () => {
  const h = createHistory();
  const d = makeDoc();
  d.labels[3] = 1;
  d.labels[4] = 1;
  h.begin(d, 'Excluir grupo');
  for (let i = 0; i < d.labels.length; i++) if (d.labels[i] === 1) d.labels[i] = 0;
  d.groups = [];
  d.selectedId = null;
  h.commit(d);
  assert.equal(labelsOf(d), 0);
  h.undo(d);
  assert.equal(d.labels[3], 1);
  assert.equal(d.labels[4], 1);
  assert.equal(d.groups.length, 1);
  assert.equal(d.selectedId, 'g1');
});

test('nova edicao apos undo limpa o redo', () => {
  const h = createHistory();
  const d = makeDoc();
  h.begin(d, 'A'); d.labels[0] = 1; h.commit(d);
  h.undo(d);
  assert.equal(h.canRedo(), true);
  h.begin(d, 'B'); d.labels[1] = 1; h.commit(d);
  assert.equal(h.canRedo(), false);
  assert.equal(h.redo(d), null);
});

test('limite de acoes descarta as mais antigas sem corromper as restantes', () => {
  const h = createHistory({ maxEntries: 3 });
  const d = makeDoc();
  for (let i = 0; i < 5; i++) {
    h.begin(d, 'P' + i);
    d.labels[i] = 1;
    h.commit(d);
  }
  assert.equal(h.stats().entries, 3);
  for (let i = 4; i >= 2; i--) assert.equal(h.undo(d), 'P' + i);
  assert.equal(h.undo(d), null);
  assert.equal(d.labels[0], 1);
  assert.equal(d.labels[1], 1);
  assert.equal(d.labels[2], 0);
  assert.equal(d.labels[4], 0);
});

test('limite de pixels descarta acoes antigas; acao maior que o limite limpa o historico', () => {
  const h = createHistory({ maxChangedPixels: 10 });
  const d = makeDoc();
  h.begin(d, 'A'); for (let i = 0; i < 6; i++) d.labels[i] = 1; h.commit(d);
  h.begin(d, 'B'); for (let i = 6; i < 12; i++) d.labels[i] = 1; h.commit(d);
  assert.equal(h.stats().entries, 1);
  assert.equal(h.stats().changedPixels, 6);

  const big = createHistory({ maxChangedPixels: 5 });
  const e = makeDoc();
  big.begin(e, 'Balde'); for (let i = 0; i < 6; i++) e.labels[i] = 1;
  assert.equal(big.commit(e), 'too-large');
  assert.equal(big.canUndo(), false);
  assert.equal(big.undo(e), null);
});

test('reset (troca de documento) cancela transacao aberta e impede desfazer para dentro do documento antigo', () => {
  const h = createHistory();
  const d = makeDoc();
  h.begin(d, 'A'); d.labels[0] = 1; h.commit(d);
  h.begin(d, 'B'); d.labels[1] = 1;
  h.reset();
  assert.equal(h.isOpen(), false);
  assert.equal(h.commit(d), false);
  assert.equal(h.canUndo(), false);
  assert.equal(h.undo(makeDoc()), null);
});

test('commit sem alteracao nao cria acao', () => {
  const h = createHistory();
  const d = makeDoc();
  h.begin(d, 'Nada');
  assert.equal(h.commit(d), false);
  assert.equal(h.canUndo(), false);
});

test('segunda abertura durante transacao nao assume posse; undo bloqueado durante transacao', () => {
  const h = createHistory();
  const d = makeDoc();
  assert.equal(h.begin(d, 'Pincelada'), true);
  assert.equal(h.begin(d, 'Outra'), false);
  d.labels[0] = 1;
  assert.equal(h.undo(d), null);
  assert.equal(h.canUndo(), false);
  h.commit(d);
  assert.equal(h.canUndo(), true);
  assert.equal(h.begin(d, 'Depois'), true);
  h.cancel();
});

test('isTextEntry bloqueia atalhos em campos de texto e contenteditable', () => {
  assert.equal(isTextEntry({ tagName: 'INPUT' }), true);
  assert.equal(isTextEntry({ tagName: 'TEXTAREA' }), true);
  assert.equal(isTextEntry({ tagName: 'SELECT' }), true);
  assert.equal(isTextEntry({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isTextEntry({ tagName: 'CANVAS', isContentEditable: false }), false);
  assert.equal(isTextEntry(null), false);
});

test('onChange e chamado a cada mudanca de pilha', () => {
  let calls = 0;
  const h = createHistory({ onChange: () => calls++ });
  const d = makeDoc();
  h.begin(d, 'A'); d.labels[0] = 1; h.commit(d);
  h.undo(d);
  h.redo(d);
  assert.equal(calls, 3);
});

test('regressao: commit depois de undo nao infla o orcamento de pixels', () => {
  const h = createHistory({ maxChangedPixels: 10 });
  const d = makeDoc();
  h.begin(d, 'A'); for (let i = 0; i < 6; i++) d.labels[i] = 1; h.commit(d);
  assert.equal(h.undo(d), 'A');
  h.begin(d, 'B'); for (let i = 6; i < 12; i++) d.labels[i] = 1;
  assert.equal(h.commit(d), true);
  assert.deepEqual(h.stats(), { entries: 1, changedPixels: 6 });
  assert.equal(h.canUndo(), true);
  assert.equal(h.undo(d), 'B');
  assert.equal(labelsOf(d), 0);
  assert.equal(h.redo(d), 'B');
  assert.equal(labelsOf(d), 6);
});

test('regressao: varios undos antes de nova acao tiram todas as entradas do redo da contagem', () => {
  const h = createHistory({ maxChangedPixels: 10 });
  const d = makeDoc();
  h.begin(d, 'A'); for (let i = 0; i < 3; i++) d.labels[i] = 1; h.commit(d);
  h.begin(d, 'B'); for (let i = 3; i < 6; i++) d.labels[i] = 1; h.commit(d);
  h.begin(d, 'C'); for (let i = 6; i < 9; i++) d.labels[i] = 1; h.commit(d);
  assert.equal(h.stats().changedPixels, 9);
  assert.equal(h.undo(d), 'C');
  assert.equal(h.undo(d), 'B');
  assert.equal(h.stats().changedPixels, 9); // A na pilha de undo (3) + B e C no redo (6)
  h.begin(d, 'D'); for (let i = 10; i < 14; i++) d.labels[i] = 1;
  assert.equal(h.commit(d), true);
  assert.deepEqual(h.stats(), { entries: 2, changedPixels: 7 });
  assert.equal(h.canRedo(), false);
  assert.equal(h.undo(d), 'D');
  assert.equal(h.undo(d), 'A');
  assert.equal(h.undo(d), null);
});
