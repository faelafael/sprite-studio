# Formato de animação (sprite-animation v1)

A animação é separada do personagem. O personagem é um projeto do editor (`sprite-map`, versão 1); a animação é um arquivo próprio que referencia as partes pelo `id` do grupo. Um personagem pode ter várias animações sem duplicar imagem, mapa ou pivôs.

## Personagem

É o JSON salvo pelo editor (`format: "sprite-map"`, `version: 1`), com um campo opcional que o editor não escreve, adicionado à mão quando necessário:

- `rig` (opcional): `{ "version": 1, "links": [{ "outline": "contorno_braco", "part": "braco" }] }`. Faz o contorno virar filho da parte, então ele acompanha a parte inteira. Sem `rig`, cada grupo se move só pelo que a animação diz para ele.

## Animação

```json
{
  "format": "sprite-animation",
  "version": 1,
  "name": "piscar-e-acenar",
  "loop": true,
  "speed": 1,
  "duration": 1200,
  "frames": {
    "sequence": [
      { "duration": 900, "show": ["olho_aberto"], "hide": ["olho_fechado"] },
      { "duration": 300, "show": ["olho_fechado"], "hide": ["olho_aberto"] }
    ]
  },
  "tracks": [
    { "group": "braco", "property": "rotation", "keys": [
      { "t": 0, "v": 0 }, { "t": 600, "v": 30 }, { "t": 1200, "v": 0 }
    ] }
  ]
}
```

Campos:

| Campo | Obrigatório | Significado |
|---|---|---|
| `format`, `version` | sim | `"sprite-animation"` e `1`. |
| `name` | sim | Nome da animação (aparece no Player). |
| `loop` | sim | `true` repete; `false` para no último instante. |
| `speed` | não | Velocidade padrão (`> 0`). O Player permite trocar. |
| `duration` | não | Duração total em ms. Sem ela, usa o maior entre o fim da sequência e o último keyframe. |
| `frames.sequence` | não | Lista de frames discretos: `duration` (ms > 0), `show` e `hide` (ids de grupo). |
| `tracks` | não | Trilhas livres. Cada uma tem `group`, `property` e `keys`. |

Pelo menos um entre `frames` e `tracks` é obrigatório.

### Frames discretos

Cada frame liga e desliga grupos inteiros (`show` e `hide`); o resto segue a visibilidade base do personagem. A sequência repete a cada soma das durações quando `loop` é `true`. Use grupos alternativos (ex.: olho aberto e olho fechado) para piscar ou trocar expressões. Não há troca de pixels entre frames: a pixel art de cada estado precisa estar em um grupo do personagem.

### Trilhas livres

- `property`: `rotation` (graus, em torno do pivô do grupo), `translateX` e `translateY` (pixels).
- `keys`: lista com `t` (ms, crescente, `>= 0`) e `v` (número). `ease` opcional no keyframe de destino: `"linear"` (padrão) ou `"step"` (mantém o valor anterior até o instante do keyframe).
- Antes do primeiro keyframe e depois do último, o valor fica constante.
- Não há trilha de escala: rotacionar um sprite 16x16 já deforma os pixels, e escalar sem suavização cria buracos.
- Não se pode ter duas trilhas para a mesma `group` e `property`.

### Hierarquia

O filho acompanha o movimento do pai e pode ter trilhas próprias, que se somam ao movimento herdado. Grupos ocultos não aparecem, mas um pai oculto ainda transmite o movimento aos filhos visíveis.

### Contornos

Com `rig.links`, o contorno passa a ser filho da parte. Sem trilha própria, ele segue a parte exatamente. Sem `rig`, o personagem funciona igual, com ou sem contornos. Um link que aponta para grupo inexistente é erro de validação, e o Player não carrega a animação nesse caso.

## Validação

`SpriteAnimation.validateAnimation(anim, character)` devolve `{ ok, errors }`, em que cada erro tem `path` (ex.: `tracks[0].keys[1].t`) e `message`. Erros cobertos: formato e versão, grupo inexistente, propriedade desconhecida, trilha duplicada, tempos fora de ordem, duração menor que o último keyframe, sequência vazia, `rig` inválido, contorno ou parte inexistente e ciclo de hierarquia. `assertValid` lança o primeiro erro.

## Renderização

- Usa `SpriteMap.composeHierarchy`, com amostragem nearest-neighbor: nenhum pixel é suavizado ou misturado com vizinhos.
- `renderFrame` devolve um canvas expandido (pode começar em coordenadas negativas). `fitToStage` encaixa esse canvas no quadro original do sprite e recorta o que sai dele.
- Limitação: partes que saem do quadro 16x16 não aparecem no Player.

## Player

Abra no navegador (com o servidor local rodando):

- Exemplo sintético: `/player.html?character=examples/demo-character.json&animation=examples/demo-animation.json`
- Projeto salvo no editor: `/player.html?project=NOME&animation=animations/NOME.json`

Os caminhos aceitos são só `examples/` e `animations/`, sem `..`. Controles: tocar/pausar, reiniciar, repetir, velocidade (0,25x a 2x) e escala de exibição (4x a 16x).

## HyperFrames

`hyperframes-adapter.js` amostra a animação em quadros de `fps` fixo (padrão 30) e grava, por quadro, os grupos visíveis e as transformações de cada grupo. O contrato de entrada do HyperFrames **não foi validado**: não há API nem schema do HyperFrames neste repositório. O campo `contract.status` é `"unverified"` para deixar isso explícito.

## Exemplos

- `examples/demo-character.json`: personagem sintético de 8x8, com corpo, braço, dois olhos alternativos e um contorno ligado ao braço.
- `examples/demo-animation.json`: piscar com frames discretos e o braço girando em loop.

Os exemplos não usam dados de usuário.

## Testes

```bash
node --test tests/animation.test.js tests/examples.test.js tests/player-params.test.js tests/hyperframes-adapter.test.js
```
O módulo `animation.js` depende de `sprite-map.js` (mesma pasta).
