// Ciclo do contrato: minuta, formulário do cliente, conferência, aprovação, assinatura, arquivamento, vigência e encerramento.
import fs from 'node:fs';
import * as Motor from './motor.js';
import { TIPOS, camposDe, exigido, linhasTermo, redigir, totalMensal } from './termos.js';
import { carregar, ultimos } from './modelos.js';
import { paraPdf } from './pdf.js';
import { provedor } from './assinatura/index.js';
import { avisarEscritorio, enfileirar } from './correio.js';
import { config } from './config.js';
import * as B from './banco.js';
import { agora, Aviso, cnpjFmt, cnpjOk, cpfFmt, cpfOk, dataValida, dia, emailOk, hoje, novoId, sha256, somaAnos, somaDias, token } from './util.js';

const { anotar } = B, br = Motor.dataBR, moeda = Motor.moeda;
const NUM = { prefixo: 'MLR', ano: true, digitos: 4, separador: '-', reinicia: true };
export const numeracao = () => ({ ...NUM, ...B.lerAjuste('geral').numeracao });
const montarNumero = (n, ano, seq) => [n.prefixo, n.ano ? ano : null, String(seq).padStart(+n.digitos, '0')].filter(Boolean).join(n.separador);
export const doCliente = k => k.grupo === 'Contratante';
const exigir = (o, ...st) => { if (!o) throw new Aviso('Registro não encontrado.', 404); if (!st.includes(o.status)) throw new Aviso('A situação deste documento mudou. Atualize a página e confira.', 409); };
const link = c => `${config.url}/f/${c.token}`;
export const nomeDe = c => c.valores.razaoSocial || c.clienteNome || 'Contratante a preencher';

// ---------- valores e conferência ----------
export function valoresDe(c, m) { // vale o digitado no contrato, depois os dados fixos da Mallora, depois o padrão do modelo
  const fixos = B.lerAjuste('geral').mallora || {}, r = {};
  for (const k of m.campos) { const x = c.valores[k.id]; r[k.id] = x !== undefined && x !== '' ? x : fixos[k.id] || (k.padrao ?? ''); }
  return r;
}
function limparValores(campos, entrada, tolerante) {
  const r = {};
  for (const k of campos) {
    if (!(k.id in (entrada || {}))) continue;
    let v = String(entrada[k.id] ?? '').replace(/\s+/g, ' ').trim();
    if (v.length > 400) throw new Aviso(`Texto muito longo em "${k.rotulo}".`);
    if (v && /[[\]]/.test(v)) throw new Aviso(`Retire os colchetes de "${k.rotulo}".`);
    if (v && k.tipo === 'cnpj' && cnpjOk(v)) v = cnpjFmt(v);
    if (v && k.tipo === 'cpf' && cpfOk(v)) v = cpfFmt(v);
    if (!tolerante && v) { const e = erroDe(k, v); if (e) throw new Aviso(`${k.rotulo}: ${e}`); }
    r[k.id] = v;
  }
  return r;
}
function erroDe(k, v) {
  if (k.tipo === 'cnpj' && !cnpjOk(v)) return 'o dígito verificador não confere.';
  if (k.tipo === 'cpf' && !cpfOk(v)) return 'o dígito verificador não confere.';
  if (k.tipo === 'dinheiro' && Motor.lerMoeda(v) === null) return 'informe um valor em reais.';
  if (k.tipo === 'data' && !dataValida(v)) return 'data inválida.';
  if (k.tipo === 'doc' && !cnpjOk(v) && !cpfOk(v)) return 'o dígito verificador não confere.';
  if ((k.tipo === 'email' || k.id === 'emailContratante') && !emailOk(v)) return 'e-mail inválido.';
  if (k.id === 'diaVenc' && !(/^\d{1,2}$/.test(v) && +v >= 1 && +v <= 31)) return 'informe um dia de 1 a 31.';
  return '';
}
function signatariosDe(c, v) {
  const g = B.lerAjuste('geral'), ex = c.extras || {}, s = [
    { papel: 'Contratante', nome: v.repContratante, email: c.contato || v.emailContratante, cpf: v.cpfRep },
    { papel: 'Contratada', nome: v.repMallora, email: g.emailSignatario || v.emailMallora }];
  for (const i of [1, 2]) if (v['test' + i]) s.push({ papel: 'Testemunha', nome: v['test' + i], cpf: v[`test${i}Cpf`], email: ex[`test${i}Email`] || g[`test${i}Email`] });
  return s;
}
export function pendencias(c, m) {
  const v = valoresDe(c, m), p = [];
  for (const k of m.campos) { if (!String(v[k.id] ?? '').trim()) { if (!k.vazio) p.push({ campo: k.id, texto: `Falta: ${k.rotulo}` }); } else { const e = erroDe(k, v[k.id]); if (e) p.push({ campo: k.id, texto: `${k.rotulo}: ${e}` }); } }
  p.push(...errosSignatarios(signatariosDe(c, v)));
  return p;
}
function errosSignatarios(s) {
  const p = s.filter(x => !emailOk(x.email)).map(x => ({ texto: `Falta o e-mail de assinatura: ${x.papel}${x.nome ? ', ' + x.nome : ''}` })), e = s.map(x => (x.email || '').toLowerCase()).filter(Boolean);
  if (new Set(e).size !== e.length) p.push({ texto: 'Cada signatário precisa de um e-mail próprio. Há endereço repetido.' });
  return p;
}
// Quem assina o aditivo ou distrato: as partes do contrato vinculado ou, no avulso, as informadas no próprio termo.
function partesTermo(a, c) {
  if (c) { const v = c.congelados; return { nome: v.razaoSocial, doc: v.cnpj, rep: v.repContratante, cpfRep: v.cpfRep, papel: 'CONTRATANTE', repMallora: v.repMallora, papelMallora: 'CONTRATADA' }; }
  const v = a.valores, pf = cpfOk(v.parteDoc), g = B.lerAjuste('geral').mallora || {};
  return { nome: v.parteNome, doc: v.parteDoc, pf, rep: v.parteRep, cpfRep: v.parteCpfRep, papel: v.papel === 'CONTRATANTE' ? 'CONTRATADA' : 'CONTRATANTE', repMallora: g.repMallora, papelMallora: v.papel || 'CONTRATADA' };
}
function signatariosTermo(a, c) {
  if (c) return signatariosDe(c, c.congelados).filter(s => s.papel !== 'Testemunha');
  const p = partesTermo(a, null), g = B.lerAjuste('geral'), nome = s => s[0] + s.slice(1).toLowerCase();
  return [{ papel: nome(p.papel), nome: p.pf ? p.nome : p.rep, email: a.valores.parteEmail, cpf: p.pf ? p.doc : p.cpfRep }, { papel: nome(p.papelMallora), nome: p.repMallora, email: g.emailSignatario || g.mallora?.emailMallora }];
}
const contratoDe = a => a.contratoId ? B.contrato(a.contratoId) : null;
export const nomeTermo = a => a.contratoId ? nomeDe(contratoDe(a)) : a.valores.parteNome || 'Outra parte a preencher';
const NOME = { contrato: 'Contrato', aditivo: 'Aditivo', distrato: 'Distrato' };

