# Estante Viva: registro retroativo de leitura

No registro rápido, um dia anterior (até sete dias atrás) pede quantas páginas foram realmente lidas, os minutos, ou os dois. Este é um registro da sessão, não uma edição do marcador do livro: não reduz a posição atual, não reabre/finaliza o livro por inferência e não deduz páginas a partir do histórico antigo. Em registros de hoje, a posição continua avançando; porcentagem sem o total de páginas usa minutos, sem criar contagem estimada de páginas.

A data precisa ser um dia civil válido dentro do intervalo. Meta de páginas usa só as páginas informadas; meta de minutos usa só os minutos, e não se ganha XP duas vezes pela mesma submissão ou pela mesma meta diária. O identificador de registro é aditivo no JSON, compatível com histórico sem identificador. Não tenta deduplicar duas leituras legítimas criadas separadamente em aparelhos diferentes; o conflito de revisões da sincronização mantém a regra já existente. Não altera o schema do Supabase.

Depois de salvar, o feedback dá destaque ao registro de imediato na tela atual, respeita a preferência de movimento reduzido e direciona o calendário ao dia registrado. A celebração de sucesso não fica enfileirada para tocar novamente ao voltar à Home. O aviso de risco/perda de sequência continua separado. Falha de gravação reverte a sessão, o progresso, a meta e o XP, sem celebração.

Teste com `node --test tests/reading-retroactive.test.mjs`, usando snapshots inventados. Editar a data de um registro já salvo não está incluído neste lote: precisa recalcular metas, folgas e XP de forma consistente entre aparelhos sem repetir recompensa nem mudar a posição atual do livro. Validar visualmente a interface e a animação em navegadores/aparelhos reais em etapa separada.

O atalho **Registrar um dia anterior** já abre no dia de ontem, com campo de páginas da sessão e livros em andamento, pausados ou concluídos. Na lixeira, novos registros usam o identificador da sessão; o timestamp antigo continua aceito só quando identifica uma única linha legada. Enviar à lixeira exige confirmação e uma falha de armazenamento não remove dados; desfazer não repete XP.
