import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { config, conferirConfig } from './config.js';
import * as B from './banco.js';
import * as C from './ciclo.js';
import * as A from './acesso.js';
import * as M from './modelos.js';
import { CHAVES, conferirTexto, variaveisDe } from './termos.js';
import { prazosDe } from './prazos.js';
import { ipca12 } from './ipca.js';
import { paraPdf } from './pdf.js';
import { provedor } from './assinatura/index.js';
import { agir } from './assinatura/simulada.js';
import { correioAtivo } from './correio.js';
import { decifrar } from './pacote-cifrado.js';
import { semear } from './demonstracao.js';
import { iniciarAgenda } from './agenda.js';
import { Aviso, comTrava, emailOk, hoje } from './util.js';

// O leitor de PDF do navegador não funciona sob a política geral; ao arquivo basta não ser exibido em outros sites.
const comoPdf = res => res.type('pdf').set('Content-Security-Policy', "frame-ancestors 'self'");
const PUB = fileURLToPath(new URL('../public/', import.meta.url)), pagina = n => (_q, r) => r.sendFile(path.join(PUB, n));
export const app = express();
app.disable('x-powered-by'); app.set('trust proxy', config.proxies);
app.use((req, res, seguir) => {
  res.set({ 'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-src 'self' blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'self'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', ...(config.producao ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}) });
  // Pedidos que alteram dados só são aceitos quando partem do próprio sistema.
  if (!['GET', 'HEAD'].includes(req.method) && !req.path.startsWith('/avisos/')) { const o = req.get('origin'); if (o && o !== new URL(config.url).origin) throw new Aviso('Origem não permitida.', 403); if (!req.is('json') && !req.is('application/pdf')) throw new Aviso('Formato não aceito.', 415); }
  if (/^\/(api|f)\//.test(req.path)) res.set('Cache-Control', 'no-store');
  seguir();
});

app.get('/saude', (_q, r) => { B.um('SELECT 1'); r.json({ ok: true }); });
// Aviso do serviço de assinatura: responde logo e relê o estado na origem.
app.post('/avisos/assinatura', express.raw({ type: () => true, limit: '1mb' }), (req, res) => {
  const externo = provedor.lerAviso(req); if (!externo) return res.status(401).end();
  res.status(200).end();
  const e = B.um('SELECT contrato FROM emissoes WHERE externo=?', externo);
  if (e) comTrava(e.contrato, () => C.sincronizar(externo)).catch(x => console.error('assinatura:', x.message));
});
const json = express.json({ limit: '200kb' }), grande = express.json({ limit: '25mb' });

// ---------- formulário do cliente ----------
app.get('/f/:token', pagina('formulario.html'));
const semAbuso = (req, _r, s) => { A.limitar('form:' + req.ip, 60, 9e5); s(); };
app.get('/api/publico/:token', semAbuso, (req, res) => res.json(C.abrirFormulario(req.params.token)));
app.post('/api/publico/:token', semAbuso, json, async (req, res) => { const c = B.contratoPorToken(req.params.token); await comTrava(c?.id || 'x', () => C.receberFormulario(req.params.token, req.body?.valores)); res.json({}); });

// ---------- acesso ----------
app.post('/api/entrar', json, async (req, res) => { await A.entrar(req, res); res.json({}); });
app.post('/api/sair', json, (req, res) => { A.sair(req, res); res.json({}); });
const api = express.Router(); app.use('/api', api);
api.use(A.exigirUsuario);
api.use((req, res, s) => (/^\/modelos/.test(req.path) ? grande : json)(req, res, s));
const so = A.exigirAprovador, quem = req => req.usuario.nome;