// ---------- minuta e formulário ----------
export function criar({ modeloId, clienteNome, clienteEmail, valores, enviar }, u) {
  const m = ultimos().find(x => x.id === modeloId); if (!m) throw new Aviso('Escolha um modelo em uso.');
  const c = { id: novoId(), status: 'minuta', modeloId: m.id, modeloNome: m.nome, modeloVersao: m.versao, clienteNome: String(clienteNome || '').trim().slice(0, 200), valores: limparValores(m.campos.filter(k => !doCliente(k)), valores, true), extras: {}, revisao: 0, criadoEm: agora() };
  return B.transacao(() => {
    B.salvarContrato(c); anotar(c.id, c.id, u, `Minuta criada com o modelo "${m.nome}", versão ${m.versao}.`);
    if (enviar) pedirDados(c, clienteEmail, '', u);
    return c;
  });
}
export function editar(id, { valores, extras, modeloId }, u) {
  const c = B.contrato(id); exigir(c, 'minuta', 'conferencia');
  if (modeloId && modeloId !== c.modeloId) {
    const n = ultimos().find(x => x.id === modeloId), a = B.modelo(c.modeloId); if (!n || n.familia !== a.familia) throw new Aviso('Esta versão do modelo não está disponível.');
    Object.assign(c, { modeloId: n.id, modeloNome: n.nome, modeloVersao: n.versao }); anotar(c.id, c.id, u, `Documento passou para a versão ${n.versao} do modelo.`);
  }
  Object.assign(c.valores, limparValores(B.modelo(c.modeloId).campos, valores, true));
  for (const k of ['test1Email', 'test2Email']) if (extras && k in extras) c.extras[k] = String(extras[k]).trim().slice(0, 200);
  return B.salvarContrato(c);
}
export function pedirDados(c, email, observacao, u) {
  if (typeof c === 'string') c = B.contrato(c);
  exigir(c, 'minuta', 'conferencia', 'cliente');
  email = String(email || c.clienteEmail || '').trim(); if (!emailOk(email)) throw new Aviso('Informe um e-mail válido do cliente.');
  const volta = !!c.clienteEnviouEm, m = B.modelo(c.modeloId);
  observacao = String(observacao || '').trim().slice(0, 1000);
  Object.assign(c, { status: 'cliente', clienteEmail: email, token: token(), tokenExpira: somaDias(hoje(), 30), observacao, pedidoEm: hoje() });
  B.salvarContrato(c);
  anotar(c.id, c.id, u, `${volta ? 'Correção pedida' : 'Formulário enviado'} a ${email}.${observacao ? ' Observação: ' + observacao : ''}`);
  enfileirar({ contrato: c.id, para: email, assunto: volta ? 'Mallora: correção dos dados do contrato' : 'Mallora: dados para o seu contrato',
    texto: `Prezado(a) cliente,\n\n${volta ? `Precisamos de um ajuste nos dados informados para o contrato (${m.nome}).${observacao ? `\n\n${observacao}` : ''}` : `Para preparar o contrato (${m.nome}), solicitamos os dados da empresa e de seu representante legal.`}\n\nPreencha o formulário neste endereço, exclusivo para este contrato e válido até ${br(c.tokenExpira)}:\n${link(c)}\n\nDepois da conferência, o contrato será enviado a este ou ao e-mail indicado no formulário, para assinatura eletrônica.\n\nMallora Tecnologia Ltda` });
  return c;
}
export function abrirFormulario(t) {
  const c = B.contratoPorToken(String(t)); if (!c) throw new Aviso('Este endereço não é válido. Solicite um novo à Mallora.', 404);
  if (c.status !== 'cliente') return { recebido: true };
  if (c.tokenExpira < hoje()) throw new Aviso('Este endereço venceu. Solicite um novo à Mallora.', 410);
  const m = B.modelo(c.modeloId), v = valoresDe(c, m), g = B.lerAjuste('geral').mallora || {};
  const campos = m.campos.filter(doCliente);
  return { modelo: m.nome, observacao: c.observacao, campos: campos.map(({ id, rotulo, tipo, largo, ajuda, opcoes }) => ({ id, rotulo, tipo, largo, ajuda, opcoes })), valores: Object.fromEntries(campos.map(k => [k.id, c.valores[k.id] || ''])),
    condicoes: [['Implantação', v.implantacao && moeda(Motor.lerMoeda(v.implantacao))], ['Mensalidade', v.mensalidade && moeda(Motor.lerMoeda(v.mensalidade))], ['Vencimento', v.diaVenc && 'dia ' + v.diaVenc], ['Pagamento', v.formaPagamento]].filter(x => x[1]), encarregado: g.encarregadoMallora || '', emailMallora: g.emailMallora || '' };
}
export function receberFormulario(t, valores) {
  const c = B.contratoPorToken(String(t)); if (!c) throw new Aviso('Este endereço não é válido.', 404);
  if (c.status !== 'cliente') throw new Aviso('Os dados deste contrato já foram recebidos.', 409);
  if (c.tokenExpira < hoje()) throw new Aviso('Este endereço venceu. Solicite um novo à Mallora.', 410);
  const campos = B.modelo(c.modeloId).campos.filter(doCliente), v = limparValores(campos, valores, false), falta = campos.find(k => !v[k.id]);
  if (falta) throw new Aviso(`Preencha: ${falta.rotulo}.`);
  Object.assign(c.valores, v); Object.assign(c, { status: 'conferencia', clienteEnviouEm: agora(), observacao: '' });
  B.transacao(() => {
    B.salvarContrato(c); anotar(c.id, c.id, 'Cliente', 'Dados recebidos pelo formulário.');
    avisarEscritorio({ contrato: c.id, assunto: `Contrato para conferir: ${nomeDe(c)}`, texto: `${nomeDe(c)} preencheu os dados do contrato (${c.modeloNome}). O documento aguarda conferência e aprovação:\n${config.url}/#c-${c.id}` });
  });
}
export function paraConferencia(id, u) { // a própria equipe preencheu, ou desistiu de esperar o cliente
  const c = B.contrato(id); exigir(c, 'minuta', 'cliente');
  const antes = c.status; c.status = 'conferencia'; c.token = null; anotar(c.id, c.id, u, antes === 'cliente' ? 'Formulário do cliente encerrado; dados a cargo da equipe.' : 'Minuta enviada para conferência.');
  return B.salvarContrato(c);
}
export function excluir(id) {
  const c = B.contrato(id); exigir(c, 'minuta', 'cliente', 'conferencia'); if (c.numero) throw new Aviso('Contrato numerado não pode ser excluído, apenas cancelado.', 409);
  B.transacao(() => { B.rodar('DELETE FROM emails WHERE contrato=?', id); B.rodar('DELETE FROM eventos WHERE contrato=?', id); B.rodar('DELETE FROM contratos WHERE id=?', id); });
}

