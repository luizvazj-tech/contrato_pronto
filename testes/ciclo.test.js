import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';
import path from 'node:path';
import { cliente, docx, LINHAS_MODELO, pacote, pasta } from './apoio.js';
const PORTA = 43117; Object.assign(process.env, { PORT: String(PORTA), ADMIN_EMAIL: 'dono@mallora.example', ADMIN_SENHA: 'senha-de-teste-123' });
const { iniciar } = await import('../src/servidor.js'), B = await import('../src/banco.js'), U = await import('../src/util.js'), { avisosDoDia } = await import('../src/agenda.js');
const s = await iniciar();
const base = `http://localhost:${PORTA}`;
const sessao = () => { let cookie = ''; return async (url, metodo = 'GET', corpo, tipo = 'application/json') => {
  const r = await fetch(base + url, { method: metodo, headers: { cookie, ...(metodo === 'GET' ? {} : { 'Content-Type': tipo }) }, body: metodo === 'GET' ? undefined : Buffer.isBuffer(corpo) ? corpo : JSON.stringify(corpo || {}) });
  const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0];
  const b = Buffer.from(await r.arrayBuffer()); let j; try { j = JSON.parse(b); } catch { /* arquivo */ } return { st: r.status, j, b }; }; };
const dono = sessao(), equipe = sessao(), fora = sessao(), H = U.hoje(), ano = H.slice(0, 4);
const ver = async (id, t = 'contratos') => (await dono(`/api/${t}/${id}`)).j;
const ok = r => { assert.equal(r.st, 200, JSON.stringify(r.j)); return r.j; };
async function assinarTodos(id, t) { const x = (await ver(id, t)).emissoes[0]; for (let i = 0; i < x.assinaturas.length; i++) ok(await dono(`/api/simulacao/${x.simulada}/${i}/assinar`, 'POST')); }
async function novo(nome) { const { id } = ok(await dono('/api/contratos', 'POST', { modeloId: (await dono('/api/inicio')).j.modelos[0].id, clienteNome: nome })); ok(await dono('/api/contratos/' + id, 'PUT', { valores: { ...cliente, diaVenc: '10' } })); ok(await dono(`/api/contratos/${id}/conferencia`, 'POST')); return id; }