const resumo = c => { const px = prazosDe(c).find(x => !x.feito); return { id: c.id, numero: c.numero, nome: C.nomeDe(c), cnpj: c.valores.cnpj, modelo: c.modeloNome, status: c.status, criadoEm: c.criadoEm, mensal: c.mensalidades ? C.totalMensal(c) : null, prazo: px && { data: px.data, vencido: px.vencido }, erroEnvio: !!c.erroEnvio, aditivos: B.termosDe(c.id).filter(a => a.classe === 'aditivo').map(a => ({ status: a.status })) }; };
const modeloBreve = m => ({ id: m.id, familia: m.familia, nome: m.nome, versao: m.versao, nota: m.nota, regras: m.regras, campos: m.campos.map(k => ({ ...k, cliente: C.doCliente(k) })), observacoes: m.marcas.filter(x => x.acao === 'remover').map(({ texto, antes, depois }) => ({ texto, antes, depois })) });
api.get('/inicio', (req, res) => res.json({ usuario: req.usuario, hoje: hoje(), assinatura: { nome: provedor.nome, real: provedor.real }, demonstracao: config.demonstracao, correioAtivo, contratos: B.contratos().map(resumo), modelos: M.ultimos().map(modeloBreve), tipos: Object.entries(C.TIPOS).map(([id, t]) => ({ id, nome: t.nome, classe: t.classe, avulso: !!t.avulso })) }));

// ---------- contratos ----------
const breve = e => e && { id: e.id, revisao: e.revisao, criada: e.criada, status: e.status, provedor: e.provedor, sha: e.sha_assinado || e.sha_pdf, assinado: !!e.sha_assinado, assinaturas: JSON.parse(e.assinaturas || 'null') || JSON.parse(e.signatarios).map(({ nome, email }) => ({ nome, email })), simulada: e.provedor === 'Simulação' && e.status === 'enviada' ? e.externo : undefined };
function verContrato(id) {
  const c = B.contrato(id); if (!c) throw new Aviso('Contrato não encontrado.', 404);
  const m = B.modelo(c.modeloId), nova = M.ultimos().find(x => x.familia === m.familia && x.versao > m.versao), g = B.lerAjuste('geral');
  const { token, ...resto } = c;
  return { ...resto, nome: C.nomeDe(c), link: c.status === 'cliente' ? `${config.url}/f/${token}` : null, modelo: modeloBreve(m), nova: nova && { id: nova.id, versao: nova.versao }, fixos: g.mallora || {}, testemunhasPadrao: { test1Email: g.test1Email, test2Email: g.test2Email },
    pendencias: ['minuta', 'conferencia', 'cliente'].includes(c.status) ? C.pendencias(c, m) : [], prazos: prazosDe(c), total: C.totalMensal(c), emissoes: B.emissoesDe(id).map(breve), historico: B.historico(id),
    termos: B.termosDe(id).map(a => ({ id: a.id, classe: a.classe, numero: a.numero, status: a.status, nome: C.TIPOS[a.tipo].nome })) };
}
const rota = (metodo, url, ...f) => { const h = f.pop(); api[metodo](url, ...f, async (req, res) => { const id = req.params.id, chave = B.termo(id)?.contratoId || id; res.json(await comTrava(chave, () => h(req, id)) ?? {}); }); };
api.post('/contratos', (req, res) => res.json({ id: C.criar(req.body, quem(req)).id }));
api.get('/contratos/:id', (req, res) => res.json(verContrato(req.params.id)));
rota('put', '/contratos/:id', (req, id) => { const c = C.editar(id, req.body, quem(req)); return { atualizadoEm: c.atualizadoEm, pendencias: C.pendencias(c, B.modelo(c.modeloId)) }; });
rota('delete', '/contratos/:id', (_r, id) => C.excluir(id));
rota('post', '/contratos/:id/pedir', (req, id) => { C.pedirDados(id, req.body.email, req.body.observacao, quem(req)); });
rota('post', '/contratos/:id/conferencia', (req, id) => { C.paraConferencia(id, quem(req)); });
rota('post', '/contratos/:id/aprovar', so, (req, id) => C.aprovar(id, req.body.versao, quem(req)));
rota('post', '/contratos/:id/contato', (req, id) => C.mudarContato(id, req.body.email, quem(req)));
rota('post', '/contratos/:id/reajuste/previa', (req, id) => C.calcularReajuste(B.contrato(id), +req.body.indice, req.body.percentual));
rota('post', '/contratos/:id/reajuste', so, (req, id) => C.reajustar(id, req.body, quem(req)));
rota('post', '/contratos/:id/aviso', so, (req, id) => C.avisoPrevio(id, req.body, quem(req)));
rota('delete', '/contratos/:id/aviso', so, (req, id) => C.retirarAviso(id, quem(req)));
rota('post', '/contratos/:id/prazos/:prazo', (req, id) => C.prazoFeito(id, req.params.prazo, req.body.data, quem(req), prazosDe));
rota('post', '/contratos/:id/encerrar', so, (req, id) => C.encerrar(id, quem(req), prazosDe));
api.get('/ipca', async (_q, res) => res.json(await ipca12()));
api.get('/prazos', (_q, res) => res.json(B.contratos().flatMap(c => prazosDe(c).filter(x => !x.feito).map(x => ({ ...x, contrato: c.id, numero: c.numero, nome: C.nomeDe(c) }))).sort((a, b) => a.data < b.data ? -1 : 1)));

