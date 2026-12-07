<div align="center">

<img src="docs/marca/logo.svg" alt="Logo do Unseen: um olho branco com a íris roxa sobre um quadrado preto" width="96" />

# Unseen

### O que ainda não foi visto.

Ferramenta de consulta para **quem cria sites**: você escolhe um bairro, cidade ou endereço, marca os tipos de comércio e o Unseen mostra quem por ali **ainda não tem site institucional**, ou só tem Instagram, WhatsApp ou Linktree.

[![Produção](https://img.shields.io/badge/no%20ar-unseen--beta.vercel.app-0A0A0A?style=flat-square&logo=vercel&logoColor=white)](https://unseen-beta.vercel.app)
![Status](https://img.shields.io/badge/status-prot%C3%B3tipo-6D28D9?style=flat-square)
![Node.js](https://img.shields.io/badge/Node.js-22.9%2B-0A0A0A?style=flat-square&logo=nodedotjs&logoColor=white)
![OpenStreetMap](https://img.shields.io/badge/padr%C3%A3o-OpenStreetMap%20%28gr%C3%A1tis%29-0A0A0A?style=flat-square&logo=openstreetmap&logoColor=white)
![Places API](https://img.shields.io/badge/opcional-Google%20Places%20API-0A0A0A?style=flat-square&logo=googlemaps&logoColor=white)
![Dependências](https://img.shields.io/badge/depend%C3%AAncias-0-0A0A0A?style=flat-square)
![Acessibilidade](https://img.shields.io/badge/WCAG-2.2%20AA-6D28D9?style=flat-square)
![Testes](https://img.shields.io/badge/testes-66%20passando-16A34A?style=flat-square)
![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-555555?style=flat-square)

[Abrir o Unseen](https://unseen-beta.vercel.app) · [Como executar](#10-como-executar) · [Design](#5-design-system) · [Acessibilidade](#6-acessibilidade) · [Custos](#9-custos-e-limites) · [Termos e LGPD](#12-segurança-privacidade-e-termos)

<br/>

<img src="docs/imagens/resultados-claro.png" alt="Tela de resultados do Unseen no tema claro: à esquerda, contadores de comércios sem site, só com rede social e com site, filtros em chips e a lista; à direita, um radar com os comércios em roxo" width="860" />

<sub>Imagem do modo demonstração, com comércios fictícios. A versão no ar usa o modo gratuito, com dados do OpenStreetMap e mapa Leaflet.</sub>

</div>

---

> **Este repositório não contém chaves nem dados reais.** Sem nenhuma chave, o app usa o **OpenStreetMap**, gratuito e sem cadastro. As chaves opcionais do Google ficam no `.env`, que o git ignora. O modo demonstração (`npm run demo`) usa comércios, endereços e telefones fictícios (DDD `00`, sites em `example.com`).

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Como usar](#2-como-usar)
3. [Funcionalidades](#3-funcionalidades)
4. [Como a classificação funciona](#4-como-a-classificação-funciona)
5. [Design system](#5-design-system)
6. [Acessibilidade](#6-acessibilidade)
7. [Arquitetura](#7-arquitetura)
8. [API do servidor](#8-api-do-servidor)
9. [Custos e limites](#9-custos-e-limites)
10. [Como executar](#10-como-executar)
11. [Testes e qualidade](#11-testes-e-qualidade)
12. [Segurança, privacidade e termos](#12-segurança-privacidade-e-termos)
13. [Estrutura do repositório](#13-estrutura-do-repositório)
14. [Roadmap e limitações](#14-roadmap-e-limitações)
15. [Convenções](#15-convenções)
16. [Autor](#16-autor)
17. [Licença](#17-licença)

---

## 1. Visão geral

Muitos comércios de bairro aparecem nos mapas mas não têm site próprio: o campo "site" está vazio ou aponta para um perfil de rede social. O Unseen encontra esses comércios em volta de um local e mostra todos num mapa e numa lista filtrável.

**Fontes de dados.** O servidor escolhe sozinho, pelas variáveis de ambiente:

| Modo | Quando | Comércios | Mapa | Custo |
|---|---|---|---|---|
| **Geoapify** (recomendado) | Com `GEOAPIFY_API_KEY` | OpenStreetMap, servido pela Places API da Geoapify; endereços pelo Photon | Leaflet com blocos do OpenStreetMap | **R$ 0**: plano grátis de 3.000 créditos por dia, cadastro sem cartão |
| **Gratuito** (padrão) | Sem nenhuma chave | OpenStreetMap, pela Overpass API; endereços pelo Photon | Leaflet com blocos do OpenStreetMap | **R$ 0**, sem chave e sem cadastro |
| **Google** | Com `GOOGLE_PLACES_API_KEY` | Google Places API (New) | Google Maps | Pago acima da cota gratuita; exige faturamento no Google Cloud |
| **Demonstração** | `npm run demo` ou `MOCK=1` | Fictícios | Radar sem mapa de fundo | R$ 0, sem internet |

Nos modos Geoapify e gratuito não há nota nem número de avaliações. Por isso esses filtros e a ordenação por avaliações somem da tela. A etapa de cobertura também some, porque uma única consulta cobre a área toda.

O Unseen é **só um consultor**: ele consulta e mostra. Não guarda comércios, não envia mensagens e não funciona como CRM.

| Módulo | Objetivo |
|---|---|
| **Escolha do local** | Busca de bairro, cidade ou endereço com sugestões enquanto você digita, ou a sua localização |
| **Consulta** | Nearby Search por tipo de comércio, em um ou mais pontos dentro da distância escolhida |
| **Classificação** | Separa cada comércio em *sem site*, *só rede social* ou *com site* |
| **Resultados** | Contadores, filtros de múltipla escolha, ordenação, lista e mapa |
| **Modo gratuito** | Dados abertos do OpenStreetMap, sem chave e sem custo |
| **Modo demonstração** | Roda sem internet, com locais reais de exemplo e comércios fictícios |

> O Unseen mostra o que está **cadastrado no mapa**. Uma ficha sem site não prova que a empresa não tem site: confira antes de abordar. No OpenStreetMap isso pesa mais, porque o cadastro é feito por voluntários e muitos sites nunca foram adicionados. O botão **Google Maps** de cada comércio abre a busca pelo nome, para conferir.

## 2. Como usar

```mermaid
flowchart LR
  A[Onde procurar<br/>bairro, cidade ou endereço] --> B[Distância<br/>500 m a 5 km]
  B --> C[Tipos de comércio<br/>vários ao mesmo tempo]
  C --> D[Cobertura<br/>rápida, ampla ou máxima]
  D --> E[Resultados<br/>filtros, lista e mapa]
```

A tela tem duas abas: **Consulta**, com as quatro etapas, e **Resultados**, que se abre sozinha depois da busca e mostra quantos comércios foram encontrados. O botão **Editar** volta para a consulta sem perder as escolhas.

<img src="docs/imagens/consulta-escuro.png" alt="Etapa de consulta do Unseen no tema escuro: local Pinheiros escolhido, distância de 1 km e a lista de tipos de comércio" width="860" />

## 3. Funcionalidades

**Consulta**
- [x] Busca de local com sugestões (Photon no modo gratuito, Places Autocomplete no modo Google), navegável por teclado
- [x] "Usar minha localização" pelo navegador
- [x] Distância em controle segmentado: 500 m, 1 km, 2 km ou 5 km
- [x] 22 tipos de comércio em 6 grupos, com "Todos/Nenhum" por grupo e seleção múltipla
- [x] Modo Google: cobertura rápida, ampla ou máxima (1, 4 ou 9 pontos de busca) para passar do teto de 20 resultados
- [x] Modo Google: número de consultas pagas mostrado antes de consultar, com bloqueio acima do limite
- [x] Link compartilhável: a consulta fica na URL (`?local=…&lat=…&lng=…&raio=…&cat=…&cob=…`)

**Resultados**
- [x] Contadores de sem site, só rede social e com site
- [x] Filtros de múltipla escolha, combináveis:
  - **Presença na web:** sem site, só rede social, com site
  - **Contato e reputação:** com telefone, com WhatsApp; no modo Google, também nota 4 ou mais e 50+ avaliações
  - **Tipo:** os tipos encontrados, com a contagem de cada um
- [x] Ordenação por prioridade (sem site primeiro), proximidade ou número de avaliações
- [x] Ações por comércio: ligar, WhatsApp (celulares brasileiros), Google Maps (a ficha, ou a busca pelo nome no modo gratuito) e copiar os dados
- [x] Redes de franquia (tag `brand` no OSM) ficam de fora: o site é da marca, não da loja
- [x] Lista e mapa sincronizados: clicar num comércio destaca o outro lado
- [x] Aviso quando alguma consulta chegou ao teto de 20 resultados

## 4. Como a classificação funciona

```mermaid
flowchart LR
  A[Site da ficha<br/>websiteUri ou website] --> B{Campo vazio<br/>ou inválido?}
  B -->|sim| S[Sem site]
  B -->|não| C{Domínio de rede social,<br/>WhatsApp ou agregador?}
  C -->|sim| F[Só rede social]
  C -->|não| W[Com site]
```

Contam como **só rede social**: `instagram.com`, `facebook.com`, `fb.com`, `fb.me`, `tiktok.com`, `linktr.ee`, `linkin.bio`, `beacons.ai`, `bio.link`, `wa.me`, `whatsapp.com`, `ifood.com.br` e `business.site` (os sites gratuitos do Google, desativados em 2024). A lista fica em [`public/core/classify.js`](public/core/classify.js).

No OpenStreetMap, o site vem das tags `website`, `contact:website` ou `url`. Sem elas, as tags `contact:instagram`, `instagram`, `contact:facebook`, `facebook` e `contact:tiktok` viram um link de rede social e contam como **só rede social**. As tags de cada tipo de comércio estão em [`public/core/osm.js`](public/core/osm.js).

## 5. Design system

Preto e branco na estrutura; **roxo só onde pede atenção**: o selo "sem site", o foco do teclado, o item ativo e a área de busca no mapa. Os dois temas seguem o sistema operacional (`prefers-color-scheme`).

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `--bg` | `#FFFFFF` | `#000000` | Fundo |
| `--surface` | `#FFFFFF` | `#161618` | Cartões, campos |
| `--text` | `#0A0A0A` | `#F5F5F7` | Texto e botão principal |
| `--text-3` | `#6E6E73` | `#A1A1A6` | Texto secundário |
| `--line-strong` | `#8E8E93` | `#7C7C80` | Borda de controles |
| `--accent` | `#6D28D9` | `#A78BFA` | Roxo dos detalhes |
| `--accent-soft` | `#F3EEFF` | `#221A38` | Fundo de destaque |

**Componentes**
- **Controle segmentado** (abas, distância, cobertura, lista/mapa): rádios nativos estilizados.
- **Chips** de múltipla escolha: checkboxes nativos, com marca de "✓" além da cor.
- **Selo de presença na web:** texto e forma diferentes para cada estado (ponto cheio, anel e quadrado), não só cor.
- **Cabeçalho translúcido** com desfoque, **barra de ação fixa** no rodapé do painel e **esqueleto** de carregamento.

**Tipografia:** a fonte do sistema (SF Pro no Apple, Segoe UI no Windows), em escala de 13 a 26 px, com números tabulares nos contadores. **Espaçamento** em base 4 e **cantos** de 8, 12 e 16 px, inspirados nas diretrizes de interface da Apple (HIG).

Os tokens estão no topo de [`public/styles.css`](public/styles.css), com a razão de contraste anotada em cada cor.

## 6. Acessibilidade

Feito para cumprir a **WCAG 2.2 nível AA**.

| Critério | Como foi atendido |
|---|---|
| 1.3.1 Informação e relações | Marcos (`header`, `main`, `section`), títulos em ordem, `fieldset` e `legend` em todo grupo de opções |
| 1.4.1 Uso de cor | Estados com texto e forma, não só cor |
| 1.4.3 / 1.4.11 Contraste | Todo texto medido acima de **4,5:1** (texto principal a **19,8:1**); bordas de controle e foco acima de **3:1**, nos dois temas |
| 1.4.10 Refluxo | Sem rolagem horizontal a 375 px de largura e com zoom de 200% |
| 2.1.1 Teclado | Tudo funciona por teclado; abas com setas, Home e End; sugestões com ↑ ↓ Enter Esc |
| 2.4.1 Pular blocos | Link "Ir para a consulta" |
| 2.4.7 / 2.4.11 Foco | Anel de foco roxo de 3 px; rolagem com margem para o foco não ficar sob o cabeçalho e a barra fixa |
| 2.5.8 Tamanho do alvo | Alvos de **32 a 52 px** (o mínimo AA é 24 px) |
| 3.3.1 / 3.3.2 Erros e rótulos | Todo campo tem rótulo visível; erros em texto, ligados ao campo (`aria-describedby`, `aria-invalid`) |
| 4.1.2 / 4.1.3 Nome, função e mensagens | Combobox no padrão ARIA APG; resultados, sugestões e cópias anunciados numa região `aria-live` |

Também respeita `prefers-reduced-motion` (desliga animações), `prefers-contrast: more` (reforça bordas) e o modo de alto contraste do Windows (`forced-colors`).

**Como foi verificado:** medição de contraste de todos os textos renderizados nos dois temas, navegação só por teclado, teste com 375 px de largura e com o equivalente a 200% de zoom. **Ainda não foi feito:** teste com leitor de tela real (NVDA ou VoiceOver).

## 7. Arquitetura

```mermaid
flowchart LR
  U[Navegador<br/>public/] -->|GET /api/autocomplete| S[Servidor Node<br/>src/server.js]
  U -->|"GET /api/place/:id"| S
  U -->|POST /api/search| S
  U -->|modo gratuito| O[Overpass API]
  U -.->|reserva| N[Nominatim]
  S -->|sem chave| H[Photon]
  S -.->|com chave| P[Places API New]
  S -.->|GEOAPIFY_API_KEY| G[Geoapify Places]
  S -.->|npm run demo| D[Modo demonstração<br/>src/mock.js]
  U -->|modo gratuito| L[Leaflet e blocos<br/>do OpenStreetMap]
  U -.->|modo Google| M[Maps JavaScript API]
```

- **Servidor:** o mesmo tratador ([`createHandler`](src/server.js)) roda como servidor Node local e como **Vercel Functions** em [`api/`](api/). Guarda a chave da Places API, valida as entradas, monta a grade de pontos, faz até 4 consultas em paralelo e devolve os comércios já classificados. A chave nunca chega ao navegador.
- **Navegador:** HTML, CSS e módulos JavaScript, sem framework e sem etapa de build. Cada módulo tem uma responsabilidade: [`api.js`](public/js/api.js), [`combobox.js`](public/js/combobox.js), [`results.js`](public/js/results.js), [`map.js`](public/js/map.js) e [`main.js`](public/js/main.js).
- **Desempenho:** sugestões com espera de 220 ms e cancelamento das consultas antigas (`AbortController`); lista montada de uma vez (`DocumentFragment`); cartões fora da tela não são desenhados (`content-visibility`); marcadores do mapa reaproveitados entre filtros; Google Maps carregado só quando há chave.
- **Modo gratuito:** o **navegador** consulta o Overpass direto: uma única consulta traz todos os tipos escolhidos dentro do raio, só comércios com nome. Assim cada visitante usa a cota do próprio IP, como o Overpass recomenda para ferramentas usadas por pessoas. Pelo servidor, os IPs compartilhados do Vercel batiam no limite com frequência. Os servidores públicos lotam; o código tenta três instâncias por até 25 segundos. Se nenhuma responder, usa a **reserva no Nominatim**, o buscador oficial do OSM: uma consulta por tag, uma por segundo, até 40 comércios por tag, com aviso na tela. As sugestões de endereço (Photon) continuam passando pelo servidor. O Leaflet 1.9.4 vem do unpkg travado por hash (SRI).
- **Código compartilhado:** tags do OSM, classificação, distância, telefone e ordenação ficam em [`public/core/`](public/core/), módulos sem dependências usados pelo navegador e pelo servidor.
- **Modo demonstração:** com `npm run demo`, o servidor usa 20 bairros de exemplo e um gerador de comércios fictícios, e a tela mostra um radar sem mapa de fundo.

## 8. API do servidor

| Rota | Descrição |
|---|---|
| `GET /api/config` | Modo (`provider`: `osm`, `google` ou `mock`), recursos disponíveis, chave pública do mapa, categorias, grupos e limites |
| `GET /api/autocomplete?q=…&session=…` | Sugestões de locais (Photon ou Places Autocomplete); no modo gratuito já vêm com `lat` e `lng` |
| `GET /api/place/:id?session=…` | Modo Google: coordenadas e endereço do local escolhido (Place Details, só `id`, `location` e `formattedAddress`) |
| `POST /api/search` | Faz a consulta e devolve os comércios classificados |

Corpo de `POST /api/search`:

```json
{ "lat": -23.567, "lng": -46.702, "radius": 1000, "types": ["bakery", "beauty_salon"], "density": 1 }
```

A resposta traz `results` (nome, endereço, distância, classificação, telefone, WhatsApp, link do Maps, nota) e `stats` (consultas feitas, que falharam, que bateram no teto, e contagem por classificação).

## 9. Custos e limites

**Modo Geoapify**
- **Sem cobrança possível:** o plano Free não pede cartão. Quando os **3.000 créditos do dia** acabam, a Geoapify recusa as buscas até a cota renovar, e o Unseen refaz a mesma busca nos servidores públicos do OpenStreetMap, com um aviso na tela.
- **Uma chamada por busca**, feita pelo servidor: a chave nunca chega ao navegador. Traz até **200 comércios**; acima disso, a interface pede uma distância menor.
- O custo em créditos por comércio devolvido está na [tabela de detalhes de preço da Geoapify](https://www.geoapify.com/pricing-details). Uso comercial é permitido no plano grátis, com a atribuição "Powered by Geoapify" e © OpenStreetMap, que o Unseen já mostra.
- A Geoapify não tem categoria de encanador: esse tipo fica sem resultados neste modo.

**Modo gratuito (OpenStreetMap)**
- **Sem custo e sem chave.** Overpass, Photon e os blocos do mapa são serviços públicos mantidos por voluntários e empresas que pedem **uso moderado**: o Unseen faz uma consulta por busca e não faz varreduras.
- **Pode demorar de 10 a 50 segundos** quando os servidores públicos estão cheios. A tela avisa que a busca pode levar até 1 minuto.
- **Reserva no Nominatim:** quando o Overpass não responde, a busca usa o Nominatim, que traz no máximo **40 comércios por tag** e pede no máximo 1 consulta por segundo.
- **Até 1.500 comércios por busca.** Acima disso, a interface pede uma distância menor.
- Para uso intenso, a documentação do Overpass recomenda rodar uma instância própria.

**Modo Google (Places API)**
- **Cada consulta** é uma chamada à Nearby Search para **um tipo em um ponto**. Uma busca com 6 tipos e cobertura máxima (9 pontos) faz **54 consultas**.
- **Pedir o site e o telefone** coloca a consulta na faixa **Nearby Search Enterprise**, a mais cara da Nearby Search. Veja os valores e a cota gratuita mensal na [tabela de preços do Google Maps Platform](https://developers.google.com/maps/billing-and-pricing/pricing).
- **Sugestões de local** usam um token de sessão: a digitação e a escolha final contam como uma sessão de Autocomplete.
- **Teto de 20 resultados por consulta.** Em áreas movimentadas, aumente a cobertura ou reduza a distância. A interface avisa quando o teto foi atingido.
- **Proteções do servidor:** no máximo `MAX_REQUESTS_PER_SEARCH` consultas por busca (padrão **30**), **20 buscas** e **200 sugestões** a cada 10 minutos por IP. Com `APP_PASSWORD` definida, a API só responde a quem souber a senha.

> **Recomendado:** defina um alerta de orçamento e uma cota diária para a Places API no Google Cloud antes de usar a chave real.

## 10. Como executar

**Pré-requisitos:** Node.js **22.9 ou mais recente** (testado no 24.17). Só para o modo Google: um projeto no Google Cloud com faturamento ativo.

### Modo gratuito (padrão, sem chave)

```bash
git clone https://github.com/Provadelli/Unseen.git
cd Unseen
npm start                      # http://localhost:3000, dados do OpenStreetMap
```

Não há `npm install`: o projeto não tem dependências. Sem internet, use `npm run demo` e busque "Pinheiros", "Copacabana" ou "Savassi".

### Com a Places API do Google (opcional)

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
| `npm start` | Servidor; usa o OpenStreetMap, ou a Places API se `GOOGLE_PLACES_API_KEY` estiver no `.env` |
| `npm run dev` | O mesmo, reiniciando a cada alteração de arquivo |
| `npm run demo` | Força o modo demonstração, com dados fictícios e sem internet |
| `npm test` | Testes unitários e de integração |

**Variáveis de ambiente** (modelo em [`.env.example`](.env.example)):

| Variável | Onde vai | Observação |
|---|---|---|
| `GEOAPIFY_API_KEY` | Servidor | **Secreta e opcional.** Ativa o modo Geoapify quando não há chave do Google |
| `GOOGLE_PLACES_API_KEY` | Servidor | **Secreta e opcional.** Nunca no navegador nem no git. Sem ela, o app usa o OpenStreetMap |
| `GOOGLE_MAPS_BROWSER_KEY` | Navegador | Só no modo Google. Pública por natureza; proteja restringindo por site e por API |
| `PORT` | Servidor | Porta HTTP. Padrão `3000` |
| `MAX_REQUESTS_PER_SEARCH` | Servidor | Teto de consultas por busca. Padrão `30` |
| `APP_PASSWORD` | Servidor | **Secreta.** Senha da API (HTTP Basic, qualquer usuário). Obrigatória no Vercel com chave do Google |
| `OSM_USER_AGENT` | Servidor | Identificação enviada ao Overpass e ao Photon. Os dois pedem um nome de aplicativo com contato |
| `MOCK` | Servidor | `1` força o modo demonstração |

> **Atenção:** o `.env` é ignorado pelo git. Nunca versione chaves reais.

### Deploy no Vercel

O projeto já vem pronto para o Vercel, sem etapa de build: a pasta `public/` vai para a CDN e cada arquivo de `api/` vira uma Vercel Function. A configuração está em [`vercel.json`](vercel.json), com os mesmos cabeçalhos de segurança do servidor local.

```bash
vercel link --project unseen   # liga a pasta ao projeto
vercel deploy                  # prévia
vercel deploy --prod           # produção
```

Sem variáveis, o deploy usa o **modo gratuito**, com dados do OpenStreetMap.

**Para usar a Geoapify** (grátis, sem cartão):

1. Crie uma conta em [myprojects.geoapify.com](https://myprojects.geoapify.com/), crie um projeto e copie a **API key**.
2. Em *Settings → Environment Variables* do projeto no Vercel, crie `GEOAPIFY_API_KEY` com a chave, marcada como **Sensitive**.
3. Faça um novo deploy. O selo no topo muda para "Gratuito · Geoapify".

Para trocar pelo Google:

1. Defina `GOOGLE_PLACES_API_KEY`, `GOOGLE_MAPS_BROWSER_KEY` e **`APP_PASSWORD`** em *Settings → Environment Variables* do projeto (ou com `vercel env add`).
2. Inclua o domínio do Vercel (`https://unseen-beta.vercel.app/*`) nas restrições de site da chave do navegador.
3. Faça um novo deploy.

> **Não ative a chave real sem `APP_PASSWORD`.** O site é público: sem senha, qualquer pessoa pode fazer consultas pagas com a sua chave.

## 11. Testes e qualidade

Execução de 07/12/2026, Node.js 24.17:

| Tipo | Comando | Resultado |
|---|---|---|
| Unitários e integração | `npm test` | **66 de 66** passaram |
| Produção (Vercel) | `curl` nas rotas | Página, `config`, `autocomplete`, `place/:id`, `search`, erro 400 e 404 conferidos em https://unseen-beta.vercel.app |
| Manual no navegador | `npm run demo` | Sugestões por teclado, consulta, filtros combinados, ordenação, lista e mapa conferidos nos temas claro e escuro, a 1366 px e a 375 px |
| Acessibilidade | Medição no navegador | Contraste de todos os textos, alvos de toque, nomes acessíveis e refluxo a 200% |
| OpenStreetMap real | `npm start` | Vila Madalena, 1 km, 6 tipos: **62 comércios**, 61 sem site. Savassi (BH), 1 km, 4 tipos, consulta saindo do navegador: **117 comércios em cerca de 10 s**. Com todos os Overpass fora do ar, a reserva no Nominatim trouxe **82 comércios em 12,7 s** |
| Geoapify, reserva | `npm start` com chave inválida | A Geoapify recusou, a busca caiu no OpenStreetMap e trouxe **74 comércios** na Savassi, com aviso na tela |
| Geoapify com chave real | Produção (Vercel) | Savassi (BH), 1 km, 3 tipos: **134 comércios em 2,1 s**, 122 sem site |
| Com a Places API real | `npm start` | **Pendente:** ainda não rodado com chave real |

Os testes cobrem classificação de sites, link de WhatsApp, distância e grade, validação de entradas, remoção de duplicados e fechados, falha parcial e total, as rotas de sugestão e de local (com o token de sessão e a máscara de campos), a senha da API, o formato de requisição do Vercel e o servidor HTTP. Os testes do OpenStreetMap cobrem as tags de cada tipo, barbearia separada de salão, redes de marca descartadas, telefones em formato livre, servidor reserva, páginas de erro com status 200, novas tentativas e a reserva no Nominatim. Os testes da Geoapify cobrem o mapeamento de todos os tipos, a conversão com e sem as tags brutas do OSM, a chamada única, a cota esgotada (429 com pedido de reserva) e a chave fora das respostas. As chamadas ao Google, à Geoapify, ao Overpass e ao Photon usam um `fetch` simulado, sem rede.

## 12. Segurança, privacidade e termos

**Segredos**
- A chave da Places API fica só no servidor e vai no cabeçalho `X-Goog-Api-Key`, nunca na URL.
- A chave do mapa é pública: restrinja por site e por API no Google Cloud.

**Navegador**
- Cabeçalhos `Content-Security-Policy` (lista permitida do Google Maps, mais `unpkg.com` para o Leaflet e `tile.openstreetmap.org` para os blocos), `X-Content-Type-Options`, `Referrer-Policy` e `frame-ancestors 'none'`.
- O Leaflet carrega com Subresource Integrity: se o arquivo do unpkg mudar, o navegador recusa.
- Textos vindos da API entram na página como texto, nunca como HTML.

**Servidor**
- Validação de coordenadas, distância, tipos, cobertura, texto de busca, ID de local e token de sessão; corpo limitado a 10 KB; bloqueio de *path traversal*; limite de uso por IP.
- Senha opcional da API (`APP_PASSWORD`), comparada em tempo constante.

**Termos do Google Maps Platform**
- O Unseen **não guarda nada**: nem no servidor, nem no navegador. Cada consulta é feita na hora.
- Com dados reais, os comércios aparecem num **mapa do Google**, e a lista mostra a atribuição "Dados de empresas: Google Maps". O radar sem mapa de fundo só aparece no modo demonstração.
- Por isso não há exportação para planilha: copiar em massa o conteúdo da Places API contraria os [termos de serviço](https://cloud.google.com/maps-platform/terms). O botão "Copiar" copia um comércio por vez, para uso manual.

**OpenStreetMap**
- Dados © colaboradores do OpenStreetMap, sob a licença [ODbL](https://www.openstreetmap.org/copyright). A atribuição aparece no mapa e abaixo da lista.
- O uso segue as políticas dos serviços públicos: uma consulta por busca, feita pelo navegador de quem usa, e limite por IP nas sugestões de endereço.

**LGPD**
- Telefones de MEIs e autônomos podem ser **dados pessoais** (Lei 13.709/2018, art. 5º, I). Ao abordar, apresente-se, diga onde encontrou o contato e respeite quem pedir para não ser mais procurado (art. 18).

## 13. Estrutura do repositório

```text
Unseen/
├── public/
│   ├── index.html          estrutura semântica da interface
│   ├── styles.css          design system: tokens, componentes, temas
│   ├── core/               usado pelo navegador e pelo servidor
│   │   ├── osm.js          Overpass, Photon e tags do OpenStreetMap
│   │   ├── search.js       consulta, duplicados, filtro e ordem
│   │   ├── classify.js     sem site, só rede social ou com site
│   │   ├── geo.js          distância e grade de pontos
│   │   ├── phone.js        link de WhatsApp
│   │   └── categories.js   tipos e grupos de comércio
│   └── js/
│       ├── main.js         fluxo da consulta, abas e estado
│       ├── combobox.js     busca de local (padrão ARIA APG)
│       ├── results.js      filtros, ordenação e cartões
│       ├── map.js          Leaflet, Google Maps ou radar de demonstração
│       ├── api.js          chamadas ao servidor
│       ├── dom.js          criação de elementos, ícones e avisos
│       └── format.js       números, distâncias e rótulos
├── api/                    Vercel Functions (config, search, autocomplete, place/[id])
├── src/
│   ├── server.js           tratador das rotas, servidor local, senha e limites
│   ├── vercel.js           entrada das funções no Vercel
│   ├── places.js           Nearby Search, Autocomplete e Place Details
│   ├── geoapify.js         Places API da Geoapify (modo grátis com chave)
│   ├── validate.js         validação das entradas
│   └── mock.js             dados do modo demonstração
├── test/                   testes com node:test
├── docs/                   logo e imagens do README
├── vercel.json             saída estática e cabeçalhos no Vercel
├── .env.example            modelo das variáveis (sem segredos)
└── README.md
```

## 14. Roadmap e limitações

| Fase | Entrega | Status |
|---|---|---|
| 0 | Consulta por raio, classificação, lista e modo demonstração | ✅ |
| 1 | Novo design, busca de local, filtros de múltipla escolha e acessibilidade AA | ✅ |
| 2 | Validar com chave real e ajustar a lista de domínios de "só rede social" | pendente |
| 3 | Teste com leitor de tela (NVDA e VoiceOver) | pendente |
| 4 | Deploy no Vercel (modo demonstração) e senha da API | ✅ |
| 5 | Modo gratuito com OpenStreetMap e mapa Leaflet | ✅ |
| 5.1 | Modo Geoapify (grátis, sem cartão), com reserva no OpenStreetMap | ✅ |
| 6 | Ativar a Places API no Vercel com `APP_PASSWORD` | opcional |

**Limitações atuais**
1. **Modo gratuito:** o OpenStreetMap é mais completo nas capitais do que no interior, não tem avaliações e muitas vezes não tem o site cadastrado. Trate "sem site" como uma pista para conferir.
2. **Modo gratuito:** os servidores públicos do Overpass lotam com frequência. Nesses casos a reserva no Nominatim traz menos comércios em áreas movimentadas.
3. **Modo Google:** a Nearby Search devolve no máximo **20 comércios por consulta**; a cobertura maior ajuda, mas custa mais.
4. Depende do que está na ficha: comércios sem ficha não aparecem, e fichas desatualizadas geram falsos "sem site".
5. Os pontos do radar de demonstração não recebem foco do teclado; a lista ao lado tem as mesmas informações.
6. O limite por IP fica em memória: zera quando o servidor reinicia e, no Vercel, vale por instância da função. A proteção real da cota é a `APP_PASSWORD` somada à cota diária no Google Cloud.
5. A senha protege só a API; a interface é pública.

## 15. Convenções

- Commits em português, no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br)
- Branches: `feat/<nome>` e `fix/<nome>`
- Código em inglês e textos da interface em português

## 16. Autor

<table>
<tr>
<td align="center" width="160">
<a href="https://github.com/Provadelli"><img src="https://github.com/Provadelli.png" width="96" alt="Foto de perfil de Provadelli no GitHub" /></a><br/>
<b>Provadelli</b><br/>
<sub><a href="https://github.com/Provadelli">@Provadelli</a></sub>
</td>
<td>

**Idealização e desenvolvimento.**

Ferramenta criada para encontrar, entre os comércios do bairro, quem ainda não está na internet.

</td>
</tr>
</table>

## 17. Licença

[MIT](LICENSE). Os dados exibidos com a chave real pertencem ao Google e seguem os termos do Google Maps Platform.
