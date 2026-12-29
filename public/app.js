import { $, api, avisar, br, btn, campoForm, falha, h, moeda, ocupado, pintar, quando, tela } from './comum.js';
const ESTADOS = { minuta: 'Minuta', cliente: 'Aguardando o cliente', conferencia: 'Aguardando sua aprovação', aprovado: 'Aprovado, não enviado', assinatura: 'Em assinatura', recusado: 'Assinatura recusada', vigor: 'Em vigor', assinado: 'Assinado', aviso: 'Em aviso prévio', distratado: 'Distratado, em encerramento', encerrado: 'Encerrado', cancelado: 'Cancelado' };
const CLASSE = { aditivo: { nome: 'Aditivo', plural: 'Aditivos' }, distrato: { nome: 'Distrato', plural: 'Distratos' } };
let S = {}; const aprovador = () => S.usuario?.papel === 'aprovador';
const par = (...t) => h('p', {}, ...t), estado = s => h('span', { class: 'st ' + s }, ESTADOS[s]);
const cab = (titulo, sub, ...acoes) => h('div', { class: 'cab' }, h('div', {}, h('h1', {}, titulo), sub && h('p', { class: 'sub' }, sub)), h('div', { class: 'acoes' }, acoes));
const baixar = url => { const a = h('a', { href: '/api' + url, download: '' }); document.body.append(a); a.click(); a.remove(); };
const lerB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1] || ''); r.onerror = no; r.readAsDataURL(f); });

function dialogo({ titulo, corpo = [], ok = 'Confirmar' }) {
  const d = $('dlg');
  return new Promise(res => {
    let r = null;
    const f = h('form', { onsubmit: ev => { ev.preventDefault(); r = Object.fromEntries([...f.elements].filter(e => e.name).map(e => [e.name, e.type === 'file' ? e.files[0] : e.type === 'checkbox' ? e.checked : e.value.trim()])); d.close(); } },
      h('h2', {}, titulo), corpo, h('div', { class: 'pe' }, h('button', { type: 'button', onclick: () => d.close() }, 'Voltar'), h('button', { class: 'pri' }, ok)));
    d.replaceChildren(f); d.addEventListener('close', () => { d.replaceChildren(); res(r); }, { once: true }); d.showModal();
  });
}
const campo = (rot, name, o = {}) => h('label', {}, rot, h(o.area ? 'textarea' : 'input', { name, id: 'd-' + name, type: o.area ? null : o.type || 'text', value: o.value ?? '', required: o.req, accept: o.accept, max: o.max, minlength: o.min }), o.ajuda && h('small', {}, o.ajuda));
const caixa = (rot, name, marcado) => h('label', { class: 'lin' }, h('input', { type: 'checkbox', name, id: 'd-' + name, checked: marcado }), rot);

// ---------- gravação automática ----------
let editor = null;
function gravador(enviarDados, depois) {
  const salvo = h('span', { class: 'salvo', role: 'status' }); let sujo = false, ts, em = Promise.resolve();
  const enviar = () => { clearTimeout(ts); return em = em.catch(() => {}).then(async () => { if (!sujo) return; sujo = false; salvo.textContent = 'Salvando'; try { const r = await enviarDados(); salvo.textContent = sujo ? 'Alterações por salvar' : 'Salvo'; depois?.(r); } catch (e) { sujo = true; salvo.textContent = 'Não foi salvo'; throw e; } }); };
  const g = { salvo, enviar, tocou: () => { sujo = true; salvo.textContent = 'Alterações por salvar'; clearTimeout(ts); ts = setTimeout(() => enviar().catch(falha), 900); }, largar: () => { sujo = false; clearTimeout(ts); } };
  editor = g; return g;
}
const recarregar = async () => { editor = null; await render(); };

// ---------- lista ----------
const filtro = { q: '', s: '' };
function telaContratos() {
  const corpo = h('tbody'), vig = S.contratos.filter(c => c.status === 'vigor' || c.status === 'aviso');
  const pinta = () => {
    const q = filtro.q.toLowerCase(), l = S.contratos.filter(c => (!filtro.s || c.status === filtro.s) && (!q || [c.numero, c.nome, c.cnpj, c.modelo].join(' ').toLowerCase().includes(q))).sort((a, b) => (b.status === 'conferencia') - (a.status === 'conferencia') || (b.criadoEm < a.criadoEm ? -1 : 1));
    corpo.replaceChildren(...l.map(c => { const ad = c.aditivos.filter(a => a.status === 'assinado').length;
      return h('tr', { data: { ir: '1' }, onclick: () => location.hash = 'c-' + c.id }, h('td', {}, h('a', { href: '#c-' + c.id }, c.numero || 'Sem número')), h('td', {}, c.nome), h('td', {}, c.modelo, ad > 0 && h('small', {}, ad === 1 ? 'com 1 aditivo' : `com ${ad} aditivos`)), h('td', {}, estado(c.status)),
        h('td', { class: 'n', data: { l: 'Mensalidade' } }, c.mensal === null ? '' : moeda(c.mensal)), h('td', { data: { l: 'Próximo prazo' } }, c.prazo ? h('span', { class: c.prazo.vencido ? 'venc' : null }, br(c.prazo.data)) : '')); }));
    if (!l.length) corpo.append(h('tr', {}, h('td', { colspan: 6, class: 'vago' }, S.contratos.length ? 'Nenhum contrato corresponde à busca.' : 'Ainda não há contratos. Use "Novo contrato" para iniciar o primeiro.')));
  };
  const n = S.contratos.filter(c => c.status === 'conferencia').length;
  pintar(cab('Contratos', [vig.length ? `${vig.length} em vigor, ${moeda(vig.reduce((s, c) => s + c.mensal, 0))} por mês.` : 'Nenhum contrato em vigor.', n ? ` ${n} ${n === 1 ? 'aguarda' : 'aguardam'} aprovação.` : ''], btn('Novo contrato', novoContrato, 'pri')),
    h('div', { class: 'filtros' }, h('input', { id: 'busca', type: 'search', placeholder: 'Buscar por número, contratante ou CNPJ', 'aria-label': 'Buscar', value: filtro.q, oninput: e => { filtro.q = e.target.value; pinta(); } }),
      h('select', { id: 'situacao', 'aria-label': 'Situação', onchange: e => { filtro.s = e.target.value; pinta(); } }, h('option', { value: '' }, 'Todas as situações'), Object.entries(ESTADOS).filter(([k]) => k !== 'assinado').map(([k, v]) => h('option', { value: k, selected: filtro.s === k }, v)))),
    h('table', { class: 'lista' }, h('thead', {}, h('tr', {}, ['Número', 'Contratante', 'Modelo', 'Situação'].map(t => h('th', {}, t)), h('th', { class: 'n' }, 'Mensalidade'), h('th', {}, 'Próximo prazo'))), corpo));
  pinta();
}
async function novoContrato() {
  if (!S.modelos.length) throw new Error('Cadastre primeiro um modelo.');
  const r = await dialogo({ titulo: 'Novo contrato', ok: 'Criar minuta', corpo: [h('label', {}, 'Modelo', h('select', { name: 'modeloId', id: 'd-modeloId' }, S.modelos.map(m => h('option', { value: m.id }, `${m.nome} (versão ${m.versao})`)))), campo('Nome do cliente', 'clienteNome', { req: true, ajuda: 'Para identificação interna. A razão social é preenchida depois.' })] });
  if (!r) return; location.hash = 'c-' + (await api('/contratos', 'POST', r)).id;
}

