import { api, campoForm, falha, h, pintar } from './comum.js';
const t = location.pathname.split('/').pop();
const fim = () => { pintar(h('h1', {}, 'Dados recebidos'), h('p', {}, 'Obrigado. A Mallora conferirá as informações e enviará o contrato por e-mail, para leitura e assinatura eletrônica.'), h('p', {}, 'Se algum dado precisar de correção, o senhor ou a senhora receberá uma nova mensagem.')); scrollTo(0, 0); };
try {
  const d = await api('/publico/' + t);
  if (d.recebido) fim(); else {
    const v = d.valores;
    const f = h('form', { onsubmit: async ev => { ev.preventDefault(); const b = f.querySelector('.pri'); b.disabled = true; try { await api('/publico/' + t, 'POST', { valores: v }); fim(); } catch (e) { falha(e); b.disabled = false; } } },
      h('fieldset', {}, h('legend', {}, 'Empresa e representante legal'), d.campos.map(k => campoForm(k, v[k.id], '', (id, x) => v[id] = x, true))),
      h('div', { class: 'nota' }, h('p', {}, h('b', {}, 'Como estes dados serão usados')),
        h('p', {}, 'A Mallora Tecnologia Ltda, inscrita no CNPJ sob o nº 70.250.563/0001-13, é a controladora destes dados e os utilizará para preparar, assinar e executar o contrato (Lei nº 13.709/2018, art. 7º, V). Eles serão compartilhados com o serviço de assinatura eletrônica e com a hospedagem do sistema, e conservados durante o contrato e pelos prazos legais.'),
        h('p', {}, `Para exercer os direitos previstos no art. 18 da mesma lei, ${d.encarregado ? `procure o encarregado pelo tratamento de dados: ${d.encarregado}.` : d.emailMallora ? `escreva para ${d.emailMallora}.` : 'responda ao e-mail que trouxe este formulário.'}`)),
      h('button', { class: 'pri' }, 'Enviar dados'));
    pintar(h('div', { class: 'cab' }, h('div', {}, h('h1', {}, 'Dados para o seu contrato'), h('p', { class: 'sub' }, d.modelo))),
      d.observacao && h('div', { class: 'nota' }, h('p', {}, h('b', {}, 'Correção solicitada: '), d.observacao)),
      d.condicoes.length > 0 && h('dl', { class: 'fatos' }, d.condicoes.map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b)))), f);
  }
} catch (e) { pintar(h('h1', {}, 'Formulário indisponível'), h('p', {}, e.message)); }
