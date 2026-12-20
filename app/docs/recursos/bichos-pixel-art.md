# Bichos em pixel art

- Os bichos e os cosméticos são pixel art desenhada por código em `web/characters.ts`,
  `web/cosmetics-art.ts` e `web/pixel.ts` (grade, contorno e `<path>` por cor).
- Cada bicho tem duas versões, de frente e de costas, olhando para a direita; a sala espelha para a
  esquerda e troca a versão pela direção em que a pessoa anda (`setView`).
- Para criar uma espécie: acrescente em `SPECIES` (`shared/protocol.ts`), a cabeça em `HEADS` e a função de
  desenho em `draw`, usando `biped`, `head`, `eyes` e as formas de `Pix` (`rect`, `oval`, `poly`, `line`;
  `dot` ou `asDetail` para detalhes sem contorno). Desenhe as duas visões (`s.front`).
- [ADR 0021](../../../docs/adr/0021-bichos-em-pixel-art.md).