// ---------- minuta e conferência ----------
const lado = (url, prev) => { const q = h('iframe', { class: 'previa', title: 'Documento', src: url }); return { el: h('div', { class: 'lado' }, h('div', { class: 'previa-topo' }, h('a', { href: url, target: '_blank', rel: 'noopener' }, 'Abrir em outra aba'), prev), q), atualizar: () => { q.src = url; } }; };
const agrupar = campos => { const g = new Map(); campos.forEach(k => g.has(k.grupo) ? g.get(k.grupo).push(k) : g.set(k.grupo, [k])); return [...g]; };
function telaMinuta(c) {
  let versao = c.atualizadoEm; const m = c.modelo, v = c.valores, ex = c.extras || {}, lista = h('ul', { class: 'pendente' }), resumo = h('p', { class: 'sub' });
  const mostrar = p => { resumo.textContent = p.length ? `${p.length} ${p.length === 1 ? 'pendência impede' : 'pendências impedem'} a aprovação.` : 'Sem pendências. O documento pode ser aprovado.'; lista.replaceChildren(...p.map(x => h('li', {}, x.campo ? btn(x.texto, () => { const i = $('f-' + x.campo); i?.closest('details')?.setAttribute('open', ''); i?.focus(); i?.scrollIntoView({ block: 'center' }); }, 'link') : x.texto))); };
  const doc = lado(`/api/documentos/${c.id}/previa`, btn('Atualizar o documento', async () => { await g.enviar(); doc.atualizar(); }, 'link'));
  const g = gravador(() => api('/contratos/' + c.id, 'PUT', { valores: v, extras: ex }), r => { versao = r.atualizadoEm; mostrar(r.pendencias); });
  const muda = (id, x) => { v[id] = x; g.tocou(); };
  const form = agrupar(m.campos).map(([nome, ks]) => {
    const fs = h('fieldset', {}, ks.map(k => campoForm(k, v[k.id], c.fixos[k.id] || k.padrao, muda)));
    if (nome === 'Assinatura e testemunhas') { [1, 2].forEach(i => fs.append(campoForm({ id: `test${i}Email`, rotulo: `E-mail da testemunha ${i}`, tipo: 'texto', vazio: '1' }, ex[`test${i}Email`], c.testemunhasPadrao[`test${i}Email`], (id, x) => { ex[id] = x; g.tocou(); }))); }
    if (ks[0].escopo === 'mallora' || nome === 'Prazos e limites') return h('details', {}, h('summary', {}, nome), h('small', {}, nome === 'Prazos e limites' ? 'Em branco, vale o número sugerido na minuta padrão.' : 'Em branco, vale o que está cadastrado em Ajustes.'), fs);
    fs.prepend(h('legend', {}, nome)); return fs;
  });
  const conf = c.status === 'conferencia';
  const pedir = async () => {
    await g.enviar(); const volta = conf && !!c.clienteEnviouEm;
    const r = await dialogo({ titulo: volta ? 'Pedir correção ao cliente' : 'Enviar formulário ao cliente', ok: 'Enviar', corpo: [par('O cliente recebe um endereço exclusivo, válido por 30 dias, e preenche os dados da empresa e do representante legal.'), campo('E-mail do cliente', 'email', { type: 'email', req: true, value: c.clienteEmail || v.emailContratante || '' }), campo(volta ? 'O que precisa ser corrigido' : 'Observação ao cliente, se houver', 'observacao', { area: true, req: volta })] });
    if (!r) return; await api(`/contratos/${c.id}/pedir`, 'POST', r); avisar(S.correioAtivo ? 'Formulário enviado.' : 'O correio não está configurado. Copie o endereço e envie ao cliente.'); await recarregar();
  };
  pintar(cab(c.numero ? `Alterar ${c.numero}` : conf ? 'Conferir e aprovar' : 'Minuta de contrato', c.nome, g.salvo,
      !c.numero && btn('Excluir', async () => { if (!await dialogo({ titulo: 'Excluir esta minuta?', corpo: par('Ela ainda não tem número e será apagada em definitivo, com os dados do cliente.'), ok: 'Excluir' })) return; g.largar(); editor = null; await api('/contratos/' + c.id, 'DELETE'); location.hash = 'contratos'; }),
      c.numero && aprovador() && cancelarBtn(c, 'contrato'),
      btn(conf && c.clienteEnviouEm ? 'Pedir correção' : 'Enviar formulário ao cliente', pedir, conf ? null : 'pri'),
      !conf && btn('Preenchido, enviar à conferência', async () => { await g.enviar(); await api(`/contratos/${c.id}/conferencia`, 'POST'); await recarregar(); }),
      conf && aprovador() && btn('Aprovar e enviar para assinatura', async () => {
        await g.enviar(); doc.atualizar();
        if (!await dialogo({ titulo: 'Aprovar o contrato?', ok: 'Aprovar e enviar', corpo: [par(c.numero ? `O número ${c.numero} é mantido e o documento segue como nova revisão.` : 'O contrato recebe o próximo número da sequência e segue por e-mail aos signatários. Depois de numerado, não pode ser excluído, apenas cancelado.'),
          !v.assinatura && par('A data do fecho está em branco e sairá com a data de hoje.'), !v.test1 && !c.fixos.test1 && par('Não há testemunhas indicadas. As linhas sairão em branco no documento.'), m.observacoes.length > 0 && h('p', { class: 'erro' }, `O modelo ainda traz ${m.observacoes.length} observações internas de verificação jurídica, que não sairão no documento. Consulte-as em Modelos.`)] })) return;
        const r = await api(`/contratos/${c.id}/aprovar`, 'POST', { versao }); avisar(r.erroEnvio ? 'O contrato foi aprovado, mas o envio falhou.' : 'Contrato aprovado e enviado para assinatura.'); await recarregar(); }, 'pri')),
    c.nova && h('div', { class: 'nota' }, par(`Este documento usa a versão ${m.versao} do modelo. Já existe a versão ${c.nova.versao}.`), btn(`Passar para a versão ${c.nova.versao}`, async () => { await g.enviar(); await api('/contratos/' + c.id, 'PUT', { modeloId: c.nova.id }); await recarregar(); })),
    h('div', { class: 'duas' }, h('div', {}, resumo, lista, form, historico(c)), doc.el));
  mostrar(c.pendencias);
}
const historico = o => h('section', {}, h('h2', {}, 'Histórico'), h('ul', { class: 'linhas hist' }, o.historico.map(x => h('li', {}, x.texto, h('small', {}, `${quando(x.em)}, ${x.quem}`)))));
const cancelarBtn = (o, tipo) => btn(`Cancelar ${tipo}`, async () => { const r = await dialogo({ titulo: `Cancelar ${o.numero}?`, ok: `Cancelar ${tipo}`, corpo: [par('O número não será reutilizado e o documento continuará arquivado. Se estiver em assinatura, será retirado do serviço.'), campo('Motivo', 'motivo', { req: true })] }); if (!r) return; await editor?.enviar(); await api(`/documentos/${o.id}/cancelar`, 'POST', r); await recarregar(); });

