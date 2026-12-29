// Aditivos e distratos, vinculados a um contrato do sistema ou avulsos: campos, dados que entram no texto e efeitos.
// A redação não fica no código: vem do pacote de modelo e pode ser editada na tela Modelos.
import { moeda, lerMoeda, extenso, dataBR } from './motor.js';
import { lerAjuste } from './banco.js';
import { Aviso, cnpjOk } from './util.js';
export const totalMensal = c => (c.mensalidades || []).reduce((s, x) => s + x.valor, 0);
const din = v => { const n = lerMoeda(v); return n === null ? null : `${moeda(n)} (${extenso(n)})`; };

const T = 'texto';
export const CAMPOS_AVULSO = [
  { id: 'parteNome', rotulo: 'Nome ou razão social da outra parte', largo: 1 }, { id: 'parteDoc', rotulo: 'CNPJ ou CPF', tipo: 'doc' }, { id: 'parteEmail', rotulo: 'E-mail para assinatura', tipo: 'email' },
  { id: 'parteRep', rotulo: 'Representante legal', ajuda: 'dispensado se a outra parte for pessoa física', soCnpj: 1 }, { id: 'parteCpfRep', rotulo: 'CPF do representante', tipo: 'cpf', soCnpj: 1 },
  { id: 'papel', rotulo: 'Posição da Mallora no contrato', opcoes: ['CONTRATADA', 'CONTRATANTE'], padrao: 'CONTRATADA' }, { id: 'contratoData', rotulo: 'Data do contrato', tipo: 'data' },
  { id: 'contratoObjeto', rotulo: 'Objeto do contrato', ajuda: 'por exemplo: licença de uso do sistema Mesa Pronta', largo: 1 }, { id: 'contratoNumero', rotulo: 'Número do contrato, se houver', opcional: 1 }];
const CAMPOS_DISTRATO = [
  { id: 'dataFim', rotulo: 'Contrato produz efeitos até', tipo: 'data' }, { id: 'saldo', rotulo: 'Saldo a pagar (0 se não houver)', tipo: 'dinheiro', padrao: '0,00' },
  { id: 'devedor', rotulo: 'Quem paga o saldo', opcoes: ['CONTRATANTE', 'CONTRATADA'], soSaldo: 1 }, { id: 'pagamento', rotulo: 'Forma e data do pagamento', ajuda: 'por exemplo: PIX, até 10/02/2027', soSaldo: 1 },
  { id: 'complemento', rotulo: 'Disposição complementar, se houver', area: 1, largo: 1, opcional: 1 }];
export const TIPOS = {
  delivery: { classe: 'aditivo', nome: 'Inclusão do módulo Delivery', vinculado: 1, campos: [
    { id: 'acrescimo', rotulo: 'Acréscimo mensal pelo Delivery', tipo: 'dinheiro' }, { id: 'implDelivery', rotulo: 'Implantação do módulo (0 se não houver)', tipo: 'dinheiro', padrao: '0,00' }, { id: 'vigencia', rotulo: 'Cobrança a partir de', tipo: 'data' }, { id: 'liberacao', rotulo: 'Dias úteis para liberar o módulo' }, { id: 'dadosEntregadores', rotulo: 'Dados tratados dos entregadores', largo: 1, padrao: 'nome e telefone' }],
    dados: (v, c) => { const a = lerMoeda(v.acrescimo), t = totalMensal(c); return { acrescimo: din(v.acrescimo), mensalidadeAtual: din(t), mensalidadeNova: a === null ? null : din(t + a), vigencia: dataBR(v.vigencia), implantacao: lerMoeda(v.implDelivery) ? din(v.implDelivery) : '', liberacao: v.liberacao, dadosEntregadores: v.dadosEntregadores }; },
    aplicar: (c, v) => c.mensalidades.push({ desc: 'Módulo Delivery', valor: lerMoeda(v.acrescimo), base: v.vigencia }) },
  preco: { classe: 'aditivo', nome: 'Alteração da mensalidade', vinculado: 1, campos: [{ id: 'nova', rotulo: 'Nova mensalidade total', tipo: 'dinheiro' }, { id: 'vigencia', rotulo: 'A partir de', tipo: 'data' }],
    dados: (v, c) => ({ mensalidadeAtual: din(totalMensal(c)), mensalidadeNova: din(v.nova), vigencia: dataBR(v.vigencia) }),
    aplicar: (c, v) => c.mensalidades = [{ desc: 'Mensalidade', valor: lerMoeda(v.nova), base: v.vigencia }] },
  clausula: { classe: 'aditivo', nome: 'Nova redação de cláusula', vinculado: 1, avulso: 1, campos: [{ id: 'item', rotulo: 'Item alterado', ajuda: 'por exemplo: 5.2' }, { id: 'redacao', rotulo: 'Nova redação', area: 1, largo: 1 }], dados: v => ({ item: v.item, redacao: v.redacao }) },
  livre: { classe: 'aditivo', nome: 'Outro assunto', vinculado: 1, avulso: 1, campos: [{ id: 'assunto', rotulo: 'Objeto do aditivo', largo: 1 }, { id: 'conteudo', rotulo: 'Disposições', area: 1, largo: 1 }], dados: v => ({ assunto: v.assunto, conteudo: v.conteudo }) },
  distrato: { classe: 'distrato', nome: 'Distrato', vinculado: 1, avulso: 1, campos: CAMPOS_DISTRATO,
    dados: (v, c) => ({ dataFim: dataBR(v.dataFim), saldo: lerMoeda(v.saldo) ? din(v.saldo) : '', devedor: { CONTRATANTE: 'o CONTRATANTE', CONTRATADA: 'a CONTRATADA' }[v.devedor], pagamento: v.pagamento, complemento: v.complemento, emAviso: c?.status === 'aviso' ? 'sim' : '' }) }
};
export const camposDe = a => [...(a.contratoId ? [] : CAMPOS_AVULSO), ...TIPOS[a.tipo].campos].map(k => ({ tipo: T, ...k }));
export const exigido = (k, v) => !(k.opcional || (k.soCnpj && !cnpjOk(v.parteDoc)) || (k.soSaldo && !lerMoeda(v.saldo)));

