(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./animation.js"));
  else root.HyperframesAdapter = factory(root.SpriteAnimation);
})(typeof globalThis !== "undefined" ? globalThis : this, function (A) {
  "use strict";

  // Adaptador isolado: amostra a animacao em quadros com fps fixo e grava visibilidade e transformacoes
  // por grupo. O contrato de entrada do HyperFrames NAO foi validado: nao existe API ou schema do
  // HyperFrames no repositorio, entao este formato e um rascunho documentado, nao uma integracao testada.
  const CONTRACT = { name: "sprite-animation-to-hyperframes", version: 1, status: "unverified" };

  function toHyperframesTimeline(character, anim, options) {
    const opts = options || {};
    const fps = opts.fps === undefined ? 30 : opts.fps;
    if (!(typeof fps === "number" && fps > 0)) throw new Error("fps deve ser um numero > 0");
    const check = A.validateAnimation(anim, character);
    if (!check.ok) {
      const first = check.errors[0];
      throw new Error("animacao invalida (" + first.path + "): " + first.message);
    }
    const durationMs = A.duration(anim);
    const count = Math.max(1, Math.round((durationMs * fps) / 1000));
    const frames = [];
    for (let i = 0; i < count; i++) {
      const timeMs = (i * 1000) / fps;
      const pose = A.poseAt(character, anim, timeMs);
      const visible = pose.map.groups.filter((g) => g.visible).map((g) => g.id).sort();
      const transforms = {};
      for (const id of Object.keys(pose.locals)) {
        const l = pose.locals[id];
        transforms[id] = { rotation: l.rotation, translateX: l.translate.x, translateY: l.translate.y };
      }
      frames.push({ index: i, timeMs, visible, transforms });
    }
    return {
      format: "sprite-animation-export",
      contract: CONTRACT,
      name: anim.name,
      fps,
      durationMs,
      loop: anim.loop === true,
      frames,
    };
  }

  return { CONTRACT, toHyperframesTimeline };
});
