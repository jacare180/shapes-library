# ShapeX Library

Biblioteca digital pessoal do Beny: livros lidos, em leitura e para ler, anotações, notas por critério e metas anuais. Vibe de biblioteca à noite (madeira, placas de latão, lombadas de couro, papel creme). Clicar num livro o tira da estante e abre com animação 3D.

Nome: **ShapeX Library** (até 30/10/2026 era Shapes Library). O nome visível já mudou; endereço, repo, Worker, banco D1 e chaves do localStorage (`shapes-*`) continuam com `shapes-library` até o usuário decidir trocar (trocar o Worker muda o endereço, e trocar o nome do banco no `wrangler.jsonc` criaria um banco novo e vazio).

No ar em https://shapes-library.benyforma.workers.dev (Workers Builds, publica a cada push na `main`). Repo `jacare180/shapes-library` (privado). Nasceu numa pasta do repo `jacare180/beny`; o Claude não consegue criar repositórios (a integração do GitHub recusa com 403), então o usuário criou este vazio.

## Arquitetura

Cloudflare Workers (site estático + API) com banco D1, HTML/CSS/JS puro sem build. Saiu do Netlify para não gastar os créditos da conta, que são do app de viagem `jacare180/sadosboets`.

- Dois visuais, escolhidos em Ajustes e guardados em `config/ui.look` (vale em todos os aparelhos; `localStorage shapes-look` + um script inline no `<head>` aplicam antes da primeira pintura): **Clássico** (`css/style.css`, madeira, latão, couro) e **Moderno** (`css/modern.css`, tema Ink da skill Hallmark: branco, preto sem matiz, Epilogue, um verde-azulado de estado, prateleira de carvalho claro, lombadas em cores modernas, arredondadas, que sobem e clareiam ao passar o mouse). Tudo do Moderno fica sob `html[data-theme="moderno"]` (a Hallmark só reconhece bloco de tokens com `data-theme`); ele reaproveita as variáveis do Clássico remapeadas e redesenha só o que é material (latão, madeira, couro, versalete)
  - Cores: `util.js` tem `LEATHER`/`THEME_DEFAULTS` (Clássico) e `MODERN`/`MODERN_THEME_DEFAULTS` (Moderno); `leather(book)` segue o visual ligado; `inkOn(cor)` escolhe texto escuro ou claro na lombada pelo maior contraste. Cores de tema por visual: `config/themeColors` e `config/themeColorsModern`
  - Logo do Moderno: marca SVG de quatro lombadas + "ShapeX Library" em Epilogue, no `index.html`; o Clássico esconde a marca
  - Skill Hallmark em `.claude/skills/hallmark`; registros em `.hallmark/` (capturas fora do git). O carimbo no topo de `modern.css` registra decisões e exceções pedidas pelo dono. Para rodar o `sloplint` aqui: Puppeteer numa pasta temporária (`HALLMARK_PUPPETEER`) e `CHROME_PATH` apontando para um atalho do Chromium com `--no-sandbox`
