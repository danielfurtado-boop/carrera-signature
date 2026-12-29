# Carrera Signature · LP carro por assinatura

Protótipo da landing page de carro por assinatura da Carrera Signature.
Os preços não ficam escritos no HTML: vêm de um JSON gerado a partir das planilhas de planos de cada marca.

```
planilhas Google (uma por marca, aba de planos)
        ↓  scripts/sync.mjs  (GitHub Actions)
     data/planos.json
        ↓  navegador
index.html + css/estilo.css + js/app.js
```

## Estrutura

| Arquivo | Papel |
|---|---|
| `index.html` | A landing page |
| `css/estilo.css` | Estilos (Grafite `#393839`, Ouro `#B6862D`) |
| `js/app.js` | Cartões, painel de planos (por plano e por orçamento) e formulário de 3 etapas |
| `scripts/sync.mjs` | Lê as 11 planilhas e grava `data/planos.json` |
| `.github/workflows/sincronizar-planos.yml` | Roda o sync em push, a cada 3h em dias úteis e por botão manual |
| `data/planos.json` | Base gerada (uma versão por linha, para diff legível) |
| `assets/` | Logos e banners da marca |

## Rodar localmente

```bash
node scripts/sync.mjs   # gera data/planos.json (Node 18+)
npx serve .             # ou python3 -m http.server
```

## Publicar (GitHub Pages)

Settings → Pages → Source: **Deploy from a branch** → branch `main`, pasta `/ (root)`.
O site fica em `https://danielfurtado-boop.github.io/carrera-signature/`.

## Dados

Cada item de `versoes`:

```json
{"id":"vw-pf-t-cross-t-cross-1-0-200-tsi-auto-26-26","marcaId":"vw-pf","marcaNome":"Volkswagen PF",
 "modelo":"T-Cross","descricao":"T-Cross 1.0 200 TSI Auto 26/26","imagem":"https://...",
 "disponivel":true,"ofertas":[[500,12,2549],[1000,12,2569]]}
```

`ofertas` é `[km por mês, prazo em meses, mensalidade em R$]`.

## Regras da página

- O cartão mostra um item por modelo e o menor preço entre as versões **disponíveis**, sempre acompanhado da condição que o gerou (ex.: "em 500 km/mês e 36 meses").
- O painel só oferece combinações que existem na planilha; quando um km não tem certo prazo, o prazo não aparece.
- Orçamento: lista as combinações da versão dentro da faixa e sugere outros modelos cujo menor preço cai na mesma faixa.
- Formulário: etapa 1 explica prazo mínimo de 12 meses e veda motorista de aplicativo; etapa 2 dados; etapa 3 revisão do plano (editável).
- O envio é um **aviso de interesse**, não reserva: não garante oferta, preço nem disponibilidade.
- Versões com `disponivel: false` ficam no JSON, mas fora dos cartões e dos mínimos.
