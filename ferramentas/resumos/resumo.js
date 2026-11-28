const form = document.getElementById('summaryForm');
const topic = document.getElementById('topic');
const sourceText = document.getElementById('sourceText');
const depth = document.getElementById('depth');
const languageLevel = document.getElementById('languageLevel');
const academicLevel = document.getElementById('academicLevel');
const generateButton = document.getElementById('generateButton');
const formError = document.getElementById('formError');
const summaryResult = document.getElementById('summaryResult');
const resultPaper = document.getElementById('resultPaper');

let plainSummary = '';
let generating = false;

function setLoading(active) {
  generating = active;
  generateButton.disabled = active;
  generateButton.textContent = active ? 'King está a preparar o teu resumo...' : 'Gerar resumo';
}

function validateSummary(data) {
  return data && typeof data.title === 'string'
    && typeof data.introduction === 'string'
    && typeof data.definition === 'string'
    && Array.isArray(data.keyConcepts)
    && Array.isArray(data.development)
    && Array.isArray(data.examples)
    && typeof data.conclusion === 'string'
    && Array.isArray(data.keywords);
}

function appendHeading(parent, text) {
  const heading = document.createElement('h3');
  heading.textContent = text;
  parent.append(heading);
}

function renderSummary(data) {
  resultPaper.replaceChildren();

  const title = document.createElement('h2');
  title.textContent = data.title;
  resultPaper.append(title);

  appendHeading(resultPaper, 'Introdução');
  const introduction = document.createElement('p');
  introduction.textContent = data.introduction;
  resultPaper.append(introduction);

  appendHeading(resultPaper, 'Definição');
  const definition = document.createElement('p');
  definition.textContent = data.definition;
  resultPaper.append(definition);

  if (data.keyConcepts.length) {
    appendHeading(resultPaper, 'Conceitos fundamentais');
    const list = document.createElement('ul');
    data.keyConcepts.forEach((concept) => {
      if (!concept?.title || !concept?.explanation) return;
      const item = document.createElement('li');
      const strong = document.createElement('strong');
      strong.textContent = `${concept.title}: `;
      item.append(strong, document.createTextNode(concept.explanation));
      list.append(item);
    });
    resultPaper.append(list);
  }

  data.development.forEach((section) => {
    if (!section?.heading || !section?.content) return;
    appendHeading(resultPaper, section.heading);
    const content = document.createElement('p');
    content.textContent = section.content;
    resultPaper.append(content);
  });

  if (data.examples.length) {
    appendHeading(resultPaper, 'Exemplos práticos');
    const list = document.createElement('ul');
    data.examples.forEach((example) => {
      if (typeof example !== 'string') return;
      const item = document.createElement('li');
      item.textContent = example;
      list.append(item);
    });
    resultPaper.append(list);
  }

  appendHeading(resultPaper, 'Conclusão');
  const conclusion = document.createElement('p');
  conclusion.textContent = data.conclusion;
  resultPaper.append(conclusion);

  if (data.keywords.length) {
    appendHeading(resultPaper, 'Palavras-chave');
    const keywords = document.createElement('p');
    keywords.textContent = data.keywords.filter((item) => typeof item === 'string').join(' • ');
    resultPaper.append(keywords);
  }

  plainSummary = resultPaper.innerText;
  summaryResult.classList.remove('hidden');
  summaryResult.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function generateSummary(event) {
  event?.preventDefault();
  if (generating) return;

  const payload = {
    topic: topic.value.trim(),
    sourceText: sourceText.value.trim(),
    depth: depth.value,
    languageLevel: languageLevel.value,
    academicLevel: academicLevel.value.trim()
  };

  if (!payload.topic) {
    formError.textContent = 'Indica um tema para gerar o resumo.';
    topic.focus();
    return;
  }

  formError.textContent = '';
  setLoading(true);

  try {
    const response = await window.KingAuth.apiFetch('/api/study/summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(data?.error || 'Não foi possível gerar o resumo.');
    }
    if (!validateSummary(data?.data)) {
      throw new Error('A resposta da inteligência artificial não estava estruturada corretamente.');
    }
    renderSummary(data.data);
  } catch (error) {
    formError.textContent = error instanceof Error
      ? error.message
      : 'Ocorreu um erro ao gerar o resumo.';
  } finally {
    setLoading(false);
  }
}

form.addEventListener('submit', generateSummary);

document.getElementById('generateAgain').addEventListener('click', () => {
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  generateSummary();
});

document.getElementById('copyResult').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  try {
    await navigator.clipboard.writeText(plainSummary);
    button.textContent = 'Copiado';
  } catch {
    button.textContent = 'Não foi possível copiar';
  }
});

document.getElementById('clearResult').addEventListener('click', () => {
  resultPaper.replaceChildren();
  plainSummary = '';
  summaryResult.classList.add('hidden');
});

document.getElementById('editResult').addEventListener('click', (event) => {
  const editable = resultPaper.getAttribute('contenteditable') !== 'true';
  resultPaper.setAttribute('contenteditable', String(editable));
  resultPaper.setAttribute('role', editable ? 'textbox' : 'article');
  event.currentTarget.textContent = editable ? 'Concluir edição' : 'Editar';
  if (editable) {
    resultPaper.focus();
  } else {
    plainSummary = resultPaper.innerText;
  }
});

document.getElementById('backTools').addEventListener('click', () => {
  window.parent?.postMessage({ type: 'king-summary-back' }, window.location.origin);
});
