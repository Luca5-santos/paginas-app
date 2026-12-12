# EntrePáginas | continuidade web e Android

**12/12/2026: desenvolvimento pausado.** Não reative a coordenação, o Supabase, automações de lançamento ou a publicação sem direção de Lucas. O repositório mantém sua visibilidade original. Não inclua credenciais ou dados de leitor.

## Produto
Diário de leitura: estante personalizável, livros, status e progresso, metas, sequência, histórico, lembretes e exportação. O modo com conta acrescenta sincronização; a área social permite perfis e interações conforme preferências e autorização. O objetivo é usar o mesmo app no navegador/PWA e empacotá-lo para celular. A base iOS existente é uma trilha separada, não uma cópia vigente da web.

## Histórico e estado
| Parte | O que existe e por quê |
| --- | --- |
| Estante e leitura | Web em HTML/CSS/JS com armazenamento no dispositivo. Modelos e decoração ajudam a personalizar a estante; metas e registros acompanham o hábito. |
| Sincronização e social | Supabase Auth e estado por conta; biblioteca e interações têm escopos distintos. Os arquivos SQL registram o modelo e suas políticas; não são inventário da base em execução. |
| EP-01 | Recuperação em cópia e testes HTTPS fictícios. O commit 67deb7f79a7e4f6985414a5eede678b2c82eec44 contém a implementação de recuperação e configuração para teste. Isso não confirma e-mail real entregue. |
| EP-02 e EP-06 | Preparação isolada da configuração Android API 36 e ferramentas. APK de piloto debug não equivale a pacote de loja; não há AAB de lançamento confirmado aqui. |
| EP-03 | Ensaio simulado de exclusão/reauth, não um fluxo de exclusão real. “Limpar dados” do dispositivo não apaga a conta. |
| EP-04/04A | Ensaios para distinguir preferência salva de permissão negada no Android; não equivalem a teste em aparelho. |
| EP-05/08 | Validação simulada de sessão e troca A/B no mesmo navegador; no ensaio cada leitor viu a própria estante. Retestar com navegador e backend fictício. |
| EP-07/07A | Revisão textual de sincronização, armazenamento e opções de visibilidade. Minuta interna, não política publicada nem decisão legal. |
| EP-09 | QA visual do login/estante não concluído no ambiente original. A entrada do site de teste abriu em verificação anterior, sem provar fluxos autenticados. |

Web de teste conhecida: https://entrepaginas-5pv.pages.dev/. A revisão deste guia não realizou deploy, alteração de banco ou publicação de apps.

## Mapa técnico
| Caminho | Para que serve |
| --- | --- |
| www/index.html | HTML, CSS e lógica principal em linha: estante, navegação, registros e metas, armazenamento, exportação e lembretes. Comece pela inicialização init, pelo armazenamento do estado e pelos renderizadores ao rastrear uma tela. |
| www/account.js | Autenticação, sessão e sincronização de estado por usuário; não deve reutilizar a estante de uma sessão em outra. |
| www/auth-config.js | Configuração pública do cliente de autenticação. Nunca inserir chave privilegiada ou dados de conta. |
| www/recovery.js | Pedido de link e troca segura de senha; a sessão de redefinição não representa a sessão normal do app. |
| www/redefinir-senha.html, reset-page.js, reset-page.css | Tela, controle e apresentação da redefinição. |
| www/social.js | Diretório/feed, perfis, privacidade, seguir e interações na interface. |
| www/sw.js, manifest.json, icon.png, apple-touch-icon.png | Cache/offline, metadados de instalação e ícones. Rotas de autenticação sensíveis não devem ser servidas de cache. |
| www/_headers | Cabeçalhos do site estático. Validar seu efeito no host de teste; não no HTML sozinho. |
| backend.sql, social.sql | Modelo de estado e social, com políticas. Não reaplique em produção sem revisar o schema real e preparar migração. |
| capacitor.config.json, package.json | Identidade do app, origem dos assets e dependências Capacitor/Android. |
| .github/workflows/build-apk.yml, build-apk.yml | Workflow ativo e cópia histórica; o APK debug não serve como release. Nunca use o keystore de debug existente como credencial de publicação. |
| assets/, LEIA-ME.md | Fonte do ícone e roteiro de build legado; use o workflow e o commit atual como fonte de verdade para comandos. |

## Trabalhar sem publicar
Crie uma branch em workspace privado de nuvem. Para layout, sirva apenas a pasta www em loopback e use dados inventados e cliente de Auth simulado. Não conecte o código de teste ao Supabase real por padrão. Para Android, confira versão do Node/JDK/SDK e rode a geração do Capacitor em cópia isolada; não dispare o workflow manualmente nem faça merge para experimentar. Para iOS, leia também o guia no repositório paginas-ios. Não versione APK, IPA, módulos instalados, pasta gerada pelo SDK, certificados, chaves ou exportações de estantes.

## Próximos passos quando for retomado
1. Confirmar versão que o navegador realmente entrega e reproduzir login, saída e troca A/B em homologação isolada em desktop e celular.
2. Validar recuperação com e-mail de teste, configuração HTTPS e estados após troca de senha. Confirmar revisão de privacidade e retenção; definir exclusão real como ação distinta da limpeza local.
3. Validar lembretes com permissão concedida, negada e revogada em aparelho real. Gerar AAB próprio pela trilha Android e conferir manifesto/alvo e assinatura; conferir requisitos da conta de loja naquele momento.
4. Definir paridade iOS por diff e plano de assinatura separados. Não prometer distribuição iOS com artefato sem assinatura.

**Para quem retoma:** registre base exata, decisão, motivo, teste e estado (código, simulação, dispositivo, publicação). Altere só o lote aprovado. Preserve o offline quando cabível, mantendo sessão, cache, sincronização e social sob limites claros. Atualize este guia no mesmo PR sem copiar histórico de conversa ou dados privados.

## Manual da aplicação

[Como usar a aplicação e quais são os limites atuais](docs/MANUAL-DE-USO.md).
