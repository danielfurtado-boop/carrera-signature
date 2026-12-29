#!/usr/bin/env node
/**
 * Sincroniza as planilhas de planos (Google Sheets) e gera data/planos.json.
 *
 * A foto de cada carro é a própria URL da coluna `imagem` da planilha.
 * Uso: node scripts/sync.mjs   (Node 18+, sem dependências externas)
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const SAIDA = join(RAIZ, 'data', 'planos.json');

/** marcaPadrao é usada quando não dá para descobrir a marca no texto. */
const MARCAS = [
  { id: 'vw-pf', nome: 'Volkswagen PF', marcaPadrao: 'Volkswagen', planilha: '1PfEemQ0vJ4TlS-q-x9hfU-IK1AqUVPun8It_Wi7pzgE', gid: '2034069788' },
  { id: 'vw-pj', nome: 'Volkswagen PJ', marcaPadrao: 'Volkswagen', planilha: '1puuB21uOsC8-UXe4MpuGE_oSpgyj-tyoihT6u68InMk', gid: '0' },
  { id: 'arval', nome: 'Arval', marcaPadrao: 'Audi', planilha: '12fxyRpNCbUB73I5-rjCEs3d_tpg0gYw0Ihd87KiCWOg', gid: '691004799' },
  { id: 'assine-car', nome: 'Assine Car', marcaPadrao: '', planilha: '1l6exo6brmYVMm-16zhIt7MDiJp7YxGrGZd2-kYk4a7k', gid: '1489579420' },
  { id: 'gac', nome: 'GAC', marcaPadrao: 'GAC', planilha: '1xvD_QyO9opePn2X-Z2fHZGySOPm9AgQ7EbUcwoddjPo', gid: '676006877' },
  { id: 'gm-fleet', nome: 'GM Fleet', marcaPadrao: 'Chevrolet', planilha: '1AZiK2C7FjZ_-lNSJ-3fICfWB7hzRnEU8a_WCGgmubak', gid: '1332991446' },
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

async function sincronizar() {
  const versoes = [];
  const problemas = [];
  const ids = new Set();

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

      const imagem = pegar(colunas.imagem);
      const disponivel = lerDisponibilidade(colunas.disp == null ? '' : linha[colunas.disp]);

      let id = `${marca.id}-${slug(marcaCarro)}-${slug(modelo)}-${slug(descricao)}`;
      while (ids.has(id)) id += '-2';
      ids.add(id);

      versoes.push({
        id,
        marcaId: marca.id,
        marcaNome: marca.nome,
        marcaCarro,
        modelo,
        versao: versaoBruta,
        descricao,
        imagem: /^https?:\/\//i.test(imagem) ? imagem : '',
        disponivel,
        ofertas
      });
      contagemMarca++;
    }
    console.log(`${marca.nome}: ${contagemMarca} versões`);
  }

  if (problemas.length) {
    console.error('\nFalha ao ler algumas planilhas (nada foi gravado):');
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

  const marcas = MARCAS.filter((m) => versoes.some((v) => v.marcaId === m.id)).map((m) => ({ id: m.id, nome: m.nome }));
  const atualizadoEm = new Date().toISOString();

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
  console.log(`\ndata/planos.json gravado com ${versoes.length} versões e ${marcas.length} marcas.`);
}

sincronizar().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
