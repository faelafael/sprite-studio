# Sprite Studio

Editor web genérico para segmentar uma imagem em grupos, definir pivôs e testar transformações com hierarquia entre partes.

O projeto é independente de geradores de imagem: trabalha sobre imagens fornecidas pelo usuário e mantém o mapa de pixels separado da imagem original.

## Iniciar

Requer Python 3.9 ou superior. O servidor usa apenas a biblioteca padrão.

```bash
python3 server.py
```

O servidor escuta em `127.0.0.1:3004`. Para acesso remoto, publique a porta por um túnel ou proxy autenticado; o servidor não implementa autenticação própria.

## Recursos

- Importar imagens PNG, WebP, GIF e JPEG.
- Pesquisar sprites do dataset [Pixel Art Atlas](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m) diretamente no editor, por descrição ou assunto.
- Selecionar sprites em uma fila persistida no navegador e editá-los em sequência.
- Carregar cada sprite nativo (16 × 16 pixels) sem depender da URL temporária da miniatura.
- Criar grupos nomeados para partes de personagens, animais, veículos e outros objetos.
- Pintar rótulos pixel a pixel, apagar rótulos e preencher regiões de cor RGBA idêntica.
- Definir pivôs manualmente ou centralizá-los nos limites do grupo.
- Configurar hierarquia pai/filho, visibilidade, bloqueio e ordem de composição.
- Pré-visualizar rotação e deslocamento com propagação hierárquica e canvas expandido.
- Salvar cada sprite segmentado no Cloud Shell e importar/exportar mapas JSON.

## Testes

Requer Node.js para executar a suíte do núcleo geométrico:

```bash
node --test tests/sprite-map.test.js
```

## Fluxo com o Pixel Atlas

1. Digite termos em inglês no campo de busca (por exemplo, `dog`, `knight`, `tree`, `sword`).
2. Adicione os sprites desejados à seleção; a fila fica salva no navegador.
3. Use **Editar** para abrir um sprite. A imagem original é preservada e ampliada na tela.
4. Crie os grupos com nomes como `head`, `body`, `left_arm`, `right_arm`, `left_leg` e marque os pixels de cada parte.
5. Salve o mapa. O nome sugerido combina o índice do registro e a descrição, evitando colisões entre sprites com legendas iguais.

A busca usa a API pública do Dataset Viewer do Hugging Face e consulta somente o split `train`. Não baixa o dataset completo. A fila contém apenas os identificadores e as descrições; as miniaturas usam URLs temporárias e são buscadas novamente ao abrir um sprite.

## Formato do mapa

O formato atual é `sprite-map`, versão 1. A imagem original fica em `sprite`; `labelMap` contém um índice por pixel (0 significa sem grupo); `groups` descreve os grupos, seus nomes, pivôs, relações hierárquicas, visibilidade e ordem de composição. Sprites importados do Pixel Atlas também guardam em `sprite.atlas` o dataset, split, índice da linha, row_id, caption e subject de origem.

## Limites conhecidos

- A prévia usa nearest-neighbor em transformações geométricas; ângulos arbitrários podem apresentar pequenas perdas de precisão.
- A composição de alpha parcial é aproximada.
- O preenchimento usa igualdade RGBA exata.
- Os projetos salvos são JSONs que incorporam a imagem original e podem ficar grandes.
- O servidor é destinado a uso local ou atrás de um proxy/túnel autenticado. Não o exponha diretamente à internet pública.

## Animação e Player

Animações são arquivos separados do personagem (ver [docs/animation-format.md](docs/animation-format.md)). Frames discretos e trilhas livres podem ser combinados na mesma animação, e contornos podem seguir a parte à qual pertencem.

- Player: `/player.html?character=examples/demo-character.json&animation=examples/demo-animation.json`
- Testes: `node --test tests/animation.test.js tests/examples.test.js tests/player-params.test.js tests/hyperframes-adapter.test.js`

O adaptador para o HyperFrames está implementado, mas o contrato de entrada dele não foi validado.
