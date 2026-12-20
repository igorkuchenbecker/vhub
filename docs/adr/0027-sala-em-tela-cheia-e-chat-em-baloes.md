# ADR 0027: Sala em tela cheia, chat só na barra de baixo e histórico em balões

- Status: PROPOSTA (pedido do Igor de 2026-12-20; vira DECISÃO APROVADA com o merge)
- Data: 2026-12-20

## Contexto

O Igor pediu que o chat seja só uma barra embaixo, que o histórico fique nos balões sobre os bichos,
subindo e sumindo com o tempo, e que a tela do jogo preencha todo o espaço. Até aqui a sala dividia a tela
com uma coluna fixa de abas (Chat, Cabine, Pessoas, Móveis, Telão).

## Decisão

- **Sala em tela cheia** (`web/layout.css`, carregado por último): a cena ocupa tudo entre a barra de cima e
  a barra de baixo. As abas Cabine, Pessoas, Móveis e Telão ficam numa fileira acima da sala; apertar uma
  abre o painel numa coluna à direita (no celular, na parte de baixo), e apertar de novo ou Esc fecha.
  O painel abre ao lado da sala, nunca por cima: o telão (player oficial) nunca fica coberto.
- **Chat só na barra de baixo**, junto de votos e reações. A aba Chat sai da tela.
- **Histórico em balões:** cada mensagem vira um balão em pixel art (ADR 0023) sobre quem falou, preso no
  lugar onde a pessoa estava. Ele sobe devagar (3 unidades da cena por segundo), é empurrado para cima pelos
  balões mais novos que encostam nele e some entre 14 e 24 segundos depois (mais texto, mais tempo), ou ao
  sair pelo alto da cena. A ponta só aparece enquanto o balão está sobre a cabeça. No máximo 30 balões.
- **Avisos da sala** (quem entrou, link copiado, silenciado) aparecem no canto de baixo da sala e somem em
  6 segundos.
- **Acessibilidade:** o histórico completo continua na página como região `aria-live`, escondido só
  visualmente, para leitores de tela.
- Celular em pé: a barra de cima vira uma fileira que rola de lado; com um painel aberto, a barra de baixo
  some até fechar, para a sala continuar com espaço.

## Riscos

- Quem chega depois não vê o que foi dito antes (como no jogo de referência). Mensagens longas ficam
  cortadas em 3 linhas no balão (o texto completo segue na região para leitores de tela).
- Balões sobem para trás do telão e somem ali: o telão é HTML por cima do SVG.
- `measure/smoke.mjs` foi ajustado: não existe mais a aba Chat e apertar uma aba aberta fecha.
