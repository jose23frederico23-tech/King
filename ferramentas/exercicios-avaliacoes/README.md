# Exercícios e avaliações inteligentes

As duas ferramentas usam a integração Groq do servidor. A chave `LordIA` (com `GROQ_API_KEY` e `GROQ_API` como alternativas) nunca é enviada ao navegador.

## Exercícios

Escolhe disciplina, tema, nível, dificuldade, quantidade, tipo de pergunta e, opcionalmente, texto de referência. Os tipos incluem escolha múltipla, verdadeiro/falso, resposta curta e desenvolvimento. O modo **Aprendizagem** corrige cada resposta e permite tentar novamente; **Prática** corrige o conjunto no fim.

## Avaliações

Configura o nome, disciplina, tema, nível, dificuldade, quantidade, tipos, duração e escala de cotação (0–20 ou 0–100). A avaliação pode ser sem limite de tempo. O gabarito não é incluído nas perguntas enviadas ao navegador: fica num token cifrado no servidor e só é revelado na correção final. A classificação de respostas abertas é feita pela Groq usando os critérios da rubrica e pode atribuir crédito parcial.

## Endpoints

Todos aceitam apenas `POST` e devolvem JSON:

| Endpoint | Função |
| --- | --- |
| `/api/study/upload` | Extrai texto de um ficheiro de referência carregado. |
| `/api/study/exercises/generate` | Gera perguntas e devolve um token de sessão protegido. |
| `/api/study/exercises/grade` | Corrige uma resposta individual ou o conjunto de exercícios. |
| `/api/study/assessment/generate` | Gera uma avaliação e distribui a cotação total. |
| `/api/study/assessment/grade` | Corrige e devolve resultados, feedback e análise por tema. |

O cliente usa `LordIA` e, como alternativas, `GROQ_API_KEY` ou `GROQ_API`. `GROQ_MODEL` é opcional; por omissão usa `openai/gpt-oss-20b`. Define as variáveis no ambiente de execução (por exemplo, Vercel Preview/Production/Development), nunca no JavaScript do navegador.

## Dados e limites

- O histórico de resultados é guardado no `localStorage` do navegador e pode ser apagado ao limpar os dados do site. Não guarda respostas nem gabaritos.
- O servidor não tem autenticação de utilizadores nem base de dados. As sessões expiram após quatro horas; a chave Groq é usada para derivar a chave AES-256-GCM que protege o token.
- O limite de pedidos por IP e o bloqueio de submissão repetida de avaliações são mantidos em memória. Em funções serverless, podem não ser partilhados entre instâncias ou sobreviver a reinícios; não os trates como controlos globais ou prova inviolável de uma tentativa única.
- Respostas abertas são avaliadas por um modelo de linguagem: o feedback e a cotação parcial podem variar e devem ser revistos em contextos de avaliação formal.
- Podes carregar um ficheiro TXT, MD, CSV, PDF ou DOCX até 4 MB. O texto extraído é inserido na caixa de referência para poderes rever/editar antes de gerar; até 12 000 caracteres são usados. Ficheiros PDF digitalizados que só contenham imagens precisam de OCR, que não está disponível. O ficheiro é enviado ao servidor King para extração; o texto só segue para a Groq quando pedes a geração.

## Testes locais

Executa os testes de lógica e da ferramenta de mapas mentais com:

```sh
node --test backend/study/exercises.test.js backend/study/mindmap.test.js backend/study/reference-upload.test.js
```

Os testes usam respostas Groq simuladas; não fazem chamadas reais nem validam credenciais ou disponibilidade da Vercel.
