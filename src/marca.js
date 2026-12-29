// Marca d'água da Mallora no rodapé de todo documento gerado, atrás do texto e logo acima da faixa inferior.
import fs from 'node:fs';
const IMAGEM = fs.readFileSync(new URL('./marca-mallora.png', import.meta.url)), R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', LARG = 3600000, ALT = 866000, PAG_ALT = 10692000;
const desenho = `<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:drawing><wp:anchor xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="1" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:align>center</wp:align></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${PAG_ALT - 762000 - ALT - 60000}</wp:posOffset></wp:positionV><wp:extent cx="${LARG}" cy="${ALT}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="9001" name="Marca Mallora" descr="Marca d'água Mallora"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="9001" name="Marca Mallora"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="${R}" r:embed="rIdMarcaMallora"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${LARG}" cy="${ALT}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
const VAZIO = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
const ler = async (z, n, padrao) => z.file(n) ? z.file(n).async('string') : padrao;
const relacao = (x, id, tipo, alvo) => x.replace(/<Relationships([^>]*)\/>/, '<Relationships$1></Relationships>').replace('</Relationships>', `<Relationship Id="${id}" Type="${R}/${tipo}" Target="${alvo}"/></Relationships>`);
export async function marcar(z) {
  let tipos = await ler(z, '[Content_Types].xml'), rodapes = Object.keys(z.files).filter(n => /^word\/footer\d*\.xml$/.test(n));
  const incluir = x => { tipos = tipos.replace('</Types>', x + '</Types>'); };
  if (!/Extension="png"/i.test(tipos)) incluir('<Default Extension="png" ContentType="image/png"/>');
  if (!rodapes.length) { // modelo sem rodapé: cria um, só com a marca
    const n = 'word/footer1.xml'; rodapes = [n];
    z.file(n, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p></w:p></w:ftr>');
    incluir('<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>');
    z.file('word/_rels/document.xml.rels', relacao(await ler(z, 'word/_rels/document.xml.rels', VAZIO), 'rIdRodapeMallora', 'footer', 'footer1.xml'));
    const ref = `<w:footerReference xmlns:r="${R}" w:type="default" r:id="rIdRodapeMallora"/>`, d = await ler(z, 'word/document.xml');
    z.file('word/document.xml', d.replace(/<w:sectPr([^>]*?)\/>/g, '<w:sectPr$1></w:sectPr>').replace(/<w:sectPr([^>]*)>/g, m => m + ref));
  }
  for (const n of rodapes) {
    const x = await ler(z, n), rel = n.replace('word/', 'word/_rels/') + '.rels';
    // entra no primeiro parágrafo, depois das propriedades, para não alterar a altura do rodapé
    const novo = x.replace(/<w:p(?=[\s>/])([^>]*?)(\/>|>(\s*<w:pPr\s*\/>|\s*<w:pPr[\s>][\s\S]*?<\/w:pPr>)?)/, (_, at, fim, pr = '') => fim === '/>' ? `<w:p${at}>${desenho}</w:p>` : `<w:p${at}>${pr}${desenho}`);
    z.file(n, novo); z.file(rel, relacao(await ler(z, rel, VAZIO), 'rIdMarcaMallora', 'image', 'media/marca-mallora.png'));
  }
  z.file('[Content_Types].xml', tipos); z.file('word/media/marca-mallora.png', IMAGEM);
}
