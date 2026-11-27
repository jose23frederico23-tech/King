# Resumos inteligentes

Interface independente da ferramenta Resumos inteligentes do King.

- `resumo.html`: formulário e área de resultado.
- `resumo.css`: estilos responsivos compatíveis com a identidade visual do King.
- `resumo.js`: validação local, chamada a `POST /api/study/summary`, apresentação segura e ações de copiar, editar e limpar.

O conteúdo gerado é apresentado com `textContent` e não é convertido em HTML executável. O segredo da Groq permanece no backend.
