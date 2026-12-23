// Caixa de saída: a mensagem é gravada antes e enviada depois, com novas tentativas em caso de falha.
import nodemailer from 'nodemailer';
import { config } from './config.js';
import { rodar, todos, lerAjuste } from './banco.js';
import { agora, comTrava, emailOk } from './util.js';
const transporte = config.smtp && nodemailer.createTransport(config.smtp);
export const correioAtivo = !!transporte;

// A chave impede que o mesmo aviso saia duas vezes.
export function enfileirar({ para, assunto, texto, chave = null, contrato = null }) {
  if (!emailOk(para)) return false;
  const r = rodar('INSERT OR IGNORE INTO emails(chave,contrato,para,assunto,texto,criado,status) VALUES(?,?,?,?,?,?,?)', chave, contrato, para, assunto, texto, agora(), transporte ? 'na fila' : 'sem envio');
  if (transporte) setImmediate(() => despachar().catch(e => console.error('correio:', e.message)));
  return r.changes > 0;
}
export const avisarEscritorio = o => enfileirar({ ...o, para: lerAjuste('geral').emailAvisos || config.admin.email });

export const despachar = () => comTrava('correio', async () => {
  if (!transporte) return;
  for (const m of todos("SELECT * FROM emails WHERE status='na fila' AND (proxima IS NULL OR proxima<=?) ORDER BY id LIMIT 20", agora())) {
    try {
      await transporte.sendMail({ from: config.remetente, to: m.para, subject: m.assunto, text: m.texto });
      rodar("UPDATE emails SET status='enviado', erro=NULL WHERE id=?", m.id);
    } catch (e) {
      const n = m.tentativas + 1;
      rodar('UPDATE emails SET status=?, tentativas=?, proxima=?, erro=? WHERE id=?', n >= 8 ? 'falhou' : 'na fila', n, new Date(Date.now() + 6e4 * 2 ** n).toISOString(), String(e.message).slice(0, 300), m.id);
    }
  }
});
