# Caderno de leitura — opção A

Esta mudança parte do rascunho #10, em 53756f837a941d99283ab0971909e8ae6b9e1b00. Ela se limita ao cliente web, à documentação e às verificações locais. Não há alteração de banco, RLS, assinatura, empacotamento ou versão instalada.

## Onde editar

- `www/index.html` mantém o estado, os formulários, o registro retroativo e a lógica do calendário. A seção inicial chama `Caderno.readings`, `rhythm`, `radar` e `quotes`. A leitura recente usa a data efetiva e o instante do registro como desempate. As demais leituras mantêm a ordem da biblioteca. O diário e os widgets anteriores ficam em um painel recolhível, com preferências preservadas. As consultas opcionais por autor ou gênero agora pedem um clique.
- `www/caderno.css` organiza o cabeçalho e o conteúdo editorial. A navegação web mantém os seis caminhos. Em telas pequenas identificadas como iOS o conteúdo rola dentro de uma área separada da barra inferior. O código respeita as áreas seguras e a preferência de movimento reduzido.
- `www/social.js` filtra o resultado já autorizado do Mural por relação e por citação explícita. Amigos exige reciprocidade. Seguidores e Seguindo usam as duas direções da relação. Uma falha de atualização limpa os trechos remotos. `www/account.js` invalida o Mural anterior antes do primeiro desenho da nova sessão. A Home não salva citações alheias nem faz consultas adicionais para os filtros.
- `www/caderno-estante.js` e `www/caderno-estante.css` usam a estante existente. O rascunho muda só a apresentação de quem edita. Aplicar persiste campos de aparência e acabamento de prateleiras pelo fluxo existente. Uma falha de persistência restaura os valores. Desfazer reverte escolhas de prévia ou a última aplicação enquanto o editor permanece aberto. Trocar de página, de conta ou de aparência por outro caminho invalida o rascunho. Nenhuma lista de livros, enfeites, histórico ou configuração de visibilidade é substituída.
- Os campos opcionais `shelfStyle.ceTexture` e `shelfStyle.ceModel` aceitam apenas opções conhecidas para renderização. Versões anteriores podem ignorá-los. A visita social usa somente o que a projeção autorizada já fornecer. Sem os campos, aplica a aparência legada.
- `www/sw.js` inclui os quatro novos arquivos locais na versão `paginas-20261222-caderno-a-v1`. O cache não garante que uma conta possa se autenticar sem rede.

## Radar

Seleção local revisada em 22/12/2026. Os links externos usam HTTPS, sem referência à página de origem. Não há consulta automática a editores ou atribuição de verificação a perfis. Ao atualizar a seleção em `radar`, confira data e autoria na página de origem. O lançamento deixa de aparecer como futuro a partir da data prevista. Mantenha os estados vazios quando faltarem itens.

- [Retrospectiva no blog de Brandon Sanderson](https://www.brandonsanderson.com/blogs/blog/state-of-the-sanderson-2025), de 19/12/2025.
- [Notícia da Câmara Brasileira do Livro](https://www.cbl.org.br/2026/12/cbl-cria-nucleo-exclusivo-para-associados-para-protecao-de-direitos-autorais-no-ambiente-digital/), de 09/12/2026.
- [Ficha do volume 7 na Record](https://www.record.com.br/products/corte-de-melodias-esquecidas-vol-7-corte-de-espinhos-e-rosas), com previsão de 12/01/2027.

## Como reproduzir em cópia isolada

Use Node e o Playwright já disponíveis. Defina `EP_CHROMIUM` com o caminho do navegador local. O teste de catálogo precisa de `EP_TEST_ORIGIN` apontando para um servidor em loopback da pasta web. Não use um servidor público. Substitua as configurações de autenticação da cópia por configuração nula. Use as rotas simuladas dos testes e nunca informe credenciais.

```sh
node --test tests/*.test.*
node tests/estante-viva-browser.cjs
node tests/notification-browser.cjs
node tests/catalog-browser.spec.mjs
node tests/conta-lembretes-pwa.cjs
node tests/caderno-rollback.cjs
node tests/caderno-visual.cjs
```

Para o rollback, defina `EP_BASE_WWW` com a pasta web do commit base. O teste alterna entre os dois serviços locais na mesma origem, espera pela ativação do controlador, recarrega offline e confere a cópia sintética antes e depois da normalização. Para a revisão visual, defina `EP_FIXTURE` com a prévia HTML autônoma deste lote e `EP_SCREENSHOTS=1` para gerar PNGs. Essa prévia congela a data, usa armazenamento em memória, capas originais e dados de demonstração. O teste visual mede a prévia congelada. O teste de fluxo usa os arquivos web do checkout. Repita a geração da prévia se o checkout mudar.

A simulação de identificação iOS em Chromium não substitui WebKit, VoiceOver, teclado externo, recortes físicos, sincronização entre versões ou retorno do app nativo. Esses itens exigem homologação independente. Antes de publicar, revisar também regras de acesso com contas sintéticas no ambiente apropriado e a disponibilidade dos links editoriais.


## Correção pontual · Modelos clássicos e datas

O Desfazer clássico captura apenas frame, frameMode, back, wall e pattern, além de tex e barMode por ID de prateleira. O callback de uso único verifica a sessão, o objeto de dados e o estilo atual. Ele percorre as prateleiras existentes e só reverte campos que ainda têm o valor aplicado pelo modelo. Livros, decorações, posições e prateleiras criadas ou excluídas depois da aplicação ficam intactos.

O widget legado usa a ordenação newest do Google Books apenas para consultar o catálogo recente. A data de publicação precisa ser completa, válida e até hoje, no ano corrente ou no anterior. A mesma regra vale para resultados em cache. O Radar usa exclusivamente a previsão oficial de 12/01/2027 para o lançamento selecionado e a retira em 12/01/2027. O texto do autor continua identificado como publicação de 19/12/2025.

Execute `node --test tests/caderno-classico.test.mjs` para os seis cenários focados. Os testes usam as funções reais com armazenamento, DOM, catálogo e sessão simulados. A suíte completa passou com 57 testes. A validação WebKit é independente deste ajuste.
