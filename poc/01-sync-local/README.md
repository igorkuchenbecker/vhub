# PoC 1 · sincronização com áudio local

Mede quanto navegadores diferentes ficam fora de sincronia tocando o mesmo arquivo,
com rede ruim simulada, e quanto demoram para se recuperar de uma queda.

## Como rodar

```bash
cd poc
npm install
npm run gen:audio   # gera as faixas de teste (cliques e arpejo) em public/audio/
npm run server      # terminal 1: WebSocket em :8787
npm run web         # terminal 2: páginas em http://localhost:5173
```

Abra `http://localhost:5173/01-sync-local/` em duas ou mais abas, navegadores ou aparelhos
(no celular, use o IP do computador na mesma rede). Para simular rede ruim numa aba:
`?delay=200&jitter=50`.

## O que está aqui

- `server.ts`: servidor único dos três PoCs (estado da sala, presença, posições, chat, simulador de rede).
- `main.ts`: cliente com `<audio>`, laço de correção a cada 200 ms (velocidade para desvios pequenos, salto acima de 200 ms).
- `gen-audio.ts`: gera as faixas. Feitas por nós, sem questão de licença.

## Medição automatizada

`node measure/sync.ts` abre três abas headless (local, 200 ms + jitter 50 ms, queda de 10 s)
e escreve `measure/out/sync-report.md`. Requer Playwright instalado à parte. Resultados em
`docs/research/poc-results.md`.

## Limitação conhecida

`audio.currentTime` não é o som saindo do alto-falante: a latência de saída varia por aparelho
e é bem maior com fone Bluetooth. Os números medem o player, não o ouvido.
