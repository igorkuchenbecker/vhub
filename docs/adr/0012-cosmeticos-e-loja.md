# ADR 0012: Cosméticos com slots e loja com pontos

- Status: PROPOSTA (o Igor pediu em 2026-12-16 "cosméticos com slots, placar, loja e ranking"; vira
  DECISÃO APROVADA com o merge do PR)
- Data: 2026-12-16
- Plano completo: [XP, ranking, votação e loja](https://claude.ai/artifact/LWaYie3tzzRVqwn6HJm5Rc)

## Decisão

- **Slots:** cabeça, costas, aura, pet e nome. Os acessórios grátis (gorro, boné, óculos) continuam em
  `Profile.accessory`; um item de cabeça da loja fica no lugar deles quando equipado.
- **Catálogo** em `shared/cosmetics.ts`: 12 itens, preço fixo por raridade (comum 100 pontos, nível 1;
  raro 400, nível 5; épico 1.200, nível 10; lendário 3.000, nível 15).
- **Pontos:** 1 ponto por XP ganho, menos o que já foi gasto (`points_spent`). Comprar não baixa o nível.
  Sem dinheiro real e sem caixa surpresa: a pessoa vê o item no próprio bicho (provador) antes de comprar.
- **Compra no servidor**, numa transação SQLite (`inventory`), conferindo item, posse, nível e saldo.
  Precisa do perfil que dura ([ADR 0011](0011-perfil-que-dura.md)).
- **Posse conferida pela sala:** `Room.join` recebe os itens da pessoa e só aceita equipar o que ela tem;
  `update-profile` com item não comprado é recusado (`forbidden`).
- **Arte** original do vhub em `web/cosmetics-art.ts`, desenhada por código no traço dos bichos; licença
  igual à do código. Animações só com `transform` e `opacity`, desligadas com movimento reduzido.
- Limite de trocas de perfil subiu de 3 para 6 a cada 15 s, porque equipar na loja troca vários itens
  seguidos.

## Riscos

- Desempenho com muita gente equipada (auras e pets animados): medir antes de abrir para salas cheias.
- Política do Spotify sobre jogos e do YouTube sobre recompensas: os pontos vêm do XP social
  ([ADR 0010](0010-xp-por-tempo-na-sala.md)), nunca de assistir.

## Reversibilidade

Alta: tirar o botão da loja esconde tudo; as tabelas ficam sem uso.
