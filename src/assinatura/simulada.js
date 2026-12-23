// Assinatura simulada, para demonstração e testes. Não tem valor jurídico.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { lerAjuste, gravarAjuste, arquivo, gravarArquivo } from '../banco.js';
import { agora, novoId } from '../util.js';
import fs from 'node:fs';
export const nome = 'Simulação', real = false;
const ler = id => lerAjuste('simulada:' + id, null);
export async function enviar({ titulo, pdf, signatarios }) {
  const externo = 'sim-' + novoId();
  gravarArquivo(`emissoes/${externo}.pdf`, pdf);
  gravarAjuste('simulada:' + externo, { titulo, assinaturas: signatarios.map(s => ({ nome: s.nome, email: s.email, papel: s.papel })) });
  return { externo };
}
export function agir(externo, i, acao) {
  const d = ler(externo), s = d?.assinaturas[i];
  if (!s || d.cancelado || s.assinadoEm || d.assinaturas.some(x => x.recusadoEm)) return false;
  if (acao === 'assinar') s.assinadoEm = agora(); else { s.recusadoEm = agora(); s.motivo = 'Recusa simulada'; }
  gravarAjuste('simulada:' + externo, d); return true;
}
export async function consultar(externo) {
  const d = ler(externo); if (!d) throw new Error('Documento não encontrado na simulação.');
  const a = d.assinaturas;
  return { status: a.some(x => x.recusadoEm) ? 'recusado' : a.every(x => x.assinadoEm) ? 'assinado' : 'pendente', assinaturas: a, baixar: () => via(externo, d) };
}
async function via(externo, d) {
  const pdf = await PDFDocument.load(fs.readFileSync(arquivo(`emissoes/${externo}.pdf`))), f = await pdf.embedFont(StandardFonts.Helvetica), p = pdf.addPage([595, 842]);
  let y = 770; const l = (t, s = 11) => { p.drawText(t.replace(/[^\x20-\xff]/g, '?'), { x: 56, y, size: s, font: f, color: rgb(0.1, 0.1, 0.1), maxWidth: 480 }); y -= s + 12; };
  l('ASSINATURA SIMULADA, SEM VALOR JURÍDICO', 15); l(d.titulo);
  d.assinaturas.forEach(s => l(`${s.papel}: ${s.nome}, ${s.assinadoEm}`));
  return Buffer.from(await pdf.save());
}
export async function cancelar(externo) { const d = ler(externo); if (d) gravarAjuste('simulada:' + externo, { ...d, cancelado: true }); }
export const lerAviso = () => null;