function telaCliente(c) {
  const end = h('input', { readonly: true, value: c.link, 'aria-label': 'Endereço do formulário', id: 'endereco', onfocus: e => e.target.select() });
  pintar(cab(c.nome, c.modeloNome, btn('Enviar novamente', async () => { const r = await dialogo({ titulo: 'Enviar novo formulário', ok: 'Enviar', corpo: [par('O endereço anterior deixa de funcionar.'), campo('E-mail do cliente', 'email', { type: 'email', req: true, value: c.clienteEmail })] }); if (!r) return; await api(`/contratos/${c.id}/pedir`, 'POST', { ...r, observacao: c.observacao }); await recarregar(); }),
      btn('Preencher pela equipe', async () => { if (!await dialogo({ titulo: 'Preencher pela equipe?', corpo: par('O endereço enviado ao cliente deixa de funcionar.') })) return; await api(`/contratos/${c.id}/conferencia`, 'POST'); await recarregar(); })),
    par(estado(c.status), `. Formulário enviado a ${c.clienteEmail} em ${br(c.pedidoEm)}, válido até ${br(c.tokenExpira)}. ${S.correioAtivo ? 'O sistema envia lembretes ao cliente depois de 3 e de 7 dias.' : ''}`),
    !S.correioAtivo && h('div', { class: 'nota' }, par('O correio do sistema ainda não está configurado. Envie este endereço ao cliente por e-mail ou WhatsApp.')),
    h('div', { class: 'copiavel' }, end, btn('Copiar', async () => { await navigator.clipboard.writeText(c.link); avisar('Endereço copiado.'); })), h('br'), historico(c));
}

// ---------- documento aprovado, em assinatura ou assinado ----------
const viaAnexada = o => btn('Anexar via assinada', async () => { const r = await dialogo({ titulo: 'Anexar via já assinada', ok: 'Registrar', corpo: [par('Use quando a assinatura foi colhida em papel ou por outro serviço.'), campo('Data da última assinatura', 'data', { type: 'date', value: S.hoje, max: S.hoje, req: true }), campo('Via assinada em PDF', 'pdf', { type: 'file', accept: 'application/pdf,.pdf', req: true })] }); if (!r) return; await api(`/documentos/${o.id}/via?data=${r.data}`, 'POST', new Blob([r.pdf], { type: 'application/pdf' })); await recarregar(); });
function acoesDocumento(o, tipo) {
  const s = o.status, e = o.emissoes[0]; if (!aprovador()) return s === 'assinatura' ? [btn('Conferir assinaturas', async () => { await api(`/documentos/${o.id}/conferir`, 'POST'); await recarregar(); })] : [];
  return [['aprovado', 'assinatura', 'recusado'].includes(s) && [cancelarBtn(o, tipo), btn('Retirar para alterar', async () => { if (!await dialogo({ titulo: 'Retirar para alterar?', corpo: par('O documento sai do serviço de assinatura. O número é mantido, e uma nova aprovação gera outra revisão.') })) return; await api(`/documentos/${o.id}/alterar`, 'POST'); await recarregar(); })],
    ['aprovado', 'recusado'].includes(s) && viaAnexada(o),
    s === 'assinatura' && btn('Conferir assinaturas', async () => { await api(`/documentos/${o.id}/conferir`, 'POST'); await recarregar(); avisar('Situação conferida no serviço de assinatura.'); }, e.simulada ? null : 'pri'),
    s === 'aprovado' && btn('Enviar para assinatura', async () => { if (o.erroEnvio && !await dialogo({ titulo: 'Enviar novamente?', ok: 'Enviar', corpo: par('O envio anterior falhou. Verifique antes, no serviço de assinatura, se o documento não chegou a ser criado, para evitar duplicidade.') })) return; const r = await api(`/documentos/${o.id}/enviar`, 'POST'); await recarregar(); if (r.erroEnvio) avisar('O envio falhou novamente.'); }, 'pri')];
}
function blocoAssinaturas(o) {
  const e = o.emissoes[0]; if (!e || e.provedor === 'Via anexada') return null;
  return h('section', {}, h('h2', {}, 'Assinaturas'), h('ul', { class: 'linhas' }, e.assinaturas.map((s, i) => h('li', {}, h('div', {}, s.nome || s.email, h('small', {}, s.email)), h('div', {}, s.assinadoEm ? `Assinou em ${quando(s.assinadoEm)}` : s.recusadoEm ? h('span', { class: 'venc' }, 'Recusou') : s.vistoEm ? 'Abriu o documento' : 'Pendente'),
    e.simulada && !s.assinadoEm && !s.recusadoEm && h('div', { class: 'op' }, btn('Simular assinatura', async () => { await api(`/simulacao/${e.simulada}/${i}/assinar`, 'POST'); await recarregar(); }), btn('Simular recusa', async () => { await api(`/simulacao/${e.simulada}/${i}/recusar`, 'POST'); await recarregar(); }))))));
}
const blocoArquivo = o => o.emissoes.length > 0 && h('section', {}, h('h2', {}, 'Arquivo'), h('ul', { class: 'linhas' }, o.emissoes.map(e => h('li', {}, h('div', {}, `Revisão ${e.revisao}${e.assinado ? ', assinada' : e.status === 'retirada' ? ', retirada antes da assinatura' : e.status === 'recusada' ? ', recusada' : ''}`, h('small', { style: 'overflow-wrap:anywhere' }, `Aprovada em ${quando(e.criada)}. Código de integridade (SHA-256): ${e.sha}`)),
  h('div', { class: 'op' }, e.assinado && btn('Via assinada', () => baixar(`/emissoes/${e.id}/assinado?baixar=1`)), btn('PDF', () => baixar(`/emissoes/${e.id}/pdf?baixar=1`)), btn('Word', () => baixar(`/emissoes/${e.id}/word`)))))));
