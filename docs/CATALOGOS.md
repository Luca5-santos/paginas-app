# Busca pública de livros e capas

**Open Library** é o primeiro catálogo para títulos, autores e ISBN. O idioma do app orienta a preferência de edição, sem excluir livros disponíveis em outros idiomas. Só mostramos capa fornecida pela fonte. Imagens são carregadas sem referrer. Uma URL HTTPS de capa da BrasilAPI pode apontar para a editora ou outro host externo indicado pela fonte; URLs com credenciais ou outro protocolo são descartadas. A imagem de um registro de obra pode corresponder a outra edição; o leitor pode trocar a capa ou preencher manualmente. [API de busca](https://openlibrary.org/dev/docs/api/search) · [API de capas](https://openlibrary.org/dev/docs/api/covers).

**BrasilAPI** consulta em paralelo ISBNs brasileiros (prefixos 978-65 e 978-85, inclusive ISBN-10 equivalente). Não é uma busca nacional completa por título/autor. [API de ISBN](https://brasilapi.com.br/docs#tag/ISBN).

**Crossref** é um fallback por título/autor somente ao pressionar Buscar ou Enter, se a Open Library não fornecer resultado. É um catálogo bibliográfico de obras com DOI, sobretudo acadêmicas, não substitui o catálogo geral de livros ou de capas. Filtramos os registros de livro e verificamos correspondência no título/autor para evitar mostrar artigos ou resultados vagos. [REST API do Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/).

**Diagnóstico:** a versão anterior fazia autocomplete de títulos/autores apenas pelo Google Books e, na falha, tentava novamente o próprio Google. Uma consulta pública com Origin do site retornou HTTP 429 no Google Books, HTTP 200 com CORS permitido na Open Library e na BrasilAPI. Isso demonstra a fragilidade sem afirmar que é a única causa possível no iPhone. A [documentação do Google](https://developers.google.com/books/docs/v1/using) exige identificador para consulta pública; esta alteração não cria chave, serviço pago nem proxy. As recomendações de leitura existentes continuam como estavam.

As requisições vão diretamente aos provedores, sem autenticação, cookies ou referrer. O app não persiste nem registra as pesquisas do catálogo; o provedor recebe o texto necessário à consulta e o IP conforme conexão normal a serviços externos. Enquanto digita, existe debounce e cancelamento, com limitação de requisições Open Library por instância. Os prazos e estados separam ausência de resultado, indisponibilidade parcial/total e ausência de internet, com cadastro manual preservado. Não há promessa de resultado/capa para todo livro ou de disponibilidade contínua de serviços públicos.

## Testes

- `node --test tests/catalog-search.test.mjs`
- Em shell separado: `python -m http.server 8459 --bind 127.0.0.1 --directory www`
- Com Playwright e browsers instalados: `node tests/catalog-browser.spec.mjs`; repita com `EP_BROWSER=webkit`. Pode definir `EP_TEST_ORIGIN` para outra porta. O teste usa respostas simuladas e bloqueia acesso ao Supabase: não precisa de conta nem chave.
- Homologação futura: busca real por título e autor populares, ISBN brasileiro, capa indisponível, interrupção de rede; conferir app físico se portar para iOS. O WebKit Linux não é a WebView do iPhone.
