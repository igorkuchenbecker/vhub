# ADR 0005: Licença AGPLv3

- Status: DECISÃO APROVADA pelo Igor em 2026-12-12
- Data: 2026-12-12

## Contexto

O vhub é open source e roda como serviço web. Com MIT, alguém pode hospedar uma versão modificada
sem publicar as mudanças.

## Decisão

O código passa a ser licenciado sob **GNU Affero General Public License v3.0 only**
(SPDX `AGPL-3.0-only`). O texto em `LICENSE` veio do pacote npm `spdx-license-list` 6.12.0
(arquivo `licenses/AGPL-3.0-only.json`).

A licença do código não cobre arte, músicas, fontes e imagens: cada item precisa de licença própria
registrada.

## Alternativas consideradas

- **MIT:** máxima adoção, sem obrigação de devolver mudanças em serviços hospedados.
- **GPLv3:** não cobre uso por rede, que é o caso do vhub.

## Consequências

- Quem rodar uma versão modificada para outras pessoas pela rede precisa oferecer o código-fonte.
- Algumas empresas evitam AGPL; contribuições externas futuras podem pedir um acordo (CLA/DCO).
- Os PoCs já publicados sob MIT continuam disponíveis sob MIT nas versões antigas.

## Reversibilidade e reconsideração

Fácil enquanto o Igor for o único autor; fica difícil com contribuições de terceiros sem CLA.
