// Dados fictícios para o ambiente de demonstração, recriados quando o servidor reinicia sem disco permanente.
import * as B from './banco.js';
import * as C from './ciclo.js';
import { agir } from './assinatura/simulada.js';
import { ultimos } from './modelos.js';
import { comTrava, hoje, somaDias } from './util.js';
export function semear() {
  const m = ultimos()[0]; if (!m || B.contratos().length || Object.keys(B.lerAjuste('geral')).length) return;
  const so = v => Object.fromEntries(Object.entries(v).filter(([k]) => m.campos.some(c => c.id === k)));
  B.gravarAjuste('geral', { emailAvisos: 'avisos@mallora.example', mallora: so({ repMallora: 'João Exemplo de Souza', qualifMallora: 'brasileiro, casado, empresário, sócio-administrador', emailMallora: 'contratos@mallora.example', encarregadoMallora: 'Ana Exemplo, privacidade@mallora.example', rodapeEmail: 'contato@mallora.example', rodapeTelefone: '(41) 3000-0000', rodapeSite: 'www.mallora.example', canalSuporte: 'e-mail e WhatsApp', horarioSuporte: 'segunda a sexta-feira, das 9h às 18h', respostaSuporte: '4', subNuvemLocal: 'a definir', subInterfaceLocal: 'a definir', subFiscal: 'Não contratado', subFiscalLocal: 'Não se aplica', subPagamento: 'Não contratado', subPagamentoLocal: 'Não se aplica' }) });
  const pronto = (nome, form) => {
    const c = C.criar({ modeloId: m.id, clienteNome: nome, valores: so({ formaImplantacao: 'PIX, na data da assinatura', horasTreino: '8', inicioImplantacao: somaDias(hoje(), 15), diaVenc: '10', formaPagamento: 'boleto bancário', primeiraMensalidade: somaDias(hoje(), 45), integralProp: 'integral', provedorFiscal: 'contratado pelo CONTRATANTE' }) }, 'Demonstração');
    C.pedirDados(c, form.emailContratante, '', 'Demonstração'); C.receberFormulario(c.token, so({ telefone: '(41) 3000-1111', cidadeUf: 'Curitiba/PR', cpfRep: '529.982.247-25', ...form })); return c.id;
  };
  pronto('Cantina Exemplo', { razaoSocial: 'Cantina Exemplo Ltda.', cnpj: '11.222.333/0001-81', endereco: 'Rua Fictícia, nº 100, Centro, CEP 80000-000', emailContratante: 'maria@cantina.example', repContratante: 'Maria Exemplo da Silva', qualifContratante: 'brasileira, casada, empresária, sócia-administradora', encarregadoContratante: 'Maria Exemplo da Silva, maria@cantina.example' });
  const avulso = C.criarTermo({ tipo: 'distrato' }, 'Demonstração');
  C.editarTermo(avulso.id, { valores: { parteNome: 'Café Fictício Ltda.', parteDoc: '11.444.777/0001-61', parteEmail: 'carlos@cafe.example', parteRep: 'Carlos Exemplo Lima', parteCpfRep: '111.444.777-35', contratoData: '2025-03-10', contratoObjeto: 'licença de uso de sistema de gestão', dataFim: somaDias(hoje(), 30) } });
  // Um contrato já em vigor, com distrato em minuta. Fica em segundo plano porque a geração do PDF é demorada.
  const id = pronto('Bistrô Modelo', { razaoSocial: 'Bistrô Modelo Ltda.', cnpj: '12.345.678/0001-95', endereco: 'Avenida Imaginária, nº 200, Batel, CEP 80000-000', emailContratante: 'paulo@bistro.example', repContratante: 'Paulo Exemplo Rocha', qualifContratante: 'brasileiro, solteiro, empresário, sócio-administrador', encarregadoContratante: 'Paulo Exemplo Rocha, paulo@bistro.example' });
  comTrava(id, async () => {
    await C.aprovar(id, null, 'Demonstração'); const e = B.emissaoAtual(id); for (let i = 0; agir(e.externo, i, 'assinar'); i++); await C.sincronizar(e.externo);
    const d = C.criarTermo({ tipo: 'distrato', contratoId: id }, 'Demonstração'); C.editarTermo(d.id, { valores: { dataFim: somaDias(hoje(), 30) } });
  }).catch(x => console.error('Dados de demonstração incompletos:', x.message));
}
