# ADR 0020: Quarto decorado só pelo dono e troca de móveis

- Status: PROPOSTA (completa os pedidos do Igor de 2026-12-20, ADRs 0018 e 0019, agora que os móveis do
  ADR 0016 estão na `main`; vira DECISÃO APROVADA com o merge)
- Data: 2026-12-20

## Decisão

- **Quarto (ADR 0018):** só o dono coloca móveis no próprio quarto (`place-furni` recusa os outros com
  "forbidden"). Visitas andam e sentam nos móveis dele. A aba Móveis explica isso a quem visita. Nas
  outras salas, nada muda: qualquer perfil salvo põe os próprios móveis, como no ADR 0016. Como o quarto
  volta sempre com o mesmo id, os móveis guardados com aquele id voltam junto quando o dono reabre.
- **Troca de móveis (ADR 0019):** o mesmo balcão das trocas aceita móveis **guardados** (fora de qualquer
  sala). Na oferta, um móvel vai como `f:TIPO:ID`: o id é a linha em `furni_items`, e o tipo vai junto
  para o outro lado ver o que recebe. O servidor confere que o móvel é de quem oferece, está guardado e
  que o tipo bate. Na confirmação, a transação muda o `profile_id` da linha; se o móvel entrou numa sala
  no meio do caminho, nada é trocado. Depois da troca, os dois recebem o inventário novo.
- Móvel colocado numa sala não aparece para trocar: primeiro a pessoa guarda.

## Riscos

- Os mesmos do ADR 0019. Um móvel trocado mantém o preço pago registrado na linha.
