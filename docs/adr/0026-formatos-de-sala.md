# ADR 0026: Formatos de sala

- Status: PROPOSTA (o Igor pediu em 2026-12-20 formatos de sala diferentes, como em L, com palco elevado e
  terraço, escolhidos ao criar o quarto; vira DECISÃO APROVADA com o merge)
- Data: 2026-12-20

## Decisão

- **Quatro formatos** na mesma grade de 12 × 12 (`shared/iso.ts`, `ROOM_SHAPES`): quadrada (a de sempre), em
  L (sem o canto da frente à direita, `L_CUT`), com palco elevado (4 × 3 ladrilhos, 20 px acima do chão,
  encostado na parede da direita, longe da cabine do DJ) e terraço (sem paredes: parapeito baixo com
  corrimão neon e a cidade à noite ao fundo; piso de madeira quando ninguém escolheu outro).
- **A grade continua a mesma**: o formato só diz quais ladrilhos existem (`inShape`), quanto cada um sobe
  (`tileLift`) e se há paredes (`hasWalls`). `floorMap` leva o formato, então andar, achar caminho, sentar e
  colocar móveis seguem sozinhos. No palco elevado dá para subir e dançar, não pôr móveis. No terraço não
  dá para pendurar itens nem pôr papel de parede (ADR 0025); piso pode.
- **Onde se escolhe:** na tela inicial, ao lado de "Meu quarto", vale para o quarto novo. O dono troca depois
  na aba Móveis (ação `set-shape`, só o dono). Trocar devolve ao inventário os móveis que não cabem no
  formato novo e leva quem ficou num ladrilho que sumiu para um livre.
- **Guardado:** `RoomState.shape` (ausente = quadrada), no snapshot da sala (ADR 0014) e numa coluna nova
  `shape` da tabela `homes` (quartos antigos ficam quadrados).

## Riscos e limites

- O balão de chat não sobe junto com quem está no palco elevado (fica 20 px mais baixo); o balão é da frente
  dos bichos e balões (ADRs 0021 a 0023) e pode acompanhar depois.
- Salas que não são quarto nascem quadradas; o dono pode trocar na aba Móveis.
- A grade não cresce: formatos maiores que 12 × 12 exigiriam mudar a câmera e a cena.
