# ADR 0023: Balão de chat em pixel art, sombras que pulam e sons curtinhos

- Status: PROPOSTA (pedido do Igor de 2026-12-20, item 6 da lista de estética nova; vira DECISÃO APROVADA
  com o merge)
- Data: 2026-12-20

## Decisão

- **Balão de chat em pixel art** (`bubbleArt` em `web/speech.ts`): corpo com cantos em degrau, contorno
  escuro, sombra de 1 pixel e ponta em escada, pela mesma grade dos bichos (ADR 0021). O seu balão fica
  amarelado. O texto segue como texto do SVG (nunca HTML), agora numa fonte monoespaçada do sistema, sem
  fonte nova para licenciar.
- **Sombras:** a sombra em degraus embaixo de cada bicho (ADR 0021) encolhe e clareia quando ele pula ao
  andar e ao dançar, para o pulo parecer sair do chão.
- **Sons:** um "plim" de duas notas quando alguém entra (e quando você entra) e um "pop" quando alguém
  aperta Curti!. Sintetizados com a Web Audio API, sem arquivo de áudio, com volume bem abaixo da música e
  no máximo um a cada 120 ms. O botão 🔔 no canto da sala liga e desliga; a escolha fica no `localStorage`
  do navegador. O navegador só toca depois de um clique da pessoa na página.

## Riscos

- Som em sala cheia pode cansar: por isso o limite de frequência e o botão para desligar. Se incomodar, o
  padrão pode virar desligado.
- Os sons não têm relação com a música tocada nem passam pelos players; não tocam nada de terceiros.
