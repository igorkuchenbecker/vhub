# Arte da sala

| Arquivo | O que é | Origem | Licença |
| --- | --- | --- | --- |
| `public/art/pista-neon.webp` | **Fora de uso desde a sala isométrica (ADR 0016)**; fica no repositório até o Igor decidir se apaga. Era o fundo da sala: pista quadriculada, palco com a mesa do DJ, telão, caixas de som e camarotes. | Gerada pelo Igor no Nano Banana 3 (Google), a partir de um prompt escrito pelo Claude no projeto; enviada em 16/12/2026 (original 2720×1530 PNG), reduzida para 1920×1080 WebP. | PENDÊNCIA: o Igor ainda não confirmou os termos de uso da ferramenta para esse uso. Não é coberta pela AGPL do código. |

## Sala isométrica e móveis (ADR 0016)

O cenário (paredes, piso de ladrilhos, palco do DJ) e os oito móveis são pixel art isométrica desenhada
por código em `web/scene-art.ts` e `web/furni-art.ts`: arte original do vhub, sob a mesma licença do
código (AGPL-3.0-only). Inspirada no jeito de jogar de hotéis isométricos, sem copiar arte, sprites,
nomes ou marca de nenhum deles. Medidas da grade em `shared/iso.ts` (ladrilho 64 × 32 px).
