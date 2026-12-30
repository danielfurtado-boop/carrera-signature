(function () {
  'use strict';

  var POR_PAGINA = 12;
  var LIMITE_IMAGEM = 8000;
  var MAX_TENTATIVAS = 3;

  /**
   * Tours 360 disponíveis, por marca|modelo.
   * O vídeo é o material oficial da GWM (media center), exibido inline.
   */
  var TOURS = {
    'Haval|H6': {
      video: 'https://www.gwmmotors.com.br/content/dam/gwm/pages/br/pt/media-center/modelos/gwm-haval-h6-hev2/novos/haval-hev2-360.mp4',
      poster: 'https://www.gwmmotors.com.br/content/dam/gwm/pages/br/pt/media-center/modelos/gwm-haval-h6-hev2/alta-hev2-1.jpg',
      nota: 'Vídeo oficial da GWM, versão HEV2 Flex. Cores e equipamentos podem variar conforme a versão.',
      fonte: 'https://www.gwmmotors.com.br/pt/media-center/modelos/gwm-haval-h6-hev2'
    }
  };

  var moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  var numero = new Intl.NumberFormat('pt-BR');

  function $(sel, raiz) { return (raiz || document).querySelector(sel); }
  function $$(sel, raiz) { return Array.prototype.slice.call((raiz || document).querySelectorAll(sel)); }

  var el = {
    grade: $('#grade'), vazio: $('#vazio'), contagem: $('#contagem'), pills: $('#filtro-marcas'), busca: $('#busca'),
    valorMin: $('#valor-min'), valorMax: $('#valor-max'), verMais: $('#ver-mais'),
    topbar: $('#topbar'), atualizado: $('#atualizado-em'),
    modalPlanos: $('#modal-planos'), planosMarca: $('#planos-marca'), planosTitulo: $('#planos-titulo'),
    seletorVersao: $('#seletor-versao'), abas: $$('.abas [role="tab"]'),
    painelPlano: $('#painel-plano'), painelOrcamento: $('#painel-orcamento'), painelTour: $('#painel-tour'),
    abaTour: $('#aba-tour'), tourConteudo: $('#tour-conteudo'),
    selectKm: $('#select-km'), selectPrazo: $('#select-prazo'),
    precoValor: $('#preco-valor'), precoCondicao: $('#preco-condicao'),
    irFormulario: $('#ir-formulario'),
    orcMin: $('#orc-min'), orcMax: $('#orc-max'), orcLista: $('#orc-lista'), orcOutros: $('#orc-outros'),
    modalForm: $('#modal-formulario'), passosTexto: $('#passos-texto'), passosProgresso: $('#passos-progresso'),
    etapas: $$('.etapa', $('#modal-formulario')),
    elegibilidade: $('#elegibilidade'), negado: $('#negado'), negadoVoltar: $('#negado-voltar'), btnEtapa1: $('#btn-etapa1'),
    btnVoltar2: $('#btn-voltar-2'), btnEtapa2: $('#btn-etapa2'), btnEditarDados: $('#btn-editar-dados'),
    revVersao: $('#rev-versao'), revKm: $('#rev-km'), revPrazo: $('#rev-prazo'), revPreco: $('#rev-preco'), revCondicao: $('#rev-condicao'), revDados: $('#rev-dados'),
    lgpd: $('#lgpd'), erroLgpd: $('#erro-lgpd'), btnEnviar: $('#btn-enviar'), protocolo: $('#protocolo'), btnFim: $('#btn-fim')
  };

  var campos = {
    nome: $('#nome'), email: $('#email'), telefone: $('#telefone'), cidade: $('#cidade'),
    documento: $('#documento'), faixa: $('#faixa'), comprovacao: $('#comprovacao')
  };

  var estado = {
    dados: null, grupos: [], marca: 'todas', busca: '', precoMin: null, precoMax: null, visiveis: POR_PAGINA,
    grupo: null, versaoId: null, km: null, prazo: null, aba: 'plano',
    planoForm: null, travas: 0, tourAtual: null, seg: {}
  };

  function escapar(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtPreco(v) { return moeda.format(v).replace(/\u00a0/g, ' '); }
  function fmtKm(km) { return numero.format(km) + ' km/mês'; }
  function fmtPrazo(p) { return p + ' meses'; }
  function condicao(km, prazo) { return 'em ' + fmtKm(km) + ' e ' + fmtPrazo(prazo); }
  function soDigitos(v) { return String(v || '').replace(/\D/g, ''); }

  /* ---------- dados ---------- */

  function menorOferta(versao) {
    var melhor = null;
    for (var i = 0; i < versao.ofertas.length; i++) {
      var o = versao.ofertas[i];
      if (!melhor || o[2] < melhor.preco || (o[2] === melhor.preco && (o[1] < melhor.prazo || (o[1] === melhor.prazo && o[0] < melhor.km)))) {
        melhor = { km: o[0], prazo: o[1], preco: o[2] };
      }
    }
    return melhor;
  }

  function montarGrupos(versoes) {
    var mapa = {};
    versoes.forEach(function (v) {
      if (!v.disponivel || !v.ofertas || !v.ofertas.length) return;
      var carro = v.marcaCarro || '';
      var nome = v.modelo || 'Modelo';
      var chave = carro + '|' + nome;
      if (!mapa[chave]) {
        mapa[chave] = { chave: chave, marcaCarro: carro, modelo: nome, titulo: (carro ? carro + ' ' : '') + nome, versoes: [] };
      }
      mapa[chave].versoes.push(v);
    });
    var grupos = Object.keys(mapa).map(function (k) { return mapa[k]; });
    grupos.forEach(function (g) {
      g.versoes.forEach(function (v) { v.menor = menorOferta(v); });
      g.versoes.sort(function (a, b) {
        return a.menor.preco - b.menor.preco || a.descricao.localeCompare(b.descricao, 'pt-BR');
      });
      g.versaoMenor = g.versoes[0];
      g.menor = g.versaoMenor.menor;
    });
    grupos.sort(function (a, b) {
      return a.menor.preco - b.menor.preco || a.titulo.localeCompare(b.titulo, 'pt-BR');
    });
    return grupos;
  }

  function carregar() {
    fetch('data/planos.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (dados) {
        estado.dados = dados;
        estado.grupos = montarGrupos(dados.versoes || []);
        if (dados.atualizadoEm) {
          var d = new Date(dados.atualizadoEm);
          el.atualizado.textContent = d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
        } else {
          el.atualizado.textContent = 'aguardando a primeira sincronização';
        }
        montarPills();
        renderizar();
      })
      .catch(function (erro) {
        console.error(erro);
        el.contagem.textContent = '';
        el.grade.innerHTML = '<p class="vazio">Não foi possível carregar os planos agora. Recarregue a página em instantes.</p>';
      });
  }

  function montarPills() {
    var marcas = [];
    estado.grupos.forEach(function (g) {
      if (g.marcaCarro && marcas.indexOf(g.marcaCarro) < 0) marcas.push(g.marcaCarro);
    });
    marcas.sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });

    el.pills.innerHTML = '';
    var todas = document.createElement('button');
    todas.type = 'button';
    todas.className = 'pill';
    todas.textContent = 'Todas';
    todas.dataset.marca = 'todas';
    todas.setAttribute('aria-pressed', 'true');
    el.pills.appendChild(todas);

    marcas.forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pill';
      b.textContent = m;
      b.dataset.marca = m;
      b.setAttribute('aria-pressed', 'false');
      el.pills.appendChild(b);
    });
  }

  function gruposFiltrados() {
    var termo = estado.busca.trim().toLowerCase();
    var min = estado.precoMin;
    var max = estado.precoMax;
    if (min != null && max != null && min > max) { var t = min; min = max; max = t; }
    return estado.grupos.filter(function (g) {
      if (estado.marca !== 'todas' && g.marcaCarro !== estado.marca) return false;
      if (min != null && g.menor.preco < min) return false;
      if (max != null && g.menor.preco > max) return false;
      if (!termo) return true;
      var texto = (g.titulo + ' ' + g.versoes.map(function (v) { return v.descricao; }).join(' ')).toLowerCase();
      return texto.indexOf(termo) >= 0;
    });
  }

  /* ---------- público (pessoa física / jurídica) ---------- */

  /**
   * Como o preço se comporta neste carro:
   *  - 'pf'        só tem preço de pessoa física
   *  - 'pj'        só tem preço de pessoa jurídica
   *  - 'ambos'     PF e PJ têm o mesmo preço (os dois botões ficam acesos e travados)
   *  - 'exclusivo' PF e PJ têm preços separados (escolha fechada, começa em PF)
   */
  function infoSegmento(g) {
    var temAmbos = false;
    var temPf = false;
    var temPj = false;
    g.versoes.forEach(function (v) {
      var s = v.segmento || 'ambos';
      if (s === 'pf') temPf = true;
      else if (s === 'pj') temPj = true;
      else temAmbos = true;
    });

    var dispPf = temAmbos || temPf;
    var dispPj = temAmbos || temPj;

    if (!dispPj) return { modo: 'pf', pf: true, pj: false, dispPf: true, dispPj: false };
    if (!dispPf) return { modo: 'pj', pf: false, pj: true, dispPf: false, dispPj: true };
    if (!temPf && !temPj) return { modo: 'ambos', pf: true, pj: true, dispPf: true, dispPj: true };

    var escolha = estado.seg[g.chave] === 'pj' ? 'pj' : 'pf';
    return { modo: 'exclusivo', pf: escolha === 'pf', pj: escolha === 'pj', dispPf: true, dispPj: true };
  }

  /** Versões que valem para o público selecionado. */
  function versoesDoPublico(g, info) {
    return g.versoes.filter(function (v) {
      var s = v.segmento || 'ambos';
      if (s === 'ambos') return true;
      if (s === 'pf') return info.pf;
      return info.pj;
    });
  }

  function versaoMaisBarata(lista) {
    var melhor = null;
    lista.forEach(function (v) { if (!melhor || v.menor.preco < melhor.menor.preco) melhor = v; });
    return melhor;
  }

  function contarVersoes(lista) {
    var vistas = {};
    lista.forEach(function (v) { vistas[v.descricao] = true; });
    return Object.keys(vistas).length;
  }

  function rotuloPublico(info) {
    if (info.pf && info.pj) return 'Pessoa Física e Pessoa Jurídica';
    return info.pf ? 'Pessoa Física' : 'Pessoa Jurídica';
  }

  /**
   * Carrega uma imagem como o navegador faria num <img> comum, sem mexer em
   * referrer. Cada tentativa tem um prazo: se a imagem não chegar nem falhar
   * em LIMITE_IMAGEM ms, a tentativa é abandonada e outra começa com um
   * parâmetro novo para evitar resposta negativa em cache.
   */
  function carregarFoto(url, aoCarregar, aoFalhar) {
    var tentativa = 0;

    function tentar() {
      tentativa++;
      var atual = url;
      if (tentativa > 1) {
        atual += (url.indexOf('?') >= 0 ? '&' : '?') + 't=' + tentativa + '-' + Date.now();
      }
      var sonda = new Image();
      var encerrado = false;

      function encerrar(ok) {
        if (encerrado) return;
        encerrado = true;
        clearTimeout(relogio);
        if (ok) aoCarregar(sonda);
        else if (tentativa < MAX_TENTATIVAS) tentar();
        else aoFalhar();
      }

      var relogio = setTimeout(function () { encerrar(false); }, LIMITE_IMAGEM);
      sonda.onload = function () { encerrar(true); };
      sonda.onerror = function () { encerrar(false); };
      sonda.src = atual;
    }

    tentar();
  }

  function cartao(g) {
    var info = infoSegmento(g);
    var lista = versoesDoPublico(g, info);
    var v = versaoMaisBarata(lista) || g.versaoMenor;

    var artigo = document.createElement('article');
    artigo.className = 'card';

    var foto = document.createElement('div');
    foto.className = 'card__foto';

    function fotoVazia() {
      foto.innerHTML = '';
      foto.classList.add('card__foto--vazia');
      foto.textContent = g.titulo;
    }

    if (v.imagem) {
      carregarFoto(v.imagem, function (sonda) {
        sonda.alt = g.titulo;
        sonda.className = 'card__foto-img';
        foto.appendChild(sonda);
      }, fotoVazia);
    } else {
      fotoVazia();
    }

    var qtd = contarVersoes(lista);
    var nota = qtd === 1 ? '1 versão disponível' : qtd + ' versões disponíveis';
    var temTour = !!TOURS[g.chave];
    var chave = escapar(g.chave);
    var travado = info.modo !== 'exclusivo';

    function botaoSeg(valor, rotulo) {
      var marcado = valor === 'pf' ? info.pf : info.pj;
      var disponivel = valor === 'pf' ? info.dispPf : info.dispPj;
      var attrs = ' type="button" class="seg" data-seg="' + valor + '" data-chave="' + chave + '" aria-pressed="' + (marcado ? 'true' : 'false') + '"';
      if (!disponivel) attrs += ' disabled';
      else if (travado) attrs += ' style="cursor:default"';
      return '<button' + attrs + '>' + rotulo + '</button>';
    }

    var segmentos =
      '<div class="card__seg" role="group" aria-label="Tipo de cliente">' +
        botaoSeg('pf', 'Pessoa Física') +
        botaoSeg('pj', 'Pessoa Jurídica') +
      '</div>';

    var corpo = document.createElement('div');
    corpo.className = 'card__corpo';
    corpo.innerHTML =
      '<h3 class="card__modelo">' + escapar(g.titulo) + '</h3>' +
      '<p class="card__versao">' + escapar(v.descricao) + '</p>' +
      segmentos +
      '<p class="card__preco">a partir de <strong>' + fmtPreco(v.menor.preco) + '</strong><span>/mês</span></p>' +
      '<div class="card__acoes"><button type="button" class="btn btn--ouro btn--bloco" data-abrir="' + chave + '">Ver planos</button>' +
      (temTour ? '<button type="button" class="card__tour" data-abrir="' + chave + '" data-aba="tour">Ver em 360°</button>' : '') +
      '<span class="card__nota">' + nota + '</span></div>';

    artigo.appendChild(foto);
    artigo.appendChild(corpo);
    return artigo;
  }

  function renderizar() {
    var lista = gruposFiltrados();
    el.grade.innerHTML = '';
    el.vazio.hidden = lista.length > 0;
    var totalVersoes = lista.reduce(function (s, g) { return s + g.versoes.length; }, 0);
    el.contagem.textContent = lista.length + (lista.length === 1 ? ' modelo' : ' modelos') + ' · ' + totalVersoes + (totalVersoes === 1 ? ' versão disponível' : ' versões disponíveis');

    var visiveis = lista.slice(0, estado.visiveis);
    visiveis.forEach(function (g) { el.grade.appendChild(cartao(g)); });

    var restantes = lista.length - visiveis.length;
    var caixaMais = el.verMais.parentNode;
    caixaMais.hidden = restantes <= 0;
    if (restantes > 0) el.verMais.textContent = 'Ver mais modelos (+' + restantes + ')';
  }

  /* ---------- modais ---------- */

  function abrirModal(modal) {
    if (!modal.hidden) return;
    modal.hidden = false;
    estado.travas++;
    if (estado.travas === 1) {
      var barra = window.innerWidth - document.documentElement.clientWidth;
      document.documentElement.style.setProperty('--barra-rolagem', (barra > 0 ? barra : 0) + 'px');
      document.documentElement.classList.add('modal-aberto');
    }
    var caixa = modal.querySelector('.modal__caixa');
    if (caixa) caixa.focus({ preventScroll: true });
  }

  function fecharModal(modal) {
    if (modal.hidden) return;
    modal.hidden = true;
    estado.travas = Math.max(0, estado.travas - 1);
    if (estado.travas === 0) document.documentElement.classList.remove('modal-aberto');
    var video = el.tourConteudo.querySelector('video');
    if (video && !video.paused) video.pause();
  }

  [el.modalPlanos, el.modalForm].forEach(function (modal) {
    $$('[data-fechar]', modal).forEach(function (b) {
      b.addEventListener('click', function () { fecharModal(modal); });
    });
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!el.modalForm.hidden) { fecharModal(el.modalForm); return; }
      if (!el.modalPlanos.hidden) { fecharModal(el.modalPlanos); return; }
    }
    if (e.key === 'Tab') {
      var aberto = !el.modalForm.hidden ? el.modalForm : (!el.modalPlanos.hidden ? el.modalPlanos : null);
      if (!aberto) return;
      var focaveis = $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])', aberto).filter(function (n) { return n.offsetParent !== null; });
      if (!focaveis.length) return;
      var primeiro = focaveis[0], ultimo = focaveis[focaveis.length - 1];
      if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
    }
  });

  /* ---------- painel de planos ---------- */

  function versaoAtual() {
    var g = estado.grupo;
    if (!g) return null;
    var lista = g.ativas || g.versoes;
    return lista.filter(function (v) { return v.id === estado.versaoId; })[0] || lista[0];
  }
  function kmsDaVersao(v) {
    var set = {};
    v.ofertas.forEach(function (o) { set[o[0]] = true; });
    return Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
  }
  function prazosDaVersao(v, km) {
    return v.ofertas.filter(function (o) { return o[0] === km; }).map(function (o) { return o[1]; }).sort(function (a, b) { return a - b; });
  }
  function precoDe(v, km, prazo) {
    var achou = v.ofertas.filter(function (o) { return o[0] === km && o[1] === prazo; })[0];
    return achou ? achou[2] : null;
  }

  function rotuloVersao(v, g) {
    var lista = (g && g.ativas) || (g && g.versoes) || [];
    var iguais = lista.filter(function (x) { return x.descricao === v.descricao; }).length;
    return v.descricao + (iguais > 1 ? ' · ' + v.marcaNome : '');
  }

  function montarSeletorVersao() {
    var g = estado.grupo;
    var lista = g.ativas || g.versoes;
    el.seletorVersao.innerHTML = lista.map(function (v) {
      return '<option value="' + escapar(v.id) + '">' + escapar(rotuloVersao(v, g)) + ' · a partir de ' + fmtPreco(v.menor.preco) + '/mês</option>';
    }).join('');
    el.seletorVersao.value = estado.versaoId;
  }

  function montarOpcoesPlano() {
    var v = versaoAtual();
    if (!v) return;
    var kms = kmsDaVersao(v);
    if (kms.indexOf(estado.km) < 0) estado.km = kms[0];
    el.selectKm.innerHTML = kms.map(function (k) { return '<option value="' + k + '">' + fmtKm(k) + '</option>'; }).join('');
    el.selectKm.value = String(estado.km);
    var prazos = prazosDaVersao(v, estado.km);
    if (prazos.indexOf(estado.prazo) < 0) estado.prazo = prazos[0];
    el.selectPrazo.innerHTML = prazos.map(function (p) { return '<option value="' + p + '">' + fmtPrazo(p) + '</option>'; }).join('');
    el.selectPrazo.value = String(estado.prazo);
    var preco = precoDe(v, estado.km, estado.prazo);
    el.precoValor.textContent = preco ? fmtPreco(preco) + '/mês' : '—';
    el.precoCondicao.textContent = 'Plano de ' + fmtKm(estado.km) + ' por ' + fmtPrazo(estado.prazo);
  }

  function abrirAba(nome) {
    if (nome === 'tour' && el.abaTour.hidden) nome = 'plano';
    estado.aba = nome;
    el.abas.forEach(function (b) { b.setAttribute('aria-selected', b.dataset.aba === nome ? 'true' : 'false'); });
    el.painelPlano.hidden = nome !== 'plano';
    el.painelOrcamento.hidden = nome !== 'orcamento';
    el.painelTour.hidden = nome !== 'tour';
    if (nome === 'orcamento') renderizarOrcamento();
    if (nome === 'tour') {
      var video = el.tourConteudo.querySelector('video');
      if (video) {
        var p = video.play();
        if (p && p.catch) p.catch(function () {});
      }
    }
  }

  function montarTour(g) {
    var tour = TOURS[g.chave];
    el.abaTour.hidden = !tour;
    if (!tour) {
      el.painelTour.hidden = true;
      if (estado.aba === 'tour') estado.aba = 'plano';
      return;
    }
    if (estado.tourAtual === g.chave) return;
    estado.tourAtual = g.chave;

    var video = document.createElement('video');
    video.className = 'tour__video';
    video.src = tour.video;
    video.poster = tour.poster;
    video.controls = true;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'none';
    video.setAttribute('playsinline', '');
    video.setAttribute('aria-label', 'Tour 360 do ' + g.titulo);

    var nota = document.createElement('p');
    nota.className = 'tour__nota';
    nota.textContent = tour.nota;

    var link = document.createElement('a');
    link.className = 'tour__link';
    link.href = tour.fonte;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'Ver mais fotos e vídeos no media center da GWM';

    el.tourConteudo.innerHTML = '';
    el.tourConteudo.appendChild(video);
    el.tourConteudo.appendChild(nota);
    el.tourConteudo.appendChild(link);
  }

  function renderizarOrcamento() {
    var v = versaoAtual();
    if (!v) return;
    var min = el.orcMin.value.trim() === '' ? null : Number(el.orcMin.value);
    var max = el.orcMax.value.trim() === '' ? null : Number(el.orcMax.value);
    if (min != null && !isFinite(min)) min = null;
    if (max != null && !isFinite(max)) max = null;
    if (min != null && max != null && min > max) { var t = min; min = max; max = t; }

    if (min == null && max == null) {
      el.orcLista.innerHTML = '<p class="aviso-vazio">Digite um valor mínimo ou máximo para ver as combinações.</p>';
      el.orcOutros.innerHTML = '<p class="aviso-vazio">Informe uma faixa para ver outros modelos.</p>';
      return;
    }

    var lista = v.ofertas.filter(function (o) {
      return (min == null || o[2] >= min) && (max == null || o[2] <= max);
    }).sort(function (a, b) { return a[2] - b[2]; });

    if (!lista.length) {
      el.orcLista.innerHTML = '<p class="aviso-vazio">Esse carro começa em ' + fmtPreco(v.menor.preco) + '/mês, ' + condicao(v.menor.km, v.menor.prazo) + '.</p>';
    } else {
      el.orcLista.innerHTML = '<div class="combos">' + lista.map(function (o) {
        return '<button type="button" class="combo" data-km="' + o[0] + '" data-prazo="' + o[1] + '">' +
          '<span class="combo__info">' + fmtKm(o[0]) + ' · ' + fmtPrazo(o[1]) + '</span>' +
          '<span class="combo__preco">' + fmtPreco(o[2]) + '/mês</span></button>';
      }).join('') + '</div>';
    }

    var outros = estado.grupos.filter(function (g) {
      if (g.chave === estado.grupo.chave) return false;
      return (min == null || g.menor.preco >= min) && (max == null || g.menor.preco <= max);
    }).sort(function (a, b) { return a.menor.preco - b.menor.preco; });

    if (!outros.length) {
      el.orcOutros.innerHTML = '<p class="aviso-vazio">Nenhum outro modelo cai nessa faixa.</p>';
    } else {
      var mostrados = outros.slice(0, 8);
      el.orcOutros.innerHTML = '<div class="combos">' + mostrados.map(function (g) {
        return '<button type="button" class="combo" data-abrir="' + escapar(g.chave) + '">' +
          '<span class="combo__info"><strong>' + escapar(g.titulo) + '</strong><br><small>' + condicao(g.menor.km, g.menor.prazo) + '</small></span>' +
          '<span class="combo__preco">' + fmtPreco(g.menor.preco) + '/mês</span></button>';
      }).join('') + '</div>' + (outros.length > mostrados.length ? '<p class="aviso-vazio">Mais ' + (outros.length - mostrados.length) + ' modelos nessa faixa.</p>' : '');
    }
  }

  function abrirPlanos(chave, abaInicial) {
    var g = estado.grupos.filter(function (x) { return x.chave === chave; })[0];
    if (!g) return;
    var info = infoSegmento(g);
    var lista = versoesDoPublico(g, info);
    if (!lista.length) lista = g.versoes;
    g.ativas = lista;
    g.publico = rotuloPublico(info);

    estado.grupo = g;
    estado.versaoId = (versaoMaisBarata(lista) || g.versaoMenor).id;
    estado.km = g.menor.km;
    estado.prazo = g.menor.prazo;
    el.planosMarca.textContent = 'Carrera Signature · ' + g.publico;
    el.planosTitulo.textContent = g.titulo;
    montarSeletorVersao();
    montarOpcoesPlano();
    el.orcMin.value = '';
    el.orcMax.value = '';
    montarTour(g);
    abrirAba(abaInicial === 'tour' && !el.abaTour.hidden ? 'tour' : 'plano');
    abrirModal(el.modalPlanos);
  }

  el.grade.addEventListener('click', function (e) {
    var seg = e.target.closest('[data-seg]');
    if (seg) {
      if (seg.disabled) return;
      var g = estado.grupos.filter(function (x) { return x.chave === seg.dataset.chave; })[0];
      if (!g) return;
      var info = infoSegmento(g);
      if (info.modo !== 'exclusivo') return;
      var alvo = seg.dataset.seg;
      if (estado.seg[g.chave] === alvo) return;
      estado.seg[g.chave] = alvo;
      renderizar();
      return;
    }
    var b = e.target.closest('[data-abrir]');
    if (b) abrirPlanos(b.dataset.abrir, b.dataset.aba || null);
  });

  el.seletorVersao.addEventListener('change', function () {
    estado.versaoId = el.seletorVersao.value;
    var v = versaoAtual();
    estado.km = v.menor.km;
    estado.prazo = v.menor.prazo;
    montarOpcoesPlano();
    if (estado.aba === 'orcamento') renderizarOrcamento();
  });

  el.selectKm.addEventListener('change', function () {
    estado.km = Number(el.selectKm.value);
    montarOpcoesPlano();
  });

  el.selectPrazo.addEventListener('change', function () {
    estado.prazo = Number(el.selectPrazo.value);
    montarOpcoesPlano();
  });

  el.abas.forEach(function (b) {
    b.addEventListener('click', function () { abrirAba(b.dataset.aba); });
  });

  el.orcMin.addEventListener('input', renderizarOrcamento);
  el.orcMax.addEventListener('input', renderizarOrcamento);

  el.orcLista.addEventListener('click', function (e) {
    var b = e.target.closest('.combo');
    if (!b) return;
    estado.km = Number(b.dataset.km);
    estado.prazo = Number(b.dataset.prazo);
    montarOpcoesPlano();
    abrirAba('plano');
  });

  el.orcOutros.addEventListener('click', function (e) {
    var b = e.target.closest('[data-abrir]');
    if (b) abrirPlanos(b.dataset.abrir);
  });

  /* ---------- formulário ---------- */

  var FAIXAS = {
    pf: ['Até R$ 5 mil mensais', 'De R$ 5 mil a R$ 10 mil mensais', 'De R$ 10 mil a R$ 20 mil mensais', 'De R$ 20 mil a R$ 40 mil mensais', 'Acima de R$ 40 mil mensais'],
    pj: ['Até R$ 20 mil por mês', 'De R$ 20 mil a R$ 50 mil por mês', 'De R$ 50 mil a R$ 100 mil por mês', 'De R$ 100 mil a R$ 200 mil por mês', 'Acima de R$ 200 mil por mês']
  };
  var COMPROVACOES = {
    pf: ['Holerite', 'Extrato bancário', 'Declaração de IRPF', 'Prefiro combinar com o consultor'],
    pj: ['Faturamento PJ (notas ou DRE)', 'Extrato bancário', 'Declaração de IRPF', 'Prefiro combinar com o consultor']
  };

  function tipoDoc() {
    var marcado = $('input[name="tipo-doc"]:checked', el.modalForm);
    return marcado ? marcado.value : 'pf';
  }

  function atualizarTipoDoc() {
    var tipo = tipoDoc();
    $('#doc-label').textContent = tipo === 'pf' ? 'CPF' : 'CNPJ';
    $('#faixa-label').textContent = tipo === 'pf' ? 'Faixa salarial' : 'Faixa de faturamento';
    campos.documento.placeholder = tipo === 'pf' ? '000.000.000-00' : '00.000.000/0000-00';
    var faixaAtual = campos.faixa.value;
    campos.faixa.innerHTML = '<option value="">Selecione</option>' + FAIXAS[tipo].map(function (f) { return '<option>' + f + '</option>'; }).join('');
    if (faixaAtual && FAIXAS[tipo].indexOf(faixaAtual) >= 0) campos.faixa.value = faixaAtual;
    var compAtual = campos.comprovacao.value;
    campos.comprovacao.innerHTML = '<option value="">Selecione</option>' + COMPROVACOES[tipo].map(function (f) { return '<option>' + f + '</option>'; }).join('');
    if (compAtual && COMPROVACOES[tipo].indexOf(compAtual) >= 0) campos.comprovacao.value = compAtual;
    campos.documento.value = '';
  }

  function mascaraTelefone(valor) {
    var d = soDigitos(valor).slice(0, 11);
    if (d.length <= 2) return d.length ? '(' + d : '';
    if (d.length <= 6) return '(' + d.slice(0, 2) + ') ' + d.slice(2);
    if (d.length <= 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
    return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
  }
  function mascaraCpf(valor) {
    var d = soDigitos(valor).slice(0, 11);
    var s = d;
    if (d.length > 3) s = d.slice(0, 3) + '.' + d.slice(3);
    if (d.length > 6) s = d.slice(0, 3) + '.' + d.slice(3, 6) + '.' + d.slice(6);
    if (d.length > 9) s = d.slice(0, 3) + '.' + d.slice(3, 6) + '.' + d.slice(6, 9) + '-' + d.slice(9);
    return s;
  }
  function mascaraCnpj(valor) {
    var d = soDigitos(valor).slice(0, 14);
    var s = d;
    if (d.length > 2) s = d.slice(0, 2) + '.' + d.slice(2);
    if (d.length > 5) s = d.slice(0, 2) + '.' + d.slice(2, 5) + '.' + d.slice(5);
    if (d.length > 8) s = d.slice(0, 2) + '.' + d.slice(2, 5) + '.' + d.slice(5, 8) + '/' + d.slice(8);
    if (d.length > 12) s = d.slice(0, 2) + '.' + d.slice(2, 5) + '.' + d.slice(5, 8) + '/' + d.slice(8, 12) + '-' + d.slice(12);
    return s;
  }
  function cpfValido(d) {
    if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
    for (var t = 9; t < 11; t++) {
      var soma = 0;
      for (var i = 0; i < t; i++) soma += Number(d[i]) * (t + 1 - i);
      var dig = ((soma * 10) % 11) % 10;
      if (dig !== Number(d[t])) return false;
    }
    return true;
  }
  function cnpjValido(d) {
    if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
    function calc(base) {
      var peso = base.length - 7, soma = 0;
      for (var i = 0; i < base.length; i++) {
        soma += Number(base[i]) * peso--;
        if (peso < 2) peso = 9;
      }
      var r = soma % 11;
      return r < 2 ? 0 : 11 - r;
    }
    var d1 = calc(d.slice(0, 12));
    var d2 = calc(d.slice(0, 12) + d1);
    return d[12] === String(d1) && d[13] === String(d2);
  }

  function mostrarErro(nome, msg) {
    var p = $('[data-erro="' + nome + '"]', el.modalForm);
    if (!p) return;
    p.textContent = msg || '';
    p.hidden = !msg;
  }

  function validarEtapa2() {
    var ok = true;
    var tipo = tipoDoc();
    if (campos.nome.value.trim().length < 3) { mostrarErro('nome', 'Informe seu nome completo.'); ok = false; } else mostrarErro('nome', '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(campos.email.value.trim())) { mostrarErro('email', 'Informe um e-mail válido.'); ok = false; } else mostrarErro('email', '');
    if (soDigitos(campos.telefone.value).length < 10) { mostrarErro('telefone', 'Informe o DDD e o número.'); ok = false; } else mostrarErro('telefone', '');
    if (campos.cidade.value.trim().length < 2) { mostrarErro('cidade', 'Informe sua cidade.'); ok = false; } else mostrarErro('cidade', '');
    var doc = soDigitos(campos.documento.value);
    if (tipo === 'pf') {
      if (!cpfValido(doc)) { mostrarErro('documento', 'CPF inválido.'); ok = false; } else mostrarErro('documento', '');
    } else {
      if (!cnpjValido(doc)) { mostrarErro('documento', 'CNPJ inválido.'); ok = false; } else mostrarErro('documento', '');
    }
    if (!campos.faixa.value) { mostrarErro('faixa', 'Escolha uma faixa.'); ok = false; } else mostrarErro('faixa', '');
    if (!campos.comprovacao.value) { mostrarErro('comprovacao', 'Escolha o tipo de comprovação.'); ok = false; } else mostrarErro('comprovacao', '');
    return ok;
  }

  function avaliarEtapa1() {
    var marcado = $('input[name="usa-app"]:checked', el.modalForm);
    var escolha = marcado ? marcado.value : null;
    if (escolha === 'sim') {
      el.negado.hidden = false;
      el.btnEtapa1.disabled = true;
      return;
    }
    el.negado.hidden = true;
    el.btnEtapa1.disabled = !(escolha === 'nao' && el.elegibilidade.checked);
  }

  function versaoDoPlano(id) {
    var p = estado.planoForm;
    var lista = p.versoes || p.grupo.versoes;
    return lista.filter(function (v) { return v.id === id; })[0] || lista[0];
  }

  function montarRevOpcoes() {
    var p = estado.planoForm;
    var v = versaoDoPlano(p.versaoId);
    var kms = kmsDaVersao(v);
    if (kms.indexOf(p.km) < 0) p.km = kms[0];
    el.revKm.innerHTML = kms.map(function (k) { return '<option value="' + k + '">' + fmtKm(k) + '</option>'; }).join('');
    el.revKm.value = String(p.km);
    var prazos = prazosDaVersao(v, p.km);
    if (prazos.indexOf(p.prazo) < 0) p.prazo = prazos[0];
    el.revPrazo.innerHTML = prazos.map(function (x) { return '<option value="' + x + '">' + fmtPrazo(x) + '</option>'; }).join('');
    el.revPrazo.value = String(p.prazo);
    var preco = precoDe(v, p.km, p.prazo);
    el.revPreco.textContent = preco ? fmtPreco(preco) + '/mês' : '—';
    el.revCondicao.textContent = fmtKm(p.km) + ' por ' + fmtPrazo(p.prazo);
  }

  function renderizarDados() {
    var tipo = tipoDoc();
    var linhas = [
      ['Nome', campos.nome.value.trim()],
      ['E-mail', campos.email.value.trim()],
      ['Telefone', campos.telefone.value],
      ['Cidade', campos.cidade.value.trim()],
      [tipo === 'pf' ? 'CPF' : 'CNPJ', campos.documento.value],
      [tipo === 'pf' ? 'Faixa salarial' : 'Faixa de faturamento', campos.faixa.value],
      ['Comprovação', campos.comprovacao.value]
    ];
    el.revDados.innerHTML = linhas.map(function (l) {
      return '<dt>' + escapar(l[0]) + '</dt><dd>' + escapar(l[1] || '—') + '</dd>';
    }).join('');
  }

  function irParaEtapa(n) {
    el.etapas.forEach(function (sec) {
      sec.hidden = String(sec.dataset.etapa) !== String(n);
    });
    var rolo = el.modalForm.querySelector('.modal__rolo');
    if (rolo) rolo.scrollTop = 0;
    if (n === 'sucesso') {
      el.passosTexto.textContent = 'Aviso registrado';
      el.passosProgresso.style.width = '100%';
      return;
    }
    el.passosTexto.textContent = 'Etapa ' + n + ' de 3';
    el.passosProgresso.style.width = (n / 3 * 100) + '%';
    if (n === 2) {
      if (!campos.faixa.options.length) atualizarTipoDoc();
    }
    if (n === 3) {
      var p = estado.planoForm;
      var lista = p.versoes || p.grupo.versoes;
      el.revVersao.innerHTML = lista.map(function (v) {
        return '<option value="' + escapar(v.id) + '">' + escapar(rotuloVersao(v, p.grupo)) + '</option>';
      }).join('');
      el.revVersao.value = p.versaoId;
      montarRevOpcoes();
      renderizarDados();
    }
  }

  function resetarFormulario() {
    Object.keys(campos).forEach(function (k) { campos[k].value = ''; });
    campos.faixa.innerHTML = '';
    campos.comprovacao.innerHTML = '';
    $$('input[name="usa-app"]', el.modalForm).forEach(function (r) { r.checked = false; });
    el.elegibilidade.checked = false;
    el.btnEtapa1.disabled = true;
    el.negado.hidden = true;
    el.lgpd.checked = false;
    el.erroLgpd.hidden = true;
    $$('.erro', el.modalForm).forEach(function (p) { p.hidden = true; p.textContent = ''; });
    var pf = $('input[name="tipo-doc"][value="pf"]', el.modalForm);
    if (pf) pf.checked = true;
    atualizarTipoDoc();
  }

  function abrirFormulario() {
    estado.planoForm = {
      grupo: estado.grupo,
      versoes: estado.grupo.ativas || estado.grupo.versoes,
      versaoId: estado.versaoId,
      km: estado.km,
      prazo: estado.prazo
    };
    fecharModal(el.modalPlanos);
    resetarFormulario();
    irParaEtapa(1);
    abrirModal(el.modalForm);
  }

  el.irFormulario.addEventListener('click', abrirFormulario);

  $$('input[name="usa-app"]', el.modalForm).forEach(function (r) { r.addEventListener('change', avaliarEtapa1); });
  el.elegibilidade.addEventListener('change', avaliarEtapa1);
  el.negadoVoltar.addEventListener('click', function () {
    var nao = $('input[name="usa-app"][value="nao"]', el.modalForm);
    if (nao) nao.checked = true;
    avaliarEtapa1();
  });
  el.btnEtapa1.addEventListener('click', function () { irParaEtapa(2); });
  el.btnVoltar2.addEventListener('click', function () { irParaEtapa(1); });
  el.btnEtapa2.addEventListener('click', function () { if (validarEtapa2()) irParaEtapa(3); });
  el.btnEditarDados.addEventListener('click', function () { irParaEtapa(2); });

  $$('input[name="tipo-doc"]', el.modalForm).forEach(function (r) {
    r.addEventListener('change', function () { atualizarTipoDoc(); });
  });

  campos.telefone.addEventListener('input', function () {
    campos.telefone.value = mascaraTelefone(campos.telefone.value);
  });
  campos.documento.addEventListener('input', function () {
    campos.documento.value = tipoDoc() === 'pf' ? mascaraCpf(campos.documento.value) : mascaraCnpj(campos.documento.value);
  });

  el.revVersao.addEventListener('change', function () {
    estado.planoForm.versaoId = el.revVersao.value;
    montarRevOpcoes();
  });
  el.revKm.addEventListener('change', function () {
    estado.planoForm.km = Number(el.revKm.value);
    montarRevOpcoes();
  });
  el.revPrazo.addEventListener('change', function () {
    estado.planoForm.prazo = Number(el.revPrazo.value);
    montarRevOpcoes();
  });

  el.btnEnviar.addEventListener('click', function () {
    if (!el.lgpd.checked) {
      el.erroLgpd.hidden = false;
      el.lgpd.focus();
      return;
    }
    el.erroLgpd.hidden = true;
    var ano = new Date().getFullYear();
    el.protocolo.textContent = 'SIG-' + ano + '-' + String(Math.floor(Math.random() * 9000) + 1000);
    irParaEtapa('sucesso');
  });

  el.btnFim.addEventListener('click', function () { fecharModal(el.modalForm); });

  /* ---------- filtros e topo ---------- */

  function aplicarFiltro() {
    estado.visiveis = POR_PAGINA;
    renderizar();
  }

  el.pills.addEventListener('click', function (e) {
    var b = e.target.closest('.pill');
    if (!b) return;
    estado.marca = b.dataset.marca;
    $$('.pill', el.pills).forEach(function (p) { p.setAttribute('aria-pressed', p === b ? 'true' : 'false'); });
    aplicarFiltro();
  });

  el.busca.addEventListener('input', function () {
    estado.busca = el.busca.value;
    aplicarFiltro();
  });

  function lerValor(input) {
    if (String(input.value).trim() === '') return null;
    var n = Number(input.value);
    return isFinite(n) ? n : null;
  }
  el.valorMin.addEventListener('input', function () {
    estado.precoMin = lerValor(el.valorMin);
    aplicarFiltro();
  });
  el.valorMax.addEventListener('input', function () {
    estado.precoMax = lerValor(el.valorMax);
    aplicarFiltro();
  });

  el.verMais.addEventListener('click', function () {
    estado.visiveis += POR_PAGINA;
    renderizar();
  });

  function aoRolar() {
    el.topbar.classList.toggle('topbar--rolou', window.scrollY > 24);
  }
  window.addEventListener('scroll', aoRolar, { passive: true });
  aoRolar();

  carregar();
})();