// ---------- aditivos e distratos ----------
const contratoBreve = a => { const c = a.contratoId && B.contrato(a.contratoId); return c ? { id: c.id, numero: c.numero, nome: C.nomeDe(c), status: c.status } : null; };
api.get('/termos', (_q, res) => res.json(B.termos().map(a => ({ id: a.id, classe: a.classe, numero: a.numero, status: a.status, finalidade: C.TIPOS[a.tipo].nome, nome: C.nomeTermo(a), objeto: a.valores.contratoObjeto, contrato: contratoBreve(a), criadoEm: a.criadoEm, assinadoEm: a.assinadoEm, dataFim: a.valores.dataFim }))));
api.post('/termos', async (req, res) => res.json({ id: (await comTrava(req.body.contratoId || 'termos', () => C.criarTermo(req.body, quem(req)))).id }));
api.get('/termos/:id', (req, res) => {
  const a = B.termo(req.params.id); if (!a) throw new Aviso('Documento não encontrado.', 404);
  res.json({ ...a, texto: a.status === 'minuta' ? C.textoTermo(a) : a.texto, nome: C.TIPOS[a.tipo].nome, parte: C.nomeTermo(a), campos: C.camposDe(a), aplica: !!C.TIPOS[a.tipo].aplicar, contrato: contratoBreve(a), pendencias: a.status === 'minuta' ? C.pendenciasTermo(a) : [], emissoes: B.emissoesDe(a.id).map(breve), historico: B.historico(a.id) });
});
rota('put', '/termos/:id', (req, id) => { const a = C.editarTermo(id, req.body); return { atualizadoEm: a.atualizadoEm, texto: C.textoTermo(a), pendencias: C.pendenciasTermo(a) }; });
rota('delete', '/termos/:id', (_r, id) => C.excluirTermo(id));
rota('post', '/termos/:id/aprovar', so, (req, id) => C.aprovarTermo(id, req.body.versao, quem(req)));
api.get('/textos', (_q, res) => { const t = B.lerAjuste('textos'); res.json(CHAVES.map(k => ({ ...k, texto: t[k.chave] || '', variaveis: variaveisDe(k.chave) }))); });
api.put('/textos', so, (req, res) => { const { chave, texto } = req.body; B.gravarAjuste('textos', { ...B.lerAjuste('textos'), [chave]: conferirTexto(chave, texto) }); res.json({}); });

