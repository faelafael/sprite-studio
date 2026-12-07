(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);

  function fail(message) {
    $("error").textContent = message;
    $("toggle").disabled = true;
    $("restart").disabled = true;
    $("status").textContent = "";
  }

  function fetchJson(url) {
    return fetch(url, { cache: "no-store" }).then((r) => {
      if (!r.ok) throw new Error(url + ": HTTP " + r.status);
      return r.json();
    });
  }

  // Decodifica o dataUrl do sprite em RGBA (nearest: desenho 1:1, sem suavizacao).
  function decodeRgba(sprite) {
    return new Promise((resolve, reject) => {
      if (!sprite.dataUrl) return reject(new Error("O personagem nao tem imagem (dataUrl)."));
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = sprite.width;
        c.height = sprite.height;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, sprite.width, sprite.height);
        resolve(ctx.getImageData(0, 0, sprite.width, sprite.height).data);
      };
      img.onerror = () => reject(new Error("Nao foi possivel decodificar a imagem do personagem."));
      img.src = sprite.dataUrl;
    });
  }

  const source = PlayerParams.resolvePlayerSource(location.search);
  if (source.error) return fail(source.error);

  const state = { playing: true, t: 0, speed: 1, loop: true, last: null, character: null, anim: null, rgba: null, dur: 0 };
  const canvas = $("stage");
  const ctx = canvas.getContext("2d");

  function draw() {
    const play = { ...state.anim, loop: state.loop };
    const frame = SpriteAnimation.renderFrame(state.character, state.rgba, play, state.t);
    const out = SpriteAnimation.fitToStage(frame, state.character.sprite.width, state.character.sprite.height);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(out.buffer), canvas.width, canvas.height), 0, 0);
  }

  function updateStatus() {
    const mode = state.loop ? "repetindo" : "uma vez";
    $("status").textContent = Math.floor(state.t) + " / " + state.dur + " ms · " + mode + " · " + state.speed + "x";
    $("toggle").textContent = state.playing ? "Pausar" : "Tocar";
  }

  function tick(now) {
    if (state.last === null) state.last = now;
    const dt = now - state.last;
    state.last = now;
    if (state.playing) {
      state.t += dt * state.speed;
      if (state.loop) {
        state.t = state.t % state.dur;
      } else if (state.t >= state.dur) {
        state.t = state.dur;
        state.playing = false;
      }
    }
    try {
      draw();
    } catch (e) {
      return fail("Erro ao desenhar: " + e.message);
    }
    updateStatus();
    requestAnimationFrame(tick);
  }

  $("toggle").onclick = () => {
    if (!state.playing && !state.loop && state.t >= state.dur) state.t = 0;
    state.playing = !state.playing;
    updateStatus();
  };
  $("restart").onclick = () => {
    state.t = 0;
    state.playing = true;
    state.last = null;
  };
  $("loop").onchange = (e) => (state.loop = e.target.checked);
  $("speed").onchange = (e) => (state.speed = Number(e.target.value));
  $("scale").onchange = (e) => {
    const s = Number(e.target.value);
    canvas.style.width = canvas.width * s + "px";
    canvas.style.height = canvas.height * s + "px";
  };

  Promise.all([fetchJson(source.characterUrl), fetchJson(source.animationUrl)])
    .then(([charJson, animJson]) => {
      const character = SpriteMap.importMap(charJson);
      const check = SpriteAnimation.validateAnimation(animJson, character);
      if (!check.ok) {
        throw new Error(check.errors.map((e) => (e.path || "animacao") + ": " + e.message).join("\n"));
      }
      state.character = character;
      state.anim = animJson;
      state.dur = SpriteAnimation.duration(animJson);
      state.loop = animJson.loop === true;
      $("loop").checked = state.loop;
      $("title").textContent = (animJson.name || "animacao") + " · " + source.label;
      canvas.width = character.sprite.width;
      canvas.height = character.sprite.height;
      $("scale").dispatchEvent(new Event("change"));
      return decodeRgba(character.sprite);
    })
    .then((rgba) => {
      state.rgba = rgba;
      $("toggle").disabled = false;
      $("restart").disabled = false;
      requestAnimationFrame(tick);
    })
    .catch((e) => fail(e.message));
})();