// ---------- documento ----------
async function montar(c, valores) {
  const { m, bytes, partes } = await carregar(c.modeloId), r = Motor.preencher(partes, m.marcas, m.campos, valores || valoresDe(c, m)), rotulo = c.numero ? `CONTRATO Nº ${c.numero}` : 'MINUTA, SEM NÚMERO';
  Motor.numerar(r.partes, rotulo); return Motor.gerarDocx(bytes, r.partes, rotulo);
}
export const textoTermo = (a, c = contratoDe(a)) => a.textoManual ? a.texto : redigir(a, c);
async function montarTermo(a) { // o papel timbrado é o do modelo do contrato ou, no avulso, o do modelo em uso
  const c = contratoDe(a), { m, bytes, partes } = await carregar(c ? c.modeloId : a.modeloId), v = c ? c.congelados : valoresDe({ valores: {} }, m);
  const d = Motor.preencher(partes, m.marcas, m.campos, v);
  Motor.corpoNovo(d.partes, linhasTermo(a, c, textoTermo(a, c), partesTermo(a, c))); return Motor.gerarDocx(bytes, d.partes, `${a.numero ? '' : 'Minuta de '}${NOME[a.classe]}${a.numero ? ' ' + a.numero : ''}`);
}
export async function previa(ref) { const a = B.termo(ref); if (a) return montarTermo(a); const c = B.contrato(ref); if (!c) throw new Aviso('Contrato não encontrado.', 404); return montar(c, c.congelados && !['minuta', 'cliente', 'conferencia'].includes(c.status) ? c.congelados : null); }

