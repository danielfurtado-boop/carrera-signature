#!/usr/bin/env node
/**
 * Sincroniza as planilhas de planos (Google Sheets), espelha as fotos dos carros
 * para assets/carros/ e gera data/planos.json, data/fotos.json e data/variacoes.json.
 *
 * Uso: node scripts/sync.mjs   (Node 18+, sem dependências externas)
 */

import { createHash } from 'node:crypto';
import { access, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const SAIDA = join(RAIZ, 'data', 'planos.json');
const SAIDA_VARIACOES = join(RAIZ, 'data', 'variacoes.json');
const MANIFESTO = join(RAIZ, 'data', 'fotos.json');
const DIR_FOTOS = join(RAIZ, 'assets', 'carros');
const CAMINHO_FOTOS = 'assets/carros';

/** Travas: interrompem o sync antes de gravar se os dados parecerem quebrados. */
const QUEDA_MAXIMA = 0.8;      // o total de versões não pode cair mais de 20%
const VARIACAO_MINIMA = 3;     // só entra no alerta do site variação acima de 3%
const MAX_VARIACOES = 5;       // quantos carros aparecem na faixa amarela
const PRAZO_FOTO_MS = 15000;

/**
 * segmento: 'pf' (só pessoa física), 'pj' (só pessoa jurídica) ou 'ambos'.
 * Regra do negócio:
 *  - GM Fleet e Arval: só PJ
 *  - Volkswagen: preços separados (vw-pf e vw-pj)
 *  - as demais planilhas: mesmo preço para pessoa física e jurídica
 */
const MARCAS = [
  { id: 'vw-pf', nome: 'Volkswagen PF', marcaPadrao: 'Volkswagen', segmento: 'pf', planilha: '1PfEemQ0vJ4TlS-q-x9hfU-IK1AqUVPun8It_Wi7pzgE', gid: '2034069788' },
  { id: 'vw-pj', nome: 'Volkswagen PJ', marcaPadrao: 'Volkswagen', segmento: 'pj', planilha: '1puuB21uOsC8-UXe4MpuGE_oSpgyj-tyoihT6u68InMk', gid: '0' },
  { id: 'arval', nome: 'Arval', marcaPadrao: 'Audi', segmento: 'pj', planilha: '12fxyRpNCbUB73I5-rjCEs3d_tpg0gYw0Ihd87KiCWOg', gid: '691004799' },
  { id: 'assine-car', nome: 'Assine Car', marcaPadrao: '', planilha: '1l6exo6brmYVMm-16zhIt7MDiJp7YxGrGZd2-kYk4a7k', gid: '1489579420' },
  { id: 'gac', nome: 'GAC', marcaPadrao: 'GAC', planilha: '1xvD_QyO9opePn2X-Z2fHZGySOPm9AgQ7EbUcwoddjPo', gid: '676006877' },
  { id: 'gm-fleet', nome: 'GM Fleet', marcaPadrao: 'Chevrolet', segmento: 'pj', planilha: '1AZiK2C7FjZ_-lNSJ-3fICfWB7hzRnEU8a_WCGgmubak', gid: '1332991446' },
  { id: 'gwm', nome: 'GWM', marcaPadrao: 'GWM', planilha: '1y9wBzxq6mb3OItBQ6IjrOpGW2t5QV8EADekDfLtkbRw', gid: '676006877' },
  { id: 'nissan', nome: 'Nissan', marcaPadrao: 'Nissan', planilha: '1pmK--_5SGVKW-LRXUK7TIjptP5DNxfYQMHS-cXA_rzw', gid: '1044813671' },
  { id: 'renault', nome: 'Renault', marcaPadrao: 'Renault', planilha: '1DCdRVsXEhDoelR9emH7q2J1vFnvAu4EDc6Lm-wceWZM', gid: '1489579420' },
  { id: 'geely', nome: 'Geely', marcaPadrao: 'Geely', planilha: '1euc84u2A-etjSllh_iutkAh0s_emnvhJe0wwxomL2uI', gid: '0' },
  { id: 'volvo', nome: 'Volvo', marcaPadrao: 'Volvo', planilha: '1FgVXCyGyhqXyeXz3cYePDSZjRGgmJu9Jj6rAmasjeQQ', gid: '676006877' }
];

/** Marcas que aparecem no começo do nome do carro (ordem importa: mais longas primeiro). */
const MARCAS_CONHECIDAS = [
  'Mercedes-Benz', 'Caoa Chery', 'Land Rover', 'Volkswagen', 'Chevrolet', 'Mitsubishi',
  'Leapmotor', 'Citroën', 'Peugeot', 'Renault', 'Hyundai', 'Nissan', 'Toyota', 'Porsche',
  'Jaguar', 'Suzuki', 'Omoda', 'Jaecoo', 'Geely', 'Volvo', 'Honda', 'Tank', 'Haval',
  'Audi', 'Fiat', 'Ford', 'Jeep', 'Dodge', 'GWM', 'GAC', 'BMW', 'BYD', 'JAC', 'Kia',
  'Mini', 'Ram', 'Toot'
];

/** Quando a planilha só traz o nome do carro, sem a marca. */
const MARCA_POR_NOME = {
  strada: 'Fiat', toro: 'Fiat', cronos: 'Fiat', pulse: 'Fiat', fastback: 'Fiat', mobi: 'Fiat', argo: 'Fiat',
  'hr-v': 'Honda', city: 'Honda', civic: 'Honda', 'zr-v': 'Honda',
  hb20: 'Hyundai', creta: 'Hyundai', tucson: 'Hyundai',
  kait: 'Nissan', kicks: 'Nissan', versa: 'Nissan',
  kwid: 'Renault', kardian: 'Renault', duster: 'Renault', boreal: 'Renault', kangoo: 'Renault', koleos: 'Renault'
};

/** Grafias que fogem da regra padrão de caixa. */
const CAIXA_ESPECIAL = { 'hr-v': 'HR-V', 'zr-v': 'ZR-V' };

const normalizar = (texto) => String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const semAcento = (texto) => String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const slug = (texto) => semAcento(texto).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const limparEspacos = (texto) => String(texto ?? '').replace(/\s+/g, ' ').trim();

function analisarCsv(texto) {
  const linhas = [];
  let linha = [];
  let campo = '';
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; } else { aspas = false; }
      } else { campo += c; }
    } else if (c === '"') {
      aspas = true;
    } else if (c === ',') {
      linha.push(campo); campo = '';
    } else if (c === '\n') {
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else if (c !== '\r') {
      campo += c;
    }
  }
  if (campo.length || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

async function baixarCsv(marca) {
  const url = `https://docs.google.com/spreadsheets/d/${marca.planilha}/export?format=csv&gid=${marca.gid}`;
  const resposta = await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'carrera-signature-sync/1.0' } });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
  const texto = await resposta.text();
  if (/<html/i.test(texto.slice(0, 300))) throw new Error('a planilha não está pública (retornou HTML de login)');
  return texto;
}

