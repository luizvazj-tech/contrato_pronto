// Ponto único de troca do serviço de assinatura. Cada serviço oferece:
//   enviar({ titulo, pdf, signatarios, mensagem }) -> { externo }
//   consultar(externo) -> { status: 'pendente'|'assinado'|'recusado', assinaturas: [{ nome, email, vistoEm, assinadoEm, recusadoEm, motivo }], baixar() }
//   cancelar(externo)
//   lerAviso(req) -> externo, depois de conferir a autenticidade, ou null
import { config } from '../config.js';
export const provedor = await import(config.assinatura === 'autentique' ? './autentique.js' : './simulada.js');