const docDe = o => { const e = o.emissoes[0]; return lado(`/api/emissoes/${e.id}/${e.assinado ? 'assinado' : 'pdf'}`).el; };
const avisoErro = o => o.erroEnvio ? h('div', { class: 'nota' }, h('p', { class: 'erro' }, 'O documento foi aprovado, mas não chegou ao serviço de assinatura. ' + o.erroEnvio)) : o.status === 'recusado' && h('div', { class: 'nota' }, h('p', { class: 'erro' }, 'A assinatura foi recusada.' + (o.recusa ? ' Motivo: ' + o.recusa : '')));

function telaContrato(c) {
  const v = c.congelados || {}, vivo = c.status === 'vigor';
  pintar(cab(c.numero || c.nome, c.numero && c.nome, acoesDocumento(c, 'contrato'),
      vivo && aprovador() && btn('Registrar aviso prévio', async () => { const r = await dialogo({ titulo: 'Registrar aviso prévio', ok: 'Registrar', corpo: [par(`O prazo de ${c.regras?.avisoDias || 30} dias conta do recebimento do e-mail. O sistema calcula a Data do Cancelamento e os prazos de entrega e eliminação dos dados.`), h('label', {}, 'Quem denunciou o contrato', h('select', { name: 'por', id: 'd-por' }, h('option', {}, 'Contratante'), h('option', {}, 'Contratada'))), campo('Data do recebimento do aviso', 'data', { type: 'date', value: S.hoje, max: S.hoje, req: true })] }); if (!r) return; await api(`/contratos/${c.id}/aviso`, 'POST', r); await recarregar(); }),
      ['vigor', 'aviso'].includes(c.status) && !c.termos.some(t => t.classe === 'distrato' && t.status !== 'cancelado') && btn('Novo distrato', () => novoTermo('distrato', c)),
      vivo && btn('Novo aditivo', () => novoTermo('aditivo', c), 'pri'),
      aprovador() && ['aviso', 'distratado'].includes(c.status) && [c.status === 'aviso' && btn('Retirar aviso prévio', async () => { if (!await dialogo({ titulo: 'Retirar o aviso prévio?', corpo: par('O contrato volta a constar em vigor. Use somente se as partes concordaram por escrito com a continuidade.'), ok: 'Retirar' })) return; await api(`/contratos/${c.id}/aviso`, 'DELETE'); await recarregar(); }), btn('Encerrar contrato', async () => { await api(`/contratos/${c.id}/encerrar`, 'POST'); await recarregar(); }, 'pri')]),
    avisoErro(c),
    h('dl', { class: 'fatos' }, [['Situação', estado(c.status)], ['CNPJ', v.cnpj], ['Assinatura', c.assinadoEm ? br(c.assinadoEm) : 'Pendente'], ['Mensalidade', c.mensalidades ? moeda(c.total) : v.mensalidade && 'R$ ' + v.mensalidade], ['Vencimento', v.diaVenc && 'Dia ' + v.diaVenc], ['Modelo', `${c.modeloNome}, versão ${c.modeloVersao}`]].filter(x => x[1]).map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b)))),
    h('div', { class: 'duas' }, h('div', {}, blocoAssinaturas(c), c.prazos.length > 0 && h('section', {}, h('h2', {}, 'Prazos'), linhasPrazo(c.prazos.map(x => ({ ...x, contrato: c.id })))),
      (vivo || c.termos.length > 0) && h('section', {}, h('h2', {}, 'Aditivos e distrato'), h('ul', { class: 'linhas' }, c.termos.map(a => h('li', {}, h('div', {}, h('a', { href: '#a-' + a.id }, a.numero || `Minuta de ${a.classe}`), a.nome !== CLASSE[a.classe].nome && h('small', {}, a.nome)), estado(a.status))), !c.termos.length && h('li', {}, 'Nenhum aditivo ou distrato.'))),
      ['vigor', 'aviso', 'distratado'].includes(c.status) && h('section', {}, h('h2', {}, 'Comunicações'), par('E-mail do contratante: ', c.contato || v.emailContratante), btn('Alterar e-mail', async () => { const r = await dialogo({ titulo: 'Novo e-mail do contratante', corpo: [par('Use quando o contratante informar a mudança de contato.'), campo('E-mail', 'email', { type: 'email', req: true })] }); if (!r) return; await api(`/contratos/${c.id}/contato`, 'POST', r); await recarregar(); }, 'link')),
      blocoArquivo(c), historico(c)), c.emissoes.length > 0 && docDe(c)));
}

// ---------- prazos ----------
const linhasPrazo = (px, comNome) => h('ul', { class: 'linhas' }, px.map(x => h('li', {}, h('div', {}, comNome && h('a', { href: '#c-' + x.contrato }, `${x.numero}, ${x.nome}`), comNome && h('br'), x.t, h('small', { class: x.vencido ? 'venc' : null }, x.feito ? `Concluído em ${br(x.feito)}` : (x.vencido ? 'Venceu em ' : 'Até ') + br(x.data))),
  !x.feito && (x.id === 'reajuste' ? x.data <= S.hoje && aprovador() && btn('Aplicar reajuste', () => reajustar(x)) : btn('Marcar como feito', async () => { const r = await dialogo({ titulo: x.t, ok: 'Registrar', corpo: campo('Feito em', 'data', { type: 'date', value: S.hoje, max: S.hoje, req: true }) }); if (!r) return; await api(`/contratos/${x.contrato}/prazos/${x.id}`, 'POST', r); await recarregar(); })))));
