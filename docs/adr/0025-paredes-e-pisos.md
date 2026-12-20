# ADR 0025: Paredes e pisos

- Status: PROPOSTA (o Igor pediu em 2026-12-20 papel de parede, janelas, quadros e tipos de piso à venda na
  loja para personalizar o quarto; vira DECISÃO APROVADA com o merge)
- Data: 2026-12-20
- Parte do ADR 0016 (móveis) e do ADR 0020 (no quarto, só o dono decora).

## Decisão

- **Mesmos móveis, outro lugar.** Paredes e pisos são tipos novos no catálogo de `shared/furniture.ts`, com
  um campo `place`: `floor` (móveis de sempre), `wall` (janela da cidade, quadro de vinil, quadro do pôr do
  sol, letreiro neon de 2 ladrilhos), `wallpaper` (listrado, céu estrelado, tijolinho, ondas) e `flooring`
  (madeira, xadrez, carpete neon, grama sintética). Assim compra, inventário (`furni_items`), trocas
  (`f:TIPO:ID`), devolução quando a sala acaba e reinício valem sem tabela nova.
- **Itens de parede:** `rot` diz a parede (0 = direita, ao longo de x com y = 0; 1 = esquerda, ao longo de y
  com x = 0) e x ou y diz a posição. Começam depois do palco (`WALL_START`), porque atrás dele fica o telão,
  e não podem encostar em outro item da mesma parede (`canHang`). Não ocupam o chão. Na sala, aponta-se
  para a parede: o lado da tela escolhe a parede e a coluna embaixo do ponteiro escolhe a posição.
- **Papel de parede e piso:** valem para a sala toda, sempre em (0, 0). Um de cada por sala: aplicar outro
  devolve o anterior ao inventário de quem é dono. Só dono e moderação aplicam (no quarto, só o dono, como
  no ADR 0020). Não viram um desenho na multidão: redesenham as paredes e o chão (`setDecor`). No painel
  Móveis aparecem em "Parede" e "Piso" com o botão Guardar.
- **Arte:** original do vhub, em pixel art por código (`web/decor-art.ts`). Itens e papéis são desenhados
  de frente num plano e um `transform` os leva para a parede inclinada.
- Preços fixos em pontos da loja (80 a 250) e nível mínimo, sem caixa surpresa, como os outros móveis.

## Riscos e limites

- Em telas estreitas o telão cobre o alto das paredes perto do palco; por isso os itens ficam na metade de
  baixo da parede e só depois do palco.
- O formato da sala (ADR 0026) pode tirar ou encurtar paredes; itens numa parede que não existe mais voltam
  para o inventário.
