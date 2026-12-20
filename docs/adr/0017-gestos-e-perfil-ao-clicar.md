# ADR 0017: Gestos do bicho e perfil ao clicar

- Status: PROPOSTA (o Igor pediu em 2026-12-20 "gestos e interações: dançar, acenar, sentar, e um perfil
  que abre ao clicar no bicho de alguém"; vira DECISÃO APROVADA com o merge)
- Data: 2026-12-20
- Número 0016 ficou para o PR da sala isométrica com móveis, feito em paralelo.

## Decisão

- **Gestos** numa ação nova `gesture` com quatro valores fixos (`shared/protocol.ts`, `GESTURES`):
  - `wave` (acenar): rápido, o servidor só repassa `{ type: "wave" }` para a sala; o bicho balança o
    braço (ou a orelha) e um 👋 sobe da cabeça. Quem está silenciado não acena, como nas reações.
  - `dance` e `sit`: viram `Member.pose` e ficam até a pessoa andar (o `move` apaga a pose) ou
    escolher `stand`. Sentar aqui é no chão; sentar num móvel é do PR dos móveis (campo próprio,
    para os dois não colidirem).
  - Mesmo limite de frequência das reações (10 a cada 10 s) e conta como atividade para o XP de tempo.
- **Botões** 👋 🕺 🪑 ao lado das reações; dançar e sentar ligam e desligam (`aria-pressed`).
- **Perfil ao clicar** no bicho de outra pessoa: janela com o bicho e os cosméticos, espécie, papel,
  pose, nível, curtidas e medalha, e o placar da noite. Só dados que a sala já recebe em `Member`; nada
  novo sai do servidor. Clicar no próprio bicho continua abrindo "Meu perfil".
- Arte e animações originais, em CSS sobre as partes que os bichos já têm (`bob`, `leg`, `arm`, `ear`,
  `tail`). Com "reduzir movimento", a dança vira uma pose parada.

## Riscos

- Nenhum dado novo é exposto. Gestos não dão XP além do "fez algo na sala" que andar já dá.