function reservarNumero(c) {
  B.transacao(() => {
    const n = numeracao(), ano = +hoje().slice(0, 4), chave = n.reinicia && n.ano ? ano : 0;
    let seq = B.um('SELECT ultimo FROM numeradores WHERE ano=?', chave)?.ultimo || 0;
    do seq++; while (B.um('SELECT 1 FROM contratos WHERE numero=?', montarNumero(n, ano, seq)));
    B.rodar('INSERT INTO numeradores VALUES(?,?) ON CONFLICT(ano) DO UPDATE SET ultimo=excluded.ultimo', chave, seq);
    Object.assign(c, { numero: montarNumero(n, ano, seq), ano, seq }); B.salvarContrato(c);
  });
}
async function emitir(o, tipo, contratoId, docx, signatarios, dados, u) {
  const pdf = await paraPdf(docx), revisao = (o.revisao || 0) + 1, id = novoId();
  B.gravarArquivo(`emissoes/${id}.docx`, docx); B.gravarArquivo(`emissoes/${id}.pdf`, pdf);
  B.transacao(() => {
    B.rodar(`INSERT INTO emissoes(id,tipo,ref,contrato,revisao,criada,status,sha_docx,sha_pdf,signatarios) VALUES(?,?,?,?,?,?,'pronta',?,?,?)`, id, tipo, o.id, contratoId, revisao, agora(), sha256(docx), sha256(pdf), JSON.stringify(signatarios));
    Object.assign(o, dados, { status: 'aprovado', revisao, aprovadoEm: agora(), aprovadoPor: u }); delete o.erroEnvio;
    guardar(o);
    anotar(contratoId, o.id, u, `${NOME[tipo]} aprovado com o número ${o.numero}${revisao > 1 ? `, revisão ${revisao}` : ''}.`);
  });
}
export async function aprovar(id, versao, u) {
  const c = B.contrato(id); exigir(c, 'conferencia');
  if (versao && versao !== c.atualizadoEm) throw new Aviso('O contrato foi alterado depois que esta página foi aberta. Confira novamente antes de aprovar.', 409);
  const m = B.modelo(c.modeloId), p = pendencias(c, m); if (p.length) throw new Aviso(p.map(x => x.texto).slice(0, 5).join('; ') + '.');
  const v = valoresDe(c, m); if (m.campos.some(k => k.id === 'assinatura') && !v.assinatura) v.assinatura = hoje();
  if (!c.numero) reservarNumero(c);
  await emitir(c, 'contrato', c.id, await montar(c, v), signatariosDe(c, v), { congelados: v, regras: m.regras, token: null }, u);
  return enviarAssinatura(c.id, u);
}

