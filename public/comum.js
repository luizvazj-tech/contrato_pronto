export const $ = id => document.getElementById(id), tela = $('tela');
const limpa = l => l.flat(9).filter(x => x !== null && x !== undefined && x !== false);
export const pintar = (...n) => tela.replaceChildren(...limpa(n));
export function h(nome, props = {}, ...filhos) {
  const e = document.createElement(nome);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'value') e.value = v;
    else if (k === 'data') Object.assign(e.dataset, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...limpa(filhos)); return e;
}
export const br = s => s ? s.slice(0, 10).split('-').reverse().join('/') : '';
export const moeda = n => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const quando = t => t ? new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }) : '';
export async function api(url, metodo = 'GET', corpo) {
  let r;
  try { r = await fetch('/api' + url, metodo === 'GET' ? {} : { method: metodo, headers: { 'Content-Type': corpo instanceof Blob ? 'application/pdf' : 'application/json' }, body: corpo instanceof Blob ? corpo : JSON.stringify(corpo || {}) }); }
  catch { throw new Error('Sem conexão com o sistema. Verifique a internet e tente novamente.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.erro || 'Não foi possível concluir. Tente novamente.'), { status: r.status });
  return j;
}
let t; export const avisar = m => { clearTimeout(t); $('aviso').textContent = m; t = setTimeout(() => $('aviso').textContent = '', 7000); };
export const falha = e => { console.error(e); avisar(e.message || 'Não foi possível concluir.'); };
export const ocupado = f => async ev => { const b = ev?.currentTarget; if (b) b.disabled = true; try { await f(ev); } catch (e) { falha(e); } finally { if (b) b.disabled = false; } };
export const btn = (r, f, c) => h('button', { type: 'button', class: c, onclick: ocupado(f) }, r);
const dvOk = (s, n, base) => { let p = base(n), x = 0; for (let i = 0; i < n; i++) { x += (s.charCodeAt(i) - 48) * p--; if (p < 2 && n >= 12) p = 9; } const r = x % 11; return (r < 2 ? 0 : 11 - r) === +s[n]; };
const cnpjOk = v => { const s = v.toUpperCase().replace(/[^0-9A-Z]/g, ''); return /^[0-9A-Z]{12}\d{2}$/.test(s) && !/^(.)\1+$/.test(s) && dvOk(s, 12, () => 5) && dvOk(s, 13, () => 6); };
const cpfOk = v => { const s = v.replace(/\D/g, ''); return s.length === 11 && !/^(.)\1+$/.test(s) && dvOk(s, 9, () => 10) && dvOk(s, 10, () => 11); };
export function campoForm(k, valor, padrao, muda, obrig) {
  const id = 'f-' + k.id, inp = h(k.area ? 'textarea' : 'input', { id, type: k.area ? null : k.tipo === 'data' ? 'date' : k.tipo === 'email' || k.id === 'emailContratante' ? 'email' : 'text', value: valor ?? '', placeholder: k.tipo === 'data' ? null : padrao || '', inputmode: k.tipo === 'dinheiro' ? 'decimal' : k.tipo === 'cpf' ? 'numeric' : null, autocomplete: 'off', required: obrig, maxlength: k.area ? 8000 : 400 });
  const dica = h('small', { class: 'erro' }), rot = h('label', { class: k.largo ? 'largo' : null, for: id }, k.rotulo + (k.tipo === 'dinheiro' ? ' (R$)' : ''), inp, k.ajuda && h('small', {}, k.ajuda), dica);
  const ver = () => { const v = inp.value.trim(); dica.textContent = v && k.tipo === 'cnpj' && !cnpjOk(v) ? 'O dígito verificador deste CNPJ não confere.' : v && k.tipo === 'cpf' && !cpfOk(v) ? 'O dígito verificador deste CPF não confere.' : v && k.tipo === 'doc' && !cnpjOk(v) && !cpfOk(v) ? 'O dígito verificador deste CNPJ ou CPF não confere.' : ''; inp.setCustomValidity(dica.textContent); rot.classList.toggle('pend', !v && !padrao && !k.vazio && !obrig); };
  inp.addEventListener('input', () => { ver(); muda(k.id, inp.value.trim()); }); ver();
  if (!k.opcoes) return rot;
  return h('div', { class: k.largo ? 'largo' : null }, rot, h('div', { class: 'op' }, k.opcoes.map(o => h('button', { type: 'button', onclick: () => { inp.value = o; inp.dispatchEvent(new Event('input')); } }, o))));
}
