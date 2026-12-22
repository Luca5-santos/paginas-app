# Checklist de homologação do EntrePáginas

O layout Estante Viva foi publicado na web. O Android empacota os mesmos arquivos de `www/`, mas precisa de novo pacote; APK de depuração é apenas homologação. Não confundir APK com AAB assinado para distribuição.

| Área | O que existe / o que foi testado | Falta validar antes de ampliar uso |
| --- | --- | --- |
| Estante Viva | Datas civis, calendário e dois perfis fictícios em Chromium, além de navegação, tamanhos de tela, movimento reduzido e negação de armazenamento | Android físico, iOS em repositório separado e sincronização em dois aparelhos de teste |
| Cadastro e saída | SDK Supabase para cadastro, login e sign-out local; perfis isolados no armazenamento local | Confirmação real de cadastro, logout em dispositivo compartilhado, política de sessão e conflitos do snapshot com contas fictícias |
| Recuperação | Rota e código existem; envio segue desativado na configuração pública até configuração e verificação autorizadas | Redirecionamento allowlist exato, envio em ambiente autorizado, clique único/expirado, senha nova e confirmação de sessão; não divulgar antes de validar |
| Exclusão | Limpar dados não exclui conta e pode alterar o snapshot sincronizado; não há exclusão autônoma de conta pronta | Fluxo server-side apoiado em reautenticação, autorização, revogação de refresh tokens, política de retenção e teste separado da expiração de tokens já emitidos |
| Notificações | Preferência e permissão independentes; teste anuncia solicitação e nunca presume entrega. No Android, agenda local com IDs próprios e repetições que não atravessam a meia-noite. Folgas protegem contra alertas de risco | Android 13+, bloqueios de canal/SO, modo economia e mudança de permissão em aparelho real; web utiliza lembretes enquanto a página executa, não push em app fechado |
| Privacidade | Avisos explicam cópia local, sincronização e elementos públicos do diretório | Validar acesso por papel em ambiente específico, retenção, exportação/limpeza e aviso completo; não equivale a certificação LGPD |
| Lojas | Pipeline debug existente | AAB, chave release armazenada fora do Git, teste de upgrade com o pacote compatível, requisitos da loja e aprovação de distribuição |

Testes locais de notificações: `node --test tests/notification-delivery.test.js` e, com Playwright/Chromium já disponível, `node tests/notification-browser.cjs`. Nenhum teste usa banco ou conta real. `EP_CHROMIUM=/caminho/chromium` é opcional.