// ---------- assinatura ----------
const obter = ref => B.contrato(ref) || B.termo(ref), guardar = o => o.classe ? B.salvarTermo(o) : B.salvarContrato(o);
export async function enviarAssinatura(ref, u) {
  const o = obter(ref); exigir(o, 'aprovado');
  const e = B.emissaoAtual(ref), contratoId = o.contratoId || o.id, pdf = lerIntegro(`emissoes/${e.id}.pdf`, e.sha_pdf);
  const sg = JSON.parse(e.signatarios), titulo = `${NOME[o.classe || 'contrato']} ${o.numero}, Mallora`;
  let r;
  try { r = await provedor.enviar({ titulo, pdf, signatarios: sg, mensagem: 'Segue o documento para leitura e assinatura eletrônica. Mallora Tecnologia Ltda.' }); }
  catch (x) { // sem reenvio automático: após falha de rede, o documento pode ter chegado ao serviço
    console.error('envio para assinatura:', x.message); o.erroEnvio = String(x.message).slice(0, 300); guardar(o); anotar(contratoId, ref, 'Sistema', 'O envio para assinatura falhou.');
    return { erroEnvio: o.erroEnvio };
  }
  B.transacao(() => {
    B.rodar("UPDATE emissoes SET status='enviada', provedor=?, externo=? WHERE id=?", provedor.nome, r.externo, e.id);
    o.status = 'assinatura'; o.enviadoEm = agora(); delete o.erroEnvio; guardar(o); anotar(contratoId, ref, u, `Enviado para assinatura eletrônica a ${sg.map(s => s.email).join(', ')}.`);
  });
  return {};
}
export function lerIntegro(nome, sha) { const b = fs.readFileSync(B.arquivo(nome)); if (sha256(b) !== sha) throw new Error('O arquivo guardado foi alterado e não confere com o registro.'); return b; }

export async function sincronizar(externo) {
  const e = B.um('SELECT * FROM emissoes WHERE externo=?', externo); if (!e || e.status !== 'enviada' || e.provedor !== provedor.nome) return;
  const r = await provedor.consultar(externo), o = obter(e.ref), url = `${config.url}/#${e.tipo === 'contrato' ? 'c' : 'a'}-${o.id}`;
  B.rodar('UPDATE emissoes SET assinaturas=? WHERE id=?', JSON.stringify(r.assinaturas), e.id);
  if (r.status === 'recusado') {
    const s = r.assinaturas.find(x => x.recusadoEm);
    B.transacao(() => {
      B.rodar("UPDATE emissoes SET status='recusada' WHERE id=?", e.id); o.status = 'recusado'; o.recusa = s.motivo || ''; guardar(o);
      anotar(e.contrato, o.id, 'Sistema', `Assinatura recusada por ${s.nome || s.email}.${s.motivo ? ' Motivo: ' + s.motivo : ''}`);
      avisarEscritorio({ contrato: e.contrato, assunto: `Assinatura recusada: ${o.numero}`, texto: `${s.nome || s.email} recusou a assinatura de ${o.numero}.${s.motivo ? `\nMotivo: ${s.motivo}` : ''}\n\n${url}` });
    });
  } else if (r.status === 'assinado') {
    const pdf = await r.baixar(); if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('A via assinada recebida não é um PDF.');
    const data = dia(Math.max(...r.assinaturas.map(s => +new Date(s.assinadoEm))));
    B.gravarArquivo(`emissoes/${e.id}-assinado.pdf`, pdf);
    B.transacao(() => { B.rodar("UPDATE emissoes SET status='assinada', sha_assinado=? WHERE id=?", sha256(pdf), e.id); concluir(o, e, data, 'Sistema', url); });
  }
}
function concluir(o, e, data, quem, url) {
  o.status = e.tipo === 'contrato' ? 'vigor' : 'assinado'; o.assinadoEm = data; delete o.recusa;
  if (e.tipo === 'contrato') o.mensalidades = [{ desc: 'Mensalidade', valor: Motor.lerMoeda(o.congelados.mensalidade) || 0, base: data }];
  guardar(o); anotar(e.contrato, o.id, quem, `Assinado por todos em ${br(data)}. Via assinada arquivada.`);
  const c = o.classe && contratoDe(o), T = o.classe && TIPOS[o.tipo];
  if (c) {
    if (o.classe === 'distrato' && ['vigor', 'aviso'].includes(c.status)) { // correm daqui os prazos de entrega e eliminação dos dados
      Object.assign(c, { status: 'distratado', aviso: { por: 'Distrato', recebidoEm: data, dataCancelamento: o.valores.dataFim } }); delete c.prazosFeitos; B.salvarContrato(c);
    } else if (T.aplicar) { T.aplicar(c, o.valores); B.salvarContrato(c); }
    anotar(c.id, c.id, quem, o.classe === 'distrato' ? `Distrato ${o.numero} assinado em ${br(data)}. O contrato produz efeitos até ${br(o.valores.dataFim)}.` : `Aditivo ${o.numero} assinado em ${br(data)}: ${T.nome}.`);
  }
  avisarEscritorio({ contrato: e.contrato, assunto: `Assinado: ${o.numero}`, texto: `${o.numero} foi assinado por todos em ${br(data)}. A via assinada está arquivada:\n${url}` });
}
export function assinaturaManual(ref, data, pdf, u) { // assinatura em papel ou por outro meio
  const o = obter(ref); exigir(o, 'aprovado', 'recusado');
  if (!dataValida(data) || data > hoje()) throw new Aviso('Informe a data da última assinatura, que não pode ser futura.');
  if (!Buffer.isBuffer(pdf) || pdf.subarray(0, 5).toString() !== '%PDF-') throw new Aviso('Anexe a via assinada em PDF.');
  const e = B.emissaoAtual(ref); B.gravarArquivo(`emissoes/${e.id}-assinado.pdf`, pdf);
  B.transacao(() => { B.rodar("UPDATE emissoes SET status='assinada', provedor='Via anexada', sha_assinado=? WHERE id=?", sha256(pdf), e.id); concluir(o, e, data, u, config.url); });
}
async function recolher(o) { // retira o documento do serviço; se a última assinatura acabou de ocorrer, ela prevalece
  const e = B.emissaoAtual(o.id); if (!e || e.status !== 'enviada') return;
  await sincronizar(e.externo);
  if (!['assinatura', 'recusado'].includes(obter(o.id).status)) throw new Aviso('O documento acabou de ser assinado por todos e já está arquivado.', 409);
  if (obter(o.id).status === 'assinatura') {
    if (e.provedor === provedor.nome) await provedor.cancelar(e.externo); else if (e.provedor !== 'Simulação') throw new Aviso(`Este documento foi enviado pelo serviço ${e.provedor}, que não está mais configurado.`, 409);
    B.rodar("UPDATE emissoes SET status='retirada' WHERE id=?", e.id);
  }
}
export async function alterar(ref, u) {
  let o = obter(ref); exigir(o, 'aprovado', 'assinatura', 'recusado'); await recolher(o); o = obter(ref);
  o.status = o.classe ? 'minuta' : 'conferencia'; delete o.erroEnvio; delete o.recusa; guardar(o);
  anotar(o.contratoId || o.id, ref, u, 'Documento retirado da assinatura para alteração. O número é mantido.');
}
export async function cancelar(ref, motivo, u) {
  motivo = String(motivo || '').trim(); if (!motivo) throw new Aviso('Informe o motivo.');
  let o = obter(ref); exigir(o, 'conferencia', 'minuta', 'aprovado', 'assinatura', 'recusado'); if (!o.numero) throw new Aviso('Documento sem número deve ser excluído, não cancelado.');
  await recolher(o); o = obter(ref); o.status = 'cancelado'; o.token = null; guardar(o); anotar(o.contratoId || o.id, ref, u, 'Cancelado antes da assinatura. Motivo: ' + motivo);
}