// ---------- providências comuns a contratos, aditivos e distratos ----------
rota('post', '/documentos/:id/enviar', so, (req, id) => C.enviarAssinatura(id, quem(req)));
rota('post', '/documentos/:id/alterar', so, (req, id) => C.alterar(id, quem(req)));
rota('post', '/documentos/:id/cancelar', so, (req, id) => C.cancelar(id, req.body.motivo, quem(req)));
rota('post', '/documentos/:id/conferir', async (_r, id) => { const e = B.emissaoAtual(id); if (e?.externo) await C.sincronizar(e.externo); });
rota('post', '/documentos/:id/via', so, express.raw({ type: 'application/pdf', limit: '32mb' }), (req, id) => C.assinaturaManual(id, String(req.query.data), req.body, quem(req)));
api.get('/documentos/:id/previa', async (req, res) => comoPdf(res).send(await paraPdf(await C.previa(req.params.id))));
api.get('/emissoes/:id/:tipo', (req, res) => {
  const e = B.um('SELECT * FROM emissoes WHERE id=?', req.params.id), t = { word: ['.docx', e?.sha_docx, 'docx'], pdf: ['.pdf', e?.sha_pdf, 'pdf'], assinado: ['-assinado.pdf', e?.sha_assinado, 'pdf'] }[req.params.tipo];
  if (!t?.[1]) throw new Aviso('Arquivo não encontrado.', 404);
  const o = B.contrato(e.ref) || B.termo(e.ref), nome = o.classe ? C.nomeTermo(o) : C.nomeDe(o);
  if (t[2] === 'pdf') comoPdf(res); else res.type(t[2]);
  res.set('Content-Disposition', `${req.query.baixar || t[2] === 'docx' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(`${o.numero.replace('/', '-')} ${nome}${req.params.tipo === 'assinado' ? ', assinado' : ''}.${t[2]}`)}`);
  res.send(C.lerIntegro(`emissoes/${e.id}${t[0]}`, t[1]));
});
if (!provedor.real && provedor.nome === 'Simulação') api.post('/simulacao/:externo/:i/:acao', async (req, res) => {
  const { externo, i, acao } = req.params, e = B.um('SELECT contrato FROM emissoes WHERE externo=?', externo); if (!e) throw new Aviso('Documento não encontrado.', 404);
  if (!['assinar', 'recusar'].includes(acao)) throw new Aviso('Ação desconhecida.');
  await comTrava(e.contrato, async () => { agir(externo, +i, acao); await C.sincronizar(externo); }); res.json({});
});

