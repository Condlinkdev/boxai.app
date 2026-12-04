// /vendas (27/11/2026): o formulário "Peça o seu kit, a troca ou a loja nova" envia o pedido ao /api/lead do assistente do site
// no formato do montador (origem 'montador'), que avisa a equipe por e-mail (suporte@ → Zendesk).
// O kit e a quantidade vão em `modulos`, `tvs` e nas UTMs (utm_source=vendas, utm_content=resumo do pedido).
// v3: Kit 1 e Kit 2 (Completo; era o Kit 3 até 28/11) na vitrine; "p" = parceiro Onii ou MQ pedindo a troca ou a loja nova (card #51).
(function () {
  // Botão ▶ nas TVs do Kit 2 (Completo): toca a frase gravada com a voz das TVs (pacote base, card #130). Só ao clicar.
  var audio = null, botaoAtual = null;
  function parar() {
    if (audio) { audio.pause(); audio = null; }
    if (botaoAtual) {
      botaoAtual.classList.remove('tocando'); botaoAtual.textContent = '▶';
      var fig = botaoAtual.closest('figure'); if (fig) fig.classList.remove('falando');
      botaoAtual = null;
    }
  }
  document.querySelectorAll('.vplay').forEach(function (b) {
    b.addEventListener('click', function () {
      var mesmo = botaoAtual === b; parar(); if (mesmo) return;
      audio = new Audio(b.getAttribute('data-audio')); botaoAtual = b;
      b.classList.add('tocando'); b.textContent = '■';
      var fig = b.closest('figure'); if (fig) fig.classList.add('falando');
      audio.addEventListener('ended', parar);
      audio.play().catch(parar);
    });
  });

  var f = document.getElementById('vform'); if (!f) return;
  var API = 'https://assistente-site.condlink.com.br/api/lead';
  var KITS = {
    'a': { nome: 'Kit 3 · Controle de acesso Condlink (proposta)', modulos: ['Acesso Facial'] },
    '1': { nome: 'Kit 1 · Imagens, Publicidades e Anúncios', modulos: ['Multimídia'] },
    '3': { nome: 'Kit 2 · Completo: Comunicação + acesso facial', modulos: ['Acesso Facial Multimídia Comunica'] },
    'p': { nome: 'Parceiro: troca ou loja nova', modulos: ['Acesso Facial Multimídia Comunica'] }
  };
  var NOMES = { kit: 'o que você quer', qtd: 'a quantidade', nome: 'o seu nome', empresa: 'a loja ou empresa', segmento: 'o tipo de negócio',
    cidade: 'a cidade', whatsapp: 'o WhatsApp com DDD', email: 'o e-mail', tvs: 'a quantidade', locais: 'a quantidade',
    atual: 'o equipamento de hoje', parceiro: 'o parceiro' };
  var erro = document.getElementById('verro'), ok = document.getElementById('vok'), botao = f.querySelector('button[type=submit]');
  var rotuloQtd = document.getElementById('vqtd-rotulo');
  var requestId = null, enviando = false;

  function ajustarParceiro() {
    var p = f.elements.kit.value === 'p';
    document.querySelectorAll('.vso-parceiro').forEach(function (l) { l.hidden = !p; });
    if (rotuloQtd) rotuloQtd.textContent = p ? 'Quantas TVs na loja' : 'Quantidade';
  }
  f.elements.kit.addEventListener('change', ajustarParceiro);
  // Botões "Solicitar" dos kits e da trilha do parceiro: já chegam com a escolha feita.
  document.querySelectorAll('.vpedir').forEach(function (a) {
    a.addEventListener('click', function () { f.elements.kit.value = a.getAttribute('data-kit'); ajustarParceiro(); });
  });

  function uuid() {
    var c = window.crypto;
    if (c && c.randomUUID) return c.randomUUID();
    var b = c.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function mostraErro(campos) {
    var lista = campos.map(function (c) { return NOMES[c] || c; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    erro.textContent = 'Confira ' + lista.join(', ') + '.'; erro.hidden = false; ok.hidden = true;
  }
  f.addEventListener('input', function () { requestId = null; });

  // Máscara do WhatsApp, a mesma do "Fale com a gente" da home (dist/contato.js), card #56:
  // (11) 91234-5678, +55 opcional, e o cursor fica no lugar certo ao digitar e ao apagar.
  function formatarFone(valor) {
    var digitos = valor.replace(/\D/g, '');
    var pais = valor.trim().indexOf('+55') === 0 || (digitos.length > 11 && digitos.indexOf('55') === 0);
    if (pais) digitos = digitos.slice(2);
    digitos = digitos.slice(0, 11);
    var prefixo = pais ? '+55 ' : '';
    if (!digitos) return pais ? '+55' : '';
    if (digitos.length <= 2) return prefixo + '(' + digitos;
    var local = digitos.slice(2), corte = digitos.length > 10 ? 5 : 4;
    return prefixo + '(' + digitos.slice(0, 2) + ') ' + local.slice(0, corte) + (local.length > corte ? '-' + local.slice(corte) : '');
  }
  var foneCampo = f.elements.whatsapp, foneAnterior = foneCampo ? foneCampo.value : '';
  if (foneCampo) foneCampo.addEventListener('input', function (event) {
    var bruto = foneCampo.value;
    var cursor = foneCampo.selectionStart == null ? bruto.length : foneCampo.selectionStart;
    var digitosAntes = bruto.slice(0, cursor).replace(/\D/g, '').length;
    if (event.inputType === 'deleteContentBackward' && bruto.replace(/\D/g, '').length === foneAnterior.replace(/\D/g, '').length && digitosAntes > 0) {
      // Revisão da Nandini (#57): com "+55" na frente, apagar um separador não pode perder o país
      // (senão o 55 vira DDD: "+55 (11) 9123" virava "(55) 1912-3").
      var d = bruto.replace(/\D/g, ''), comPais = bruto.trim().charAt(0) === '+';
      if (comPais && digitosAntes <= 2) {
        // Apagar logo depois de "+55 (" tira o país inteiro, em vez de um 5 só (que trocava o DDD
        // sem a pessoa perceber: "(51) 1912-3"). Revisão da Nandini (#57).
        bruto = d.slice(2); digitosAntes = 0;
      } else {
        bruto = (comPais ? '+' : '') + d.slice(0, digitosAntes - 1) + d.slice(digitosAntes); digitosAntes--;
      }
    }
    foneCampo.value = formatarFone(bruto);
    var caret = 0, conta = 0;
    while (caret < foneCampo.value.length && conta < digitosAntes) { if (/\d/.test(foneCampo.value[caret])) conta++; caret++; }
    if (cursor === bruto.length) caret = foneCampo.value.length;
    foneCampo.setSelectionRange(caret, caret);
    foneAnterior = foneCampo.value;
  });
  f.addEventListener('submit', function (e) {
    e.preventDefault(); if (enviando) return;
    var v = function (n) { return f.elements[n].value.trim(); };
    var qtd = parseInt(v('qtd'), 10), escolha = v('kit'), kit = KITS[escolha], parceiro = escolha === 'p';
    var falta = [];
    if (!kit) falta.push('kit'); if (!(qtd >= 1 && qtd <= 999)) falta.push('qtd');
    ['nome', 'empresa', 'segmento', 'whatsapp', 'email'].concat(parceiro ? ['parceiro', 'atual'] : [])
      .forEach(function (n) { if (!v(n)) falta.push(n); });
    if (falta.length) { mostraErro(falta); return; }
    erro.hidden = true;
    if (!requestId) requestId = uuid();
    var resumo = parceiro
      ? ('Parceiro ' + v('parceiro') + ' · situação: ' + v('atual') + ' · TVs: ' + qtd)
      : (kit.nome + ' x ' + qtd);
    var corpo = { origem: 'montador', request_id: requestId, segmento: v('segmento'), tvs: qtd, locais: 1, modulos: kit.modulos,
      nome: v('nome'), empresa: v('empresa'), cidade: v('cidade'), whatsapp: v('whatsapp'), email: v('email'), pagina: location.href,
      utm_source: 'vendas', utm_medium: 'pagina-vendas', utm_campaign: parceiro ? 'troca-parceiro' : 'kits', utm_content: resumo.slice(0, 190) };
    enviando = true; botao.disabled = true; botao.textContent = 'Enviando…';
    fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      .then(function (r) {
        if (r.ok) { f.reset(); ajustarParceiro(); requestId = null; ok.textContent = 'Pedido enviado. A nossa equipe vai falar com você em breve.'; ok.hidden = false; return; }
        return r.json().catch(function () { return null; }).then(function (d) {
          if (r.status === 400 && d && Array.isArray(d.campos)) mostraErro(d.campos.map(String));
          else { erro.textContent = 'Não foi possível enviar agora. Tente de novo ou fale com a gente pelo WhatsApp.'; erro.hidden = false; }
        });
      })
      .catch(function () { erro.textContent = 'Não foi possível enviar agora. Tente de novo ou fale com a gente pelo WhatsApp.'; erro.hidden = false; })
      .then(function () { enviando = false; botao.disabled = false; botao.textContent = 'Enviar'; });
  });
})();
