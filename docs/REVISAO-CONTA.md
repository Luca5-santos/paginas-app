# Revisão de conta: recuperação e exclusão

Este lote não ativa recuperação de senha nem publica rota de exclusão. `www/auth-config.js` mantém `recoveryEnabled: false`; só o booleano literal `true` ativa a interface e o cliente de redefinição. Os testes não acessam Supabase, serviços de e-mail ou contas reais.

## Recuperação

A sessão normal continua em `www/account.js`. O cliente de redefinição existe apenas em memória e não deve substituir, persistir nem revalidar sessão normal automaticamente. A geração local de sincronização impede que uma resposta tardia sobrescreva a estante depois de voltar à mesma conta, inclusive quando a mesma conta recebe uma sessão nova em outra aba. O claim do identificador de sessão é usado somente como igualdade local, nunca para autenticar. Rotação com a mesma sessão mantém a operação; claim ausente invalida por cautela. A importação captura a geração e o escopo antes de ler o arquivo; se mudarem, não grava backup, não aplica dados nem sincroniza na conta seguinte. Não cancela uma requisição já recebida pelo servidor; a segurança da escrita permanece no RLS e na checagem de revisão existente.

Antes de habilitar: confirmar allowlist do redirecionamento exato em HTTPS, template entregando o token no fragmento esperado por `recovery.js`, headers no-store/referrer, e entrega real de link em ambiente isolado com destinatários fictícios. Validar token expirado/usado, acesso só com senha nova, revogação das sessões antigas, e comportamento sem acesso à rede. Supabase padrão destina e-mails aos membros da organização; produção exige SMTP próprio ou Send Email Hook com remetente e entrega autorizados. Nesta revisão, Node/mocks substituem a entrega; não foi executado Mailpit. Não adicionar créditos, domínio ou destinatários ao time só para liberar o piloto.

## Exclusão: contrato isolado, sem ativação

`server/account-deletion.mjs` é um handler não referenciado pelo site; não há rota Cloudflare, função Supabase, adaptador privilegiado nem migration. A flag é fechada de forma explícita. Os testes injetam adaptadores sintéticos: sessão ativa validada, pré-checagem, reautenticação, prova com até 300 s vinculada a conta/sessão/finalidade, confirmação e consumo atômico. A sequência simulada deve bloquear acesso de sessões anteriores, revogar refresh e então excluir a conta. Nem o navegador nem o corpo escolhem a conta alvo. Falha de revogação impede exclusão; sem detalhes sensíveis nas respostas. A saída do app e a limpeza local continuam fluxos separados. A limpeza é bloqueada enquanto a sessão inicial não foi resolvida ou se houver conta conectada, inclusive offline. Mesmo sem sessão, só afeta o escopo local de visitante, após confirmação e backup gravado; não ativa fila de sincronização. Sair não remove a cópia local da própria conta. A exportação permanece disponível no painel de dados.

Pré-requisitos para integrar um adaptador real: validação de sessão no Auth **e** política aplicada em todos os caminhos de dados (um JWT emitido pode durar até expirar); limite de tentativas de reautenticação, estado durável por operação atomicamente vinculado à identidade e à prova, retomada interna idempotente após falhas e evidência de que nenhum sincronizador escreve após a revogação. O mock em memória prova contrato, não durabilidade nem comportamento de Supabase/Cloudflare. A trava é por conta (também entre provas diferentes); cada etapa fica registrada num journal. Retomada após o fence é trabalho interno, nunca um novo pedido do navegador com sessão já revogada. Cada operação real deve aceitar o mesmo ID para tolerar falha entre efeito e gravação do journal. Aplicar também limite real de corpo no gateway e origens explicitamente aprovadas.

Inventário pelo código: `reader_state` pertence à conta via FK de Auth, e `reader_directory` é a raiz social para perfis, publicações, curtidas, comentários e relações. As FKs versionadas preveem cascata; não certificam o schema vivo. As camadas consultadas armazenam estado e conteúdo social em Postgres/armazenamento local, sem referência a bucket nestes caminhos; não se conclui ausência de Storage no projeto. O diretório separa nome/avatar/handle do conteúdo com regras de privacidade. Antes da ativação, verificar esquema/Storage efetivo, objetos pertencentes ao usuário, RLS com duas contas e tokens antigos, fila de sincronização, notificações locais, exportação opcional e retenção de backups/logs conforme decisão documentada. Não prometer retirada de cópias já exportadas, caches de terceiros ou backup antes do prazo definido.

## Ordem para homologar antes de ativar

1. Criar o ambiente isolado com duas contas inventadas e sem importar usuários/estantes/keys de produção. Reproduzir o visual em web e Android. Usar Mailpit local para o primeiro ciclo e, se já existir remetente autorizado para o projeto, homologar SMTP/Hook no ambiente isolado. Conferir configuração do template e a allowlist do redirecionamento HTTPS; só dar aceite após chegada do e-mail de teste, troca e verificação de sessões, além de link repetido/expirado. Manter a flag de produção falsa.
2. Especificar uma migração aditiva para estado de operação e bloqueio/revogação: acesso fechado por padrão, políticas por sessão e por conta nos caminhos de dados, sem reescrever as tabelas dos leitores. Revisar restauração de backup e reexecução da migração num banco fictício. Aprovar o que fica/quanto tempo em backups/logs, e inventariar Storage/propriedade dos objetos antes de qualquer exclusão real.
3. Montar o contrato em uma função Supabase somente na homologação. A credencial privilegiada fica exclusivamente em segredo da função, nunca em app, repositório ou log. Validar a sessão live e vincular a nova confirmação à mesma conta/sessão; impedir retry de provocar ação duplicada. A definição de retenção e as invariantes de idempotência devem ser implementadas em armazenamento durável, não como Map/estado de memória.
4. Validar com A/B inventados: senha errada, tokens antigos em todas as rotas, sessão concorrente, revogação parcial/erro, retries antes/depois da operação, conferência de cascatas oficiais, nenhum efeito em B, nenhuma leitura indevida via backup/Storage. O mock atual não prova o adaptador real, banco, revogação de Supabase ou retirada de objetos. Somente após evidência e decisão sobre retenção planejar publicação e ativação separadas.

## Testes reproduzíveis

```sh
node --test tests/account-review.test.mjs
```

Executar com Node 20 ou superior. O ensaio antigo 40941c2 para a base 3817937 é referência histórica, não deve ser mesclado. O app web e Android reais, envio de e-mail e repetição de exclusão com adaptador durável permanecem gates de homologação.

- [Supabase: SMTP do Auth](https://supabase.com/docs/guides/auth/auth-smtp)
- [Supabase: gestão/exclusão de usuários e validade de JWT](https://supabase.com/docs/guides/auth/managing-user-data?language=js)
