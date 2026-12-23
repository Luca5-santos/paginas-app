# EntrePáginas · 22/12/2026 · Caderno de leitura A

Lucas aprovou a opção A. A implementação 1ea461951dc72240781e485c8a8ce2efed7be77e, árvore e86d44c4c374b4ba436927ef67c2172166ee39ac, parte diretamente do PR #10 em 53756f837a941d99283ab0971909e8ae6b9e1b00, árvore 23963b02734b7ba22aa71231931af5299e2a5d2e. Branch `feature/caderno-leitura-a-2212` para revisão sobre `release/estante-viva-feedback-dez22`. O commit seguinte registra apenas documentação.

A Home prioriza leituras, sequência, metas, citações autorizadas e Radar com seleção editorial datada. Os widgets anteriores ficam recolhidos. Estante e Perfil usam os mesmos dados. O editor mantém a prévia separada da aparência salva. A revisão independente detectou um risco na troca de conta. O Mural agora limpa a sessão anterior antes de renderizar a nova Home.

## Evidência local

- 44 testes Node da base e sete novos passaram. No Chromium, passaram login e troca de conta, navegação por teclado, calendário, leitura retroativa, edição e reversão de aparência, falha de gravação, notificações simuladas e catálogo com respostas fictícias.
- Nos dois painéis da prévia, as medições em 320, 390 e 1280 px deram zero pixels de rolagem horizontal, sem cortes nos controles nem interseções nas áreas medidas. O layout iOS simulado em Chromium a 390 px manteve a navegação inferior separada da rolagem. WebKit indisponível por ausência do executável Playwright WebKit 2391.
- PWA local em origem descartável, com autenticação desativada. O cache antigo deu lugar ao novo e voltou ao antigo. Em cada etapa o teste aguardou a ativação do controlador, recarregou offline e conferiu o armazenamento por conta, incluindo leitura, histórico, posição, decoração e aparência.
- A prévia autônoma e as capturas estão na pasta privada do projeto. A seleção do Radar é manual, sem feed licenciado ou leitura de serviços externos na abertura. Consulte [arquitetura, fontes e reprodução](docs/CADERNO-A.md).

## Próxima decisão

Aguardar a revisão e autorização de Lucas antes de qualquer integração ou publicação. Depois, homologar em WebKit e aparelho real, inclusive acessibilidade, sincronização entre versões, projeção social e áreas seguras. Usar a árvore aprovada nas versões nativas preservando conta, identificador e dados. Não desinstalar o Android anterior. Recuperação e exclusão definitiva continuam fora deste lote. Nenhuma alteração na produção, no banco, nas assinaturas ou nas instalações.


## Revisão pontual de 22/12 · PR #11

Sobre cd552bfb96f4f2328e4de6526fcbc819b2043c19, o Desfazer de Modelos clássicos agora restaura somente a aparência por ID, sem substituir estantes nem reutilizar uma sessão anterior. O editor A ficou inalterado. O catálogo recente do Google Books passou a exigir datas completas já alcançadas, inclusive no cache. O Radar continua usando a data oficial e retira a previsão quando o dia chega. Os seis testes focados e a suíte Node completa de 57 testes passaram. A revisão deste ajuste usou dados fictícios e mocks, sem repetir os navegadores. WebKit segue com Atlas. O PR continua em rascunho, aguardando autorização antes de integrar ou publicar.

## Entrega unificada · Web e Android · base df0cc21

Pacote web 0.5.1, cache paginas-20261222-caderno-a-v2. Ajustes comuns de recuos, controles, teclado e navegação superior web/Android. A variante iOS continua no repositório separado, PR 3 em 8569367. Sem mudanças de autenticação, banco, SDK ou migração. Testes locais com configurações fictícias. O arquivo de configuração remoto permanece intacto.

- Node 57 testes com `node --test tests/*.test.*`. Para Chromium com Playwright disponível, definir EP_CHROMIUM se necessário e executar `node tests/responsive.cjs` e `node tests/conta-lembretes-pwa.cjs`. Para `node tests/caderno-rollback.cjs`, apontar EP_BASE_WWW para www de df0cc21. A sequência offline v1 → v2 → v1 preservou o estado sintético.
- Chromium em 320/375/390/414/430, duas orientações, desktop 1280. Perfil Android simulado, recuos e teclado sintéticos. WebView real e WebKit ainda precisam de validação.
- Atlas dispara manualmente Gerar APK em .github/workflows/build-apk.yml nesta branch, sem parâmetros. Runner padrão ubuntu-latest. Apenas assembleDebug, com.entrepaginas.app 1.0.1 (2), minSdk 23, target 35. APK em paginas-apk por um dia. O workflow confere a versão, a assinatura e os assets antes do upload. Nenhum build foi disparado na preparação.
- Referências verificadas com aapt e apksigner, ambas 1.0 (1). O build 51136402367 usou certificado SHA-256 f0f90a7ccd1fdb8a550c7cdc60007192eb61cf352aa1da386a288c62fb062c7b. A variante Social usou fbfc615c8aa6bdf435827333e106894ef74d1bdee739762202fab989402e86a6. São incompatíveis entre si. A identidade debug já versionada é pública e inadequada para produção. Antes de instalar, conferir pacote, certificado e versão da instalação existente. Em divergência, parar sem desinstalar. Não há confirmação de atualização em aparelho.
