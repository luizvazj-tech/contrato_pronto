// Dados fictícios para o ambiente de demonstração, recriados quando o servidor reinicia sem disco permanente.
import * as B from './banco.js';
import * as C from './ciclo.js';
import { ultimos } from './modelos.js';
import { hoje, somaDias } from './util.js';
export function semear() {
  const m = ultimos()[0]; if (!m || B.contratos().length || Object.keys(B.lerAjuste('geral')).length) return;
  const so = v => Object.fromEntries(Object.entries(v).filter(([k]) => m.campos.some(c => c.id === k)));
  B.gravarAjuste('geral', { emailAvisos: 'avisos@mallora.example', mallora: so({ repMallora: 'João Exemplo de Souza', qualifMallora: 'brasileiro, casado, empresário, sócio-administrador', emailMallora: 'contratos@mallora.example', encarregadoMallora: 'Ana Exemplo, privacidade@mallora.example', rodapeEmail: 'contato@mallora.example', rodapeTelefone: '(41) 3000-0000', rodapeSite: 'www.mallora.example', canalSuporte: 'e-mail e WhatsApp', horarioSuporte: 'segunda a sexta-feira, das 9h às 18h', respostaSuporte: '4', subNuvemLocal: 'a definir', subInterfaceLocal: 'a definir', subFiscal: 'Não contratado', subFiscalLocal: 'Não se aplica', subPagamento: 'Não contratado', subPagamentoLocal: 'Não se aplica' }) });
  const c = C.criar({ modeloId: m.id, clienteNome: 'Cantina Exemplo', valores: so({ formaImplantacao: 'PIX, na data da assinatura', horasTreino: '8', inicioImplantacao: somaDias(hoje(), 15), diaVenc: '10', formaPagamento: 'boleto bancário', primeiraMensalidade: somaDias(hoje(), 45), integralProp: 'integral', provedorFiscal: 'contratado pelo CONTRATANTE' }) }, 'Demonstração');
  C.pedirDados(c, 'maria@cantina.example', '', 'Demonstração');
  C.receberFormulario(c.token, so({ razaoSocial: 'Cantina Exemplo Ltda.', cnpj: '11.222.333/0001-81', telefone: '(41) 3000-1111', endereco: 'Rua Fictícia, nº 100, Centro, CEP 80000-000', cidadeUf: 'Curitiba/PR', emailContratante: 'maria@cantina.example', repContratante: 'Maria Exemplo da Silva', qualifContratante: 'brasileira, casada, empresária, sócia-administradora', cpfRep: '529.982.247-25', encarregadoContratante: 'Maria Exemplo da Silva, maria@cantina.example' }));
}
