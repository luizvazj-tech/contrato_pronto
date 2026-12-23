// Autentique, API v2: https://docs.autentique.com.br/api
import crypto from 'node:crypto';
import { config } from '../config.js';
const A = config.autentique;
export const nome = 'Autentique', real = !A.teste;

async function ler(resposta) {
  const j = await resposta.json().catch(() => null);
  if (!resposta.ok || !j || j.errors?.length) throw new Error(`Autentique: ${j?.errors?.map(e => e.message).join('; ') || 'resposta ' + resposta.status}`);
  return j.data;
}
const pedir = (corpo, h = {}) => fetch(A.url, { method: 'POST', headers: { Authorization: `Bearer ${A.token}`, ...h }, body: corpo, signal: AbortSignal.timeout(45000) }).then(ler);
const uuid = v => { if (!/^[0-9a-f-]{20,64}$/i.test(v)) throw new Error('Autentique: identificação inválida.'); return v; };
const consulta = query => pedir(JSON.stringify({ query }), { 'Content-Type': 'application/json' });

export async function enviar({ titulo, pdf, signatarios, mensagem }) {
  const f = new FormData();
  f.append('operations', JSON.stringify({
    query: `mutation($document: DocumentInput!, $signers: [SignerInput!]!, $file: Upload!) { createDocument(${A.teste ? 'sandbox: true, ' : ''}document: $document, signers: $signers, file: $file) { id } }`,
    variables: {
      document: { name: titulo, message: mensagem, refusable: true, stop_on_rejected: true, reminder: 'WEEKLY' },
      signers: signatarios.map(s => ({ email: s.email, action: s.papel === 'Testemunha' ? 'SIGN_AS_A_WITNESS' : 'SIGN', ...(s.cpf ? { configs: { cpf: s.cpf.replace(/\D/g, '') } } : {}) })),
      file: null
    }
  }));
  f.append('map', JSON.stringify({ file: ['variables.file'] }));
  f.append('file', new Blob([pdf], { type: 'application/pdf' }), 'contrato.pdf');
  const id = (await pedir(f)).createDocument?.id;
  if (!id) throw new Error('Autentique: o documento não recebeu identificação.');
  return { externo: id };
}
export async function consultar(externo) {
  const d = (await consulta(`{ document(id: "${uuid(externo)}") { id files { signed pades } signatures { name email user { name email } action { name } viewed { created_at } signed { created_at } rejected { created_at reason } } } }`)).document;
  if (!d) throw new Error('Autentique: documento não encontrado.');
  // O dono da conta aparece na lista sem ação atribuída e não conta como signatário.
  const a = d.signatures.filter(s => s.action).map(s => ({ nome: s.name || s.user?.name, email: s.email || s.user?.email, vistoEm: s.viewed?.created_at, assinadoEm: s.signed?.created_at, recusadoEm: s.rejected?.created_at, motivo: s.rejected?.reason }));
  const status = a.some(s => s.recusadoEm) ? 'recusado' : a.length && a.every(s => s.assinadoEm) ? 'assinado' : 'pendente';
  return { status, assinaturas: a, baixar: () => baixar(d.files?.signed || d.files?.pades) };
}
async function baixar(url) {
  if (!url) throw new Error('Autentique: a via assinada ainda não está disponível.');
  const mesmo = new URL(url).host === new URL(A.url).host;
  const r = await fetch(url, { headers: mesmo ? { Authorization: `Bearer ${A.token}` } : {}, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`Autentique: a via assinada não pôde ser baixada (${r.status}).`);
  return Buffer.from(await r.arrayBuffer());
}
export const cancelar = externo => consulta(`mutation { deleteDocument(id: "${uuid(externo)}") }`);

// O aviso só informa qual documento mudou. O estado é sempre relido na origem.
export function lerAviso(req) {
  const recebida = Buffer.from(String(req.get('x-autentique-signature') || ''), 'hex'), certa = crypto.createHmac('sha256', A.segredo).update(req.body).digest();
  if (recebida.length !== certa.length || !crypto.timingSafeEqual(recebida, certa)) return null;
  try { const d = JSON.parse(req.body).event.data; return String(d.object === 'signature' ? d.document?.id || d.document : d.id); } catch { return null; }
}