async function reajustar(x) {
  let ip = null, erro = ''; try { ip = await api('/ipca'); } catch (e) { erro = e.message; }
  const r = await dialogo({ titulo: 'Reajuste anual', ok: 'Calcular', corpo: [par(x.t), ip ? par(`IPCA de ${ip.de} a ${ip.ate}, segundo o Banco Central: ${String(ip.percentual).replace('.', ',')}%. São os 12 meses mais recentes já divulgados.`) : h('p', { class: 'erro' }, erro), campo('Percentual', 'percentual', { req: true, value: ip ? String(ip.percentual).replace('.', ',') : '' })] });
  if (!r) return; const p = await api(`/contratos/${x.contrato}/reajuste/previa`, 'POST', { indice: x.indice, percentual: r.percentual });
  const k = await dialogo({ titulo: `Aplicar reajuste de ${p.pct}?`, ok: 'Aplicar', corpo: [par(`Novo valor: ${moeda(p.novo)}, com efeito em ${br(p.data)}.`), caixa('Comunicar o contratante por e-mail', 'avisar', true), campo('Mensagem', 'texto', { area: true, value: p.texto })] });
  if (!k) return; await api(`/contratos/${x.contrato}/reajuste`, 'POST', { ...k, indice: x.indice, percentual: r.percentual }); avisar('Reajuste aplicado.'); await recarregar();
}
async function telaPrazos() {
  const px = await api('/prazos'), l = new Date(S.hoje); l.setDate(l.getDate() + 60); const lim = l.toISOString().slice(0, 10);
  const g = [['Vencidos', px.filter(x => x.vencido)], ['Próximos 60 dias', px.filter(x => !x.vencido && x.data <= lim)], ['Depois', px.filter(x => x.data > lim)]].filter(x => x[1].length);
  pintar(cab('Prazos', 'Reajustes anuais e providências do encerramento. Os avisos seguem por e-mail ao escritório.'), g.length ? g.map(([t, a]) => h('section', {}, h('h2', {}, t), linhasPrazo(a, true))) : h('p', { class: 'vago' }, 'Nenhum prazo em aberto. Eles surgem quando um contrato é assinado ou recebe aviso prévio.'),
    h('small', {}, 'Dias úteis descontam sábados, domingos e feriados nacionais fixos. Feriados locais e móveis não são descontados, de modo que a data indicada nunca é posterior à correta.'));
}

