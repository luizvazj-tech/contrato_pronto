// Converte o Word em PDF pelo LibreOffice, uma conversão por vez.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { comTrava } from './util.js';
const executar = promisify(execFile), perfil = path.join(os.tmpdir(), `lo-perfil-${process.pid}`);
export const paraPdf = docx => comTrava('pdf', async () => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), 'contrato-'));
  try {
    await fs.writeFile(path.join(d, 'doc.docx'), docx);
    await executar(process.env.SOFFICE || 'soffice', [`-env:UserInstallation=${pathToFileURL(perfil)}`, '--headless', '--norestore', '--convert-to', 'pdf', '--outdir', d, path.join(d, 'doc.docx')], { timeout: 90000 });
    return await fs.readFile(path.join(d, 'doc.pdf'));
  } catch (e) { console.error('conversão para PDF:', e.message); throw new Error('Não foi possível gerar o PDF do documento. Tente novamente.'); }
  finally { await fs.rm(d, { recursive: true, force: true }); }
});
