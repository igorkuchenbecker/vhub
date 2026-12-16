# ADR 0011: Perfil que dura, com chave anônima e SQLite

- Status: PROPOSTA (o Igor escolheu em 2026-12-16 "perfil persistente, depois XP"; vira DECISÃO
  APROVADA com o merge do PR)
- Data: 2026-12-16
- Plano completo: [XP, ranking, votação e loja](https://claude.ai/artifact/LWaYie3tzzRVqwn6HJm5Rc)

## Contexto

XP, itens e ranking só valem se a pessoa os encontra no dia seguinte e se ninguém consegue inventá-los.
Até aqui o perfil (nome e bicho) vivia só no `localStorage`, e o servidor não guardava nada.

## Decisão

- **Chave anônima:** ao abrir o vhub, o navegador pede um perfil ao servidor e recebe um id (UUID) e um
  segredo (32 bytes aleatórios). O navegador guarda os dois; o servidor guarda só o SHA-256 do segredo.
  Sem e-mail, sem senha, sem login de terceiros.
- **Banco:** SQLite num arquivo (`app/data/vhub.db`, ou o caminho de `VHUB_DB`), pelo módulo
  `node:sqlite` que vem com o Node. Nenhuma dependência nova. `VHUB_DB=off` desliga e volta ao
  comportamento antigo.
- **O que fica guardado:** nome, cor, espécie e acessório, salvos no `hello` e a cada "Salvar" do
  mini perfil; o XP e os tetos do dia (ADR 0010), salvos a cada ganho. Um perfil guarda XP
  numa vaga por vez: em outra aba ou sala ao mesmo tempo, o XP daquela vaga vale só pela sessão.
- **Outro aparelho:** o link de recuperação `…/#perfil=ID.SEGREDO` traz o perfil. O segredo vai depois
  do `#`, então não chega ao servidor em pedidos de página nem fica em logs; a página o tira da barra
  de endereço ao abrir.
- **Apagar:** "Apagar perfil salvo" no mini perfil remove a linha do banco.
- **API:** `POST /api/profile`, `POST /api/profile/load`, `POST /api/profile/delete`, com limite de 20
  pedidos por minuto por IP.

## Alternativas consideradas

- **Perfil só no navegador:** qualquer um edita o XP no console; ranking impossível.
- **Login com Google, Discord ou Twitch:** contas mais difíceis de forjar, mas traz e-mail (LGPD), termos
  de cada provedor e mais trabalho. Fica para depois, se o ranking global virar central.
- **Banco separado (Postgres etc.):** serviço a mais para manter sem necessidade demonstrada.

## Consequências e riscos

- Perfis descartáveis são fáceis de criar; os tetos de XP (ADR 0010) limitam o estrago.
- Quem tiver o link de recuperação entra como a pessoa. A interface avisa para não compartilhar.
- O arquivo do banco fica no PC de quem roda o servidor (hoje o do Igor). Hospedagem 24 h segue em aberto.
- `node:sqlite` ainda imprime aviso de recurso experimental em algumas versões do Node 22.

## Reversibilidade

Alta: `VHUB_DB=off` desliga; apagar o arquivo apaga todos os perfis.
