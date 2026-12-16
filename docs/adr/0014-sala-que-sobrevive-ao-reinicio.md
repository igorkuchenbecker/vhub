# ADR 0014: Sala que sobrevive ao reinício do servidor

- Status: PROPOSTA (o Igor pediu em 2026-12-16 "sala que sobrevive ao reinício"; vira DECISÃO
  APROVADA com o merge do PR)
- Data: 2026-12-16

## Contexto

As salas viviam só na memória do processo. Para atualizar o vhub, o Igor para o `npm run public`,
baixa o código novo e sobe de novo; com isso a sala sumia, o link parava de funcionar e todo mundo
via "sala não encontrada". Era preciso criar outra sala e mandar outro link.

## Decisão

- **Onde fica:** cada sala vira uma linha JSON na tabela `rooms` do mesmo SQLite dos perfis
  (`app/data/vhub.db`, ADR 0011), pelo `node:sqlite`. Nenhuma dependência nova.
  `VHUB_SALAS=off` (ou `VHUB_DB=off`) desliga e volta ao comportamento antigo.
- **O que fica guardado:** id, tipo, código do link, chave do dono, faixa tocando (com o mesmo relógio),
  fila de DJs, pedidos e votos, votos de pular, live, removidos e, por pessoa, a vaga (bicho, posição,
  papel, XP da sala, lista de faixas, itens comprados e chave de retorno).
- **Quando grava:** a cada 3 s, só as salas que mudaram, e tudo ao desligar (Ctrl+C, fechar a janela
  do terminal ou Ctrl+Break). Se o processo morrer de repente, perde no máximo os últimos 3 s.
- **Ao subir:** as salas guardadas nas últimas 24 h voltam. Todo mundo volta como "ausente" e a vaga
  fica guardada por 3 min (`RESTART_GRACE`, contra 30 s numa queda comum), porque o `npm run public`
  refaz o build antes de subir. O navegador já tentava reconectar sozinho a cada 5 s; agora encontra
  a sala e volta à mesma vaga, na mesma vez da fila. Quem chega pelo link de convite entra normalmente.
- **Site novo:** o servidor manda no `welcome` a versão do site (hash do `dist/index.html`). Se a
  página conectou numa versão e reconecta em outra, ela recarrega sozinha e volta à mesma vaga (a
  chave de retorno fica no `sessionStorage` da aba). Só no modo público; em `npm run dev` o Vite já
  cuida disso.
- **O que não volta:** limites de frequência, ações já vistas e quem estava online (todos começam
  ausentes). Sala vazia por 10 min continua sendo apagada, agora também do banco.

## Alternativas consideradas

- **Arquivo JSON por sala:** simples, mas gravar com segurança (arquivo temporário e troca) dá o mesmo
  trabalho que o SQLite que já está aqui.
- **Só avisar "o servidor vai reiniciar":** não resolve o link que para de funcionar.
- **Hospedagem fixa sem reinício:** é a próxima etapa sugerida, e também se beneficia disto (deploy
  sem derrubar as salas).

## Consequências e riscos

- A chave do dono e as chaves de retorno ficam em texto no `vhub.db` do PC do Igor (o mesmo arquivo
  que já guarda os perfis, fora do Git). Quem tiver acesso ao arquivo pode entrar como qualquer pessoa
  de uma sala guardada. RISCO baixo enquanto o servidor roda no PC dele.
- O túnel rápido da Cloudflare precisa continuar aberto durante o reinício: se o `cloudflared` for
  fechado, o endereço muda e o link antigo não funciona mais, com ou sem esta mudança.
- Uma atualização que mude o formato guardado (`v: 1`) precisa tratar as salas antigas; hoje, uma linha
  que não bate com o formato é descartada em vez de derrubar o servidor.
