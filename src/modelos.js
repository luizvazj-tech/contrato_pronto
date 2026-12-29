import fs from 'node:fs';
import * as Motor from './motor.js';
import { conferirTexto } from './termos.js';
import { arquivo, gravarAjuste, gravarArquivo, lerAjuste, modelo, modelos, rodar, transacao } from './banco.js';
import { agora, Aviso, novoId } from './util.js';
const cache = new Map();
export async function carregar(id) {
  if (!cache.has(id)) {
    const m = modelo(id); if (!m) throw new Aviso('O modelo deste contrato não foi encontrado.', 404);
    const bytes = fs.readFileSync(arquivo('modelos', id + '.docx')), { partes } = await Motor.abrir(bytes);
    cache.set(id, { m, bytes, partes });
  }
  return cache.get(id);
}
export const ultimos = () => { const f = new Map(); modelos().forEach(m => { const a = f.get(m.familia); if (!a || a.versao < m.versao) f.set(m.familia, m); }); return [...f.values()]; };
function guardar(m, bytes) {
  gravarArquivo(`modelos/${m.id}.docx`, bytes);
  rodar('INSERT INTO modelos VALUES(?,?,?,?)', m.id, m.familia, m.versao, JSON.stringify(m));
  return m;
}
// Pacote: { modelo, docx (base64) }, usado para carregar o modelo já com os campos identificados.
export async function importarPacote(texto) {
  let p; try { p = JSON.parse(texto); } catch { throw new Aviso('O pacote de modelo não pôde ser lido.'); }
  if (!p?.modelo?.campos || !p.modelo.marcas || !p.docx) throw new Aviso('O arquivo não é um pacote de modelo.');
  const bytes = Buffer.from(p.docx, 'base64'), { partes } = await Motor.abrir(bytes);
  if (Motor.localizar(partes).length !== p.modelo.marcas.length) throw new Aviso('O documento e a lista de campos do pacote não correspondem.');
  if (p.textos) { const t = Object.fromEntries(Object.entries(p.textos).map(([k, v]) => [k, conferirTexto(k, v)])); gravarAjuste('textos', { ...t, ...lerAjuste('textos') }); } // não substitui o que já foi editado na tela
  const vs = modelos().filter(m => m.familia === p.modelo.familia);
  return guardar({ ...p.modelo, id: novoId(), versao: Math.max(0, ...vs.map(v => v.versao)) + 1, criadoEm: agora() }, bytes);
}
const abrirUpload = async b64 => { const bytes = Buffer.from(b64 || '', 'base64'); try { return { bytes, partes: (await Motor.abrir(bytes)).partes }; } catch { throw new Aviso('O arquivo não é um documento do Word (.docx) válido.'); } };

// Primeiro passo do envio de nova versão: localiza os campos e reconhece os da versão anterior.
export async function analisar({ docx, familia }) {
  const { partes } = await abrirUpload(docx), achadas = Motor.localizar(partes), fam = ultimos(), ant = fam.find(m => m.familia === familia), base = ant || fam[0];
  if (!achadas.length) throw new Aviso('Nenhum campo entre colchetes foi encontrado neste documento.');
  const sug = Motor.sugerir(achadas, base ? base.marcas : []);
  sug.forEach((s, i) => { if (s.acao !== 'campo' || s.campo) return;
    const t = achadas[i].texto, d = /^R\$/.test(t), it = achadas[i].contexto.match(/^(\d+(?:\.\d+)+)/);
    s.tipo = d ? 'dinheiro' : 'texto'; s.novo = d ? 'Valor' : t.slice(1, -1).toLowerCase().replace(/^./, x => x.toUpperCase());
    if (it && (d || /^\d/.test(s.novo))) s.novo = `${d ? 'Valor' : 'Número'} do item ${it[1]}`; });
  return { achadas, sugestoes: sug, campos: base ? base.campos : [], regras: ant ? ant.regras : { avisoDias: 30, eliminacaoDias: 30 } };
}
export async function salvarVersao({ docx, familia, nome, nota, nomeArquivo, escolhas, regras }) {
  const { bytes, partes } = await abrirUpload(docx), achadas = Motor.localizar(partes), fam = ultimos(), ant = fam.find(m => m.familia === familia), base = ant || fam[0];
  if (!ant && !String(nome || '').trim()) throw new Aviso('Informe o nome do novo modelo.');
  if (!Array.isArray(escolhas) || escolhas.length !== achadas.length) throw new Aviso('A lista de campos não corresponde ao documento.');
  const campos = structuredClone(base ? base.campos : []), novos = new Map();
  const marcas = escolhas.map((s, i) => {
    const a = achadas[i]; let id = null;
    if (!['campo', 'manter', 'remover'].includes(s.acao)) throw new Aviso('Tratamento de campo desconhecido.');
    if (s.acao === 'campo') {
      id = s.campo;
      if (id && !campos.some(k => k.id === id)) throw new Aviso('Campo desconhecido.');
      if (!id) {
        const n = String(s.novo || '').trim(); if (!n) throw new Aviso('Dê um nome a cada campo novo.');
        id = novos.get(n);
        if (!id) { id = 'n' + novoId(); novos.set(n, id); campos.push({ id, rotulo: n, grupo: 'Campos novos', tipo: s.tipo === 'dinheiro' ? 'dinheiro' : 'texto', largo: 1 }); }
      }
    }
    return { texto: a.texto, parte: a.parte, antes: a.antes, depois: a.depois, contexto: a.contexto, acao: s.acao, campo: id, forma: s.forma || null };
  });
  const visto = new Set(); // o número ou valor sugerido no texto novo passa a ser o padrão do campo
  marcas.forEach(x => { if (!x.campo || visto.has(x.campo)) return; const k = campos.find(y => y.id === x.campo), d = /^R\$/.test(x.texto);
    if (d || /^\[\d/.test(x.texto)) { visto.add(k.id); k.padrao = d ? Motor.moeda(Motor.lerMoeda(x.texto.split('(')[0])).slice(3) : x.texto.slice(1, -1); } });
  const em = new Set(marcas.map(x => x.campo)), id = novoId(), n = v => Math.max(1, parseInt(v) || 30);
  return transacao(() => guardar({ id, familia: ant ? ant.familia : id, nome: ant ? ant.nome : String(nome).trim(), versao: ant ? ultimos().find(m => m.familia === ant.familia).versao + 1 : 1, criadoEm: agora(),
    arquivo: String(nomeArquivo || 'modelo.docx'), nota: String(nota || ''), regras: { avisoDias: n(regras?.avisoDias), eliminacaoDias: n(regras?.eliminacaoDias) }, campos: campos.filter(k => em.has(k.id)), marcas }, bytes));
}