await test('acesso exige senha e respeita perfis', async () => {
  assert.equal((await fora('/api/inicio')).st, 401);
  assert.equal((await dono('/api/entrar', 'POST', { email: 'dono@mallora.example', senha: 'errada' })).st, 401);
  ok(await dono('/api/entrar', 'POST', { email: 'dono@mallora.example', senha: 'senha-de-teste-123' }));
  ok(await dono('/api/usuarios', 'POST', { nome: 'Ana', email: 'ana@mallora.example', papel: 'equipe', senha: 'outra-senha-123' }));
  ok(await equipe('/api/entrar', 'POST', { email: 'ana@mallora.example', senha: 'outra-senha-123' }));
  assert.equal((await equipe('/api/ajustes')).st, 403);
  const r = await fetch(base + '/api/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://outro.example' }, body: '{}' }); assert.equal(r.status, 403);
});
let id;
await test('ciclo completo: formulário, aprovação, assinatura e arquivo', async () => {
  ok(await dono('/api/modelos/pacote', 'POST', { pacote: await pacote() }));
  ok(await dono('/api/ajustes', 'PUT', { mallora: { repMallora: 'Representante Exemplo', emailMallora: 'contato@mallora.example' }, emailAvisos: 'avisos@mallora.example' }));
  const m = (await equipe('/api/inicio')).j.modelos[0];
  id = ok(await equipe('/api/contratos', 'POST', { modeloId: m.id, clienteNome: 'Cantina', valores: { diaVenc: '10' } })).id;
  ok(await equipe(`/api/contratos/${id}/pedir`, 'POST', { email: 'cliente@cantina.example' }));
  const link = (await ver(id)).link, t = link.split('/').pop();
  assert.equal((await fora('/f/' + t)).st, 200);
  const f = ok(await fora('/api/publico/' + t)); assert.deepEqual(f.campos.map(k => k.id), Object.keys(cliente)); assert.equal(f.condicoes.find(x => x[0] === 'Mensalidade')[1], 'R$ 180,00');
  assert.equal((await fora('/api/publico/' + t, 'POST', { valores: { ...cliente, cnpj: '11222333000182' } })).st, 400);
  ok(await fora('/api/publico/' + t, 'POST', { valores: { ...cliente, mensalidade: '1,00' } }));
  assert.equal((await fora('/api/publico/' + t, 'POST', { valores: cliente })).st, 409);
  assert.deepEqual(ok(await fora('/api/publico/' + t)), { recebido: true });
  const c = await ver(id); assert.equal(c.status, 'conferencia'); assert.equal(c.valores.mensalidade, undefined, 'cliente não altera preço'); assert.deepEqual(c.pendencias, []); assert.equal(c.valores.cnpj, '11.222.333/0001-81');
  assert.equal((await equipe(`/api/contratos/${id}/aprovar`, 'POST')).st, 403);
  assert.equal((await dono(`/api/contratos/${id}/aprovar`, 'POST', { versao: 'antiga' })).st, 409);
  const [a, b] = await Promise.all([dono(`/api/contratos/${id}/aprovar`, 'POST'), dono(`/api/contratos/${id}/aprovar`, 'POST')]); assert.deepEqual([a.st, b.st].sort(), [200, 409], 'clique duplo não aprova duas vezes');
  let d = await ver(id); assert.equal(d.numero, `MLR-${ano}-0001`); assert.equal(d.status, 'assinatura'); assert.equal(d.emissoes.length, 1);
  await assinarTodos(id); d = await ver(id);
  assert.equal(d.status, 'vigor'); assert.equal(d.assinadoEm, H); assert.equal(d.total, 180); assert.equal(d.prazos[0].data, U.somaAnos(H, 1));
  const e = d.emissoes[0], pdf = await dono(`/api/emissoes/${e.id}/assinado`); assert.equal(pdf.st, 200); assert.equal(U.sha256(pdf.b), e.sha);
  assert.equal((await fora(`/api/emissoes/${e.id}/assinado`)).st, 401);
  assert.ok(B.um("SELECT 1 FROM emails WHERE assunto LIKE 'Assinado:%' AND para='avisos@mallora.example'"));
  assert.throws(() => B.rodar("UPDATE eventos SET texto='x'"), /histórico/);
});
await test('aditivo de preço altera a mensalidade só depois de assinado', async () => {
  const a = ok(await dono('/api/termos', 'POST', { tipo: 'preco', contratoId: id })).id;
  assert.equal((await dono(`/api/termos/${a}/aprovar`, 'POST')).st, 400);
  assert.match(ok(await dono('/api/termos/' + a, 'PUT', { valores: { nova: '250,00', vigencia: H } })).texto, /R\$ 250,00 \(duzentos e cinquenta reais\)/);
  ok(await dono(`/api/termos/${a}/aprovar`, 'POST')); assert.equal((await ver(id)).total, 180);
  assert.equal((await ver(a, 'termos')).numero, `MLR-${ano}-0001/A01`);
  await assinarTodos(a, 'termos'); assert.equal((await ver(id)).total, 250);
});
await test('recusa, nova revisão com o mesmo número, e troca de modelo sem afetar o já emitido', async () => {
  const x = await novo('Dois'); ok(await dono(`/api/contratos/${x}/aprovar`, 'POST')); let c = await ver(x); assert.equal(c.numero, `MLR-${ano}-0002`);
  ok(await dono(`/api/simulacao/${c.emissoes[0].simulada}/0/recusar`, 'POST')); assert.equal((await ver(x)).status, 'recusado');
  const antes = (await dono(`/api/emissoes/${c.emissoes[0].id}/word`)).b, arq = (await docx([...LINHAS_MODELO, 'Multa de [2] por cento.'])).toString('base64');
  const an = ok(await dono('/api/modelos/analisar', 'POST', { docx: arq, familia: 'teste' })); assert.equal(an.sugestoes.filter(q => !q.reconhecida).length, 1);
  ok(await dono('/api/modelos', 'POST', { docx: arq, familia: 'teste', escolhas: an.sugestoes, regras: an.regras, nomeArquivo: 'v2.docx' }));
  ok(await dono(`/api/documentos/${x}/alterar`, 'POST')); c = await ver(x); assert.equal(c.nova.versao, 2);
  ok(await dono('/api/contratos/' + x, 'PUT', { modeloId: c.nova.id })); ok(await dono(`/api/contratos/${x}/aprovar`, 'POST'));
  c = await ver(x); assert.equal(c.numero, `MLR-${ano}-0002`); assert.equal(c.emissoes[0].revisao, 2); assert.deepEqual((await dono(`/api/emissoes/${c.emissoes[1].id}/word`)).b, antes);
  ok(await dono(`/api/documentos/${x}/cancelar`, 'POST', { motivo: 'Desistência' })); assert.equal((await ver(x)).status, 'cancelado');
  const y = await novo('Três'); ok(await dono(`/api/contratos/${y}/aprovar`, 'POST')); assert.equal((await ver(y)).numero, `MLR-${ano}-0003`, 'número cancelado não é reutilizado');
  assert.equal((await dono('/api/contratos/' + y, 'DELETE')).st, 409);
  assert.equal((await dono('/api/ajustes', 'PUT', { ultimo: 1 })).st, 400);
});
await test('via assinada em papel pode ser anexada após recusa', async () => {
  const x = await novo('Papel'); ok(await dono(`/api/contratos/${x}/aprovar`, 'POST')); const c = await ver(x); ok(await dono(`/api/simulacao/${c.emissoes[0].simulada}/0/recusar`, 'POST'));
  assert.equal((await dono(`/api/documentos/${x}/via?data=${H}`, 'POST', Buffer.from('nao e pdf'), 'application/pdf')).st, 400);
  ok(await dono(`/api/documentos/${x}/via?data=${H}`, 'POST', Buffer.from('%PDF-1.4 teste'), 'application/pdf')); assert.equal((await ver(x)).status, 'vigor');
});
await test('reajuste só no aniversário, avisos sem repetição e encerramento na ordem', async () => {
  assert.equal((await dono(`/api/contratos/${id}/reajuste`, 'POST', { indice: 0, percentual: '4,83' })).st, 400);
  const c = B.contrato(id); c.mensalidades[0].base = U.somaAnos(H, -1); B.salvarContrato(c);
  avisosDoDia(); avisosDoDia(); assert.equal(B.um("SELECT count(*) n FROM emails WHERE chave LIKE ?", `prazo:${id}:reajuste%`).n, 1);
  ok(await dono(`/api/contratos/${id}/reajuste`, 'POST', { indice: 0, percentual: '4,83', avisar: true })); const d = await ver(id); assert.equal(d.total, 262.08); assert.equal(d.prazos[0].data, U.somaAnos(H, 1));
  ok(await dono(`/api/contratos/${id}/aviso`, 'POST', { por: 'Contratante', data: H })); assert.equal((await ver(id)).aviso.dataCancelamento, U.somaDias(H, 30));
  const f = p => dono(`/api/contratos/${id}/prazos/${p}`, 'POST', { data: H });
  assert.equal((await f('elim')).st, 400, 'não elimina dados antes da cópia'); assert.equal((await dono(`/api/contratos/${id}/encerrar`, 'POST')).st, 400);
  for (const p of ['fim', 'copia', 'avisoElim', 'elim', 'decl']) ok(await f(p)); ok(await dono(`/api/contratos/${id}/encerrar`, 'POST')); assert.equal((await ver(id)).status, 'encerrado');
});
const marcaNoWord = async e => { const z = await JSZip.loadAsync((await dono(`/api/emissoes/${e.id}/word`)).b), n = Object.keys(z.files).filter(f => /^word\/footer\d*\.xml$/.test(f)); assert.ok(n.length); for (const f of n) assert.match(await z.file(f).async('string'), /rIdMarcaMallora/); assert.ok(z.file('word/media/marca-mallora.png')); return (await z.file('word/document.xml').async('string')).replace(/<[^>]+>/g, ''); };
await test('distrato vinculado: só a assinatura encerra o contrato e abre os prazos', async () => {
  const x = await novo('Distrato'); assert.equal((await dono('/api/termos', 'POST', { tipo: 'distrato', contratoId: x })).st, 409, 'exige contrato em vigor');
  ok(await dono(`/api/contratos/${x}/aprovar`, 'POST')); await assinarTodos(x); const n = (await ver(x)).numero; await marcaNoWord((await ver(x)).emissoes[0]);
  const d = ok(await equipe('/api/termos', 'POST', { tipo: 'distrato', contratoId: x })).id; assert.equal((await dono('/api/termos', 'POST', { tipo: 'distrato', contratoId: x })).st, 400);
  ok(await dono('/api/termos/' + d, 'PUT', { valores: { dataFim: U.somaDias(H, -1), saldo: '100,00' } })); assert.deepEqual((await ver(d, 'termos')).pendencias.map(p => p.campo), ['devedor', 'pagamento', 'dataFim']);
  const fim = U.somaDias(H, 5); ok(await dono('/api/termos/' + d, 'PUT', { valores: { dataFim: fim, devedor: 'CONTRATANTE', pagamento: 'PIX' } }));
  assert.equal((await equipe(`/api/termos/${d}/aprovar`, 'POST')).st, 403);
  const ad = ok(await dono('/api/termos', 'POST', { tipo: 'livre', contratoId: x })).id; ok(await dono('/api/termos/' + ad, 'PUT', { valores: { assunto: 'a', conteudo: 'b' } }));
  ok(await dono(`/api/termos/${d}/aprovar`, 'POST')); assert.equal((await dono(`/api/termos/${ad}/aprovar`, 'POST')).st, 409, 'um termo por vez'); assert.equal((await ver(x)).status, 'vigor');
  let t = await ver(d, 'termos'); assert.equal(t.numero, `${n}/D01`); assert.match(await marcaNoWord(t.emissoes[0]), /CONTRATANTE paga R\$ 100,00 \(cem reais\), PIX/);
  await assinarTodos(d, 'termos'); const c = await ver(x); assert.equal(c.status, 'distratado'); assert.equal(c.aviso.dataCancelamento, fim); assert.equal(c.prazos.find(p => p.id === 'fim').data, fim);
  assert.equal((await dono(`/api/contratos/${x}/aviso`, 'DELETE')).st, 409); assert.equal((await dono('/api/termos', 'POST', { tipo: 'livre', contratoId: x })).st, 409);
});
await test('avulsos: numeração própria, sem depender de contrato', async () => {
  assert.equal((await dono('/api/termos', 'POST', { tipo: 'preco' })).st, 400);
  const parte = { parteNome: 'José Exemplo', parteDoc: '52998224725', parteEmail: 'jose@exemplo.example', contratoData: '2025-03-10', contratoObjeto: 'consultoria' };
  const d = ok(await dono('/api/termos', 'POST', { tipo: 'distrato' })).id; ok(await dono('/api/termos/' + d, 'PUT', { valores: { ...parte, dataFim: H } })); let t = await ver(d, 'termos'); assert.deepEqual(t.pendencias, []); assert.equal(t.contrato, null);
  assert.equal((await dono(`/api/documentos/${d}/previa`)).b.subarray(0, 4).toString(), '%PDF');
  ok(await dono(`/api/termos/${d}/aprovar`, 'POST')); t = await ver(d, 'termos'); assert.equal(t.numero, `MLR-D-${ano}-0001`); const w = await marcaNoWord(t.emissoes[0]); assert.match(w, /José Exemplo, inscrito\(a\) no CPF sob o nº 529\.982\.247-25, doravante CONTRATANTE/); assert.match(w, /contrato de consultoria, firmado em 10 de março de 2025|contrato de consultoria, firmado em 10\/03\/2025/);
  await assinarTodos(d, 'termos'); assert.equal((await ver(d, 'termos')).status, 'assinado');
  const a = ok(await dono('/api/termos', 'POST', { tipo: 'livre' })).id; ok(await dono('/api/termos/' + a, 'PUT', { valores: { ...parte, parteDoc: '11222333000181', assunto: 'x', conteudo: 'y' } })); assert.deepEqual((await ver(a, 'termos')).pendencias.map(p => p.campo).filter(Boolean), ['parteRep', 'parteCpfRep']);
  ok(await dono('/api/termos/' + a, 'PUT', { valores: { parteRep: 'Rita Exemplo', parteCpfRep: '52998224725' } })); ok(await dono(`/api/termos/${a}/aprovar`, 'POST')); assert.equal((await ver(a, 'termos')).numero, `MLR-A-${ano}-0001`);
  assert.equal(ok(await dono('/api/termos')).length, 5); assert.equal((await dono('/api/termos/' + a, 'DELETE')).st, 409);
});
await test('textos dos termos: só o aprovador edita e o erro de campo é recusado', async () => {
  assert.equal((await equipe('/api/textos', 'PUT', { chave: 'livre', texto: 'x' })).st, 403);
  for (const texto of ['', '{{nada}}', '{{se conteudo}}aberto', '{{fim}}']) assert.equal((await dono('/api/textos', 'PUT', { chave: 'livre', texto })).st, 400);
  ok(await dono('/api/textos', 'PUT', { chave: 'livre', texto: '1.1. Novo: {{conteudo}}' })); assert.equal(ok(await dono('/api/textos')).find(t => t.chave === 'livre').texto, '1.1. Novo: {{conteudo}}');
});
await test('arquivo adulterado é recusado e a cópia de segurança é gerada', async () => {
  const e = (await ver(id)).emissoes[0]; fs.appendFileSync(path.join(pasta, `emissoes/${e.id}.pdf`), 'x'); assert.equal((await dono(`/api/emissoes/${e.id}/pdf`)).st, 500);
  const z = await dono('/api/copia'); assert.equal(z.b.subarray(0, 2).toString(), 'PK'); assert.equal(B.copiaDiaria(H), true); assert.equal(B.copiaDiaria(H), false);
});

s.closeAllConnections(); s.close(); B.db.close(); fs.rmSync(pasta, { recursive: true, force: true });
