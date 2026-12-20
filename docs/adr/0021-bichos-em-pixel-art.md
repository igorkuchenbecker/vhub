# ADR 0021: Bichos e cosméticos em pixel art, vistos na diagonal

- Status: PROPOSTA (pedido do Igor de 2026-12-20, item 1 da lista de estética nova; vira DECISÃO APROVADA
  com o merge)
- Data: 2026-12-20

## Contexto

Desde o ADR 0016 o cenário e os móveis são pixel art isométrica, mas os bichos e os cosméticos seguiam no
traço vetorial antigo (ADR 0003), de perfil, só espelhando para a esquerda ou a direita. A sala ficava com
duas caras.

## Decisão

- Os 14 bichos, os acessórios grátis e os 12 cosméticos da loja passam a ser **pixel art desenhada por
  código** (`web/pixel.ts`): uma grade de pixels de 2,5 unidades da cena, com contorno escuro automático
  por camada, sombra embaixo e brilho em cima à esquerda. Cada camada vira um `<path>` por cor, com
  `shape-rendering: crispEdges`. Não há imagem nem dependência nova.
- **Visão diagonal (três quartos), em quatro direções:** cada bicho tem uma versão de frente (andando para
  baixo na tela) e uma de costas (andando para cima), as duas olhando para a direita; para a esquerda, o
  espelho de sempre. A sala escolhe pela direção do passo no caminho do servidor (`dx + dy < 0` é de
  costas). Sentado, o bicho fica de frente, virado como o assento.
- Itens de costas (capa e asas) ficam atrás do corpo de frente e por cima dele de costas.
- As animações que giravam pernas e corpo viram passos em degraus (`web/pixel.css`), porque pixel art
  girada perde a nitidez. Reações, gestos e dança seguem no CSS de antes.
- `HEAD_Y` e `headViewBox` continuam existindo (ícones de perfil), agora calculados da cabeça em pixels.

## Licença da arte

Arte original do vhub, feita por código neste PR, sob a mesma licença do código (AGPL-3.0-only). Nenhuma
imagem de terceiros foi usada, nem como base; o estilo "Habbo" pedido pelo Igor é só a direção geral
(sala isométrica de pixels), sem copiar personagens, cores ou desenhos.

## Riscos

- Cada bicho desenha as duas versões e esconde uma por CSS: mais nós no SVG (por volta de 20 `<path>` por
  versão). Com 30 bichos ainda é pouco; se pesar, dá para trocar só ao virar.
- Os rostos são pequenos (olhos de 1x2 pixels). Fica legível no zoom do celular (próximo PR, item 5).