const ehColunaPreco = (celula) => /^pre[cç]o\s*\d{5,6}$/i.test(String(celula ?? '').trim());

function acharCabecalho(linhas) {
  for (let i = 0; i < Math.min(linhas.length, 15); i++) {
    if ((linhas[i] || []).some(ehColunaPreco)) return i;
  }
  return -1;
}

function converterPreco(bruto) {
  let texto = String(bruto ?? '').replace(/R\$/gi, '').replace(/\/\s*m[eê]s/gi, '').trim();
  if (!texto) return null;
  if (/n[ãa]o dispon|indispon|sob consulta|^-+$/i.test(texto)) return null;
  texto = texto.replace(/[^\d.,]/g, '');
  let numero;
  if (texto.includes(',')) numero = Number(texto.replace(/\./g, '').replace(',', '.'));
  else if (/^\d{1,3}(\.\d{3})+$/.test(texto)) numero = Number(texto.replace(/\./g, ''));
  else numero = Number(texto);
  if (!Number.isFinite(numero) || numero <= 0) return null;
  return Math.round(numero);
}

function lerDisponibilidade(valor) {
  const texto = normalizar(valor);
  if (!texto) return true;
  return !['false', 'falso', 'nao', 'n', '0', 'indisponivel'].includes(texto);
}