// ---------- redação: {{campo}} insere o dado; {{se campo}} ... {{senão}} ... {{fim}} escolhe o trecho ----------
export const chaveTexto = a => a.tipo + (a.contratoId ? '' : '.avulso');
export const CHAVES = Object.entries(TIPOS).flatMap(([id, t]) => [t.vinculado && { chave: id, nome: t.nome + (t.avulso ? ', vinculado' : '') }, t.avulso && { chave: id + '.avulso', nome: t.nome + ', avulso' }].filter(Boolean));
// Trechos que só podem estar vazios por escolha: a falta deles não é pendência.
const OPCIONAIS = ['saldo', 'implantacao', 'complemento', 'emAviso'];
export const variaveisDe = chave => { const [id, av] = chave.split('.'); return ['contrato', ...Object.keys(TIPOS[id].dados({}, av ? null : {}))]; };
export function conferirTexto(chave, texto) {
  if (!CHAVES.some(k => k.chave === chave)) throw new Aviso('Texto desconhecido.', 404);
  const ok = variaveisDe(chave), t = String(texto || '').trim(); if (!t) throw new Aviso('O texto não pode ficar vazio.');
  const semSe = t.replace(/\{\{se (\w+)\}\}/g, (_, k) => { if (!ok.includes(k)) throw new Aviso(`O campo "${k}" não existe neste texto.`); return '{{abre}}'; });
  let dentro = 0; for (const [, m] of semSe.matchAll(/\{\{([^{}]*)\}\}/g)) {
    if (m === 'abre') { if (dentro) throw new Aviso('Feche um trecho condicional com {{fim}} antes de abrir outro.'); dentro = 1; } else if (m === 'senão') { if (dentro !== 1) throw new Aviso('Há um {{senão}} fora de lugar.'); dentro = 2; } else if (m === 'fim') { if (!dentro) throw new Aviso('Há um {{fim}} sem o {{se}} correspondente.'); dentro = 0; } else if (!ok.includes(m)) throw new Aviso(`O campo "${m}" não existe neste texto.`); }
  if (dentro) throw new Aviso('Falta o {{fim}} de um trecho condicional.');
  return t;
}
export function redigir(a, c) {
  const modelo = lerAjuste('textos')[chaveTexto(a)]; if (!modelo) throw new Aviso('O texto deste termo não está cadastrado. Inclua-o em Modelos.');
  const v = a.valores, d = { ...TIPOS[a.tipo].dados(v, c), contrato: c ? `Contrato nº ${c.numero}, assinado em ${dataBR(c.assinadoEm)}` : `contrato${v.contratoNumero ? ` nº ${v.contratoNumero}` : ''} de ${v.contratoObjeto || '[OBJETO DO CONTRATO]'}, firmado em ${dataBR(v.contratoData) || '[DATA DO CONTRATO]'}` };
  return modelo.replace(/\{\{se (\w+)\}\}([\s\S]*?)(?:\{\{senão\}\}([\s\S]*?))?\{\{fim\}\}/g, (_, k, sim, nao = '') => d[k] ? sim : nao)
    .replace(/\{\{(\w+)\}\}/g, (_, k) => d[k] || (OPCIONAIS.includes(k) ? '' : `[${(rotulos[k] || k).toUpperCase()}]`)).replace(/\n{3,}/g, '\n\n').trim();
}
const rotulos = { mensalidadeNova: 'nova mensalidade', acrescimo: 'acréscimo', vigencia: 'data', liberacao: 'número', dadosEntregadores: 'dados', redacao: 'nova redação', assunto: 'objeto', conteudo: 'disposições', dataFim: 'data', devedor: 'quem paga', pagamento: 'forma e data do pagamento' };

