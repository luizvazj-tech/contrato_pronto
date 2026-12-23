// Rotinas automáticas: correio a cada minuto, assinaturas a cada 30 minutos, avisos e cópia de segurança uma vez por dia.
import * as B from './banco.js';
import { avisarEscritorio, despachar, enfileirar } from './correio.js';
import { nomeDe, sincronizar } from './ciclo.js';
import { prazosDe } from './prazos.js';
import { config } from './config.js';
import { dataBR as br } from './motor.js';
import { comTrava, dia, diasEntre, hoje, horaBrasilia, somaDias } from './util.js';

// Avisa em cada marco uma só vez; se o sistema ficou parado, sai apenas o marco mais recente.
export function avisosDoDia(h = hoje()) {
  const marco = (falta, marcos) => marcos.filter(m => falta <= m).sort((a, b) => a - b)[0];
  for (const c of B.contratos()) {
    const url = `${config.url}/#c-${c.id}`;
    for (const x of prazosDe(c)) {
      if (x.feito) continue;
      const falta = diasEntre(h, x.data), atraso = falta < 0 ? Math.floor(-falta / 7) : 0;
      const m = falta < 0 ? `atraso${atraso}` : marco(falta, x.id === 'reajuste' ? [30, 0] : [5, 0]);
      if (m === undefined) continue;
      avisarEscritorio({ contrato: c.id, chave: `prazo:${c.id}:${x.id}:${x.indice ?? ''}:${x.data}:${m}`, assunto: `${falta < 0 ? 'Prazo vencido' : falta ? 'Prazo próximo' : 'Prazo hoje'}: ${c.numero}, ${br(x.data)}`,
        texto: `${c.numero}, ${nomeDe(c)}\n${x.t}\nData: ${br(x.data)}\n\n${url}` });
    }
    if (c.status === 'cliente' && c.tokenExpira >= h) {
      const passados = diasEntre(c.pedidoEm, h), n = passados >= 7 ? 7 : passados >= 3 ? 3 : 0;
      if (n) enfileirar({ contrato: c.id, chave: `lembrete:${c.token.slice(0, 12)}:${n}`, para: c.clienteEmail, assunto: 'Mallora: lembrete sobre os dados do contrato', texto: `Prezado(a) cliente,\n\nAinda não recebemos os dados para o seu contrato. O formulário permanece disponível até ${br(c.tokenExpira)}:\n${config.url}/f/${c.token}\n\nCaso já tenha respondido, desconsidere esta mensagem.\n\nMallora Tecnologia Ltda` });
    }
    if (c.status === 'cliente' && c.tokenExpira < h) avisarEscritorio({ contrato: c.id, chave: `venceu:${c.token.slice(0, 12)}`, assunto: `Formulário vencido: ${nomeDe(c)}`, texto: `O cliente não preencheu o formulário até ${br(c.tokenExpira)}.\n${url}` });
  }
  for (const e of B.todos("SELECT * FROM emissoes WHERE status='enviada'")) {
    const o = B.contrato(e.ref) || B.aditivo(e.ref), dias = diasEntre(dia(o.enviadoEm || e.criada), h);
    if (dias >= 7) avisarEscritorio({ contrato: e.contrato, chave: `assinatura:${e.id}:${Math.floor(dias / 7)}`, assunto: `Assinatura pendente há ${dias} dias: ${o.numero}`, texto: `${o.numero} foi enviado para assinatura há ${dias} dias e ainda não foi assinado por todos.\n${config.url}/#${e.tipo === 'contrato' ? 'c' : 'a'}-${o.id}` });
  }
}
export async function conferirAssinaturas() {
  for (const e of B.todos("SELECT externo, contrato FROM emissoes WHERE status='enviada'"))
    await comTrava(e.contrato, () => sincronizar(e.externo)).catch(x => console.error('assinatura:', x.message));
}
function rotinaDiaria() {
  if (horaBrasilia() < 7 || B.lerAjuste('rotina').dia === hoje()) return;
  avisosDoDia(); B.copiaDiaria(hoje());
  B.rodar('DELETE FROM sessoes WHERE expira<?', new Date().toISOString());
  B.rodar("DELETE FROM emails WHERE status='enviado' AND chave IS NULL AND criado<?", somaDias(hoje(), -365));
  B.gravarAjuste('rotina', { dia: hoje() });
}
const cuidar = (nome, f) => async () => { try { await f(); } catch (e) { console.error(nome + ':', e.message); } };
export function iniciarAgenda() {
  const l = [[cuidar('correio', despachar), 6e4], [cuidar('assinaturas', conferirAssinaturas), 18e5], [cuidar('rotina diária', rotinaDiaria), 6e5]];
  l.forEach(([f, ms]) => { f(); setInterval(f, ms).unref(); });
}