// ---------- vigência ----------
export function mudarContato(id, email, u) { const c = B.contrato(id); exigir(c, 'vigor', 'aviso', 'distratado'); if (!emailOk(email)) throw new Aviso('E-mail inválido.'); c.contato = email; B.salvarContrato(c); anotar(id, id, u, `E-mail de comunicações do contratante alterado para ${email}.`); }
export function calcularReajuste(c, indice, percentual) {
  const x = c.mensalidades?.[indice], n = typeof percentual === 'number' ? percentual : Number(String(percentual).replace(',', '.'));
  if (!x || !Number.isFinite(n) || n <= -50 || n >= 100) throw new Aviso('Informe o percentual, por exemplo 4,83.');
  const data = somaAnos(x.base, 1), novo = Math.round(x.valor * (1 + n / 100) * 100) / 100, pct = n.toFixed(2).replace('.', ',') + '%';
  return { data, novo, texto: `Prezado(a) cliente,\n\nNos termos da cláusula de reajuste do Contrato nº ${c.numero}, o valor referente a "${x.desc}" passa de ${moeda(x.valor)} para ${moeda(novo)} a partir de ${br(data)}, pela variação de ${pct} do IPCA/IBGE acumulada em 12 meses.\n\nMallora Tecnologia Ltda`, pct };
}
export function reajustar(id, { indice, percentual, avisar, texto }, u) {
  const c = B.contrato(id); exigir(c, 'vigor'); const r = calcularReajuste(c, +indice, percentual), x = c.mensalidades[+indice];
  if (r.data > hoje()) throw new Aviso(`O reajuste só pode ser aplicado a partir de ${br(r.data)}, por força da periodicidade mínima anual (Lei nº 10.192/2001, art. 2º, § 1º).`);
  B.transacao(() => {
    anotar(id, id, u, `Reajuste de ${r.pct} em "${x.desc}": de ${moeda(x.valor)} para ${moeda(r.novo)}, com efeito em ${br(r.data)}.`);
    x.valor = r.novo; x.base = r.data; B.salvarContrato(c);
    if (avisar) enfileirar({ contrato: id, para: c.contato || c.congelados.emailContratante, assunto: `Mallora: reajuste anual do Contrato nº ${c.numero}`, texto: String(texto || r.texto).slice(0, 4000) });
  });
}
export function avisoPrevio(id, { por, data }, u) {
  const c = B.contrato(id); exigir(c, 'vigor'); if (!dataValida(data) || data > hoje()) throw new Aviso('A data do recebimento é inválida ou futura.');
  if (!['Contratante', 'Contratada'].includes(por)) throw new Aviso('Informe quem denunciou o contrato.');
  c.status = 'aviso'; c.aviso = { por, recebidoEm: data, dataCancelamento: somaDias(data, c.regras?.avisoDias || 30) }; B.salvarContrato(c);
  anotar(id, id, u, `Aviso prévio dado pela parte ${por.toLowerCase()} e recebido em ${br(data)}. Data do Cancelamento: ${br(c.aviso.dataCancelamento)}.`);
}
export function retirarAviso(id, u) { const c = B.contrato(id); exigir(c, 'aviso'); c.status = 'vigor'; delete c.aviso; delete c.prazosFeitos; B.salvarContrato(c); anotar(id, id, u, 'Aviso prévio retirado.'); }
export function prazoFeito(id, prazo, data, u, prazos) {
  const c = B.contrato(id); exigir(c, 'aviso', 'distratado'); const x = prazos(c).find(p => p.id === prazo && !p.feito); if (!x) throw new Aviso('Prazo não encontrado.', 404);
  if (!dataValida(data) || data > hoje()) throw new Aviso('A data é inválida ou futura.');
  const feitos = c.prazosFeitos ||= {};
  if (prazo === 'elim' && !feitos.copia) throw new Aviso('Registre antes a entrega da cópia: os dados não podem ser eliminados sem ela (item 10.3 do contrato padrão).');
  feitos[prazo] = data; B.salvarContrato(c); anotar(id, id, u, `${x.t}: feito em ${br(data)}.`);
}
export function encerrar(id, u, prazos) { const c = B.contrato(id); exigir(c, 'aviso', 'distratado'); if (prazos(c).some(x => !x.feito)) throw new Aviso('Conclua antes todos os prazos do encerramento.'); c.status = 'encerrado'; c.encerradoEm = c.aviso.dataCancelamento; B.salvarContrato(c); anotar(id, id, u, `Contrato encerrado com efeito em ${br(c.encerradoEm)}.`); }

