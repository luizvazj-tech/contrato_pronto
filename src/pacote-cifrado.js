// Pacote de modelo cifrado (AES-256-GCM): 12 bytes de vetor, 16 de autenticação e o conteúdo. A chave vem só do ambiente.
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import zlib from 'node:zlib';
const chaveDe = c => { const k = Buffer.from(String(c || ''), 'base64url'); if (k.length !== 32) throw new Error('MODELO_CHAVE inválida.'); return k; };
export function cifrar(texto, chave) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', chaveDe(chave), iv), d = Buffer.concat([c.update(zlib.gzipSync(texto)), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]); }
export function decifrar(b, chave) { const d = crypto.createDecipheriv('aes-256-gcm', chaveDe(chave), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return zlib.gunzipSync(Buffer.concat([d.update(b.subarray(28)), d.final()])).toString('utf8'); }
// uso: MODELO_CHAVE=... node src/pacote-cifrado.js entrada.json saida.cifrado
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) fs.writeFileSync(process.argv[3], cifrar(fs.readFileSync(process.argv[2], 'utf8'), process.env.MODELO_CHAVE));
