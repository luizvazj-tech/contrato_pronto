// Configuração vinda do ambiente. Senhas e chaves nunca ficam no código nem no repositório.
import path from 'node:path';
process.env.TZ ||= 'America/Sao_Paulo';
const e = process.env;
export const config = {
  porta: +(e.PORT || 3000),
  dados: path.resolve(e.DADOS_DIR || './dados'),
  url: (e.URL_PUBLICA || e.RENDER_EXTERNAL_URL || `http://localhost:${e.PORT || 3000}`).replace(/\/+$/, ''),
  producao: e.NODE_ENV === 'production',
  proxies: +(e.CONFIAR_PROXY || 0),
  admin: { email: e.ADMIN_EMAIL, senha: e.ADMIN_SENHA },
  assinatura: e.ASSINATURA || 'simulada',
  autentique: { token: e.AUTENTIQUE_TOKEN, segredo: e.AUTENTIQUE_SEGREDO_WEBHOOK, teste: e.AUTENTIQUE_TESTE === '1', url: e.AUTENTIQUE_URL || 'https://api.autentique.com.br/v2/graphql' },
  smtp: e.SMTP_URL, remetente: e.EMAIL_REMETENTE,
  modeloInicial: e.MODELO_INICIAL, modeloChave: e.MODELO_CHAVE,
  demonstracao: e.DEMONSTRACAO === '1'
};
export function conferirConfig() {
  const falhas = [];
  if (!['simulada', 'autentique'].includes(config.assinatura)) falhas.push('ASSINATURA deve ser "simulada" ou "autentique".');
  if (config.assinatura === 'autentique' && !(config.autentique.token && config.autentique.segredo)) falhas.push('Faltam AUTENTIQUE_TOKEN e AUTENTIQUE_SEGREDO_WEBHOOK.');
  if (config.producao && !config.url.startsWith('https://')) falhas.push('URL_PUBLICA deve ser um endereço https em produção.');
  if (config.smtp && !config.remetente) falhas.push('Falta EMAIL_REMETENTE.');
  if (config.demonstracao && config.assinatura !== 'simulada') falhas.push('A demonstração só funciona com assinatura simulada.');
  if (falhas.length) throw new Error(falhas.join(' '));
}
