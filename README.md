# Carrera Signature · LP carro por assinatura

Protótipo da landing page de carro por assinatura da Carrera Signature.
Os preços não ficam escritos no HTML: vêm de um JSON gerado a partir das planilhas de planos de cada marca.
As fotos dos carros são espelhadas das planilhas para o próprio repositório, para a página não depender de um servidor externo.

```
planilhas Google (uma por marca, aba de planos)
        ↓  scripts/sync.mjs  (GitHub Actions)
data/planos.json + data/fotos.json + assets/carros/*
        ↓  navegador
index.html + css/estilo.css + js/app.js
```

## Estrutura

| Arquivo | Papel |
|---|---|
| `index.html` | A landing page |
| `css/estilo.css` | Estilos (Grafite `#393839`, Ouro `#B6862D`) |
| `js/app.js` | Cartões, filtros, paginação, painel de planos, tour e formulário de 3 etapas |
| `scripts/sync.mjs` | Lê as 11 planilhas, espelha as fotos e grava `data/planos.json` e `data/fotos.json` |
| `.github/workflows/sincronizar-planos.yml` | Roda o sync em push, a cada 3h em dias úteis e por botão manual |
| `data/planos.json` | Base gerada (uma versão por linha, para diff legível) |
| `data/fotos.json` | Manifesto: URL da planilha → arquivo local e sha1 |
| `assets/carros/` | Fotos espelhadas, uma por imagem distinta |
| `assets/` | Logos e banners da marca |

## Rodar localmente

```bash
node scripts/sync.mjs   # gera data/planos.json, data/fotos.json e baixa as fotos (Node 18+)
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

- `segmento` é `pf`, `pj` ou `ambos`. Vem da planilha de origem: `vw-pf` é pessoa física, `vw-pj` é pessoa jurídica, as demais planilhas valem para os dois públicos.
- `marcaCarro` é a marca do carro (Volkswagen, Chevrolet, Fiat, Geely…) e `modelo` é o nome curto do carro (Onix, Mobi, T-Cross, EX2). O cartão mostra `marcaCarro + modelo`.
- `ofertas` é `[km por mês, prazo em meses, mensalidade em R$]`.
- `imagem` é o caminho local da foto em `assets/carros/`. A página não aponta para o link da planilha.

### Fotos

- A URL da coluna `imagem` deixa de ir para a página; o sync baixa o arquivo e grava em `assets/carros/`.
- Uma foto por imagem distinta: se duas versões usam a mesma URL, apontam para o mesmo arquivo. Conteúdo repetido em URLs diferentes é deduplicado pelo sha1.
- Se a URL não mudou, o sync não baixa de novo: reaproveita o arquivo pelo manifesto.
- Se o download falhar, usa a cópia local anterior quando existir; senão o cartão mostra o nome do carro no lugar da foto.
- Fotos que saíram das planilhas são apagadas do repositório.

### Travas do sync

O sync não grava nada e termina com erro (deixando o workflow vermelho) quando:

- alguma planilha não puder ser lida ou nenhuma marca entregar versões;
- o total de versões cair mais de 20% contra a execução anterior;
- algum preço variar mais de 30% contra a execução anterior.

O carimbo `atualizadoEm` só muda quando os dados mudam — sem isso o workflow criaria commit a cada execução.

## Regras da página

- O cartão mostra um item por carro (marca + modelo) e o menor preço entre as versões **disponíveis** do público selecionado.
- Cada cartão tem dois botões, **Pessoa Física** e **Pessoa Jurídica**. Onde só existe um público, o outro fica desabilitado. Onde os dois valem, os dois ficam acesos e o preço é o menor entre eles; clicar em um filtra para aquele público e clicar de novo volta ao dois.
- Sempre exibe a quantidade de versões abaixo do botão "Ver planos", inclusive quando é 1.
- Filtros: marca do carro (pills), busca por nome e faixa de valor mensal.
- A grade mostra 12 carros por vez, com botão "Ver mais".
- O painel só oferece combinações que existem na planilha; quando um km não tem certo prazo, o prazo não aparece. O painel lista as versões do público selecionado no cartão.
- Aba "Por orçamento": combinações da versão na faixa e sugestão de outros modelos na mesma faixa.
- Aba "Tour 360°": vídeo oficial da GWM para o Haval H6.
- Formulário: etapa 1 explica prazo mínimo de 12 meses e veda motorista de aplicativo; etapa 2 dados; etapa 3 revisão do plano (editável).
- O envio é um **aviso de interesse**, não reserva: não garante oferta, preço nem disponibilidade.
- Versões com `disponivel: false` ficam no JSON, mas fora dos cartões e dos mínimos.
