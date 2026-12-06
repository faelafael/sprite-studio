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
- Criar grupos genéricos para partes de personagens, animais, veículos e outros objetos.
- Pintar rótulos pixel a pixel, apagar rótulos e preencher regiões de cor RGBA idêntica.
- Definir pivôs manualmente ou centralizá-los nos limites do grupo.
- Configurar hierarquia pai/filho, visibilidade, bloqueio e ordem de composição.
- Pré-visualizar rotação e deslocamento com propagação hierárquica e canvas expandido.
- Salvar projetos localmente no servidor e importar/exportar mapas JSON.

## Testes

Requer Node.js para executar a suíte do núcleo geométrico:

```bash
node --test tests/sprite-map.test.js
```

## Formato do mapa

O formato atual é `sprite-map`, versão 1. A imagem original fica em `sprite`; `labelMap` contém um índice por pixel (0 significa sem grupo); e `groups` descreve os grupos, seus pivôs, relações hierárquicas, visibilidade e ordem de composição.

## Limites conhecidos

- A prévia usa nearest-neighbor em transformações geométricas; ângulos arbitrários podem apresentar pequenas perdas de precisão.
- A composição de alpha parcial é aproximada.
- O preenchimento usa igualdade RGBA exata.
- Os projetos salvos são JSONs que incorporam a imagem original e podem ficar grandes.
- O servidor é destinado a uso local ou atrás de um proxy/túnel autenticado. Não o exponha diretamente à internet pública.
