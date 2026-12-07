<div align="center">

<img src="docs/marca/logo.svg" alt="Logo do Radar Sem Site: um radar com um ponto laranja marcando um comércio" width="120" />

# Radar Sem Site

### Encontre os comércios do bairro que ainda não estão na internet.

Ferramenta de prospecção para **quem cria sites**: você escolhe um ponto e um raio, e ela lista os comércios próximos que **não têm site institucional** ou que só têm Instagram, WhatsApp ou Linktree, com telefone, WhatsApp e link para a ficha no Google Maps.

![Status](https://img.shields.io/badge/status-prot%C3%B3tipo-F2A541?style=flat-square)
![Node.js](https://img.shields.io/badge/Node.js-22.9%2B-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)
![Places API](https://img.shields.io/badge/Google-Places%20API%20%28New%29-4285F4?style=flat-square&logo=googlemaps&logoColor=white)
![Dependências](https://img.shields.io/badge/depend%C3%AAncias-0-16A34A?style=flat-square)
![Testes](https://img.shields.io/badge/testes-23%20passando-16A34A?style=flat-square)
![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-555555?style=flat-square)

[Como executar](#9-como-executar) · [Arquitetura](#4-arquitetura) · [Custos](#7-custos-e-limites-da-api) · [Termos e LGPD](#11-segurança-privacidade-e-termos)

<br/>

<img src="docs/imagens/tela-demo.png" alt="Tela do Radar Sem Site em modo demonstração: formulário de busca à esquerda e radar com comércios fictícios coloridos por presença na web à direita" width="860" />

<sub>Modo demonstração, com comércios fictícios. Com as chaves configuradas, o radar dá lugar ao Google Maps.</sub>

</div>

---

> **Este repositório não contém chaves nem dados reais.** As chaves ficam no `.env`, que o git ignora. Sem chave, o app roda em modo demonstração, com comércios, endereços e telefones fictícios (DDD `00`, sites em `example.com`).

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Funcionalidades](#2-funcionalidades)
3. [Como a classificação funciona](#3-como-a-classificação-funciona)
4. [Arquitetura](#4-arquitetura)
5. [Stack](#5-stack)
6. [API do servidor](#6-api-do-servidor)
7. [Custos e limites da API](#7-custos-e-limites-da-api)
8. [Identidade visual](#8-identidade-visual)
9. [Como executar](#9-como-executar)
10. [Testes e qualidade](#10-testes-e-qualidade)
11. [Segurança, privacidade e termos](#11-segurança-privacidade-e-termos)
12. [Estrutura do repositório](#12-estrutura-do-repositório)
13. [Roadmap e limitações](#13-roadmap-e-limitações)
14. [Convenções](#14-convenções)
15. [Autor](#15-autor)
16. [Licença](#16-licença)

---

## 1. Visão geral

Muitos comércios de bairro têm ficha no Google Maps mas não têm site próprio: o campo "site" está vazio ou aponta para um perfil de rede social. O Radar Sem Site usa a **Google Places API (New)** para listar esses comércios em volta de um ponto, para quem vende criação de sites saber onde bater.

| Módulo | Objetivo |
|---|---|
| **Busca por raio** | Consulta a Nearby Search por categoria, em um ou mais pontos dentro do raio |
| **Classificação** | Separa cada comércio em *sem site*, *só rede social* ou *com site* |
| **Mapa e lista** | Mostra os comércios no Google Maps e numa lista com filtros |
| **Acompanhamento** | Marca quem já foi contatado, guardando só o ID do lugar no navegador |
| **Modo demonstração** | Roda sem chave e sem custo, com dados fictícios e determinísticos |

> O Radar mostra o que está **cadastrado no Google Maps**. Uma ficha sem site não prova que a empresa não tem site: confira antes de abordar.

## 2. Funcionalidades

**Busca**
- [x] Centro por geolocalização do navegador, por coordenadas ou por clique no mapa
- [x] Raio de 200 m a 5 km e 22 categorias de comércio local
- [x] Cobertura ampliada: divide o raio em 4 ou 9 pontos para passar do teto de 20 resultados por consulta
- [x] Estimativa do número de consultas pagas antes de buscar, com limite configurável no servidor
- [x] Aviso quando alguma consulta bateu no teto de 20 resultados
- [x] Link compartilhável: a busca fica na URL (`?lat=…&lng=…&raio=…&cat=…&cob=…`)

**Resultados**
- [x] Contadores por classificação, que também funcionam como filtros
- [x] Ordenação: sem site primeiro, depois por distância
- [x] Telefone clicável, link de WhatsApp para celulares brasileiros e link para a ficha no Google Maps
- [x] Descarta comércios fechados definitivamente e duplicados entre categorias
- [x] "Marcar como contatado" e "Ocultar já contatados", salvos no navegador

**Planejado**
- [ ] Busca por endereço (Geocoding ou Autocomplete)
- [ ] Notas por comércio e status do funil (contatado, respondeu, fechado)

## 3. Como a classificação funciona

```mermaid
flowchart LR
  A[websiteUri<br/>da ficha] --> B{Campo vazio<br/>ou inválido?}
  B -->|sim| S[Sem site]
  B -->|não| C{Domínio de rede social,<br/>WhatsApp ou agregador?}
  C -->|sim| F[Só rede social]
  C -->|não| W[Com site]
```

Contam como **só rede social**: `instagram.com`, `facebook.com`, `fb.com`, `fb.me`, `tiktok.com`, `linktr.ee`, `linkin.bio`, `beacons.ai`, `bio.link`, `wa.me`, `whatsapp.com`, `ifood.com.br` e `business.site` (os sites gratuitos do Google, desativados em 2024). A lista fica em [`src/classify.js`](src/classify.js).

## 4. Arquitetura

```mermaid
flowchart LR
  U[Navegador<br/>public/] -->|POST /api/search| S[Servidor Node<br/>src/server.js]
  S -->|Nearby Search<br/>chave secreta| P[Places API New]
  S -.->|sem chave| D[Modo demonstração<br/>src/mock.js]
  U -->|chave pública| M[Maps JavaScript API]
```

- **Servidor:** guarda a chave da Places API, valida a busca, monta a grade de pontos, faz as consultas com no máximo 4 em paralelo e devolve os comércios já classificados. A chave nunca chega ao navegador.
- **Navegador:** HTML, CSS e JavaScript sem framework. O mapa usa uma segunda chave, pública e restrita ao seu domínio.
- **Modo demonstração:** se `GOOGLE_PLACES_API_KEY` não estiver definida, o servidor troca a Places API por um gerador de comércios fictícios. Sem chave de mapa, a tela mostra um radar sem mapa de fundo.

## 5. Stack

| Camada | Tecnologia |
|---|---|
| Servidor | Node.js 22.9+ (`node:http` e `fetch` nativos), sem dependências |
| Dados | [Places API (New): Nearby Search](https://developers.google.com/maps/documentation/places/web-service/nearby-search) |
| Mapa | [Maps JavaScript API](https://developers.google.com/maps/documentation/javascript) com `AdvancedMarkerElement` |
| Interface | HTML, CSS e JavaScript (módulos ES) |
| Testes | `node:test` e `node:assert` |

## 6. API do servidor

| Rota | Descrição |
|---|---|
| `GET /api/config` | Modo (real ou demonstração), chave pública do mapa, categorias e limites |
| `POST /api/search` | Faz a busca e devolve os comércios classificados |

Corpo de `POST /api/search`:

```json
{ "lat": -23.5503, "lng": -46.6339, "radius": 1000, "types": ["bakery", "beauty_salon"], "density": 1 }
```

A resposta traz `results` (nome, endereço, distância, classificação, telefone, WhatsApp, link do Maps, nota) e `stats` (consultas feitas, que falharam, que bateram no teto, e contagem por classificação).

## 7. Custos e limites da API

- **Cada consulta** é uma chamada à Nearby Search para **uma categoria em um ponto**. Uma busca com 6 categorias e cobertura máxima (9 pontos) faz **54 consultas**.
- **Pedir o site e o telefone** coloca a consulta na faixa **Nearby Search Enterprise**, a mais cara da Nearby Search. Veja os valores e a cota gratuita mensal na [tabela de preços do Google Maps Platform](https://developers.google.com/maps/billing-and-pricing/pricing).
- **Teto de 20 resultados por consulta.** Em áreas densas, aumente a cobertura ou reduza o raio. A interface avisa quando o teto foi atingido.
- **Proteções do servidor:** no máximo `MAX_REQUESTS_PER_SEARCH` consultas por busca (padrão **30**) e **20 buscas a cada 10 minutos** por IP.

> **Recomendado:** defina um alerta de orçamento e uma cota diária para a Places API no Google Cloud antes de usar a chave real.

## 8. Identidade visual

| Token | Cor | Uso |
|---|---|---|
| `--ink` | `#14213D` | Texto, cabeçalho e logo |
| `--sem-site` | `#E4572E` | Comércio sem site e botão principal |
| `--fraca` | `#D98E04` | Comércio só com rede social |
| `--com-site` | `#8A94A6` | Comércio com site |
| `--paper` | `#F7F5F0` | Fundo |

**Fontes:** as do sistema (`system-ui`). O logo fica em [`docs/marca/logo.svg`](docs/marca/logo.svg).

## 9. Como executar

**Pré-requisitos:** Node.js **22.9 ou mais recente** (testado no 24.17). Para dados reais: um projeto no Google Cloud com faturamento ativo.

### Modo demonstração (sem chave)

```bash
git clone https://github.com/GH_USER/radar-sem-site.git
cd radar-sem-site
npm run demo                   # http://localhost:3000
```

Não há `npm install`: o projeto não tem dependências.

### Com dados reais

1. No [Google Cloud Console](https://console.cloud.google.com/google/maps-apis), ative a **Places API (New)** e a **Maps JavaScript API**.
2. Crie **duas chaves**:
   - **Servidor:** restrita à Places API (New). Vai em `GOOGLE_PLACES_API_KEY`.
   - **Navegador:** restrita à Maps JavaScript API e aos sites `http://localhost:3000/*` e ao seu domínio. Vai em `GOOGLE_MAPS_BROWSER_KEY`.
3. Configure e rode:

```bash
cp .env.example .env           # preencha com as chaves do SEU projeto
npm start                      # http://localhost:3000
```

| Script | Descrição |
|---|---|
| `npm start` | Servidor; usa a Places API se `GOOGLE_PLACES_API_KEY` estiver no `.env` |
| `npm run dev` | O mesmo, reiniciando a cada alteração de arquivo |
| `npm run demo` | Força o modo demonstração, mesmo com chave no `.env` |
| `npm test` | Testes unitários e de integração |

**Variáveis de ambiente** (modelo em [`.env.example`](.env.example)):

| Variável | Onde vai | Observação |
|---|---|---|
| `GOOGLE_PLACES_API_KEY` | Servidor | **Secreta.** Nunca no navegador nem no git. Sem ela, modo demonstração |
| `GOOGLE_MAPS_BROWSER_KEY` | Navegador | Pública por natureza; proteja restringindo por site e por API |
| `PORT` | Servidor | Porta HTTP. Padrão `3000` |
| `MAX_REQUESTS_PER_SEARCH` | Servidor | Teto de consultas por busca. Padrão `30` |

> **Atenção:** o `.env` é ignorado pelo git. Nunca versione chaves reais.

## 10. Testes e qualidade

Execução de 07/12/2026, Node.js 24.17:

| Tipo | Comando | Resultado |
|---|---|---|
| Unitários e integração | `npm test` | **23 de 23** passaram |
| Manual no navegador | `npm run demo` | Busca, radar, filtros, seleção e "contatado" conferidos em modo demonstração |
| Com a Places API real | `npm start` | **Pendente:** ainda não rodado com chave real |

Os testes cobrem classificação de sites, link de WhatsApp, cálculo de distância e grade, validação da busca, remoção de duplicados e fechados, falha parcial e total das consultas, o modo demonstração e o servidor HTTP. As chamadas à Places API usam um `fetch` simulado que confere a URL, a chave no cabeçalho e a máscara de campos, sem gastar cota.

## 11. Segurança, privacidade e termos

**Segredos**
- A chave da Places API fica só no servidor e vai no cabeçalho `X-Goog-Api-Key`, nunca na URL.
- A chave do mapa é pública: restrinja por site e por API no Google Cloud.

**Navegador**
- Cabeçalhos `Content-Security-Policy` (modelo de lista permitida do Google Maps), `X-Content-Type-Options`, `Referrer-Policy` e `frame-ancestors 'none'`.
- Textos vindos da API entram na página como texto, nunca como HTML.

**Servidor**
- Validação de coordenadas, raio, categorias e cobertura; corpo limitado a 10 KB; bloqueio de *path traversal*; limite de buscas por IP.

**Termos do Google Maps Platform**
- O app **não guarda o conteúdo das fichas**: nada vai para banco ou arquivo. No navegador fica só o `place_id` dos comércios marcados como contatados, que os termos permitem guardar.
- Com dados reais, os comércios aparecem num **mapa do Google**, e a lista mostra a atribuição "Dados de empresas: Google Maps". O radar sem mapa de fundo só aparece no modo demonstração.
- Por isso não há exportação para planilha: copiar o conteúdo da Places API em massa contraria os [termos de serviço](https://cloud.google.com/maps-platform/terms).

**LGPD**
- Telefones de MEIs e autônomos podem ser **dados pessoais** (Lei 13.709/2018, art. 5º, I). Ao abordar, apresente-se, diga onde encontrou o contato e respeite quem pedir para não ser mais procurado (art. 18).

## 12. Estrutura do repositório

```text
radar-sem-site/
├── public/                 interface: index.html, app.js, styles.css, logo.svg
├── src/
│   ├── server.js           servidor HTTP, rotas, cabeçalhos e limite por IP
│   ├── places.js           cliente da Nearby Search e máscara de campos
│   ├── search.js           grade x categorias, duplicados, filtro e ordenação
│   ├── classify.js         sem site, só rede social ou com site
│   ├── geo.js              distância e grade de pontos de busca
│   ├── phone.js            link de WhatsApp para celular brasileiro
│   ├── validate.js         validação da busca e estimativa de consultas
│   ├── categories.js       categorias oferecidas (tipos da Places API)
│   └── mock.js             comércios fictícios do modo demonstração
├── test/                   testes com node:test
├── docs/                   logo e imagens do README
├── .env.example            modelo das variáveis (sem segredos)
└── README.md
```

## 13. Roadmap e limitações

| Fase | Entrega | Status |
|---|---|---|
| 0 | Busca por raio, classificação, lista, filtros e modo demonstração | ✅ |
| 1 | Validar com chave real e ajustar a lista de domínios de "só rede social" | pendente |
| 2 | Busca por endereço e notas por comércio | planejado |
| 3 | Deploy com autenticação, para não expor a cota | planejado |

**Limitações atuais**
1. A Nearby Search devolve no máximo **20 comércios por consulta**; a cobertura ampliada ajuda, mas custa mais.
2. Depende do que está na ficha do Google: comércios sem ficha não aparecem, e fichas desatualizadas geram falsos "sem site".
3. O limite por IP fica em memória e zera quando o servidor reinicia.
4. O app não tem login. Não o publique na internet sem proteger o acesso, ou qualquer pessoa gasta a sua cota.

## 14. Convenções

- Commits em português, no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br)
- Branches: `feat/<nome>` e `fix/<nome>`
- Código em inglês e textos da interface em português

## 15. Autor

<table>
<tr>
<td align="center" width="160">
<a href="https://github.com/GH_USER"><img src="https://github.com/GH_USER.png" width="96" alt="Foto de perfil de GH_USER no GitHub" /></a><br/>
<b>GH_USER</b><br/>
<sub><a href="https://github.com/GH_USER">@GH_USER</a></sub>
</td>
<td>

**Idealização e desenvolvimento.**

Ferramenta criada para prospectar clientes de criação de sites entre os comércios do bairro.

</td>
</tr>
</table>

## 16. Licença

[MIT](LICENSE). Os dados exibidos com a chave real pertencem ao Google e seguem os termos do Google Maps Platform.