const ehMotor = (t) => /^\d+[.,]\d/.test(t) || /^\d+\/\d{2}$/.test(t) || /^\d+[a-zA-Z]/.test(t);

/** Se o nome já vem com maiúsculas e minúsculas, mantém como está (T-Cross, Nivus).
 *  Se vem todo em maiúsculas (ONIX, HR-V), arruma a caixa. */
function ajustarCaixa(texto) {
  const bruto = limparEspacos(texto);
  if (!bruto) return '';
  if (bruto !== bruto.toUpperCase()) return bruto;
  return bruto.split(' ').map((palavra) => {
    const especial = CAIXA_ESPECIAL[normalizar(palavra)];
    if (especial) return especial;
    if (/\d/.test(palavra)) return palavra.toUpperCase();
    if (palavra.includes('-')) {
      return palavra.split('-').map((parte) => parte ? parte.charAt(0).toUpperCase() + parte.slice(1).toLowerCase() : parte).join('-');
    }
    return palavra.charAt(0).toUpperCase() + palavra.slice(1).toLowerCase();
  }).join(' ');
}

function separarMarcaModelo(nomeBruto, marcaPadrao) {
  const nome = limparEspacos(nomeBruto);
  if (!nome) return { marcaCarro: marcaPadrao || '', modelo: '' };

  let marcaCarro = '';
  let resto = nome;

  const nomeNorm = normalizar(nome);
  for (const marca of MARCAS_CONHECIDAS) {
    const alvo = normalizar(marca);
    if (nomeNorm === alvo || nomeNorm.startsWith(alvo + ' ') || nomeNorm.startsWith(alvo + '-')) {
      marcaCarro = marca;
      resto = nome.slice(marca.length).trim();
      break;
    }
  }

  const tokens = resto.split(/\s+/).filter(Boolean);
  if (!marcaCarro) {
    const primeiro = normalizar(tokens[0] || '');
    if (MARCA_POR_NOME[primeiro]) marcaCarro = MARCA_POR_NOME[primeiro];
  }
  if (!marcaCarro) marcaCarro = marcaPadrao || '';

  const escolhidos = [];
  for (const token of tokens) {
    if (!token) continue;
    if (ehMotor(token)) break;
    if (escolhidos.length === 0) { escolhidos.push(token); continue; }
    // só aceita um segundo termo quando ele faz parte do nome do carro (300, H6, B10, EX2)
    if (/\d/.test(token) && token.length <= 4 && !ehMotor(token)) escolhidos.push(token);
    break;
  }

  const modeloBase = escolhidos.join(' ') || tokens[0] || '';
  return { marcaCarro, modelo: ajustarCaixa(modeloBase) };
}

/* ---------- fotos ---------- */

async function arquivoExiste(caminho) {
  try { await access(caminho); return true; } catch { return false; }
}

async function lerManifesto() {
  try {
    const bruto = JSON.parse(await readFile(MANIFESTO, 'utf8'));
    if (bruto && typeof bruto === 'object' && !Array.isArray(bruto)) return bruto;
  } catch { /* primeiro run */ }
  return {};
}

function baseDoArquivo(url) {
  try {
    const nome = new URL(url).pathname.split('/').pop() || '';
    return slug(nome.replace(/\.[a-z0-9]+$/i, '')) || 'foto';
  } catch {
    return 'foto';
  }
}

async function baixarFoto(url) {
  const resposta = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(PRAZO_FOTO_MS),
    headers: { 'user-agent': 'carrera-signature-sync/1.0' }
  });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
  const tipo = (resposta.headers.get('content-type') || '').toLowerCase();
  if (!/^image\//.test(tipo)) throw new Error(`resposta não é imagem (${tipo || 'sem tipo'})`);
  const bytes = Buffer.from(await resposta.arrayBuffer());
  if (!bytes.length) throw new Error('imagem vazia');
  const ext = tipo.includes('jpeg') || tipo.includes('jpg') ? 'jpg'
    : tipo.includes('webp') ? 'webp'
    : tipo.includes('gif') ? 'gif'
    : 'png';
  return { bytes, ext };
}

