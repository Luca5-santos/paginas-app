# Estante Viva — web e Android
Layout compartilhado: `www/index.html` + `www/estante-viva.css`. O menu agora fica no topo; leituras, mural, citações, busca e perfil ainda usam a navegação existente. O cantinho usa as mesmas prateleiras e tema da estante do perfil. Os botões abrem os editores existentes; ele não cria uma segunda estante nem publica a privada.

O calendário vive em `www/reading-calendar.js` (datas civis) e `EPrenderCalendar` em `www/index.html` (apresentação). Usa o diário com data já armazenado. Sem gerar dias antigos a partir de cadastros, sem novos campos ou banco. Uma célula por data distingue leitura parcial, meta e folga. A ofensiva aplica a meta configurada e o mecanismo existente de folgas; mudar a meta recalcula o passado como antes. Um dia sem meta ainda aberto não encerra a sequência, e a mensagem de perda só ocorre após um dia fechado sem meta/folga. Registro com progressão ou minutos vale; alterar cadastro não cria sessão por si só.

Animações só nos retornos de registro e nas transições pertinentes enquanto a tela está aberta; o texto continua disponível com movimento reduzido. A sincronização continua usando o mesmo snapshot por conta e o mesmo tratamento de conflitos. Não há implantação ou migração de banco neste lote. Web e Android compartilham `www/`; validar em aparelhos Android antes de distribuir. iOS separado não é alterado.

Para executar testes puros: `node --test tests/reading-calendar.test.js`. Testar datas locais em mais de um fuso, telas estreitas e desktop, registro real, edição e folga com conta fictícia; não usar dados de produção na homologação.

O teste de navegador está em `tests/estante-viva-browser.cjs`. Com Playwright disponível no ambiente de teste, rode `node tests/estante-viva-browser.cjs`. Opcionalmente, use `EP_CHROMIUM=/caminho/chromium` para um executável Chromium já instalado. O teste intercepta as requisições, usa os arquivos desta cópia e simula duas sessões sem acessar serviços externos.
