export function renderQuestion(question, answer, onAnswer) {
  const container = document.createElement('div');
  container.className = 'question-content';
  const prompt = document.createElement('h2');
  prompt.textContent = question.question;
  container.append(prompt);

  if (question.type === 'multiple_choice' || question.type === 'true_false') {
    const options = document.createElement('div');
    options.className = 'answer-options';
    for (const option of question.options) {
      const label = document.createElement('label');
      label.className = 'answer-option';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = `answer-${question.id}`;
      input.value = option.id;
      input.checked = answer === option.id;
      input.addEventListener('change', () => onAnswer(input.value));
      const text = document.createElement('span');
      text.textContent = option.text;
      label.append(input, text);
      options.append(label);
    }
    container.append(options);
  } else {
    const label = document.createElement('label');
    label.className = 'written-answer';
    label.textContent = question.type === 'development' ? 'A tua resposta de desenvolvimento' : 'A tua resposta';
    const textarea = document.createElement('textarea');
    textarea.maxLength = 4000;
    textarea.rows = question.type === 'development' ? 8 : 4;
    textarea.value = answer || '';
    textarea.placeholder = 'Escreve a tua resposta…';
    textarea.addEventListener('input', () => onAnswer(textarea.value));
    label.append(textarea);
    container.append(label);
  }
  return container;
}

export function renderQuestionNavigation(questions, currentIndex, answers, onSelect) {
  const navigation = document.createElement('div');
  navigation.className = 'question-navigation';
  navigation.setAttribute('aria-label', 'Navegação pelas perguntas');
  questions.forEach((question, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'question-number';
    if (index === currentIndex) {
      button.classList.add('current');
      button.setAttribute('aria-current', 'step');
    }
    if ((answers.get(question.id) || '').trim()) button.classList.add('answered');
    button.textContent = String(index + 1);
    button.setAttribute('aria-label', `Pergunta ${index + 1}${button.classList.contains('answered') ? ', respondida' : ', sem resposta'}`);
    button.addEventListener('click', () => onSelect(index));
    navigation.append(button);
  });
  return navigation;
}