// ---------- aditivos e distratos ----------
export function criarTermo({ tipo, contratoId }, u) {
  if (!Object.hasOwn(TIPOS, tipo)) throw new Aviso('Finalidade desconhecida.');
  const T = TIPOS[tipo], c = contratoId ? B.contrato(contratoId) : null; if (contratoId || c) exigir(c, ...(T.classe === 'distrato' ? ['vigor', 'aviso'] : ['vigor']));
  if (!c && !T.avulso) throw new Aviso('Esta finalidade depende de um contrato cadastrado no sistema.');
  if (c && ['delivery', 'distrato'].includes(tipo) && B.termosDe(c.id).some(a => a.tipo === tipo && a.status !== 'cancelado')) throw new Aviso(tipo === 'distrato' ? 'Já existe distrato para este contrato.' : 'Já existe aditivo de Delivery neste contrato.');
  const m = ultimos()[0]; if (!m) throw new Aviso('Cadastre primeiro um modelo, que fornece o papel timbrado.');
  const a = { id: novoId(), classe: T.classe, contratoId: c?.id || null, modeloId: c ? null : m.id, tipo, status: 'minuta', valores: {}, revisao: 0, criadoEm: agora() };
  for (const k of camposDe(a)) if (k.padrao) a.valores[k.id] = k.padrao;
  B.salvarTermo(a); anotar(a.contratoId || a.id, a.id, u, `Minuta de ${T.classe} ${c ? `vinculada ao contrato ${c.numero}` : 'avulsa'} criada.`);
  if (c) anotar(c.id, c.id, u, `Minuta de ${T.classe} criada: ${T.nome}.`);
  return a;
}
export function editarTermo(id, { valores, texto, textoManual }) {
  const a = B.termo(id); exigir(a, 'minuta');
  for (const k of camposDe(a)) if (valores && k.id in valores) {
    let v = String(valores[k.id]).trim().slice(0, 8000); if (!k.area) v = v.replace(/\s+/g, ' ');
    if (k.tipo === 'cpf' && cpfOk(v)) v = cpfFmt(v); if (k.tipo === 'doc') v = cnpjOk(v) ? cnpjFmt(v) : cpfOk(v) ? cpfFmt(v) : v;
    a.valores[k.id] = v;
  }
  if (textoManual !== undefined) { a.textoManual = !!textoManual; a.texto = a.textoManual ? String(texto || '').slice(0, 40000) : null; }
  return B.salvarTermo(a);
}
export function excluirTermo(id) {
  const a = B.termo(id); exigir(a, 'minuta'); if (a.numero) throw new Aviso('Documento numerado não pode ser excluído, apenas cancelado.', 409);
  B.transacao(() => { B.rodar('DELETE FROM eventos WHERE ref=?', id); B.rodar('DELETE FROM termos WHERE id=?', id); });
}
export function pendenciasTermo(a) {
  const p = [], v = a.valores, c = contratoDe(a);
  for (const k of camposDe(a)) {
    if (!exigido(k, v)) continue;
    if (!v[k.id]) p.push({ campo: k.id, texto: `Falta: ${k.rotulo}` }); else { const e = erroDe(k, v[k.id]) || (k.opcoes && !k.opcoes.includes(v[k.id]) ? 'escolha uma das opções.' : ''); if (e) p.push({ campo: k.id, texto: `${k.rotulo}: ${e}` }); }
  }
  if (a.classe === 'distrato' && c && dataValida(v.dataFim) && v.dataFim < hoje()) p.push({ campo: 'dataFim', texto: 'O término não pode ser anterior a hoje: dele correm os prazos de entrega e eliminação dos dados' });
  if (!c && !partesTermo(a, c).repMallora) p.push({ texto: 'Cadastre em Ajustes o representante da Mallora' });
  if (!p.length && /\[[^\]]+\]/.test(textoTermo(a, c))) p.push({ texto: 'Ainda há trecho entre colchetes no texto' });
  return [...p, ...errosSignatarios(signatariosTermo(a, c))];
}
function numerarTermo(a, c) {
  const L = a.classe === 'distrato' ? 'D' : 'A';
  if (c) { a.ordem = Math.max(0, ...B.termosDe(c.id).filter(x => x.classe === a.classe).map(x => x.ordem || 0)) + 1; a.numero = `${c.numero}/${L}${String(a.ordem).padStart(2, '0')}`; return B.salvarTermo(a); }
  B.transacao(() => { // avulsos têm sequência própria, sem consumir números de contrato
    const n = numeracao(), ano = +hoje().slice(0, 4), chave = (L === 'D' ? 200000 : 100000) + (n.reinicia && n.ano ? ano : 0), seq = (B.um('SELECT ultimo FROM numeradores WHERE ano=?', chave)?.ultimo || 0) + 1;
    B.rodar('INSERT INTO numeradores VALUES(?,?) ON CONFLICT(ano) DO UPDATE SET ultimo=excluded.ultimo', chave, seq);
    a.numero = montarNumero({ ...n, prefixo: [n.prefixo, L].filter(Boolean).join(n.separador) }, ano, seq); B.salvarTermo(a);
  });
}
export async function aprovarTermo(id, versao, u) {
  const a = B.termo(id); exigir(a, 'minuta'); const c = contratoDe(a);
  if (c && !(a.classe === 'distrato' ? ['vigor', 'aviso'] : ['vigor']).includes(c.status)) throw new Aviso('O contrato não está em vigor.', 409);
  if (versao && versao !== a.atualizadoEm) throw new Aviso('O documento foi alterado depois que esta página foi aberta. Confira novamente antes de aprovar.', 409);
  const p = pendenciasTermo(a); if (p.length) throw new Aviso(p.map(x => x.texto).slice(0, 5).join('; ') + '.');
  const outro = c && B.termosDe(c.id).find(x => ['aprovado', 'assinatura', 'recusado'].includes(x.status)); if (outro) throw new Aviso(`O ${outro.classe} ${outro.numero} ainda aguarda assinatura. Conclua-o ou cancele-o antes, pois um termo pode modificar o outro.`, 409);
  a.texto = textoTermo(a, c); a.textoManual = !!a.textoManual;
  if (!a.numero) numerarTermo(a, c);
  await emitir(a, a.classe, a.contratoId || a.id, await montarTermo(a), signatariosTermo(a, c), {}, u);
  return enviarAssinatura(a.id, u);
}
export { totalMensal, TIPOS, camposDe };
