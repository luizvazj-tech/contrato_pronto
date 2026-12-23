import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { rodar, um } from './banco.js';
import { config } from './config.js';
import { Aviso, emailOk, novoId, sha256, token } from './util.js';
const scrypt = promisify(crypto.scrypt), P = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
async function cifrar(senha) { const sal = crypto.randomBytes(16); return `${sal.toString('hex')}:${(await scrypt(senha, sal, 32, P)).toString('hex')}`; }
async function confere(senha, guardada) { const [s, h] = guardada.split(':'); return crypto.timingSafeEqual(await scrypt(senha, Buffer.from(s, 'hex'), 32, P), Buffer.from(h, 'hex')); }
const FALSA = await cifrar(token());
export const senhaOk = s => { if (typeof s !== 'string' || s.length < 12 || s.length > 200) throw new Aviso('A senha precisa ter ao menos 12 caracteres.'); return s; };
export async function criarUsuario({ email, nome, papel, senha }) {
  email = String(email || '').trim().toLowerCase(); if (!emailOk(email)) throw new Aviso('E-mail inválido.');
  if (!['aprovador', 'equipe'].includes(papel)) throw new Aviso('Perfil desconhecido.');
  if (um('SELECT 1 FROM usuarios WHERE email=?', email)) throw new Aviso('Já existe usuário com este e-mail.');
  const id = novoId(); rodar('INSERT INTO usuarios VALUES(?,?,?,?,?)', id, email, String(nome || email).trim(), papel, await cifrar(senhaOk(senha))); return id;
}
export async function trocarSenha(id, senha) { rodar('UPDATE usuarios SET senha=? WHERE id=?', await cifrar(senhaOk(senha)), id); rodar('DELETE FROM sessoes WHERE usuario=?', id); }
export async function primeiroUsuario() {
  if (um('SELECT 1 FROM usuarios')) return;
  if (!config.admin.email || !config.admin.senha) { console.warn('Nenhum usuário cadastrado. Defina ADMIN_EMAIL e ADMIN_SENHA para criar o primeiro.'); return; }
  await criarUsuario({ email: config.admin.email, nome: 'Administrador', papel: 'aprovador', senha: config.admin.senha });
}
// Limite de tentativas por chave (endereço de rede ou e-mail)
const janelas = new Map();
export function limitar(chave, max, ms) {
  const t = Date.now(), j = (janelas.get(chave) || []).filter(x => x > t - ms); if (j.length >= max) throw new Aviso('Muitas tentativas. Aguarde alguns minutos.', 429);
  j.push(t); janelas.set(chave, j); if (janelas.size > 5000) for (const [k, v] of janelas) if (v.at(-1) < t - 36e5) janelas.delete(k);
}
const COOKIE = 'sessao';
export async function entrar(req, res) {
  const email = String(req.body?.email || '').trim().toLowerCase(), senha = String(req.body?.senha || '').slice(0, 200);
  limitar('ip:' + req.ip, 20, 9e5); limitar('conta:' + email, 10, 9e5);
  const u = um('SELECT * FROM usuarios WHERE email=?', email);
  if (!await confere(senha, u?.senha || FALSA) || !u) throw new Aviso('E-mail ou senha incorretos.', 401);
  const t = token(); rodar('INSERT INTO sessoes VALUES(?,?,?)', sha256(t), u.id, new Date(Date.now() + 12 * 36e5).toISOString());
  res.cookie(COOKIE, t, { httpOnly: true, sameSite: 'strict', secure: config.producao, maxAge: 12 * 36e5, path: '/' });
}
const lerCookie = req => (req.get('cookie') || '').split(/;\s*/).find(x => x.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
export function sair(req, res) { const t = lerCookie(req); if (t) rodar('DELETE FROM sessoes WHERE hash=?', sha256(t)); res.clearCookie(COOKIE, { path: '/' }); }
export function exigirUsuario(req, _res, seguir) {
  const t = lerCookie(req), u = t && um('SELECT u.id, u.email, u.nome, u.papel FROM sessoes s JOIN usuarios u ON u.id=s.usuario WHERE s.hash=? AND s.expira>?', sha256(t), new Date().toISOString());
  if (!u) throw new Aviso('Entre com seu e-mail e senha.', 401); req.usuario = u; seguir();
}
export function exigirAprovador(req, _res, seguir) { if (req.usuario.papel !== 'aprovador') throw new Aviso('Esta providência é reservada ao aprovador.', 403); seguir(); }
