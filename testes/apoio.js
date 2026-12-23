import JSZip from 'jszip';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
export const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'contratos-teste-'));
process.env.DADOS_DIR = pasta; process.env.PORT = process.env.PORT || '0';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', p = t => `<w:p><w:r><w:rPr><w:highlight w:val="yellow"/></w:rPr><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
export async function docx(linhas) {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/document.xml', `<?xml version="1.0"?><w:document ${W}><w:body>${linhas.map(p).join('')}<w:sectPr/></w:body></w:document>`);
  return z.generateAsync({ type: 'nodebuffer' });
}
const C = (id, rotulo, grupo, extra = {}) => ({ id, rotulo, grupo, tipo: 'texto', ...extra });
const LINHAS = ['Mallora por [REP], [EMAIL M].', 'Contratante [RAZAO], CNPJ [CNPJ], por [REP C], CPF [CPF], [EMAIL C].', 'Mensalidade de R$ 180,00 (cento e oitenta reais), dia [DIA]. [VERIFICAR FONTE]', 'Cópia em [10] dias úteis e declaração em [5].', 'Curitiba, [D] de [M] de [A].'];
export async function pacote() {
  const f = c => ({ acao: 'campo', campo: c, forma: null });
  const marcas = [f('repMallora'), f('emailMallora'), f('razaoSocial'), f('cnpj'), f('repContratante'), f('cpfRep'), f('emailContratante'), f('mensalidade'), f('diaVenc'), { acao: 'remover' }, f('copiaDias'), f('declaracaoDias'), { ...f('assinatura'), forma: 'dia' }, { ...f('assinatura'), forma: 'mes' }, { ...f('assinatura'), forma: 'ano' }];
  const bytes = await docx(LINHAS), M = await import('../src/motor.js'), { partes } = await M.abrir(bytes);
  M.localizar(partes).forEach((a, i) => Object.assign(marcas[i], { texto: a.texto, parte: a.parte, antes: a.antes, depois: a.depois, contexto: a.contexto }));
  return JSON.stringify({ docx: bytes.toString('base64'), modelo: { familia: 'teste', nome: 'Modelo de teste', nota: '', arquivo: 'teste.docx', regras: { avisoDias: 30, eliminacaoDias: 30 }, marcas, campos: [
    C('razaoSocial', 'Razão social', 'Contratante'), C('cnpj', 'CNPJ', 'Contratante', { tipo: 'cnpj' }), C('repContratante', 'Representante', 'Contratante'), C('cpfRep', 'CPF', 'Contratante', { tipo: 'cpf' }), C('emailContratante', 'E-mail', 'Contratante'),
    C('mensalidade', 'Mensalidade', 'Mensalidade', { tipo: 'dinheiro', padrao: '180,00' }), C('diaVenc', 'Dia', 'Mensalidade'), C('copiaDias', 'Cópia', 'Prazos e limites', { padrao: '10' }), C('declaracaoDias', 'Declaração', 'Prazos e limites', { padrao: '5' }), C('assinatura', 'Data', 'Assinatura e testemunhas', { tipo: 'data', vazio: '____' }),
    C('repMallora', 'Representante da Mallora', 'Dados da Mallora', { escopo: 'mallora' }), C('emailMallora', 'E-mail', 'Dados da Mallora', { escopo: 'mallora' })] } });
}
export const LINHAS_MODELO = LINHAS;
export const cliente = { razaoSocial: 'Cantina Exemplo & Filhos Ltda.', cnpj: '11222333000181', repContratante: 'Maria Exemplo', cpfRep: '529.982.247-25', emailContratante: 'cliente@cantina.example' };
