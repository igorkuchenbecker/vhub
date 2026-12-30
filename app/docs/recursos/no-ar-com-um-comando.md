# Pôr o vhub no ar

```powershell
npm.cmd run online
```

- Funciona na pasta `vhub` ou em `vhub\app`. Precisa do `cloudflared` instalado uma vez:
  `winget install --id Cloudflare.cloudflared`.
- Espere a linha **NO AR** com o link. Antes dela o endereço ainda não existe, e abrir cedo só atrapalha. O
  primeiro link pode levar de segundos a 15 minutos (demora da Cloudflare).
- Para atualizar ou reiniciar, rode o mesmo comando de novo: o vhub antigo sai, o novo entra e o link continua
  o mesmo. **Ctrl+C** para só o servidor; o túnel fica guardado em segundo plano.
- `npm.cmd run offline` fecha o servidor e o túnel. Depois disso, ou se o PC reiniciar, o próximo link será outro.
- O registro do túnel fica em `app/data/tunel.log`.
- Código em `scripts/online.ts`. [ADR 0028](../../../docs/adr/0028-no-ar-com-um-comando.md).
