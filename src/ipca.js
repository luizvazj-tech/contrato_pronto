// Variação do IPCA em 12 meses, a partir da série 433 do Banco Central (variação mensal, fonte IBGE).
import { Aviso } from './util.js';
export const acumular = meses => Math.round((meses.reduce((p, m) => p * (1 + m.valor / 100), 1) - 1) * 1e4) / 100;
export async function ipca12() {
  let j;
  try {
    const r = await fetch(process.env.IPCA_URL || 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados/ultimos/12?formato=json', { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(r.status);
    j = await r.json();
  } catch (e) { throw new Aviso('O Banco Central não respondeu. Informe o percentual manualmente ou tente mais tarde.', 502); }
  const meses = j.map(x => ({ mes: x.data.slice(3), valor: Number(x.valor) }));
  if (meses.length !== 12 || meses.some(m => !Number.isFinite(m.valor))) throw new Aviso('O índice recebido do Banco Central está incompleto. Informe o percentual manualmente.', 502);
  return { percentual: acumular(meses), de: meses[0].mes, ate: meses[11].mes };
}
