# Resultado no PostgreSQL isolado do EntrePáginas

**Alvo único:** projeto Free `entrepaginas-homologacao`, ref `lruriczqnuozfmwepzta`. A referência de produção não é alvo nem fallback. Sem chaves de produção, dados importados, e-mail, deploy, Edge público ou mudanças no app. O diretório não é um caminho de publicação.

## Reproduzido no PostgreSQL da homologação

1. Preflight por conector confirmou PostgreSQL 17.12, zero tabelas em `public`, zero usuários e zero objetos. Colunas esperadas de `auth.sessions` e `storage.objects` estavam presentes.
2. Migração `ep_homologacao_baseline_1aabda1`: DDL original de estado/social, preservado em `001_baseline.sql`. Migração `ep_homologacao_exclusao_bdfb1b2`: `../candidate.sql` do commit `bdfb1b29e00b1a157e4f593d499d27ad0c98c137`. Ambas aceitas pelo PostgreSQL real no projeto isolado.
3. `verify-staging.sql` executado dentro de uma transação com rollback. Confirmou 7 políticas restritivas e gatilhos de escrita, negação de RPCs de serviço a clientes, scope A/B, escrita permitida antes e bloqueada após fence, limite por conta, prova anterior e replay rejeitados, ausência obrigatória de sessões antes da atestação e preservação dos dados de B. A remoção **transacional SQL** da linha fictícia A exerceu a cascata de estado, diretório, perfil, publicações, follows, likes e comentários; não foi uma chamada GoTrue/Edge.
4. Consulta posterior, fora da transação: **0 usuários, 0 sessões, 0 estantes, 0 diretórios, 0 objetos, 0 jobs e 0 contadores de reautenticação**. Listagem Edge: **zero funções**. As duas migrações de laboratório permanecem; não são migrações de produção.

## O que não foi promovido a teste completo

- `stage-entry.ts` é variante separada, desabilitada por padrão, limitada ao ref/URL exatos e origem de teste loopback, com sujeitos de teste allowlisted e marcador confiável `app_metadata`. O conector não forneceu fluxo seguro para criar contas Auth por service role do staging e depois apagar uma função publicada, então nenhum endpoint foi criado. Use GoTrue Admin e verificação JWT reais somente quando houver runtime seguro e forma confirmada de desligar/remover o harness. Não fragilizar essa guarda para rodar o ensaio.
- As claims simulam o gateway só no teste SQL. Sem E2E real de SDK/Auth, credenciais, HTTP Edge, escrita de sessões concorrentes, restauração e rotina de retomada pós-fence. O replay e a trava da migração existem; a corrida entre conexões não foi exercitada nesta execução.
- Sem objetos ou links assinados do Storage nem backup exportado/restaurado. Constatar 0 objetos e schema compatível não prova esses caminhos. Falta definir retenção de backups/logs e testar bloqueio de URLs assinadas, revisão pós-fence e reversão antes de qualquer uso real.
- Nunca implantar as funções ou aplicar migrações a um serviço compartilhado ou com contas de usuários com base somente neste resultado.
