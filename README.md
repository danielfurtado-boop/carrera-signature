# Carrera Signature · LP carro por assinatura

Protótipo da landing page de carro por assinatura da Carrera Signature.
Os preços não ficam escritos no HTML: vêm de um JSON gerado a partir das planilhas de planos de cada marca.
As fotos dos carros são espelhadas das planilhas para o próprio repositório, para a página não depender de um servidor externo.

```
planilhas Google (uma por marca, aba de planos)
        ↓  scripts/sync.mjs  (GitHub Actions)
data/planos.json + data/variacoes.json + data/fotos.json + assets/carros/*
        ↓  navegador
index.html + css/estilo.css + js/app.js + js/alerta.js
```

## Estrutura

| Arquivo | Papel |
|---|---|
| `index.html` | A landing page |
| `css/estilo.css` | Estilos (Grafite `#393839`, Ouro `#B6862D`) |
| `js/app.js` | Cartões, filtros, paginação, painel de planos, tour e formulário de 3 etapas |
| `js/alerta.js` | Faixa amarela de preços atualizados no topo |
| `scripts/sync.mjs` | Lê as 11 planilhas, espelha as fotos e grava `data/planos.json`, `data/variacoes.json` e `data/fotos.json` |
| `.github/workflows/sincronizar-planos.yml` | Roda o sync em push, a cada 3h em dias úteis e por botão manual |
| `data/planos.json` | Base gerada (uma versão por linha, para diff legível) |
| `data/variacoes.json` | Carros com maior variação de preço na última atualização |
| `data/fotos.json` | Manifesto: URL da planilha → arquivo local e sha1 |
| `assets/carros/` | Fotos espelhadas, uma por imagem distinta |
| `assets/` | Logos e banners da marca |

## Rodar localmente

```bash
node scripts/sync.mjs   # gera data/planos.json, data/variacoes.json, data/fotos.json e baixa as fotos (Node 18+)
npx serve .             # ou python3 -m http.server
```

## Publicar (GitHub Pages)

Settings → Pages → Source: **Deploy from a branch** → branch `main`, pasta `/ (root)`.
O site fica em `https://danielfurtado-boop.github.io/carrera-signature/`.

## Dados

Cada item de `versoes`:

```json
{"id":"vw-pf-volkswagen-t-cross-…","marcaId":"vw-pf","marcaNome":"Volkswagen PF",
 "segmento":"pf","marcaCarro":"Volkswagen","modelo":"T-Cross",
 "descricao":"T-Cross 1.0 200 TSI Auto 26/26",
 "imagem":"assets/carros/t-cross-200-1a2b3c4d.png",
 "disponivel":true,"ofertas":[[500,12,2549],[1000,12,2569]]}
```

- `segmento` é `pf`, `pj` ou `ambos`. Vem da planilha de origem: GM Fleet e Arval são só PJ (`pj`), a Volkswagen tem preço separado (`vw-pf` e `vw-pj`), e as demais planilhas valem para os dois públicos (`ambos`).
- `marcaCarro` é a marca do carro (Volkswagen, Chevrolet, Fiat, Geely…) e `modelo` é o nome curto do carro (Onix, Mobi, T-Cross, EX2). O cartão mostra `marcaCarro + modelo`.
- `ofertas` é `[km por mês, prazo em meses, mensalidade em R$]`.
- `imagem` é o caminho local da foto em `assets/carros/`. A página não aponta para o link da planilha.

### Fotos

- A URL da coluna `imagem` deixa de ir para a página; o sync baixa o arquivo e grava em `assets/carros/`.
- Uma foto por imagem distinta: se duas versões usam a mesma URL, apontam para o mesmo arquivo. Conteúdo repetido em URLs diferentes é deduplicado pelo sha1.
- Se a URL não mudou, o sync não baixa de novo: reaproveita o arquivo pelo manifesto.
- Se o download falhar, usa a cópia local anterior quando existir; senão o cartão mostra o nome do carro no lugar da foto.
- Fotos que saíram das planilhas são apagadas do repositório.

### Faixa de preços atualizados

`data/variacoes.json` guarda os carros que mais variaram na última atualização que mudou algum preço:

```json
{"atualizadoEm":"2026-12-30T20:14:00.000Z",
 "itens":[{"titulo":"Volkswagen Tiguan","preco":5231,"variacao":34.2}]}
```

- Compara as ofertas de agora com as da execução anterior, versão por versão e combinando km e prazo.
- Entra no arquivo quem teve variação acima de 3%; ficam os 5 maiores.
- `preco` é o menor valor disponível do carro (o mesmo "a partir de" do cartão).
- Quando nada mudou, o arquivo é mantido como está: a faixa continua mostrando a última atualização que alterou preço.
- A página mostra apenas o nome do carro e o menor valor disponível, numa faixa amarela no topo.

### Travas do sync

O sync não grava nada e termina com erro (deixando o workflow vermelho) quando:

- alguma planilha não puder ser lida ou nenhuma marca entregar versões;
- o total de versões cair mais de 20% contra a execução anterior.

Variação grande de preço **não** bloqueia mais o sync: ela vira alerta na faixa amarela do site.
O carimbo `atualizadoEm` só muda quando os dados mudam — sem isso o workflow criaria commit a cada execução.

## Regras da página

- O cartão mostra um item por carro (marca + modelo) e o menor preço entre as versões **disponíveis** do público selecionado.
- Cada cartão tem dois botões, **Pessoa Física** e **Pessoa Jurídica**, com a regra do público: só PJ deixa PF cinza e bloqueado (GM Fleet e Arval); só PF faz o contrário; preço igual mantém os dois acesos e travados; preços separados (Volkswagen) funcionam como escolha exclusiva, começando em PF.
- Sempre exibe a quantidade de versões abaixo do botão "Ver planos", inclusive quando é 1.
- Filtros: marca do carro (pills), busca por nome e faixa de valor mensal.
- A grade mostra 12 carros por vez, com botão "Ver mais".
- O painel só oferece combinações que existem na planilha; quando um km não tem certo prazo, o prazo não aparece. O painel lista as versões do público selecionado no cartão.
- Aba "Por orçamento": combinações da versão na faixa e sugestão de outros modelos na mesma faixa.
- Aba "Tour 360°": vídeo oficial da GWM para o Haval H6.
- Faixa amarela no topo: carros com maior variação de preço na última atualização, com nome e menor valor disponível.
- Formulário: etapa 1 explica prazo mínimo de 12 meses e veda motorista de aplicativo; etapa 2 dados; etapa 3 revisão do plano (editável).
- O envio é um **aviso de interesse**, não reserva: não garante oferta, preço nem disponibilidade.
- Versões com `disponivel: false` ficam no JSON, mas fora dos cartões e dos mínimos.
