# ADR 0028: Pôr no ar com um comando só

- Status: PROPOSTA (pedido do Igor de 2026-12-29; vira DECISÃO APROVADA com o merge)
- Data: 2026-12-29

## Contexto

Abrir o link público falhou várias vezes, por motivos diferentes:

- FATO VERIFICADO (medido no PC do Igor em 28 e 29/12/2026): o túnel rápido registra, mas o endereço novo só
  aparece no DNS da Cloudflare minutos depois. Até lá o navegador mostra "Server Not Found".
- FATO VERIFICADO (29/12/2026): é um problema conhecido da Cloudflare, em aberto desde 15/12/2026
  ([cloudflared#1835](https://github.com/cloudflare/cloudflared/issues/1835)). Ela confirma a demora, está
  refazendo a parte de DNS e recomenda túnel nomeado com domínio próprio.
- FATO VERIFICADO (28/12/2026): quem abre o link cedo demais piora a espera, porque o DNS do provedor guardou
  o "não existe" por mais tempo que o da Cloudflare.
- O comando só rodava dentro de `app/`, falhava se um vhub antigo ocupasse a porta 8787, e reabrir o túnel
  trocava o endereço e recomeçava a espera.

## Decisão

- `npm run online` (na raiz ou em `app/`) abre o túnel, gera o site, troca o vhub antigo da porta pelo novo e
  só mostra o link depois que ele responde. A checagem pergunta ao 1.1.1.1 e vai direto ao IP, para o DNS do PC
  não guardar um "não existe".
- O túnel fica aberto em segundo plano quando o servidor para. Rodar de novo reaproveita o mesmo túnel, então
  o link continua o mesmo até o PC reiniciar ou alguém rodar `npm run offline`.
- Só encerra processos que são do vhub nesta porta; outro programa na porta vira uma mensagem.
- `npm run public` continua existindo e agora explica a porta ocupada.

## Limites e riscos

- A demora do primeiro link é da Cloudflare: o comando espera e avisa, não elimina. Endereço fixo exige conta
  e fica como PENDÊNCIA de decisão do Igor (túnel nomeado com domínio próprio, ou Tailscale Funnel).
- O túnel em segundo plano continua aberto após o Ctrl+C. Sem o servidor, o link só mostra erro; `npm run
  offline` fecha.
- No Windows o servidor antigo é encerrado sem aviso prévio; as salas são gravadas a cada 3 s (ADR 0014).
