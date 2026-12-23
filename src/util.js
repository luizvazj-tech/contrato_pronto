import crypto from 'node:crypto';
export class Aviso extends Error { constructor(m, status = 400) { super(m); this.status = status; } }
export const novoId = () => crypto.randomBytes(9).toString('base64url');
export const token = () => crypto.randomBytes(32).toString('base64url');
export const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
export const agora = () => new Date().toISOString();

// Datas civis em AAAA-MM-DD, sempre no horário de Brasília.
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
export const dia = d => fmt.format(new Date(d));
export const hoje = () => dia(Date.now());
export const horaBrasilia = () => +new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date());
const de = s => { const [a, m, d] = s.split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)); };
const iso = d => d.toISOString().slice(0, 10);
export const dataValida = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(de(s)) && iso(de(s)) === s;
export const somaDias = (s, n) => { const d = de(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const diasEntre = (a, b) => Math.round((de(b) - de(a)) / 864e5);
export const somaAnos = (s, n) => { const d = de(s), m = d.getUTCMonth(); d.setUTCFullYear(d.getUTCFullYear() + n); if (d.getUTCMonth() !== m) d.setUTCDate(0); return iso(d); };
const FERIADOS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
export const somaUteis = (s, n) => { let d = s; while (n > 0) { d = somaDias(d, 1); const w = de(d).getUTCDay(); if (w && w < 6 && !FERIADOS.includes(d.slice(5))) n--; } return d; };

export function cnpjOk(v) { // aceita também o CNPJ alfanumérico
  const s = String(v || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!/^[0-9A-Z]{12}\d{2}$/.test(s) || /^(.)\1+$/.test(s)) return false;
  const dv = n => { let p = n - 7, t = 0; for (let i = 0; i < n; i++) { t += (s.charCodeAt(i) - 48) * p--; if (p < 2) p = 9; } const r = t % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === +s[12] && dv(13) === +s[13];
}
export function cpfOk(v) {
  const s = String(v || '').replace(/\D/g, ''); if (s.length !== 11 || /^(.)\1+$/.test(s)) return false;
  const dv = n => { let t = 0; for (let i = 0; i < n; i++) t += s[i] * (n + 1 - i); return (t * 10) % 11 % 10; };
  return dv(9) === +s[9] && dv(10) === +s[10];
}
export const emailOk = v => /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/.test(v || '');
export const cnpjFmt = v => { const s = String(v).toUpperCase().replace(/[^0-9A-Z]/g, ''); return s.length === 14 ? s.replace(/(.{2})(.{3})(.{3})(.{4})(.{2})/, '$1.$2.$3/$4-$5') : v; };
export const cpfFmt = v => { const s = String(v).replace(/\D/g, ''); return s.length === 11 ? s.replace(/(.{3})(.{3})(.{3})(.{2})/, '$1.$2.$3-$4') : v; };

// Uma operação por vez em cada contrato: evita aprovação dupla e gravações cruzadas.
const filas = new Map();
export function comTrava(chave, f) {
  const p = (filas.get(chave) || Promise.resolve()).catch(() => {}).then(f);
  filas.set(chave, p);
  p.catch(() => {}).finally(() => filas.get(chave) === p && filas.delete(chave));
  return p;
}
