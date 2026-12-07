(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PlayerParams = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Resolve de onde carregar personagem e animacao a partir da URL do Player.
  // Caminhos sao restritos a pastas conhecidas, sem "..", para o servidor so servir o que o Player usa.
  const NAME = /^[A-Za-z0-9_-]{1,80}$/;
  const PATH = /^(examples|animations)\/[A-Za-z0-9_-]+\.json$/;

  function resolvePlayerSource(search) {
    const params = new URLSearchParams(search || "");
    const animation = params.get("animation");
    if (!animation || !PATH.test(animation)) {
      return { error: "Informe animation=examples/NOME.json ou animation=animations/NOME.json." };
    }
    const project = params.get("project");
    if (project !== null) {
      if (!NAME.test(project)) return { error: "Nome de projeto invalido." };
      return { characterUrl: "/api/projects/" + project, animationUrl: "/" + animation, label: project };
    }
    const character = params.get("character");
    if (character !== null) {
      if (!PATH.test(character)) return { error: "Caminho do personagem invalido (use examples/ ou animations/)." };
      return { characterUrl: "/" + character, animationUrl: "/" + animation, label: character };
    }
    return { error: "Informe project=NOME ou character=examples/NOME.json." };
  }

  return { resolvePlayerSource };
});