// ---------- modelos ----------
api.get('/modelos', (_q, res) => { const uso = B.contratos(); res.json(B.modelos().map(m => ({ ...modeloBreve(m), arquivo: m.arquivo, uso: uso.filter(c => c.modeloId === m.id).length }))); });
api.get('/modelos/:id/original', (req, res) => { const m = B.modelo(req.params.id); if (!m) throw new Aviso('Modelo não encontrado.', 404); res.type('docx').set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(m.arquivo)}`).send(fs.readFileSync(B.arquivo('modelos', m.id + '.docx'))); });
api.post('/modelos/analisar', so, async (req, res) => res.json(await M.analisar(req.body)));
api.post('/modelos/pacote', so, async (req, res) => res.json({ id: (await M.importarPacote(req.body.pacote)).id }));
api.post('/modelos', so, async (req, res) => res.json({ id: (await M.salvarVersao(req.body)).id }));

// ---------- ajustes ----------
api.get('/ajustes', so, (_q, res) => { const ano = +hoje().slice(0, 4), n = C.numeracao(); res.json({ ...B.lerAjuste('geral'), numeracao: n, ultimo: B.um('SELECT ultimo FROM numeradores WHERE ano=?', n.reinicia && n.ano ? ano : 0)?.ultimo || 0, usuarios: B.todos('SELECT id, email, nome, papel FROM usuarios ORDER BY nome'), emails: B.todos('SELECT id, para, assunto, texto, criado, status, erro FROM emails ORDER BY id DESC LIMIT 50'), assinatura: provedor.nome, correioAtivo }); });
api.put('/ajustes', so, (req, res) => {
  const g = B.lerAjuste('geral'), b = req.body, limpo = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
  if (b.mallora) g.mallora = Object.fromEntries(Object.entries(b.mallora).map(([k, v]) => [k, limpo(v)]));
  for (const k of ['emailAvisos', 'emailSignatario', 'test1Email', 'test2Email']) if (k in b) { g[k] = limpo(b[k]); if (g[k] && !emailOk(g[k])) throw new Aviso('E-mail inválido: ' + g[k]); }
  if (b.numeracao) { const n = b.numeracao; g.numeracao = { prefixo: limpo(n.prefixo).slice(0, 12), ano: !!n.ano, digitos: Math.min(6, Math.max(1, parseInt(n.digitos) || 4)), separador: limpo(n.separador).slice(0, 1), reinicia: !!n.reinicia }; }
  B.transacao(() => {
    B.gravarAjuste('geral', g);
    if (b.ultimo !== undefined) { const n = C.numeracao(), chave = n.reinicia && n.ano ? +hoje().slice(0, 4) : 0, atual = B.um('SELECT ultimo FROM numeradores WHERE ano=?', chave)?.ultimo || 0, v = parseInt(b.ultimo) || 0;
      if (v < atual) throw new Aviso(`O último número usado neste ano é ${atual} e não pode ser reduzido.`);
      B.rodar('INSERT INTO numeradores VALUES(?,?) ON CONFLICT(ano) DO UPDATE SET ultimo=excluded.ultimo', chave, v); }
  });
  res.json({});
});
api.post('/usuarios', so, async (req, res) => res.json({ id: await A.criarUsuario(req.body) }));
api.delete('/usuarios/:id', so, (req, res) => { if (req.params.id === req.usuario.id) throw new Aviso('Não é possível excluir o próprio acesso.'); B.rodar('DELETE FROM usuarios WHERE id=?', req.params.id); res.json({}); });
api.post('/senha', async (req, res) => { await A.trocarSenha(req.usuario.id, req.body.nova); res.json({}); });
api.get('/copia', so, async (_q, res) => {
  const z = new JSZip(), nome = `copia-${Date.now()}.sqlite`, f = B.arquivo('copias', nome);
  try { B.db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`); z.file('contratos.sqlite', fs.readFileSync(f)); } finally { fs.rmSync(f, { force: true }); }
  for (const d of ['modelos', 'emissoes']) for (const n of fs.readdirSync(B.arquivo(d))) if (!n.endsWith('.tmp')) z.file(`${d}/${n}`, fs.createReadStream(B.arquivo(d, n)));
  res.type('zip').set('Content-Disposition', `attachment; filename="contratos-mallora-${hoje()}.zip"`); z.generateNodeStream({ streamFiles: true }).pipe(res);
});

app.use('/api', (_q, _r, s) => s(new Aviso('Endereço não encontrado.', 404)));
app.use(express.static(PUB, { maxAge: 0 }));
app.use((e, _q, res, _s) => {
  if (res.headersSent) return res.end();
  const st = e.status || 500; if (st >= 500 && !(e instanceof Aviso)) console.error(e);
  res.status(st).json({ erro: e instanceof Aviso ? e.message : st === 413 ? 'O arquivo é grande demais.' : st < 500 ? 'Pedido inválido.' : 'Não foi possível concluir. Tente novamente.' });
});

export async function iniciar() {
  conferirConfig(); await A.primeiroUsuario();
  if (config.modeloInicial && !B.modelos().length) { await M.importarPacote(config.modeloChave ? decifrar(fs.readFileSync(config.modeloInicial), config.modeloChave) : fs.readFileSync(config.modeloInicial, 'utf8')); console.log('Modelo inicial carregado.'); }
  if (config.demonstracao) semear();
  const s = await new Promise(r => { const x = app.listen(config.porta, () => r(x)); });
  console.log(`Contratos Mallora em ${config.url}. Assinatura: ${provedor.nome}. Correio: ${correioAtivo ? 'ativo' : 'não configurado'}.`);
  return s;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await iniciar(); iniciarAgenda();
  for (const sinal of ['SIGTERM', 'SIGINT']) process.on(sinal, () => s.close(() => { B.db.close(); process.exit(0); }));
}
