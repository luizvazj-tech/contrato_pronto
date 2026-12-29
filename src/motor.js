// Motor de documentos: lê o .docx do modelo, localiza os campos e gera o documento preenchido.
import JSZip from 'jszip';
import { marcar } from './marca.js';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const RE = /\[[^\[\]]+\]|R\$\s?\d[\d.]*,\d{2}(?:\s\([^)]*rea(?:l|is)[^)]*\))?/g;
const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const tags = (no, nome) => [...no.getElementsByTagNameNS(W, nome)];
const filho = (n, nome) => n && [...n.childNodes].find(c => c.localName === nome);
const tirar = n => n.parentNode && n.parentNode.removeChild(n);

// ---------- valores ----------
const lerMoeda = v => {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').replace(/[^\d,.]/g, '');
  if (!s) return null;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : null;
};
const moeda = n => 'R$ ' + Number(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const U = ['','um','dois','três','quatro','cinco','seis','sete','oito','nove','dez','onze','doze','treze','quatorze','quinze','dezesseis','dezessete','dezoito','dezenove'];
const D = ['','','vinte','trinta','quarenta','cinquenta','sessenta','setenta','oitenta','noventa'];
const C = ['','cento','duzentos','trezentos','quatrocentos','quinhentos','seiscentos','setecentos','oitocentos','novecentos'];
function ate999(n) {
  if (n === 100) return 'cem';
  const p = [], r = n % 100;
  if (n >= 100) p.push(C[Math.floor(n / 100)]);
  if (r && r < 20) p.push(U[r]);
  else if (r) { p.push(D[Math.floor(r / 10)]); if (r % 10) p.push(U[r % 10]); }
  return p.join(' e ');
}
function inteiro(n) {
  if (n === 0) return 'zero';
  const mi = Math.floor(n / 1e6), mil = Math.floor(n / 1000) % 1000, r = n % 1000, p = [];
  if (mi) p.push([ate999(mi) + (mi === 1 ? ' milhão' : ' milhões'), mi]);
  if (mil) p.push([mil === 1 ? 'mil' : ate999(mil) + ' mil', mil]);
  if (r) p.push([ate999(r), r]);
  return p.map(([t, v], i) => i === 0 ? t : (i === p.length - 1 && (v < 100 || v % 100 === 0) ? ' e ' : ', ') + t).join('')
    .replace(/\bmil, /, 'mil ');
}
function extenso(valor) {
  const cent = Math.round(valor * 100), r = Math.floor(cent / 100), c = cent % 100, p = [];
  if (r || !c) p.push(inteiro(r) + (r >= 1e6 && r % 1e6 === 0 ? ' de' : '') + (r === 1 ? ' real' : ' reais'));
  if (c) p.push(inteiro(c) + (c === 1 ? ' centavo' : ' centavos'));
  return p.join(' e ');
}
const dataBR = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '';

// Texto que entra no documento; null significa campo ainda não preenchido.
function formatar(campo, valor, forma, original) {
  const vazio = valor === undefined || valor === null || String(valor).trim() === '';
  if (vazio) return campo.vazio ? (forma === 'ano' ? '20____' : campo.vazio) : null;
  if (campo.tipo === 'dinheiro') {
    const n = lerMoeda(valor);
    if (n === null) return null;
    return moeda(n) + (/\(/.test(original) ? ' (' + extenso(n) + ')' : '');
  }
  if (campo.tipo === 'data') {
    const [a, m, d] = valor.split('-');
    return forma === 'dia' ? String(+d) : forma === 'mes' ? MESES[m - 1] : forma === 'ano' ? a : dataBR(valor);
  }
  return String(valor).replace(/\s+/g, ' ').trim();
}

// ---------- documento ----------
async function abrir(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  if (!zip.file('word/document.xml')) throw new Error('O arquivo não é um documento do Word (.docx).');
  const nomes = ['word/document.xml', ...Object.keys(zip.files).filter(n => /^word\/(header|footer)\d*\.xml$/.test(n)).sort()];
  const partes = {};
  for (const n of nomes) partes[n] = aceitar(lerXml(await zip.file(n).async('string')));
  return { zip, partes };
}
// Se o arquivo vier com controle de alterações, vale o texto como ficaria com tudo aceito, sem comentários.
function aceitar(doc) {
  const some = n => tags(doc, n).forEach(tirar);
  for (const p of tags(doc, 'p')) { // parágrafo cuja marca final foi excluída une-se ao seguinte
    const pr = filho(p, 'pPr'), marca = filho(filho(pr, 'rPr'), 'del'); if (!marca) continue;
    let prox = p.nextSibling; while (prox && prox.localName !== 'p') prox = prox.nextSibling;
    if (prox && [...p.childNodes].some(n => n !== pr && !['del', 'moveFrom'].includes(n.localName))) { const ref = filho(prox, 'pPr'); [...p.childNodes].filter(n => n !== pr).reverse().forEach(n => prox.insertBefore(n, ref ? ref.nextSibling : prox.firstChild)); }
    tirar(p);
  }
  for (const tr of tags(doc, 'tr')) if (filho(filho(tr, 'trPr'), 'del')) tirar(tr);
  ['del', 'moveFrom', 'rPrChange', 'pPrChange', 'tblPrChange', 'tcPrChange', 'trPrChange', 'sectPrChange', 'tblGridChange', 'moveFromRangeStart', 'moveFromRangeEnd', 'moveToRangeStart', 'moveToRangeEnd', 'commentRangeStart', 'commentRangeEnd', 'commentReference'].forEach(some);
  for (const n of ['ins', 'moveTo']) for (const e of tags(doc, n)) { while (e.firstChild) e.parentNode.insertBefore(e.firstChild, e); tirar(e); }
  return doc;
}
const lerXml = s => {
  try { return new DOMParser({ onError: (nivel, m) => { if (nivel !== 'warning') throw new Error(m); } }).parseFromString(s, 'text/xml'); }
  catch { throw new Error('O documento do Word está danificado.'); }
};
const clonar = partes => Object.fromEntries(Object.entries(partes).map(([n, d]) => [n, d.cloneNode(true)]));
const paiP = t => { let n = t.parentNode; while (n && n.localName !== 'p') n = n.parentNode; return n; };
const textos = p => tags(p, 't').filter(t => paiP(t) === p);
const textoP = p => textos(p).map(t => t.textContent).join('');

function localizar(partes) {
  const achadas = [];
  for (const [parte, doc] of Object.entries(partes)) tags(doc, 'p').forEach((p, par) => {
    const t = textoP(p);
    for (const m of t.matchAll(RE)) achadas.push({
      parte, par, ini: m.index, fim: m.index + m[0].length, texto: m[0],
      antes: t.slice(Math.max(0, m.index - 90), m.index), depois: t.slice(m.index + m[0].length, m.index + m[0].length + 60),
      contexto: t.slice(0, 400)
    });
  });
  return achadas;
}

// marcas: [{acao:'campo'|'remover'|'manter', campo, forma}] na ordem de localizar()
function preencher(partes, marcas, campos, valores) {
  const novo = clonar(partes), achadas = localizar(partes), faltam = new Set(), porP = new Map();
  if (achadas.length !== marcas.length) throw new Error('O modelo e a lista de campos não correspondem.');
  achadas.forEach((a, i) => {
    const m = marcas[i];
    if (m.acao === 'manter') return;
    const r = { ini: a.ini, fim: a.fim };
    if (m.acao === 'remover') { r.novo = ''; if (/\s$/.test(a.antes)) r.ini--; }
    else {
      const c = campos.find(x => x.id === m.campo), v = formatar(c, valores[c.id], m.forma, a.texto);
      if (v === null) { faltam.add(c.id); r.falta = true; }
      r.novo = v === null ? a.texto : v;
    }
    const k = a.parte + '|' + a.par;
    porP.has(k) ? porP.get(k).push(r) : porP.set(k, [r]);
  });
  for (const [k, trocas] of porP) {
    const [parte, par] = k.split('|'), p = tags(novo[parte], 'p')[+par];
    let pos = 0;
    const nos = textos(p).map(t => { const o = { t, a: pos, b: pos + t.textContent.length }; pos = o.b; return o; });
    const ok = new Set(), pend = new Set();
    for (const r of trocas.sort((x, y) => y.ini - x.ini)) {
      const alvo = nos.filter(n => n.a < r.fim && n.b > r.ini);
      alvo.forEach((n, i) => {
        const s = n.t.textContent;
        n.t.textContent = s.slice(0, Math.max(0, r.ini - n.a)) + (i === 0 ? r.novo : '') + (i === alvo.length - 1 ? s.slice(r.fim - n.a) : '');
        n.t.setAttribute('xml:space', 'preserve');
        (r.falta ? pend : ok).add(n.t.parentNode);
      });
    }
    for (const run of ok) if (!pend.has(run)) {
      tags(run, 'highlight').forEach(tirar);
      if (parte !== 'word/document.xml') { // no papel timbrado, o valor acompanha a cor do texto vizinho
        const cor = tags(p, 'r').filter(r => !ok.has(r) && !pend.has(r)).flatMap(r => tags(r, 'color'))[0], minha = tags(run, 'color')[0];
        if (cor && minha) minha.setAttributeNS(W, 'w:val', cor.getAttributeNS(W, 'val'));
        else if (cor && filho(run, 'rPr')) { const pr = filho(run, 'rPr'), sz = filho(pr, 'sz'); pr.insertBefore(cor.cloneNode(true), sz || null); }
      }
    }
  }
  return { partes: novo, faltam: [...faltam] };
}

// ---------- parágrafos criados pelo sistema (número do contrato e aditivos) ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function paragrafo(doc, texto, { al = 'both', tam = 24, antes = 0, depois = 120, junto = false } = {}) {
  const runs = texto.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(s => {
    const b = /^\*\*[^*]+\*\*$/.test(s), t = b ? s.slice(2, -2) : s;
    return `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman"/>${b ? '<w:b/><w:bCs/>' : ''}<w:sz w:val="${tam}"/><w:szCs w:val="${tam}"/></w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
  }).join('');
  const x = `<w:p xmlns:w="${W}"><w:pPr>${junto ? '<w:keepNext/>' : ''}<w:spacing w:after="${depois}" w:before="${antes}" w:line="360" w:lineRule="auto"/><w:jc w:val="${al}"/></w:pPr>${runs}</w:p>`;
  return doc.importNode(lerXml(x).documentElement, true);
}
function numerar(partes, rotulo) {
  const doc = partes['word/document.xml'], body = tags(doc, 'body')[0];
  body.insertBefore(paragrafo(doc, `**${rotulo}**`, { al: 'right', tam: 22, depois: 200 }), body.firstChild);
}
// linhas: [{t, ...opções}]; mantém papel timbrado, margens e rodapé do modelo
function corpoNovo(partes, linhas) {
  const doc = partes['word/document.xml'], body = tags(doc, 'body')[0];
  const sect = [...body.childNodes].filter(n => n.localName === 'sectPr').pop();
  [...body.childNodes].forEach(n => n !== sect && body.removeChild(n));
  linhas.forEach(l => body.insertBefore(paragrafo(doc, l.t, l), sect || null));
}

// ---------- arquivo final ----------
async function gerarDocx(bytesModelo, partes, titulo) {
  const z = await JSZip.loadAsync(bytesModelo), s = new XMLSerializer();
  for (const [n, d] of Object.entries(partes)) {
    const x = s.serializeToString(d);
    z.file(n, x.startsWith('<?xml') ? x : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + x);
  }
  await marcar(z);
  const nucleo = z.file('docProps/core.xml');
  if (nucleo) z.file('docProps/core.xml', (await nucleo.async('string')).replace(/<dc:title>[^<]*<\/dc:title>/, () => `<dc:title>${esc(titulo)}</dc:title>`));
  return z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

// ---------- nova versão: reconhece os campos da versão anterior ----------
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const palavras = s => new Set(norm(s).split(/[^a-z0-9$%]+/).filter(x => x.length > 2));
const parecido = (a, b) => { const A = palavras(a), B = palavras(b); let i = 0; A.forEach(x => B.has(x) && i++); return i / (A.size + B.size - i || 1); };
function sugerir(achadas, antigas) {
  const usadas = new Set(), saida = achadas.map(() => null), pares = [];
  achadas.forEach((a, i) => antigas.forEach((o, j) => {
    const igual = norm(a.texto) === norm(o.texto), mesmaParte = (a.parte === o.parte) ? .15 : 0;
    const moedas = /^R\$/.test(a.texto) && /^R\$/.test(o.texto);
    const n = (igual ? 1 : moedas ? .5 : 0) + parecido(a.antes + ' ' + a.depois, o.antes + ' ' + o.depois) * 1.2 + parecido(a.contexto, o.contexto) + mesmaParte
      - Math.abs(i / achadas.length - j / antigas.length) * .5;
    if (igual || moedas || n > 1.1) pares.push([n, i, j]);
  }));
  pares.sort((x, y) => y[0] - x[0]);
  for (const [, i, j] of pares) if (!saida[i] && !usadas.has(j)) { saida[i] = antigas[j]; usadas.add(j); }
  return achadas.map((a, i) => {
    const o = saida[i];
    if (o) return { acao: o.acao, campo: o.campo || null, forma: o.forma || null, reconhecida: true };
    return { acao: /VERIFICAR/i.test(a.texto) ? 'remover' : 'campo', campo: null, forma: null, reconhecida: false };
  });
}

export { abrir, localizar, preencher, numerar, corpoNovo, gerarDocx, sugerir, formatar, moeda, lerMoeda, extenso, dataBR };