/* ---------- variações de preço ---------- */

/**
 * Compara as ofertas de agora com as da execução anterior e devolve os carros
 * que mais variaram, com o menor preço disponível de cada um. É a fonte da
 * faixa amarela do site.
 */
function calcularVariacoes(versoesNovas, anterior) {
  if (!anterior || !Array.isArray(anterior.versoes)) return [];

  const antes = new Map();
  for (const v of anterior.versoes) {
    if (!v.disponivel) continue;
    for (const o of v.ofertas || []) antes.set(`${v.id}|${o[0]}|${o[1]}`, o[2]);
  }

  const carros = new Map();
  for (const v of versoesNovas) {
    if (!v.disponivel) continue;
    const chave = `${v.marcaCarro}|${v.modelo}`;
    let carro = carros.get(chave);
    if (!carro) {
      carro = { titulo: (v.marcaCarro ? v.marcaCarro + ' ' : '') + v.modelo, preco: null, variacao: 0 };
      carros.set(chave, carro);
    }
    for (const o of v.ofertas) {
      if (carro.preco == null || o[2] < carro.preco) carro.preco = o[2];
      const velho = antes.get(`${v.id}|${o[0]}|${o[1]}`);
      if (!velho) continue;
      const pct = Math.abs((o[2] - velho) / velho) * 100;
      if (pct > carro.variacao) carro.variacao = pct;
    }
  }

  return [...carros.values()]
    .filter((c) => c.preco != null && c.variacao >= VARIACAO_MINIMA)
    .sort((a, b) => b.variacao - a.variacao)
    .slice(0, MAX_VARIACOES)
    .map((c) => ({ titulo: c.titulo, preco: c.preco, variacao: Number(c.variacao.toFixed(1)) }));
}

async function lerVariacoes() {
  try {
    const bruto = JSON.parse(await readFile(SAIDA_VARIACOES, 'utf8'));
    return Array.isArray(bruto.itens) ? bruto.itens : [];
  } catch {
    return [];
  }
}

/* ---------- sync ---------- */

