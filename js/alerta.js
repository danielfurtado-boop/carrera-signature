(function () {
  'use strict';

  var moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

  var faixa = document.getElementById('alerta-preco');
  var itens = document.getElementById('alerta-preco-itens');
  if (!faixa || !itens) return;

  function escapar(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtPreco(v) { return moeda.format(v).replace(/\u00a0/g, ' '); }

  fetch('data/variacoes.json', { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (dados) {
      var lista = (dados && dados.itens) || [];
      if (!lista.length) { faixa.hidden = true; return; }
      itens.innerHTML = lista.map(function (item) {
        return '<span class="alerta-preco__item"><strong>' + escapar(item.titulo) + '</strong> a partir de <strong>' + fmtPreco(item.preco) + '</strong>/mês</span>';
      }).join('');
      faixa.hidden = false;
    })
    .catch(function () { faixa.hidden = true; });
})();
