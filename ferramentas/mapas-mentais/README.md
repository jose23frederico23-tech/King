# Mapas mentais inteligentes

Interface de estudo integrada no painel principal do King. A página envia o tema, o texto de referência opcional e as opções escolhidas para `POST /api/study/mindmap`. A API usa a mesma variável Groq `LordIA` e o mesmo modelo configurado para o chatbot e os resumos.

## Utilização

- Escolhe um tema e, se necessário, cola um texto de referência.
- Define o nível de detalhe e a complexidade.
- Gera o mapa, desloca-o com o rato e ajusta o zoom.
- Copia a estrutura ou exporta o diagrama como SVG ou PNG.

Os rótulos recebidos da API são validados e convertidos em sintaxe Mermaid no navegador. A página usa Mermaid 12.4.0 no modo `strict`; não aceita nem executa código de diagrama fornecido pelo modelo.

## Ficheiros

- `mapa.html`: formulário e painel do mapa.
- `mapa.css`: apresentação responsiva.
- `mapa.js`: chamada à API, renderização e exportação.
- `../../backend/study/mindmap.js`: validação da entrada/saída e integração Groq partilhada com o endpoint local.