// ---------- aditivos e distratos ----------
async function novoTermo(classe, contrato) {
  const N = CLASSE[classe], tipos = S.tipos.filter(t => t.classe === classe), aceitos = classe === 'distrato' ? ['vigor', 'aviso'] : ['vigor'];
  const opcoes = contrato ? [contrato] : S.contratos.filter(c => aceitos.includes(c.status)), avulso = h('option', { value: '' }, 'Avulso, sem contrato no sistema');
  const vinc = h('select', { name: 'contratoId', id: 'd-contratoId' }, !contrato && avulso, opcoes.map(c => h('option', { value: c.id }, `${c.numero}, ${c.nome}`)));
  const fim = h('select', { name: 'tipo', id: 'd-tipo' }), ajusta = () => fim.replaceChildren(...tipos.filter(t => vinc.value || t.avulso).map(t => h('option', { value: t.id }, t.nome)));
  vinc.addEventListener('change', ajusta); ajusta();
  const r = await dialogo({ titulo: contrato ? `${N.nome} do contrato ${contrato.numero}` : `Novo ${classe}`, ok: 'Criar minuta', corpo: [!contrato && h('label', {}, 'Contrato', vinc, h('small', {}, 'Vinculado, usa os dados do contrato e atualiza o seu controle. Avulso, serve a contratos que não estão no sistema.')), contrato && classe === 'distrato' && par('Os dados das partes vêm do contrato. O contrato só passa a constar como distratado depois de assinado o distrato.'), tipos.length > 1 && h('label', {}, 'Finalidade', fim)] });
  if (!r) return; location.hash = 'a-' + (await api('/termos', 'POST', { tipo: r.tipo || tipos[0].id, contratoId: contrato ? contrato.id : r.contratoId || null })).id;
}
const filtroT = { aditivo: '', distrato: '' };
async function telaTermos(classe) {
  const eu = vez, l = (await api('/termos')).filter(t => t.classe === classe); if (eu !== vez) return;
  const N = CLASSE[classe], corpo = h('tbody'), pinta = () => {
    const q = filtroT[classe].toLowerCase(), v = l.filter(t => !q || [t.numero, t.nome, t.finalidade, t.contrato?.numero, t.objeto].join(' ').toLowerCase().includes(q));
    corpo.replaceChildren(...v.map(t => h('tr', { data: { ir: '1' }, onclick: e => { if (!e.target.closest('a')) location.hash = 'a-' + t.id; } }, h('td', {}, h('a', { href: '#a-' + t.id }, t.numero || 'Sem número')), h('td', {}, t.nome), h('td', {}, t.contrato ? h('a', { href: '#c-' + t.contrato.id }, t.contrato.numero) : ['Avulso', t.objeto && h('small', {}, t.objeto)]),
      h('td', { data: { l: classe === 'distrato' ? 'Término' : 'Finalidade' } }, classe === 'distrato' ? br(t.dataFim) : t.finalidade), h('td', {}, estado(t.status)))));
    if (!v.length) corpo.append(h('tr', {}, h('td', { colspan: 5, class: 'vago' }, l.length ? `Nenhum ${classe} corresponde à busca.` : `Ainda não há ${N.plural.toLowerCase()}. Use "Novo ${classe}" para iniciar o primeiro.`)));
  };
  pintar(cab(N.plural, 'Vinculados a um contrato do sistema ou avulsos.', btn(`Novo ${classe}`, () => novoTermo(classe), 'pri')),
    h('div', { class: 'filtros' }, h('input', { id: 'busca', type: 'search', placeholder: 'Buscar por número, parte ou contrato', 'aria-label': 'Buscar', value: filtroT[classe], oninput: e => { filtroT[classe] = e.target.value; pinta(); } })),
    h('table', { class: 'lista' }, h('thead', {}, h('tr', {}, ['Número', 'Outra parte', 'Contrato', classe === 'distrato' ? 'Término' : 'Finalidade', 'Situação'].map(t => h('th', {}, t)))), corpo));
  pinta();
}
function telaTermo(a) {
  const classe = a.classe, sub = a.nome === CLASSE[classe].nome ? a.parte : `${a.nome}. ${a.parte}`;
  const voltar = h('p', { class: 'sub' }, a.contrato ? h('a', { href: '#c-' + a.contrato.id }, `Vinculado ao contrato ${a.contrato.numero}, ${a.contrato.nome}`) : `${CLASSE[classe].nome} avulso, sem contrato no sistema.`);
  if (a.status !== 'minuta') { pintar(cab(a.numero, sub, acoesDocumento(a, classe)), voltar, avisoErro(a), par(estado(a.status), a.assinadoEm && ` em ${br(a.assinadoEm)}`), h('div', { class: 'duas' }, h('div', {}, blocoAssinaturas(a), blocoArquivo(a), historico(a)), a.emissoes.length > 0 && docDe(a))); return; }
  let versao = a.atualizadoEm, manual = a.textoManual; const v = a.valores, area = h('textarea', { id: 'f-texto', rows: 18, 'aria-label': `Texto do ${classe}`, value: a.texto }), nota = h('small'), pend = h('p', { class: 'sub' });
  const doc = lado(`/api/documentos/${a.id}/previa`, btn('Atualizar o documento', async () => { await g.enviar(); doc.atualizar(); }, 'link'));
  const sinc = p => { nota.textContent = manual ? 'Texto alterado à mão. Mudanças nos campos acima já não modificam o texto.' : 'O texto acompanha os campos acima e pode ser editado livremente.'; refaz.hidden = !manual; if (p) pend.textContent = p.length ? p.map(x => x.texto).join('; ') + '.' : `Sem pendências. O ${classe} pode ser aprovado.`; };
  const g = gravador(() => api('/termos/' + a.id, 'PUT', { valores: v, textoManual: manual, texto: manual ? area.value : null }), r => { versao = r.atualizadoEm; if (!manual) area.value = r.texto; sinc(r.pendencias); });
  const refaz = btn('Refazer o texto pelos campos', () => { manual = false; g.tocou(); return g.enviar(); }, 'link');
  area.addEventListener('input', () => { manual = true; sinc(); g.tocou(); });
  const ids = a.contrato ? [] : a.campos.filter(k => /^(parte|papel|contrato)/.test(k.id)), form = ks => ks.map(k => campoForm({ ...k, vazio: k.opcional || k.soCnpj || k.soSaldo, ajuda: k.ajuda || (k.soSaldo ? 'preencha somente se houver saldo' : null) }, v[k.id], '', (id, x) => { v[id] = x; g.tocou(); }));
  const aviso = classe === 'distrato' ? a.contrato ? 'O distrato recebe número próprio e segue por e-mail aos signatários. Quando todos assinarem, o contrato passa a constar como distratado e começam os prazos de entrega e eliminação dos dados.' : 'O distrato recebe número próprio e segue por e-mail aos signatários.' : `O aditivo recebe número próprio${a.contrato ? ', vinculado ao contrato,' : ''} e segue por e-mail aos signatários.`;
  pintar(cab(a.numero ? `Alterar ${a.numero}` : `Minuta de ${classe}`, sub, g.salvo, a.numero ? aprovador() && cancelarBtn(a, classe) : btn('Excluir', async () => { if (!await dialogo({ titulo: `Excluir esta minuta de ${classe}?`, corpo: par('Ela será apagada em definitivo.'), ok: 'Excluir' })) return; g.largar(); editor = null; await api('/termos/' + a.id, 'DELETE'); location.hash = a.contrato ? 'c-' + a.contrato.id : classe + 's'; }),
      aprovador() && btn('Aprovar e enviar para assinatura', async () => { await g.enviar(); doc.atualizar(); if (!await dialogo({ titulo: `Aprovar o ${classe}?`, ok: 'Aprovar e enviar', corpo: [par(aviso), manual && (a.aplica || (classe === 'distrato' && a.contrato)) && h('p', { class: 'erro' }, 'O texto foi editado à mão. Confirme se valores e datas coincidem com os campos, pois são estes que atualizam o controle do contrato.')] })) return; const r = await api(`/termos/${a.id}/aprovar`, 'POST', { versao }); avisar(r.erroEnvio ? `O ${classe} foi aprovado, mas o envio falhou.` : `${CLASSE[classe].nome} aprovado e enviado para assinatura.`); await recarregar(); }, 'pri')), voltar, pend,
    h('div', { class: 'duas' }, h('div', {}, ids.length > 0 && h('fieldset', {}, h('legend', {}, 'Partes e contrato de origem'), form(ids)), h('fieldset', {}, h('legend', {}, 'Condições'), form(a.campos.filter(k => !ids.includes(k)))), h('h2', {}, `Texto do ${classe}`), nota, area, refaz, historico(a)), doc.el));
  sinc(a.pendencias);
}
function blocoTextos(textos) {
  return h('section', {}, h('h2', {}, 'Textos dos aditivos e distratos'), par('Redação padrão das minutas. Os documentos já aprovados não mudam. As palavras entre chaves duplas são substituídas pelos dados preenchidos; o trecho entre {{se ...}} e {{fim}} só aparece quando aquele dado existe.'),
    textos.map(t => { const area = h('textarea', { rows: 16, 'aria-label': t.nome, value: t.texto, readonly: !aprovador() });
      return h('details', { style: 'margin:0' }, h('summary', {}, t.nome), h('small', { style: 'margin-bottom:8px;overflow-wrap:anywhere' }, 'Dados disponíveis: ' + t.variaveis.map(x => `{{${x}}}`).join(' ')), area, aprovador() && h('div', { class: 'op' }, btn('Salvar este texto', async () => { await api('/textos', 'PUT', { chave: t.chave, texto: area.value }); avisar('Texto salvo. Vale para as minutas ainda não aprovadas.'); }))); }));
}

