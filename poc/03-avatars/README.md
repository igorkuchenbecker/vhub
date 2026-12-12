# PoC 3 · sala com personagens

Pergunta: HTML/SVG aguenta uma sala com 30 personagens andando livremente? Quanto tráfego isso gera?

## Como rodar

```bash
npm run server          # terminal 1
npm run web             # terminal 2
npm run bots -- 29      # terminal 3: 29 personagens simulados
```

Abra `http://localhost:5173/03-avatars/`, escolha personagem, cor e acessório e entre.
Clique na pista ou use as setas para andar. `?metrics` mostra quadros/s e KB/s.

## O que tem

- Pista em perspectiva simples (escala por profundidade, quem está mais embaixo fica na frente).
- Cliente envia só o destino; o servidor valida (limites, móveis) e repassa; todos animam na mesma velocidade.
- Cabine de DJ: quem colocou a faixa atual aparece na cabine. Votos "Curti!" / "Meh" por faixa
  (quem curte dança) e reações rápidas que sobem da cabeça.
- Chat lateral com o rosto do personagem, fila colaborativa embaixo, contador de pessoas no topo.
- Acessibilidade: lista em texto de quem está onde (leitor de tela), teclado para andar,
  "reduzir movimento" desliga caminhada animada, dança e visualizador.

## Direção de arte

Mistura das duas referências do Igor: noite azul com neon verde e coral, pista dentro de uma
moldura de TV, cabine de DJ e telão no topo, votos ao lado da cabine. Os personagens
(polvo, gato, caveira, cogumelo, corvo, pessoa) são desenhos próprios e propositalmente simples:
a arte do produto é trabalho de MVP, não de PoC.

## Estado

Medido no ambiente de nuvem (Chrome headless, 1440×900): 30 personagens a 60 quadros/s e
~1,1 KB/s por cliente. Ver `docs/research/poc-results.md`.