- `public/`: o site. `index.html` carrega `js/app.js` como módulo ES. Rotas por hash: `#/` (estante), `#/livro/<id>`, `#/destaques`, `#/metas`, `#/ajustes`
  - `js/api.js`: estado em memória, cópia em localStorage (abre na hora e offline), gravação otimista
  - `js/shelf.js`: três visões (lembradas no aparelho): por situação (Lendo agora, Lido, Quero ler, Abandonado), por ideia (abaixo) ou por tema, numa estante só com uma plaquinha de latão por tema (baixa e larga, texto na horizontal, faixa na cor do tema, com espaço antes: a versão em lombada se confundia com livro); livro com dois temas aparece nos dois. Lombadas com largura pelo número de páginas e altura de 214 a 257 px
  - Temas de um livro = campo `tags` (rótulo "Temas" no cadastro). Os livros do Notion já vieram com os temas
  - Cor da lombada: cor escolhida no livro, senão a do primeiro tema (`THEME_DEFAULTS` em `util.js`, as cores da antiga estante do Notion, mudáveis em Ajustes e guardadas em `config/themeColors`), senão uma da paleta pelo id
  - Fila com prioridade: em "Lendo agora" e "Quero ler", `book.order` (1, 2, 3...) aparece numa plaquinha na borda da prateleira; "Ordenar" deixa arrastar (mouse ou dedo, eventos no document porque mover o livro no DOM perde o pointer capture) ou usar as setas; "Pronto" salva em lote via `/api/import`. Sem ordem, vem depois dos ordenados, mais novo primeiro. Ao mudar de prateleira, o livro vai para o fim dos já ordenados de lá
  - Terceira visão "Por ideia": livros por referência do FilosoX (#019...), com divisor por ideia; buscar "#026" mostra só aquela ideia e a descrição que cada livro dá a ela
  - `js/book-open.js`: o livro 3D (capas, lombada, bordas das páginas) e as animações de abrir, fechar e virar página. A origem da transformação fica na lombada: no começo ela coincide com a lombada clicada na estante e, aberto, fica no meio da tela
  - `js/book-page.js`: o que está escrito no livro aberto. Página esquerda: ficha, "Por que ler" (`book.why`; `whyBy: "eu"` quando escrito pelo usuário. Os textos vindos do Notion foram escritos pelo chat antigo: aparecem marcados "texto do chat antigo" com o botão "Escrever o meu", que edita ali mesmo), "Conexões com o FilosoX" (`book.connections`, texto livre; `ideasOf` em `api.js` tira os #códigos, que viram botões para a estante daquela ideia), situação, datas, progresso, notas por critério, nota geral, resenha. A resenha tem botão "Guardar resenha" (e também salva ao sair da caixa). Direita: anotações (citação, reflexão, resumo, com página)
  - `js/forms.js`: novo livro (busca nos catálogos ou à mão), editar dados e completar pelo catálogo (capa, páginas, ano, ISBN; vazios vêm marcados, os preenchidos só trocam se marcar)
  - `js/goals.js`: "Por ano" (meta de livros e páginas, ritmo, estante do ano com lugares vazios, mês a mês) e "Tudo" (todos os lidos, divisor por ano, ano a ano; lido sem data de fim fica em "Sem data")
  - `js/catalog.js`: Google Books e Open Library, usado pela página e pelo Worker. A página pergunta direto aos catálogos e ao Worker ao mesmo tempo: o Google Books sem chave conta a cota por quem chama, e o Worker divide endereço com muitos sites (dá 429 "Queries per day"). Resultados iguais das duas fontes viram um só
  - `js/settings.js`: critérios de avaliação por tipo, cores dos temas, backup em JSON, importar (backup ou arquivo preparado), sair do aparelho
  - Kindle (`js/kindle.js`, `js/kindle-import.js`, `js/highlights.js`): importa o `My Clippings.txt` que o Kindle guarda em `documents` (o mesmo arquivo que o Calibre lê por USB; não há API da Amazon). O leitor entende o arquivo em vários idiomas, ignora marcadores, descarta o grifo que depois foi estendido e prende a nota do Kindle ao grifo onde ela termina. Cada grifo vira um doc `notes/kh-<hash>` com `type: "destaque"`, `source: "kindle"`, `locStart/locEnd`, `page`, `date`, `note`; o id é estável, então reimportar não duplica
  - Livro do Kindle que já está na estante (mesmo título principal e mesmo sobrenome de autor, ou escolhido antes) recebe os grifos direto. Os outros aparecem um a um num cartão (triagem estilo Tinder: Lido, Lendo agora, Quero ler, Não salvar, ou "já está na estante com outro nome"; arrastar para a direita é Lido, para a esquerda é Não salvar). As decisões ficam em `config/kindleMap` (título do Kindle normalizado → id do livro ou "skip"), então a próxima importação não pergunta de novo. Livro novo entra com início e fim tirados das datas do primeiro e do último grifo
  - Página `#/destaques`: um destaque ao acaso, busca, filtro por livro e por tema, grifos por livro na ordem do livro. Na ficha, a seção "Destaques do Kindle" fica na página direita, separada das anotações
  - Livro pode ter `link` e `linkLabel` (ex.: a página do Notion), mostrados na ficha
- `src/worker.js`: API, tudo exige a chave (`x-library-key` = secret `KEY_OWNER`). Só `/api/*` passa pelo Worker (`run_worker_first`); o resto são arquivos de `public/`
  - `GET /api/state` | `POST /api/write {op: set|update|delete, path, data}` | `POST /api/import {docs: [{path, data}]}` (até 500, em lote; mesmo caminho sobrescreve, então reimportar não duplica) | `GET /api/search?q=`
  - D1, tabela `docs (path, coll, data, updated_at)`, criada pelo próprio Worker na primeira chamada. Uma linha por documento, para gravações do PC e do celular não se sobrescreverem: `books/<id>`, `reads/<id>`, `notes/<id>`, `goals/<ano>`, `config/criteria`. A biblioteca inteira vem numa consulta só
  - Progresso: `read.page` e `read.pct` andam juntos (`progressOf` em `api.js`). Livro sem número de páginas usa só o %; quando o catálogo traz as páginas, o % vira página
  - **Livro** e **Leitura** são separados: cada releitura é uma nova leitura com suas próprias datas e notas. A leitura atual é a mais recente
  - Livro removido fica com `deleted: true` (some da API, mas continua no banco)
  - Busca no Worker é a reserva da busca da página, e o único lugar que usa o secret opcional `GOOGLE_BOOKS_KEY`. Com `SHAPES_FAKE_SEARCH`, `/api/state` avisa `fakeSearch` e a página só usa o catálogo de exemplo de `src/sample-search.js`
- `wrangler.jsonc`: produção é o Worker `shapes-library` com o banco `shapes-library`; testes vão para `--env preview`, Worker `shapes-library-preview` com o banco `shapes-library-preview`. Teste nunca toca nos dados reais (no SA dos Boets a branch mexia neles)
- `dev/seed.mjs`: põe livros de exemplo numa biblioteca local

## Rodar localmente

```
npm install
cp .dev.vars.example .dev.vars   # KEY_OWNER=teste e busca de exemplo
npm run dev                      # http://localhost:8787/?k=teste (D1 local em .wrangler/)
npm run seed                     # livros de exemplo
```

## Notion

Antes da ShapeX Library, as leituras ficavam na base "Fila de leitura" do Notion (`collection://73872891-253b-43b7-b5e7-77fa2d029b1b`, página "Livros para ler"), lida pelo artifact "Estante de Leitura". Importada em 29/10/2026 com ids `notion-<fim do id da página>`: Por que ler, Observação e Conexões no registro (FilosoX) viraram anotações (em 30/10/2026 `moveNotesToFields` passou Por que ler e Conexões para os campos `why` e `connections` do livro, uma vez, ao abrir o app; Observação continua anotação); Tema virou gênero e tags; Ordem virou a ordem nas prateleiras.

## Regras

- Interface em português. Sem travessões nos textos
- Critérios padrão (editáveis em Ajustes). Ficção: Escrita, Enredo, Personagens, Ritmo, Impacto emocional, Vontade de reler. Não ficção: Clareza, Profundidade, Aplicabilidade, Originalidade, Vontade de reler. Notas de 1 a 5; tocar de novo no mesmo ponto apaga
- Identidade: madeira escura, latão (`--brass`), couro, papel `--paper`, acento bordô `--accent`. Fontes Cormorant Garamond (títulos) e EB Garamond (texto)
- Respeitar `prefers-reduced-motion` (o livro abre sem voar da estante)
- Funcionar com toque: nada pode depender de passar o mouse

## Deploy (Cloudflare)

- Workers Builds ligado ao repo do GitHub: cada push na `main` publica em produção (`npx wrangler deploy`). Outras branches rodam `npx wrangler preview`, que usa o bloco `previews` do `wrangler.jsonc` (banco `shapes-library-preview`). Nunca usar `wrangler versions upload` para branches: as versões usam o banco de produção
- Sem `database_id` no `wrangler.jsonc`: o Wrangler cria os bancos D1 no primeiro deploy
- `KEY_OWNER` como Secret no Worker (Settings > Variables and Secrets), em `shapes-library` e em `shapes-library-preview`, com chaves diferentes
- Plano grátis com limites diários (zeram 00:00 UTC). Desde 01/09/2026, D1 acima do limite diário falha até o dia seguinte; uso pessoal fica muito abaixo
- Repo privado funciona: a Cloudflare publica os commits do Claude (no Netlify e na Vercel grátis não publicaria)
- A sessão de nuvem do Claude não alcança `*.workers.dev` nem a API da Cloudflare: testes no site publicado são feitos pelo usuário
- Entrar num aparelho: abrir `https://<site>/?k=CHAVE` uma vez; a chave fica no aparelho e sai da barra de endereço

## Pendente

Lista completa em `README.md` ("O que falta"). Primeiro: confirmar no site publicado que a busca direta acha "Os judeus e as palavras" e "The Courage to Be Disliked"; testar no iPhone.