// ---------- modelos ----------
async function telaModelos() {
  const f = new Map(), textos = await api('/textos'); (await api('/modelos')).forEach(m => f.set(m.familia, [m, ...(f.get(m.familia) || [])]));
  pintar(cab('Modelos', 'Cada nova versão vale para os contratos seguintes. Os já aprovados conservam o texto original.', aprovador() && btn('Enviar nova versão ou modelo', enviarModelo, 'pri')),
    !f.size && h('p', { class: 'vago' }, 'Nenhum modelo cadastrado. Envie o documento do Word ou o pacote de modelo inicial.'),
    [...f.values()].map(vs => h('section', {}, h('h2', {}, vs[0].nome), h('ul', { class: 'linhas' }, vs.map((x, i) => h('li', {}, h('div', {}, `Versão ${x.versao}` + (i ? '' : ', em uso'), h('small', {}, `${x.nota ? x.nota + ' ' : ''}${x.campos.length} campos. Contratos que a utilizam: ${x.uso}.`)), btn('Baixar original', () => baixar(`/modelos/${x.id}/original`))))),
      vs[0].observacoes.length > 0 && h('div', { class: 'nota', style: 'margin-top:16px' }, par(h('b', {}, 'Observações de verificação jurídica na versão em uso')), par('Constam da minuta como lembretes internos e são retiradas do documento gerado.'), vs[0].observacoes.map(o => h('p', { class: 'trecho' }, '…' + o.antes.slice(-70), h('mark', {}, o.texto), o.depois.slice(0, 40)))))), blocoTextos(textos));
}
async function enviarModelo() {
  const r = await dialogo({ titulo: 'Enviar modelo', ok: 'Ler arquivo', corpo: [h('label', {}, 'O arquivo é', h('select', { name: 'familia', id: 'd-familia' }, S.modelos.map(m => h('option', { value: m.familia }, `Nova versão de "${m.nome}"`)), h('option', { value: '' }, 'Um modelo novo'))), campo('Nome, se for modelo novo', 'nome'), campo('Documento do Word (.docx) ou pacote de modelo (.json)', 'arq', { type: 'file', accept: '.docx,.json', req: true }), campo('O que mudou', 'nota', { ajuda: 'Fica registrado junto da versão.' })] });
  if (!r) return;
  if (/\.json$/i.test(r.arq.name)) { await api('/modelos/pacote', 'POST', { pacote: await r.arq.text() }); avisar('Modelo carregado.'); return recarregar(); }
  if (!r.familia && !r.nome) throw new Error('Informe o nome do novo modelo.');
  const docx = await lerB64(r.arq), d = await api('/modelos/analisar', 'POST', { docx, familia: r.familia }), sug = d.sugestoes, ant = S.modelos.find(m => m.familia === r.familia), regras = { ...d.regras };
  const linhas = d.achadas.map((a, i) => { const s = sug[i], nome = h('input', { 'aria-label': 'Nome do novo campo', value: s.novo || '', oninput: e => s.novo = e.target.value });
    const sel = h('select', { 'aria-label': 'Campo correspondente', onchange: e => { const x = e.target.value; Object.assign(s, x[0] === '*' && x !== '*novo' ? { acao: x.slice(1), campo: null } : { acao: 'campo', campo: x === '*novo' ? null : x }); s.forma = null; if (x === '*novo') { s.novo ||= a.texto.replace(/[[\]]/g, ''); s.tipo ||= /^R\$/.test(a.texto) ? 'dinheiro' : 'texto'; nome.value = s.novo; } nome.hidden = x !== '*novo'; } },
      h('option', { value: '*novo' }, 'Campo novo'), h('option', { value: '*manter' }, 'Manter o texto como está'), h('option', { value: '*remover' }, 'Observação interna: retirar do documento'), agrupar(d.campos).map(([g, ks]) => h('optgroup', { label: g }, ks.map(k => h('option', { value: k.id }, k.rotulo)))));
    sel.value = s.acao === 'campo' ? s.campo || '*novo' : '*' + s.acao; nome.hidden = sel.value !== '*novo';
    return h('li', {}, h('div', { class: 'trecho' }, a.antes.slice(-60), h('mark', {}, a.texto), a.depois.slice(0, 40), !s.reconhecida && h('small', { class: 'erro' }, 'Não reconhecido: confira.')), h('div', {}, sel, nome)); });
  const nov = sug.filter(s => !s.reconhecida).length;
  pintar(cab('Conferir campos', `${ant ? `${ant.nome}, versão ${ant.versao + 1}` : r.nome}. ${d.achadas.length} campos localizados${nov ? `, ${nov} para conferir` : ', todos reconhecidos'}.`, btn('Descartar', recarregar), btn('Salvar versão', async () => { await api('/modelos', 'POST', { docx, familia: r.familia, nome: r.nome, nota: r.nota, nomeArquivo: r.arq.name, escolhas: sug, regras }); await recarregar(); avisar('Versão salva. Ela passa a valer para os próximos contratos.'); }, 'pri')),
    h('div', { class: 'nota' }, par('Prazos usados no controle do encerramento. Altere se o texto novo trouxer outros números.'), h('fieldset', { style: 'margin:0' }, [['avisoDias', 'Dias de aviso prévio'], ['eliminacaoDias', 'Dias para eliminar os dados']].map(([k, t]) => h('label', {}, t, h('input', { id: 'r-' + k, inputmode: 'numeric', value: regras[k], oninput: e => regras[k] = e.target.value }))))), h('ul', { class: 'linhas' }, linhas));
}

