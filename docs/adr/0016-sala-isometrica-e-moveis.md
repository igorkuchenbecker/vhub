# ADR 0016: Sala isométrica e móveis

- Status: PROPOSTA (o Igor pediu em 2026-12-20 a visão isométrica em pixel art com piso de ladrilhos e
  andar até onde clicar, junto com móveis comprados na loja, colocados na sala e onde dá para sentar;
  vira DECISÃO APROVADA com o merge)
- Data: 2026-12-20
- Inspiração no jeito de jogar de hotéis isométricos, sem copiar arte, sprites, nomes ou marca de nenhum
  deles: tudo desenhado por código no vhub.
- Números seguintes reservados para a outra frente: 0017 (gestos), 0018 (quarto próprio), 0019 (trocas).

## Decisão

- **Grade:** a sala é uma grade de 12 × 12 ladrilhos vista na diagonal (losango 64 × 32 px), com duas
  paredes no fundo e o palco do DJ (3 × 3) no canto de trás, embaixo do telão. Tudo em
  `shared/iso.ts`; ninguém anda nem põe móvel no palco.
- **Posição em ladrilhos:** `Member.x/y` passam a ser coluna e linha (destino sempre inteiro). O servidor
  acha o caminho (Dijkstra em 8 direções, sem cortar quina de móvel) e manda em `moved.path`; todos os
  clientes animam o mesmo caminho (`walkAt`, 3 ladrilhos/s). Clique num lugar ocupado ou fechado leva ao
  ladrilho livre alcançável mais perto. Salas guardadas antes (posições em pixels) voltam com cada pessoa
  num ladrilho livre.
- **Móveis:** catálogo fixo em `shared/furniture.ts` (pufe, sofá, mesinha, planta, luminária de lava,
  caixa de som, tapete, globo espelhado), com preço em pontos da loja e nível mínimo, sem caixa surpresa.
  Pode comprar vários do mesmo tipo (até 60 no total).
- **Inventário no SQLite dos perfis:** tabela `furni_items` (id, profile_id, kind, price, room_id,
  bought_at). Cada móvel é uma linha com id próprio, então dá para passar de um perfil a outro (trocas)
  mudando `profile_id` quando `room_id` é NULL. `room_id` preenchido = colocado naquela sala.
- **Na sala:** `PlacedFurni` (id, kind, owner, ownerName, x, y, rot 0|1) vai no `welcome` e numa mensagem
  `furni` a cada mudança (fora do `RoomState`, que é reenviado a cada voto). `owner` é uma etiqueta
  (resumo do id do perfil, `Member.tag`), não o id. Ações: `place-furni`, `move-furni`, `pickup-furni`.
  Quem tem perfil salvo põe os próprios móveis em qualquer sala em que está (até 20 por pessoa e 60 por
  sala); mexe e guarda o que é seu; dono e moderação da sala também guardam ou mudam os dos outros
  (o móvel volta para o inventário de quem é dono).
- **Sentar:** andar até um ladrilho de assento (pufe, sofá) senta, virado para a frente do móvel
  (`Member.sitting` = id do móvel). Um assento por pessoa; andar para outro lugar levanta; mover ou guardar
  o móvel levanta quem estava nele. "Sentar no chão" dos gestos (ADR 0017) é outro campo.
- **Salas que acabam e reinício:** sala apagada por ficar vazia devolve os móveis aos donos. Ao subir o
  servidor, o banco manda: móvel marcado numa sala que não voltou, ou que a sala guardada não tem, volta
  para o inventário; a sala fica só com os que o banco confirma.
- **Decorar:** aba **Móveis** (ou o botão Decorar na sala). Com ela aberta, clicar na sala põe, escolhe,
  gira, move e guarda móveis; fechada, clicar anda. Prévia verde/vermelha no ladrilho; R gira, Esc cancela.

## Riscos e limites

- Os bichos continuam os desenhos vetoriais de antes (só o cenário e os móveis são pixel art). Refazer
  os 14 bichos em pixel art é um passo próprio.
- A ordem de desenho de móveis de 2 ladrilhos com bichos ao lado pode falhar em alguns ângulos.
- Pessoas podem ficar no mesmo ladrilho comum (o desenho afasta um pouco); só assento é exclusivo.
- No celular a sala fica pequena embaixo do telão, como já era; o celular é um passo próprio.
- Quem não tem perfil salvo não compra nem põe móveis (anda e senta normalmente).
