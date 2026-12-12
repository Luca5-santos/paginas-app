# Arquivo histórico de homologação | EntrePáginas

Código experimental preservado para continuidade, **não** é o site atual, não é build de distribuição e não deve ser mesclado. Este material foi testado apenas com dados inventados.

- Base exata do ensaio: 3817937e41f69c1b98d87f03f1303613a8735dfa. Essa revisão antecede a configuração do site de teste. Não aplique ao commit atual.
- Em um clone isolado da base exata: aplique web-3817937.patch com git apply após git apply --check; substitua www/account.js por account-homologacao.js. A configuração de Auth do ensaio permanece desativada, exceto nos mocks. Não use chaves reais.
- Copie os dois arquivos .test.cjs para tests/ na raiz desse clone. O teste de recuperação usa servidor HTTPS em loopback: gere certificado de teste efêmero, válido para localhost e 127.0.0.1, fora da árvore; aponte EP_TEST_CERT e EP_TEST_KEY para os arquivos de teste e rode node --test tests/*.cjs. Apague o par ao terminar; nunca versionar certificados ou chaves.
- Os 19 testes reexecutados e aprovados cobrem recuperação (12) e preferências/notificação simulada (7) nessa árvore histórica. Esses fixtures não foram adaptados ao commit atual, que tem configuração de teste diferente. Não provaram e-mail real nem aparelho.
- variables.gradle guarda somente a referência experimental de SDK para geração Android. O código gerado pelo SDK, bibliotecas, keystore, pacotes finais e bases não pertencem ao Git. A imagem apple-touch-icon.png já existe na história do repositório atual.

A versão em uso, próximas etapas e invariantes estão no guia CONTINUIDADE.md na branch docs/continuidade-2026-12.
