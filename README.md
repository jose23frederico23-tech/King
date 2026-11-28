# King

Assistente de estudos com frontend estático e integração privada com a Groq.

## Arquitetura principal

- `index.html`, `disgner/king.css` e `backend/king.js`: frontend.
- `api/chat.js`: função serverless `POST /api/chat` da Vercel.
- `api/study/summary.js`: função serverless `POST /api/study/summary` para resumos inteligentes.
- `api/study/mindmap.js`: função serverless `POST /api/study/mindmap` para mapas mentais.
- `api/study/exercises/`, `api/study/assessment/` e `api/study/upload.js`: geração/correção e extração de texto de ficheiros para exercícios e avaliações.
- `backend/study/`: cliente Groq, validação, correção, sessões cifradas e handlers partilhados entre Vercel e o servidor local.
- `ferramentas/resumos/`, `ferramentas/mapas-mentais/` e `ferramentas/exercicios-avaliacoes/`: interfaces das ferramentas de estudo.
- `backend/king-ia.js`: servidor Node legado para execução autónoma/Render; não é necessário no deploy Vercel.
- `py_modules/` e outros recursos legados são independentes da aplicação principal.

A chave da Groq é lida apenas no servidor. O backend aceita primeiro `LordIA`, depois `GROQ_API_KEY` e `GROQ_API` como nomes alternativos. Nunca coloques o valor da chave no frontend, no Git ou em registos.
O Mermaid 12.4.0 é carregado pelo navegador a partir do jsDelivr para desenhar mapas e exportar SVG/PNG.

## Executar localmente na Vercel

1. Instala Node.js 20 ou superior e executa `npm install`.
2. Adiciona `LordIA` e, opcionalmente, `GROQ_MODEL` ao `.env.local`. Este ficheiro é ignorado pelo Git; mantém as outras variáveis locais que já existam.
3. Executa `vercel dev` diretamente no terminal. Não existe script `dev` que invoque a Vercel recursivamente.
4. Abre o endereço local indicado pela CLI. As APIs ficam disponíveis em `/api/chat`, `/api/study/summary`, `/api/study/mindmap`, `/api/study/upload`, `/api/study/exercises/generate`, `/api/study/exercises/grade`, `/api/study/assessment/generate` e `/api/study/assessment/grade`.

No projeto Vercel, configura `LordIA` nos ambientes Production, Preview e Development. O modelo predefinido é `openai/gpt-oss-20b`.

## Publicar na Vercel

Liga o repositório ao projeto Vercel ou usa a CLI autenticada e ligada ao projeto. A pasta `api/` é detetada automaticamente como funções serverless; não é necessário um `vercel.json` para este layout. Depois de rever as alterações, publica pela integração GitHub/Vercel ou executa `vercel --prod`.

## Exercícios e avaliações

Os detalhes de utilização, endpoints, testes e limitações de armazenamento estão em [`ferramentas/exercicios-avaliacoes/README.md`](ferramentas/exercicios-avaliacoes/README.md). O histórico fica apenas no `localStorage` do navegador. Não há autenticação nem persistência partilhada no servidor; o limite de pedidos e a prevenção de submissões repetidas são best-effort por instância serverless.

## Servidor legado opcional

`npm start` inicia `backend/king-ia.js` para compatibilidade com o serviço Render definido em `render.yaml`. Esse servidor requer `LordIA` (ou uma das alternativas documentadas); não é o backend usado pela Vercel. Define a variável de ambiente no serviço Render, nunca no código.
