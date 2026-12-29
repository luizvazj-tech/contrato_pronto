import { moeda } from './motor.js';
import { hoje, somaAnos, somaDias, somaUteis } from './util.js';
export function prazosDe(c) {
  const p = [], h0 = hoje(), feitos = c.prazosFeitos || {};
  if (c.status === 'vigor') (c.mensalidades || []).forEach((x, i) =>
    p.push({ id: 'reajuste', indice: i, data: somaAnos(x.base, 1), t: `Reajuste anual pelo IPCA: ${x.desc} de ${moeda(x.valor)}` }));
  if (['aviso', 'distratado'].includes(c.status) && c.aviso) {
    const r = c.regras || { avisoDias: 30, eliminacaoDias: 30 }, fim = c.aviso.dataCancelamento, dias = k => parseInt((c.congelados || {})[k]) || 0;
    p.push({ id: 'fim', data: fim, t: c.status === 'distratado' ? 'Data do Cancelamento fixada no distrato' : 'Data do Cancelamento: último dia do aviso prévio' },
      { id: 'copia', data: somaUteis(fim, dias('copiaDias') || 10), t: 'Entregar a cópia integral dos dados' },
      { id: 'avisoElim', data: somaDias(fim, r.eliminacaoDias - 5), t: 'Avisar por e-mail que os dados serão eliminados' },
      { id: 'elim', data: somaDias(fim, r.eliminacaoDias), t: 'Eliminar por completo os dados do contratante' },
      { id: 'decl', data: somaUteis(feitos.elim || somaDias(fim, r.eliminacaoDias), dias('declaracaoDias') || 5), t: 'Entregar a declaração de eliminação' });
  }
  return p.map(x => ({ ...x, feito: feitos[x.id], vencido: !feitos[x.id] && x.data < h0 })).sort((a, b) => a.data < b.data ? -1 : 1);
}
