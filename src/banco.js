import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { agora } from './util.js';

for (const d of ['', 'modelos', 'emissoes', 'copias']) fs.mkdirSync(path.join(config.dados, d), { recursive: true, mode: 0o700 });
export const arquivo = (...p) => path.join(config.dados, ...p);
export const db = new DatabaseSync(arquivo('contratos.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;
CREATE TABLE IF NOT EXISTS ajustes(chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS usuarios(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, nome TEXT NOT NULL, papel TEXT NOT NULL, senha TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessoes(hash TEXT PRIMARY KEY, usuario TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, expira TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS modelos(id TEXT PRIMARY KEY, familia TEXT NOT NULL, versao INTEGER NOT NULL, dados TEXT NOT NULL, UNIQUE(familia, versao));
CREATE TABLE IF NOT EXISTS numeradores(ano INTEGER PRIMARY KEY, ultimo INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS contratos(id TEXT PRIMARY KEY, status TEXT NOT NULL, numero TEXT UNIQUE, token TEXT UNIQUE, dados TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS termos(id TEXT PRIMARY KEY, contrato TEXT REFERENCES contratos(id), status TEXT NOT NULL, numero TEXT UNIQUE, dados TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS emissoes(id TEXT PRIMARY KEY, tipo TEXT NOT NULL, ref TEXT NOT NULL, contrato TEXT NOT NULL, revisao INTEGER NOT NULL, criada TEXT NOT NULL, status TEXT NOT NULL,
  sha_docx TEXT NOT NULL, sha_pdf TEXT NOT NULL, signatarios TEXT NOT NULL, provedor TEXT, externo TEXT UNIQUE, assinaturas TEXT, sha_assinado TEXT, UNIQUE(ref, revisao));
CREATE TABLE IF NOT EXISTS eventos(id INTEGER PRIMARY KEY, contrato TEXT, ref TEXT, em TEXT NOT NULL, quem TEXT NOT NULL, texto TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS i_eventos ON eventos(contrato);
CREATE TABLE IF NOT EXISTS emails(id INTEGER PRIMARY KEY, chave TEXT UNIQUE, contrato TEXT, para TEXT NOT NULL, assunto TEXT NOT NULL, texto TEXT NOT NULL, criado TEXT NOT NULL, status TEXT NOT NULL, tentativas INTEGER NOT NULL DEFAULT 0, proxima TEXT, erro TEXT);
CREATE TRIGGER IF NOT EXISTS eventos_fixos BEFORE UPDATE ON eventos BEGIN SELECT RAISE(ABORT, 'o histórico não pode ser alterado'); END;`);

// Até 12/2026 os aditivos tinham tabela própria e sempre dependiam de contrato.
if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='aditivos'").get()) db.exec("BEGIN; INSERT INTO termos SELECT id, contrato, status, numero, json_set(dados, '$.classe', 'aditivo') FROM aditivos; DROP TABLE aditivos; COMMIT;");

const cache = new Map(), q = s => cache.get(s) || cache.set(s, db.prepare(s)).get(s);
export const um = (s, ...p) => q(s).get(...p);
export const todos = (s, ...p) => q(s).all(...p);
export const rodar = (s, ...p) => q(s).run(...p);
export function transacao(f) { db.exec('BEGIN IMMEDIATE'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }

export const lerAjuste = (k, padrao = {}) => { const r = um('SELECT valor FROM ajustes WHERE chave=?', k); return r ? JSON.parse(r.valor) : padrao; };
export const gravarAjuste = (k, v) => rodar('INSERT INTO ajustes VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor', k, JSON.stringify(v));

const abrir = r => r && { ...JSON.parse(r.dados), id: r.id, status: r.status, numero: r.numero };
export const contrato = id => abrir(um('SELECT * FROM contratos WHERE id=?', id));
export const contratos = () => todos('SELECT * FROM contratos').map(abrir);
export const contratoPorToken = t => abrir(um('SELECT * FROM contratos WHERE token=?', t));
export function salvarContrato(c) {
  c.atualizadoEm = agora();
  rodar(`INSERT INTO contratos VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status, numero=excluded.numero, token=excluded.token, dados=excluded.dados`, c.id, c.status, c.numero || null, c.token || null, JSON.stringify(c));
  return c;
}
export const termo = id => abrir(um('SELECT * FROM termos WHERE id=?', id));
export const termosDe = id => todos('SELECT * FROM termos WHERE contrato=?', id).map(abrir).sort((a, b) => a.criadoEm < b.criadoEm ? -1 : 1);
export const termos = () => todos('SELECT * FROM termos').map(abrir).sort((a, b) => a.criadoEm < b.criadoEm ? 1 : -1);
export function salvarTermo(a) {
  a.atualizadoEm = agora();
  rodar(`INSERT INTO termos VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status, numero=excluded.numero, dados=excluded.dados`, a.id, a.contratoId || null, a.status, a.numero || null, JSON.stringify(a));
  return a;
}
export const modelo = id => { const r = um('SELECT dados FROM modelos WHERE id=?', id); return r && JSON.parse(r.dados); };
export const modelos = () => todos('SELECT dados FROM modelos ORDER BY versao').map(r => JSON.parse(r.dados));
export const emissaoAtual = ref => um('SELECT * FROM emissoes WHERE ref=? ORDER BY revisao DESC LIMIT 1', ref);
export const emissoesDe = ref => todos('SELECT * FROM emissoes WHERE ref=? ORDER BY revisao DESC', ref);
export const anotar = (contratoId, ref, quem, texto) => rodar('INSERT INTO eventos(contrato,ref,em,quem,texto) VALUES(?,?,?,?,?)', contratoId, ref, agora(), quem, texto);
export const historico = ref => todos('SELECT em, quem, texto FROM eventos WHERE ref=? ORDER BY id DESC', ref);

export function gravarArquivo(nome, bytes) { // grava por inteiro ou não grava
  const f = arquivo(nome), t = `${f}.${process.pid}.tmp`;
  const h = fs.openSync(t, 'w', 0o600); try { fs.writeFileSync(h, bytes); fs.fsyncSync(h); } finally { fs.closeSync(h); }
  fs.renameSync(t, f);
}
export function copiaDiaria(dataHoje, manter = 14) {
  const f = arquivo('copias', `contratos-${dataHoje}.sqlite`);
  if (fs.existsSync(f)) return false;
  db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
  fs.readdirSync(arquivo('copias')).filter(n => /^contratos-.*\.sqlite$/.test(n)).sort().slice(0, -manter).forEach(n => fs.unlinkSync(arquivo('copias', n)));
  return true;
}
