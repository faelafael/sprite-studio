(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DraftCoordinator = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Coordena o rascunho automatico: debounce, gravacoes serializadas e limpeza com geracao.
  // store: { write(record), remove() } assincronos. Timers e relogio sao injetados (testes com relogio falso).
  function createDraftCoordinator(opts) {
    const {
      store,
      hasSprite,
      buildRecord,
      onStatus = () => {},
      delayMs = 1000,
      setTimer,
      clearTimer,
      now = () => new Date(),
    } = opts;

    let revision = 0; // incrementa a cada alteracao
    let persistedRevision = -1; // revisao da ultima gravacao concluida
    let generation = 0; // incrementa em clear(); invalida gravacoes ainda nao executadas
    let timer = null;
    let queue = Promise.resolve();

    // Tudo que toca o armazenamento passa por aqui, em ordem.
    function enqueue(task) {
      const run = queue.then(task);
      queue = run.catch(() => {});
      return run;
    }

    function schedule() {
      if (timer !== null) clearTimer(timer);
      timer = setTimer(() => {
        timer = null;
        flush();
      }, delayMs);
    }

    function markDirty() {
      revision += 1;
      schedule();
    }

    function flush() {
      const gen = generation;
      return enqueue(async () => {
        if (gen !== generation || !hasSprite() || revision === persistedRevision) return false;
        const builtAt = revision;
        try {
          await store.write(buildRecord());
        } catch (e) {
          if (gen === generation) onStatus("Não foi possível salvar o rascunho: " + e.message);
          return false;
        }
        if (gen !== generation) return false; // houve limpeza depois: a remocao ja esta na fila
        persistedRevision = builtAt;
        onStatus("Rascunho salvo às " + now().toLocaleTimeString("pt-BR"));
        return true;
      });
    }

    function clear() {
      generation += 1;
      persistedRevision = -1;
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
      return enqueue(() => store.remove()).catch((e) => {
        onStatus("Não foi possível limpar o rascunho: " + e.message);
      });
    }

    // Snapshot de salvamento manual: guarda a revisao enviada.
    function beginSave() {
      return { rev: revision };
    }

    // Ao concluir o salvamento: se nao houve edicao depois, o rascunho some e o estado fica limpo (retorna true).
    // Se houve, mantem o rascunho pendente e agenda nova gravacao (retorna false).
    function completeSave(token) {
      if (token.rev === revision) {
        clear();
        return true;
      }
      schedule();
      return false;
    }

    // Estado restaurado do proprio rascunho: ja esta gravado, nao precisa regravar.
    function adoptRestored() {
      persistedRevision = revision;
    }

    return {
      markDirty,
      flush,
      clear,
      beginSave,
      completeSave,
      adoptRestored,
      idle: () => queue,
    };
  }

  return { createDraftCoordinator };
});