// ---------- documento ----------
// p: { nome, doc, rep, cpfRep, papel, repMallora, papelMallora }
export function linhasTermo(a, c, texto, p) {
  const L = [], distrato = TIPOS[a.tipo].classe === 'distrato', titulo = distrato ? (c ? `TERMO DE DISTRATO DO CONTRATO Nº ${c.numero}` : `TERMO DE DISTRATO${a.numero ? ` Nº ${a.numero}` : ''}`) : c ? `TERMO ADITIVO ${a.ordem ? `Nº ${a.ordem} ` : ''}AO CONTRATO Nº ${c.numero}` : `TERMO ADITIVO${a.numero ? ` Nº ${a.numero}` : ''}`;
  L.push({ t: `**${titulo}**`, al: 'center', tam: 26, depois: distrato ? 240 : 60 }); if (!distrato) L.push({ t: `**${TIPOS[a.tipo].nome}**`, al: 'center', depois: 240 });
  const doc = `${p.doc && !cnpjOk(p.doc) ? 'no CPF' : 'no CNPJ'} sob o nº ${p.doc || '[CNPJ OU CPF]'}`;
  L.push({ t: `De um lado, **MALLORA TECNOLOGIA LTDA**, inscrita no CNPJ sob o nº 70.250.563/0001-13, neste ato representada por ${p.repMallora || '[REPRESENTANTE DA MALLORA]'}, doravante **${p.papelMallora}**; e, de outro, **${p.nome || '[NOME DA OUTRA PARTE]'}**, ${p.pf ? 'inscrito(a)' : 'inscrita'} ${doc}${p.pf ? '' : `, neste ato representada por ${p.rep || '[REPRESENTANTE]'}, CPF nº ${p.cpfRep || '[CPF]'}`}, doravante **${p.papel}**, ${c ? `já qualificadas no Contrato nº ${c.numero}, assinado em ${dataBR(c.assinadoEm)}` : 'em conjunto denominadas PARTES'}, resolvem ${distrato ? 'celebrar o presente distrato' : c ? 'aditá-lo' : 'celebrar o presente termo aditivo'} nos termos seguintes.` });
  for (const l of texto.split('\n')) { const s = l.trim(); if (!s) continue;
    if (/^CL[ÁA]USULA\s\d+ª?\s*[—–-]/i.test(s)) L.push({ t: `**${s.replace(/\*/g, '')}**`, al: 'left', antes: 200, junto: true });
    else L.push({ t: s.replace(/^(\d+(\.\d+)+\.)/, '**$1**') }); }
  L.push({ t: 'E, por estarem justas e contratadas, as PARTES assinam este termo em duas vias de igual teor, na presença das testemunhas abaixo.', antes: 200 }, { t: 'Curitiba/PR, ____ de ______________ de 20____.', al: 'left', depois: 480 });
  [['MALLORA TECNOLOGIA LTDA', `${p.papelMallora} — ${p.repMallora || ''}`], [p.nome || '[NOME DA OUTRA PARTE]', p.papel + (p.pf ? '' : ` — ${p.rep || ''}`)]].forEach(([n, r]) => L.push({ t: '______________________________________', al: 'center', depois: 0, junto: true }, { t: `**${n}**`, al: 'center', depois: 0, junto: true }, { t: r, al: 'center', depois: 420 }));
  L.push({ t: '**Testemunhas:**', al: 'left', junto: true }, { t: '1. Nome: ______________________ — CPF: ________________ — Assinatura: ______________________', al: 'left', junto: true }, { t: '2. Nome: ______________________ — CPF: ________________ — Assinatura: ______________________', al: 'left' });
  return L;
}
