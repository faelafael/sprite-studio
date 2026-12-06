(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HistoryModule = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Historico de Undo/Redo por transacoes.
  // doc = { labels: Uint16Array|null, groups: [...], selectedId }. Undo/redo alteram doc diretamente.
  // Cada acao guarda so os pixels que mudaram (indice, valor antigo, valor novo) e copias pequenas
  // da lista de grupos. Nunca guarda uma copia integral do mapa por movimento.
  // Limites: maxEntries acoes e maxChangedPixels pixels alterados somados (padrao: 200 e 2.000.000,
  // cerca de 16 MB). Ao exceder, descarta as acoes mais antigas. Uma acao maior que o limite
  // limpa o historico inteiro (para nunca deixar uma pilha inconsistente).
  function createHistory(options) {
    const opts = options || {};
    const maxEntries = opts.maxEntries || 200;
    const maxChangedPixels = opts.maxChangedPixels || 2000000;
    const onChange = opts.onChange || (() => {});

    let undoStack = [];
    let redoStack = [];
    let changedPixels = 0;
    let open = null; // transacao em andamento: { label, labels, groups, selectedId }

    const cloneGroups = (groups) => JSON.parse(JSON.stringify(groups || []));

    function snapshot(doc) {
      return {
        labels: doc.labels ? doc.labels.slice() : null,
        groups: cloneGroups(doc.groups),
        selectedId: doc.selectedId ?? null,
      };
    }

    // Retorna true se esta chamada abriu a transacao (dona dela).
    function begin(doc, label) {
      if (open) return false;
      open = { label: label || "Edicao", ...snapshot(doc) };
      return true;
    }

    function cancel() {
      open = null;
    }

    function commit(doc) {
      if (!open) return false;
      const before = open;
      open = null;

      const idx = [];
      const oldV = [];
      const newV = [];
      if (before.labels && doc.labels) {
        for (let i = 0; i < before.labels.length; i++) {
          if (before.labels[i] !== doc.labels[i]) {
            idx.push(i);
            oldV.push(before.labels[i]);
            newV.push(doc.labels[i]);
          }
        }
      }
      const groupsAfter = cloneGroups(doc.groups);
      const groupsChanged = JSON.stringify(before.groups) !== JSON.stringify(groupsAfter);
      if (idx.length === 0 && !groupsChanged) return false;

      const entry = {
        label: before.label,
        idx: Uint32Array.from(idx),
        oldV: Uint16Array.from(oldV),
        newV: Uint16Array.from(newV),
        groupsBefore: before.groups,
        groupsAfter,
        selBefore: before.selectedId,
        selAfter: doc.selectedId ?? null,
      };

      // Entradas descartadas do redo saem da contagem de pixels.
      for (const e of redoStack) changedPixels -= e.idx.length;
      redoStack = [];
      if (idx.length > maxChangedPixels) {
        undoStack = [];
        changedPixels = 0;
        onChange();
        return "too-large";
      }
      undoStack.push(entry);
      changedPixels += idx.length;
      while (undoStack.length > maxEntries || changedPixels > maxChangedPixels) {
        changedPixels -= undoStack.shift().idx.length;
      }
      onChange();
      return true;
    }

    function apply(doc, entry, forward) {
      if (doc.labels) {
        const values = forward ? entry.newV : entry.oldV;
        for (let k = 0; k < entry.idx.length; k++) doc.labels[entry.idx[k]] = values[k];
      }
      doc.groups = cloneGroups(forward ? entry.groupsAfter : entry.groupsBefore);
      const sel = forward ? entry.selAfter : entry.selBefore;
      doc.selectedId = doc.groups.some((g) => g.id === sel) ? sel : null;
    }

    function undo(doc) {
      if (open) return null;
      const entry = undoStack.pop();
      if (!entry) return null;
      apply(doc, entry, false);
      redoStack.push(entry);
      onChange();
      return entry.label;
    }

    function redo(doc) {
      if (open) return null;
      const entry = redoStack.pop();
      if (!entry) return null;
      apply(doc, entry, true);
      undoStack.push(entry);
      onChange();
      return entry.label;
    }

    function reset() {
      open = null;
      undoStack = [];
      redoStack = [];
      changedPixels = 0;
      onChange();
    }

    return {
      begin,
      commit,
      cancel,
      undo,
      redo,
      reset,
      isOpen: () => open !== null,
      canUndo: () => open === null && undoStack.length > 0,
      canRedo: () => open === null && redoStack.length > 0,
      stats: () => ({ entries: undoStack.length, changedPixels }),
    };
  }

  // Atalhos de Undo/Redo nao devem interceptar edicao de texto.
  function isTextEntry(el) {
    if (!el) return false;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return true;
    return el.isContentEditable === true;
  }

  return { createHistory, isTextEntry };
});
