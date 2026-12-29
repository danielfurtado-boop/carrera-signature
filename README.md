# Carrera Signature · LP carro por assinatura

Protótipo da landing page de carro por assinatura da Carrera Signature.
Os preços não ficam escritos no HTML: vêm de um JSON gerado a partir das planilhas de planos de cada marca.

```
planilhas Google (uma por marca, aba de planos)
        ↓  scripts/sync.mjs  (GitHub Actions)
   data/planos.json + assets/carros/*.png
        ↓  navegador
index.html + css/estilo.css + js/app.js
```

## Estrutura

| Arquivo | Papel |
|---|---|
| `index.html` | A landing page |
| `css/estilo.css` | Estilos (Grafite `#393839`, Ouro `#B6862D`) |
| `js/app.js` | Cartões, filtros, paginação, painel de planos e formulário de 3 etapas |
| `scripts/sync.mjs` | Lê as 11 planilhas, baixa as fotos e grava `data/planos.json` |
| `.github/workflows/sincronizar-planos.yml` | Roda o sync em push, a cada 3h em dias úteis e por botão manual |
| `data/planos.json` | Base gerada (uma versão por linha, para diff legível) |
| `assets/carros/` | Fotos espelhadas das planilhas, nomeadas pelo hash da URL |
| `assets/` | Logos e banners da marca |

## Rodar localmente

```bash
node scripts/sync.mjs   # gera data/planos.json e baixa as fotos (Node 18+)
npx serve .             # ou python3 -m http.server
```

## Publicar (GitHub Pages)

Settings → Pages → Source: **Deploy from a branch** → branch `main`, pasta `/ (root)`.
O site fica em `https://danielfurtado-boop.github.io/carrera-signature/`.

## Dados

Cada item de `versoes`:

```json
{"id":"vw-pf-t-cross-…","marcaId":"vw-pf","marcaNome":"Volkswagen PF",
 "marcaCarro":"Volkswagen","modelo":"T-Cross",
 "descricao":"T-Cross 1.0 200 TSI Auto 26/26","imagem":"assets/carros/1a2b3c4d5e6f.png",
 "disponivel":true,"ofertas":[[500,12,2549],[1000,12,2569]]}
```

- `marcaCarro` é a marca do carro (Volkswagen, Chevrolet, Fiat, Geely…) e `modelo` é o nome curto do carro (Onix, Mobi, T-Cross, EX2). O cartão mostra `marcaCarro + modelo`.
- `ofertas` é `[km por mês, prazo em meses, mensalidade em R$]`.
- `imagem` aponta para a cópia local em `assets/carros/`. Se o download falhar, fica a URL original da planilha.

## Regras da página

- O cartão mostra um item por carro (marca + modelo) e o menor preço entre as versões **disponíveis**, sempre acompanhado da condição que o gerou.
- Sempre exibe a quantidade de versões abaixo do botão "Ver planos", inclusive quando é 1.
- Filtros: marca do carro (pills), busca por nome e faixa de valor mensal.
- A grade mostra 12 carros por vez, com botão "Ver mais".
- O painel só oferece combinações que existem na planilha; quando um km não tem certo prazo, o prazo não aparece.
- Aba "Por orçamento": combinações da versão na faixa e sugestão de outros modelos na mesma faixa.
- Formulário: etapa 1 explica prazo mínimo de 12 meses e veda motorista de aplicativo; etapa 2 dados; etapa 3 revisão do plano (editável).
- O envio é um **aviso de interesse**, não reserva: não garante oferta, preço nem disponibilidade.
- Versões com `disponivel: false` ficam no JSON, mas fora dos cartões e dos mínimos.
