(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./sprite-map.js"));
  else root.SpriteAnimation = factory(root.SpriteMap);
})(typeof globalThis !== "undefined" ? globalThis : this, function (SpriteMap) {
  "use strict";

  // Formato sprite-animation v1: animacoes independentes do personagem.
  // O personagem (sprite-map) guarda imagem, mapa, grupos, pivos, hierarquia e, opcionalmente,
  // rig.links (contornos que seguem uma parte). A animacao guarda so frames discretos e trilhas.
  const FORMAT = "sprite-animation";
  const VERSION = 1;
  const PROPERTIES = ["rotation", "translateX", "translateY"];
  const EASES = ["linear", "step"];

  const isNum = (v) => typeof v === "number" && Number.isFinite(v);

  // Hierarquia efetiva: rig.links faz o contorno ser filho da parte (segue o movimento dela).
  // Links invalidos sao ignorados aqui e reportados por validateAnimation.
  function effectiveParents(character) {
    const parents = new Map((character.groups || []).map((g) => [g.id, g.parentId ?? null]));
    const links = (character.rig && Array.isArray(character.rig.links)) ? character.rig.links : [];
    for (const link of links) {
      if (parents.has(link.outline) && parents.has(link.part) && link.outline !== link.part) {
        parents.set(link.outline, link.part);
      }
    }
    return parents;
  }

  // Retorna true se a hierarquia efetiva tem ciclo a partir de id.
  function hasCycle(parents, id) {
    const seen = new Set();
    let cursor = id;
    while (cursor !== null && cursor !== undefined) {
      if (seen.has(cursor)) return true;
      seen.add(cursor);
      cursor = parents.get(cursor);
    }
    return false;
  }

  function validateAnimation(anim, character) {
    const errors = [];
    const err = (path, message) => errors.push({ path, message });
    if (!anim || typeof anim !== "object") {
      err("", "animacao invalida");
      return { ok: false, errors };
    }
    if (anim.format !== FORMAT) err("format", `esperado "${FORMAT}"`);
    if (anim.version !== VERSION) err("version", `versao ${VERSION} suportada`);
    if (typeof anim.name !== "string" || !anim.name) err("name", "nome obrigatorio");
    if (typeof anim.loop !== "boolean") err("loop", "booleano obrigatorio");
    if (anim.speed !== undefined && !(isNum(anim.speed) && anim.speed > 0)) err("speed", "numero > 0");
    if (anim.frames === undefined && anim.tracks === undefined) err("", "informe frames, tracks ou ambos");

    const groupIds = new Set((character.groups || []).map((g) => g.id));
    let seqTotal = 0;
    if (anim.frames !== undefined) {
      const seq = anim.frames && anim.frames.sequence;
      if (!Array.isArray(seq) || seq.length === 0) {
        err("frames.sequence", "lista nao vazia obrigatoria");
      } else {
        seq.forEach((f, i) => {
          const p = `frames.sequence[${i}]`;
          if (!isNum(f.duration) || f.duration <= 0) err(`${p}.duration`, "duracao > 0");
          else seqTotal += f.duration;
          for (const key of ["show", "hide"]) {
            const list = f[key] === undefined ? [] : f[key];
            if (!Array.isArray(list)) err(`${p}.${key}`, "lista de ids");
            else list.forEach((id) => { if (!groupIds.has(id)) err(`${p}.${key}`, `grupo inexistente: ${id}`); });
          }
        });
      }
    }

    let trackEnd = 0;
    if (anim.tracks !== undefined) {
      if (!Array.isArray(anim.tracks)) {
        err("tracks", "lista obrigatoria");
      } else {
        const seen = new Set();
        anim.tracks.forEach((tr, i) => {
          const p = `tracks[${i}]`;
          if (!groupIds.has(tr.group)) err(`${p}.group`, `grupo inexistente: ${tr.group}`);
          if (!PROPERTIES.includes(tr.property)) err(`${p}.property`, `propriedade nao suportada: ${tr.property}`);
          const key = tr.group + "/" + tr.property;
          if (seen.has(key)) err(p, `trilha duplicada para ${key}`);
          seen.add(key);
          if (!Array.isArray(tr.keys) || tr.keys.length === 0) {
            err(`${p}.keys`, "lista nao vazia");
            return;
          }
          let last = -Infinity;
          tr.keys.forEach((k, j) => {
            const kp = `${p}.keys[${j}]`;
            if (!isNum(k.t) || k.t < 0) err(`${kp}.t`, "tempo >= 0");
            else if (k.t <= last) err(`${kp}.t`, "tempos devem ser crescentes");
            else last = k.t;
            if (!isNum(k.v)) err(`${kp}.v`, "valor numerico");
            if (k.ease !== undefined && !EASES.includes(k.ease)) err(`${kp}.ease`, "linear ou step");
          });
          if (last !== -Infinity) trackEnd = Math.max(trackEnd, last);
        });
      }
    }

    const duration = anim.duration !== undefined ? anim.duration : Math.max(seqTotal, trackEnd);
    if (!isNum(duration) || duration <= 0) err("duration", "duracao > 0");
    else if (duration < trackEnd) err("duration", "menor que o ultimo keyframe");

    validateRig(character, err);
    return { ok: errors.length === 0, errors };
  }

  function validateRig(character, err) {
    const rig = character.rig;
    if (rig === undefined) return;
    if (!rig || rig.version !== 1 || !Array.isArray(rig.links)) {
      err("rig", "rig.version 1 com lista links");
      return;
    }
    const ids = new Set((character.groups || []).map((g) => g.id));
    rig.links.forEach((l, i) => {
      const p = `rig.links[${i}]`;
      if (!ids.has(l.outline)) err(`${p}.outline`, `grupo inexistente: ${l.outline}`);
      if (!ids.has(l.part)) err(`${p}.part`, `grupo inexistente: ${l.part}`);
      if (l.outline === l.part) err(p, "contorno e parte iguais");
    });
    const parents = effectiveParents(character);
    for (const id of parents.keys()) {
      if (hasCycle(parents, id)) {
        err("rig.links", `ciclo de hierarquia em ${id}`);
        break;
      }
    }
  }

  function assertValid(anim, character) {
    const result = validateAnimation(anim, character);
    if (!result.ok) {
      const first = result.errors[0];
      throw new Error(`sprite-animation invalida (${first.path}): ${first.message}`);
    }
    return anim;
  }

  function duration(anim) {
    if (anim.duration !== undefined) return anim.duration;
    const seqTotal = anim.frames ? anim.frames.sequence.reduce((s, f) => s + f.duration, 0) : 0;
    let trackEnd = 0;
    for (const tr of anim.tracks || []) trackEnd = Math.max(trackEnd, tr.keys[tr.keys.length - 1].t);
    return Math.max(seqTotal, trackEnd);
  }

  // Posicao no ciclo: com loop, t volta ao inicio; sem loop, fica preso no fim.
  function wrap(tMs, total, loop) {
    if (loop) return ((tMs % total) + total) % total;
    return Math.min(Math.max(tMs, 0), total);
  }

  // Frame discreto ativo no instante tMs (ou null se a animacao nao tem frames).
  function sequenceAt(anim, tMs) {
    const seq = anim.frames && anim.frames.sequence;
    if (!seq) return null;
    const total = seq.reduce((s, f) => s + f.duration, 0);
    const t = wrap(tMs, total, anim.loop);
    let acc = 0;
    for (const frame of seq) {
      acc += frame.duration;
      if (t < acc) return frame;
    }
    return seq[seq.length - 1];
  }

  // Valor interpolado de uma trilha em t. Keys ordenadas; ease do keyframe de destino.
  function valueAt(keys, t) {
    if (t <= keys[0].t) return keys[0].v;
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1];
      const b = keys[i];
      if (t < b.t) {
        if (b.ease === "step") return a.v;
        return a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
      }
    }
    return keys[keys.length - 1].v;
  }

  // Personagem com visibilidade e hierarquia do instante (sem alterar o original).
  function effectiveCharacter(character, anim, tMs) {
    const frame = sequenceAt(anim, tMs);
    const show = new Set(frame && frame.show ? frame.show : []);
    const hide = new Set(frame && frame.hide ? frame.hide : []);
    const parents = effectiveParents(character);
    const groups = (character.groups || []).map((g) => {
      let visible = g.visible !== false;
      if (show.has(g.id)) visible = true;
      if (hide.has(g.id)) visible = false;
      return { ...g, parentId: parents.get(g.id) ?? null, visible };
    });
    return { ...character, groups };
  }

  // Pose do instante: mapa efetivo e transformacoes locais por grupo, para composeHierarchy.
  function poseAt(character, anim, tMs) {
    const total = duration(anim);
    const t = wrap(tMs, total, anim.loop);
    const locals = {};
    for (const tr of anim.tracks || []) {
      const group = (character.groups || []).find((g) => g.id === tr.group);
      const local = locals[tr.group] || (locals[tr.group] = { pivot: group.pivot, rotation: 0, translate: { x: 0, y: 0 } });
      const v = valueAt(tr.keys, t);
      if (tr.property === "rotation") local.rotation = v;
      else if (tr.property === "translateX") local.translate.x = v;
      else local.translate.y = v;
    }
    return { map: effectiveCharacter(character, anim, tMs), locals, t };
  }

  // Canvas expandido (composeHierarchy) do instante tMs, com rgba do sprite original.
  function renderFrame(character, rgba, anim, tMs) {
    const pose = poseAt(character, anim, tMs);
    return SpriteMap.composeHierarchy(pose.map, rgba, pose.locals);
  }

  // Encaixa o canvas expandido no quadro do sprite (width x height), recortando o que sai.
  // Pixels com alpha 0 ou 255 nao sao misturados; nao ha interpolacao.
  function fitToStage(canvas, width, height) {
    const out = new Uint8Array(width * height * 4);
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const sx = x + canvas.originX;
        const sy = y + canvas.originY;
        if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
        const si = (y * canvas.width + x) * 4;
        if (canvas.data[si + 3] === 0) continue;
        const di = (sy * width + sx) * 4;
        out[di] = canvas.data[si];
        out[di + 1] = canvas.data[si + 1];
        out[di + 2] = canvas.data[si + 2];
        out[di + 3] = canvas.data[si + 3];
      }
    }
    return out;
  }

  return {
    FORMAT,
    VERSION,
    validateAnimation,
    assertValid,
    effectiveParents,
    duration,
    sequenceAt,
    valueAt,
    poseAt,
    renderFrame,
    fitToStage,
  };
});