async function sincronizar() {
  const versoes = [];
  const problemas = [];
  const avisos = [];
  const ids = new Set();

  const manifestoAnterior = await lerManifesto();
  const manifesto = {};
  const fotosPorUrl = new Map();
  const arquivoPorSha = new Map();
  for (const item of Object.values(manifestoAnterior)) {
    if (item && item.sha && item.arquivo) arquivoPorSha.set(item.sha, item.arquivo);
  }

  async function garantirFoto(url) {
    if (fotosPorUrl.has(url)) return fotosPorUrl.get(url);

    const anterior = manifestoAnterior[url];
    if (anterior && anterior.arquivo && await arquivoExiste(join(RAIZ, anterior.arquivo))) {
      manifesto[url] = anterior;
      const r = { imagem: anterior.arquivo };
      fotosPorUrl.set(url, r);
      return r;
    }

    try {
      const { bytes, ext } = await baixarFoto(url);
      const sha = createHash('sha1').update(bytes).digest('hex');
      let arquivo = arquivoPorSha.get(sha);
      if (!arquivo) {
        arquivo = `${CAMINHO_FOTOS}/${baseDoArquivo(url)}-${sha.slice(0, 8)}.${ext}`;
        await mkdir(DIR_FOTOS, { recursive: true });
        await writeFile(join(RAIZ, arquivo), bytes);
        arquivoPorSha.set(sha, arquivo);
      }
      manifesto[url] = { arquivo, sha };
      const r = { imagem: arquivo };
      fotosPorUrl.set(url, r);
      return r;
    } catch (erro) {
      avisos.push(`foto não baixada (${erro.message}): ${url}`);
      const r = { imagem: '' };
      fotosPorUrl.set(url, r);
      return r;
    }
  }

  for (const marca of MARCAS) {
    let linhas;
    try {
      linhas = analisarCsv(await baixarCsv(marca));
    } catch (erro) {
      problemas.push(`${marca.nome}: ${erro.message}`);
      continue;
    }

    const iCabecalho = acharCabecalho(linhas);
    if (iCabecalho < 0) { problemas.push(`${marca.nome}: cabeçalho de preços não encontrado`); continue; }

    const colunas = {};
    const colunasPreco = [];
    (linhas[iCabecalho] || []).forEach((celula, indice) => {
      const nome = normalizar(celula);
      const preco = nome.match(/^preco\s*(\d{5,6})$/);
      if (preco) {
        const digitos = preco[1];
        colunasPreco.push({ indice, km: Number(digitos.slice(0, -2)), prazo: Number(digitos.slice(-2)) });
        return;
      }
      if (nome === 'disponibilidade') colunas.disp = indice;
      else if (nome === 'marca') colunas.marca = indice;
      else if (nome === 'modelo') colunas.modelo = indice;
      else if (nome === 'versao') colunas.versao = indice;
      else if (nome === 'pack') colunas.pack = indice;
      else if (nome === 'nome') colunas.nome = indice;
      else if (nome === 'imagem') colunas.imagem = indice;
    });

    if (!colunasPreco.length) { problemas.push(`${marca.nome}: nenhuma coluna de preço reconhecida`); continue; }

    let contagemMarca = 0;
    for (let r = iCabecalho + 1; r < linhas.length; r++) {
      const linha = linhas[r] || [];
      const pegar = (indice) => (indice == null ? '' : limparEspacos(linha[indice]));

      const ofertas = [];
      const vistas = new Set();
      for (const coluna of colunasPreco) {
        const preco = converterPreco(linha[coluna.indice]);
        if (preco == null) continue;
        const chave = coluna.km * 100 + coluna.prazo;
        if (vistas.has(chave)) continue;
        vistas.add(chave);
        ofertas.push([coluna.km, coluna.prazo, preco]);
      }
      if (!ofertas.length) continue;
      ofertas.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

      const nome = pegar(colunas.nome);
      const modeloBruto = pegar(colunas.modelo) || pegar(colunas.marca) || nome;
      if (!modeloBruto) continue;

      const versaoBruta = pegar(colunas.versao);
      const pack = pegar(colunas.pack);
      const descricao = limparEspacos(nome || [modeloBruto, versaoBruta, pack].filter(Boolean).join(' · '));
      if (!descricao) continue;

      const { marcaCarro, modelo } = separarMarcaModelo(modeloBruto, marca.marcaPadrao);
      if (!modelo) continue;

      const imagemOriginal = pegar(colunas.imagem);
      const foto = /^https?:\/\//i.test(imagemOriginal) ? await garantirFoto(imagemOriginal) : { imagem: '' };

      const disponivel = lerDisponibilidade(colunas.disp == null ? '' : linha[colunas.disp]);

      let id = `${marca.id}-${slug(marcaCarro)}-${slug(modelo)}-${slug(descricao)}`;
      while (ids.has(id)) id += '-2';
      ids.add(id);

      versoes.push({
        id,
        marcaId: marca.id,
        marcaNome: marca.nome,
        segmento: marca.segmento || 'ambos',
        marcaCarro,
        modelo,
        versao: versaoBruta,
        descricao,
        imagem: foto.imagem,
        disponivel,
        ofertas
      });
      contagemMarca++;
    }

    if (contagemMarca === 0) problemas.push(`${marca.nome}: nenhuma versão lida`);
    console.log(`${marca.nome}: ${contagemMarca} versões`);
  }

  if (problemas.length) {
    console.error('\nFalha ao ler as planilhas (nada foi gravado):');
    for (const p of problemas) console.error(' - ' + p);
    process.exit(1);
  }

  if (!versoes.length) {
    console.error('Nenhuma versão encontrada. Nada foi gravado.');
    process.exit(1);
  }

  versoes.sort((a, b) =>
    a.marcaCarro.localeCompare(b.marcaCarro, 'pt-BR') ||
    a.modelo.localeCompare(b.modelo, 'pt-BR') ||
    a.descricao.localeCompare(b.descricao, 'pt-BR')
  );

  /* ---------- trava contra dado quebrado ---------- */

  let anterior = null;
  try { anterior = JSON.parse(await readFile(SAIDA, 'utf8')); } catch { /* primeiro run */ }

  if (anterior && Array.isArray(anterior.versoes) && anterior.versoes.length) {
    if (versoes.length < anterior.versoes.length * QUEDA_MAXIMA) {
      problemas.push(`total de versões caiu de ${anterior.versoes.length} para ${versoes.length} (mais de 20%)`);
    }
  }

  if (problemas.length) {
    console.error('\nOs dados mudaram de um jeito suspeito (nada foi gravado):');
    for (const p of problemas) console.error(' - ' + p);
    process.exit(1);
  }

  /* ---------- saída ---------- */

  const marcas = MARCAS.filter((m) => versoes.some((v) => v.marcaId === m.id)).map((m) => ({ id: m.id, nome: m.nome }));

  const iguais = !!(anterior && anterior.atualizadoEm && JSON.stringify(anterior.versoes) === JSON.stringify(versoes));
  const atualizadoEm = iguais ? anterior.atualizadoEm : new Date().toISOString();

  const saida = [
    '{',
    `  "atualizadoEm": ${JSON.stringify(atualizadoEm)},`,
    `  "marcas": ${JSON.stringify(marcas)},`,
    '  "versoes": [',
    versoes.map((v) => '    ' + JSON.stringify(v)).join(',\n'),
    '  ]',
    '}',
    ''
  ].join('\n');

  await mkdir(dirname(SAIDA), { recursive: true });
  await writeFile(SAIDA, saida, 'utf8');

  /* ---------- faixa de variações ---------- */

  const variacoes = iguais ? await lerVariacoes() : calcularVariacoes(versoes, anterior);
  const variacoesJson = JSON.stringify({ atualizadoEm, itens: variacoes }, null, 2) + '\n';
  let variacoesAnteriores = null;
  try { variacoesAnteriores = await readFile(SAIDA_VARIACOES, 'utf8'); } catch { /* primeira vez */ }
  if (variacoesAnteriores !== variacoesJson) await writeFile(SAIDA_VARIACOES, variacoesJson, 'utf8');

  const linhasManifesto = Object.keys(manifesto).sort().map((url) => `  ${JSON.stringify(url)}: ${JSON.stringify(manifesto[url])}`);
  await writeFile(MANIFESTO, ['{', linhasManifesto.join(',\n'), '}', ''].join('\n'), 'utf8');

  // remove fotos que não são mais usadas
  const usados = new Set(Object.values(manifesto).map((item) => item.arquivo.replace(`${CAMINHO_FOTOS}/`, '')));
  if (await arquivoExiste(DIR_FOTOS)) {
    for (const nome of await readdir(DIR_FOTOS)) {
      if (!usados.has(nome)) await unlink(join(DIR_FOTOS, nome));
    }
  }

  console.log(`\ndata/planos.json gravado com ${versoes.length} versões e ${marcas.length} marcas.`);
  console.log(`data/fotos.json com ${Object.keys(manifesto).length} fotos espelhadas em ${CAMINHO_FOTOS}/.`);
  if (iguais) console.log('Nenhum dado mudou: carimbo de atualização mantido.');
  if (variacoes.length) {
    console.log('\nMaiores variações da última atualização (faixa do site):');
    for (const item of variacoes) console.log(` - ${item.titulo}: R$ ${item.preco} (${item.variacao}%)`);
  }
  if (avisos.length) {
    console.warn('\nAvisos de foto (essas ficaram sem imagem local):');
    [...new Set(avisos)].forEach((a) => console.warn(' - ' + a));
  }
}

sincronizar().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
