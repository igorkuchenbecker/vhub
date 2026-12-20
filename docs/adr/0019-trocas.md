# ADR 0019: Trocas entre pessoas

- Status: PROPOSTA (o Igor pediu em 2026-12-20 "trocas: passar cosméticos e móveis para outra pessoa"; vira
  DECISÃO APROVADA com o merge)
- Data: 2026-12-20
- Esta versão troca cosméticos. Móveis entram quando o PR da sala isométrica (ADR 0016) estiver na `main`:
  cada móvel é uma linha com id próprio em `furni_items`, então trocar é mudar o dono da linha (só de
  móvel guardado, fora de qualquer sala), pelo mesmo balcão.

## Decisão

- **Quem troca:** duas pessoas com perfil salvo (ADR 0011), conectadas na mesma sala. Botão **trocar**
  na aba Pessoas. Uma troca por pessoa de cada vez.
- **Como:** os dois veem a mesma janela. Cada lado marca o que oferece (até 12 itens) e confirma.
  **Mudar qualquer oferta desfaz as duas confirmações**, para ninguém ser surpreendido. Com as duas
  confirmadas, o servidor troca os donos no SQLite numa transação só: se algum item já não for de quem
  ofereceu, ou o outro já tiver o mesmo item, nada muda ("failed"). Um lado vazio vale (presente); os
  dois vazios não.
- **Só itens.** Sem pontos, sem dinheiro, sem leilão: evita mercado e a economia de ADR 0012 segue
  "loja só com pontos, preço fixo". O preço pago fica registrado na linha, como estava.
- Item que sai deixa de estar equipado na hora; quem recebe já pode equipar.
- Sair da sala, cair ou ser expulso desfaz a troca em andamento. Limite de 20 ações de troca a cada 10 s.
- O balcão vive na memória (`server/trades.ts`); uma troca não sobrevive ao reinício (não há o que perder:
  nada muda no banco antes das duas confirmações).

## Riscos

- Golpe por conversa ("me dá que eu te dou depois"): a janela mostra os dois lados e só troca quando os
  dois confirmam o que está na tela; um presente continua sendo possível de propósito.
- Contas extras podem juntar itens numa conta só. Como os itens só se compram com pontos de XP e não
  valem dinheiro, aceito por ora.
