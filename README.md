# Contratos Mallora

Sistema que conduz o contrato do pedido de dados ao arquivamento: formulário do cliente, geração a partir do modelo em Word, conferência e aprovação, numeração, envio para assinatura eletrônica, guarda da via assinada, aditivos, distratos, reajustes e prazos.

## Como funciona

A equipe cria a minuta e envia o formulário ao cliente, ou preenche os dados ela mesma. O contrato aguarda a aprovação de quem tem o perfil de aprovador. Só na aprovação ele recebe número, é congelado em Word e PDF e segue para assinatura. Assinado por todos, o PDF é baixado, arquivado com código de integridade e o contrato passa a constar em vigor, com os prazos calculados.

Regras que o sistema garante: número nunca reutilizado; documento emitido nunca alterado (nova revisão mantém o número); nova versão do modelo não atinge contratos já emitidos; após a assinatura, somente aditivo ou distrato; reajuste só depois de 12 meses; dados do cliente só eliminados depois de entregue a cópia.

## Uso local

Requer Node.js 22.13 ou mais recente e LibreOffice.

    npm install
    ADMIN_EMAIL=voce@exemplo.com ADMIN_SENHA=uma-senha-longa npm start

Abra http://localhost:3000. Sem outra configuração, as assinaturas são simuladas e as mensagens ficam apenas registradas em Ajustes. Os testes rodam com `npm test`.

## Produção

O `Dockerfile` traz tudo o que é necessário. As configurações estão em `.env.exemplo`. A pasta `/dados` contém o banco, os documentos e os modelos, e precisa ficar em disco permanente e criptografado, com cópia externa. Deve haver uma única instância em execução. Use um `DADOS_DIR` próprio para demonstrações, pois elas consomem números da sequência.

No Autentique, cadastre o endereço `URL_PUBLICA/avisos/assinatura` para os eventos de documento e assinatura, e informe o segredo em `AUTENTIQUE_SEGREDO_WEBHOOK`. O sistema também confere as assinaturas a cada 30 minutos, caso algum aviso se perca.

## Organização

`src/ciclo.js` reúne as regras do contrato; `src/motor.js`, o preenchimento do Word; `src/assinatura/`, um arquivo por serviço de assinatura; `src/agenda.js`, as rotinas automáticas; `src/prazos.js`, o cálculo dos prazos; `public/`, as telas.

Este repositório não deve conter dados de clientes, senhas nem o texto legível da minuta. O arquivo `demonstracao/modelo.cifrado` guarda o modelo cifrado (AES-256-GCM), e a chave fica apenas na hospedagem.

Aditivos e distratos podem ser vinculados a um contrato do sistema ou avulsos. A redação deles vem do pacote de modelo (chave `textos`) e é editada na tela Modelos. Todo documento gerado leva a marca d'água da Mallora no rodapé (`src/marca.js`).