// ---------- ajustes ----------
async function telaAjustes() {
  const a = await api('/ajustes'), m = S.modelos[0], v = a.mallora || {}, n = a.numeracao, muda = {}, ex = par(), ultimo = a.ultimo;
  const g = gravador(() => { const x = { ...muda }; return api('/ajustes', 'PUT', x); });
  const toca = (k, x) => { muda[k] = x; g.tocou(); };
  const mostra = () => { ex.textContent = `Próximo número: ${[n.prefixo, n.ano ? S.hoje.slice(0, 4) : null, String((+(muda.ultimo ?? ultimo) || 0) + 1).padStart(+n.digitos || 4, '0')].filter(Boolean).join(n.separador)}.`; };
  const nn = (k, r, o = {}) => h('label', { class: o.cx ? 'largo' : null, style: o.cx ? 'display:flex;gap:10px;align-items:center' : null }, !o.cx && r, h('input', { id: 'n-' + k, type: o.cx ? 'checkbox' : 'text', style: o.cx ? 'margin:0' : null, value: o.cx ? null : n[k], checked: o.cx && n[k], maxlength: o.max, oninput: e => { n[k] = o.cx ? e.target.checked : e.target.value.trim(); toca('numeracao', n); mostra(); } }), o.cx && r);
  const gm = (id, x) => { v[id] = x; toca('mallora', v); }, em = (k, r, aj) => campoForm({ id: k, rotulo: r, ajuda: aj, tipo: 'texto', vazio: 1 }, a[k], '', toca), test = m ? m.campos.filter(k => /^test\d/.test(k.id)) : [];
  mostra();
  pintar(cab('Ajustes', 'Os dados cadastrados aqui entram automaticamente em cada contrato.', g.salvo), h('div', { class: 'duas' },
    h('div', {}, h('fieldset', {}, h('legend', {}, 'Dados da Mallora'), m ? m.campos.filter(k => k.escopo === 'mallora').map(k => campoForm(k, v[k.id], k.padrao, gm)) : h('p', { class: 'largo' }, 'Cadastre um modelo para preencher estes dados.'))),
    h('div', {}, h('fieldset', {}, h('legend', {}, 'Avisos e assinatura'), em('emailAvisos', 'E-mail que recebe os avisos'), em('emailSignatario', 'E-mail de quem assina pela Mallora'), test.filter(k => k.id.startsWith('test1')).map(k => campoForm(k, v[k.id], '', gm)), em('test1Email', 'E-mail da testemunha 1'), h('span'), test.filter(k => k.id.startsWith('test2')).map(k => campoForm(k, v[k.id], '', gm)), em('test2Email', 'E-mail da testemunha 2')),
      h('fieldset', {}, h('legend', {}, 'Numeração'), nn('prefixo', 'Prefixo', { max: 12 }), nn('digitos', 'Quantidade de dígitos', { max: 1 }), nn('separador', 'Separador', { max: 1 }), h('label', {}, 'Último número já usado', h('input', { id: 'n-ultimo', inputmode: 'numeric', value: ultimo, oninput: e => { toca('ultimo', e.target.value); mostra(); } })), nn('ano', 'Incluir o ano no número', { cx: 1 }), nn('reinicia', 'Reiniciar a contagem a cada ano', { cx: 1 }), h('div', { class: 'largo' }, ex, h('small', {}, 'O número é dado na aprovação, nunca na minuta.'))),
      h('section', {}, h('h2', {}, 'Pessoas com acesso'), h('ul', { class: 'linhas' }, a.usuarios.map(u => h('li', {}, h('div', {}, u.nome, h('small', {}, `${u.email}, ${u.papel === 'aprovador' ? 'aprova e envia contratos' : 'prepara, sem aprovar'}`)), u.id !== S.usuario.id && btn('Retirar acesso', async () => { if (!await dialogo({ titulo: `Retirar o acesso de ${u.nome}?` })) return; await api('/usuarios/' + u.id, 'DELETE'); await recarregar(); }, 'link')))),
        btn('Acrescentar pessoa', async () => { const r = await dialogo({ titulo: 'Acrescentar pessoa', ok: 'Acrescentar', corpo: [campo('Nome', 'nome', { req: true }), campo('E-mail', 'email', { type: 'email', req: true }), h('label', {}, 'Perfil', h('select', { name: 'papel', id: 'd-papel' }, h('option', { value: 'equipe' }, 'Equipe: prepara, sem aprovar'), h('option', { value: 'aprovador' }, 'Aprovador: aprova e envia'))), campo('Senha provisória', 'senha', { type: 'password', req: true, min: 12, ajuda: 'Ao menos 12 caracteres.' })] }); if (!r) return; await api('/usuarios', 'POST', r); await recarregar(); }, 'link'), senhaBtn()),
      h('section', {}, h('h2', {}, 'Cópia de segurança'), par('O sistema guarda uma cópia diária do registro, por 14 dias, no próprio servidor. Baixe periodicamente a cópia completa, com contratos, vias assinadas e modelos, e guarde-a em outro local.'), btn('Baixar cópia completa', () => baixar('/copia'))),
      h('section', {}, h('h2', {}, 'Mensagens recentes'), !a.correioAtivo && par('O correio não está configurado. As mensagens abaixo ficaram registradas, mas não foram enviadas.'), a.emails.length ? a.emails.slice(0, 20).map(e => h('details', { style: 'margin:0' }, h('summary', { style: 'font:500 15px/1.4 "Red Hat Text",sans-serif' }, e.assunto, h('small', { class: e.status === 'falhou' ? 'erro' : null }, `${e.para}, ${quando(e.criado)}, ${e.status}`)), h('p', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' }, e.texto))) : par('Nenhuma mensagem.')))));
}
const senhaBtn = () => btn('Trocar minha senha', async () => { const r = await dialogo({ titulo: 'Trocar senha', corpo: campo('Nova senha', 'nova', { type: 'password', req: true, min: 12, ajuda: 'Ao menos 12 caracteres. Será preciso entrar novamente.' }) }); if (!r) return; await api('/senha', 'POST', r); await recarregar(); }, 'link');

// ---------- entrada e navegação ----------
function telaEntrada() {
  document.querySelector('nav').hidden = $('sair').hidden = true; $('faixa').replaceChildren();
  const f = h('form', { onsubmit: async ev => { ev.preventDefault(); const b = f.querySelector('button'); b.disabled = true; try { await api('/entrar', 'POST', { email: f.email.value, senha: f.senha.value }); await render(); } catch (e) { falha(e); b.disabled = false; } } }, h('label', {}, 'E-mail', h('input', { name: 'email', type: 'email', autocomplete: 'username', required: true })), h('label', {}, 'Senha', h('input', { name: 'senha', type: 'password', autocomplete: 'current-password', required: true })), h('button', { class: 'pri' }, 'Entrar'));
  pintar(h('div', { class: 'entrada' }, h('h1', {}, 'Contratos Mallora'), f));
}
let vez = 0;
async function render() {
  const eu = ++vez, r = location.hash.slice(1) || 'contratos';
  try {
    const s = await api('/inicio'); if (eu !== vez) return; S = s;
    document.querySelector('nav').hidden = $('sair').hidden = false; document.querySelector('[data-so]').hidden = !aprovador();
    $('faixa').replaceChildren(...(S.assinatura.real ? [] : [h('p', { class: 'faixa', style: 'max-width:none;margin:0' }, S.demonstracao ? 'Demonstração. Assinaturas sem valor jurídico. Não insira dados reais: tudo é apagado periodicamente.' : S.assinatura.nome === 'Simulação' ? 'Ambiente de demonstração. As assinaturas são simuladas e não têm valor jurídico.' : 'Serviço de assinatura em modo de teste. Os documentos não têm valor jurídico.')]));
    document.querySelectorAll('nav a').forEach(a => a.hash === '#' + (r.startsWith('c-') ? 'contratos' : r) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    if (r.startsWith('c-')) { const c = await api('/contratos/' + r.slice(2)); if (eu !== vez) return; (['minuta', 'conferencia'].includes(c.status) ? telaMinuta : c.status === 'cliente' ? telaCliente : telaContrato)(c); }
    else if (r.startsWith('a-')) { const a = await api('/termos/' + r.slice(2)); if (eu !== vez) return; document.querySelector(`nav a[href="#${a.classe}s"]`).setAttribute('aria-current', 'page'); telaTermo(a); }
    else await ({ aditivos: () => telaTermos('aditivo'), distratos: () => telaTermos('distrato'), prazos: telaPrazos, modelos: telaModelos, ajustes: telaAjustes }[r] || telaContratos)();
  } catch (e) { if (eu !== vez) return; if (e.status === 401) return telaEntrada(); falha(e); pintar(h('p', { class: 'vago' }, e.message)); }
}
$('sair').addEventListener('click', ocupado(async () => { await editor?.enviar(); await api('/sair', 'POST'); editor = null; telaEntrada(); }));
addEventListener('hashchange', async () => { const e = editor; editor = null; try { await e?.enviar(); } catch (x) { falha(x); } if ($('dlg').open) $('dlg').close(); await render(); scrollTo(0, 0); });
document.addEventListener('visibilitychange', () => document.hidden && editor?.enviar().catch(falha));
render();
