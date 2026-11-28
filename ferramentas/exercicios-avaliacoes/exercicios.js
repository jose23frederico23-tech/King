import { renderQuestion, renderQuestionNavigation } from './quiz-ui.js';
import { getStudyHistory, renderResults, renderStudyHistory, saveStudyResult } from './resultados.js';
import { bindReferenceFileUpload } from './reference-upload.js';

const homePanel = document.getElementById('homePanel');
const formPanel = document.getElementById('exerciseFormPanel');
const quizPanel = document.getElementById('exerciseQuizPanel');
const resultsPanel = document.getElementById('exerciseResultsPanel');
const form = document.getElementById('exerciseForm');
const formError = document.getElementById('exerciseError');
const quizError = document.getElementById('exerciseQuizError');
const questionContent = document.getElementById('exerciseQuestionContent');
const feedbackPanel = document.getElementById('exerciseFeedback');

bindReferenceFileUpload({
  inputId: 'exerciseSourceFile',
  textareaId: 'exerciseSource',
  statusId: 'exerciseFileStatus'
});

let session = null;
let mode = 'learning';
let currentIndex = 0;
let answers = new Map();
let bestAnswers = new Map();
let bestGrades = new Map();
let grading = false;
let retryingQuestionId = null;

function showPanel(panel) {
  for (const candidate of [homePanel, formPanel, quizPanel, resultsPanel]) {
    candidate.hidden = candidate !== panel;
  }
}

function showError(element, message) {
  element.textContent = message;
}

async function postJson(url, payload) {
  const response = await window.KingAuth.apiFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('O servidor devolveu uma resposta inválida.');
  }
  if (!response.ok) throw new Error(result.error || 'Não foi possível concluir o pedido.');
  return result.data;
}

async function refreshHistory() {
  const message = document.getElementById('historyMessage');
  try {
    message.textContent = '';
    renderStudyHistory(document.getElementById('historyList'), await getStudyHistory());
  } catch {
    message.textContent = 'Não foi possível ler o histórico local deste navegador.';
    document.getElementById('historyList').replaceChildren();
  }
}

function updateQuestionProgress() {
  const answeredCount = [...answers.values()].filter((value) => value.trim()).length;
  document.getElementById('exerciseProgress').style.width =
    `${Math.round((answeredCount / session.questions.length) * 100)}%`;
  document.getElementById('exerciseProgressLabel').textContent =
    `${answeredCount} de ${session.questions.length} respondidas`;
  document.getElementById('exerciseQuestionNav').replaceChildren(
    renderQuestionNavigation(session.questions, currentIndex, answers, (index) => {
      currentIndex = index;
      renderCurrentQuestion();
    })
  );
}

function showQuestionFeedback(result) {
  feedbackPanel.replaceChildren();
  feedbackPanel.hidden = false;
  feedbackPanel.classList.toggle('correct', result.correct);
  feedbackPanel.classList.toggle('incorrect', !result.correct);
  const heading = document.createElement('strong');
  heading.textContent = `${result.correct ? 'Resposta correta' : 'Resposta a rever'} · ${result.awardedPoints}/${result.points}`;
  const feedback = document.createElement('p');
  feedback.textContent = `Feedback: ${result.feedback}`;
  const expected = document.createElement('p');
  expected.textContent = `Resposta esperada: ${result.expectedAnswer}`;
  const explanation = document.createElement('p');
  explanation.textContent = `Explicação: ${result.explanation}`;
  feedbackPanel.append(heading, feedback, expected, explanation);
  if (result.missedCriteria.length) {
    const missed = document.createElement('p');
    missed.textContent = `Critérios por completar: ${result.missedCriteria.join('; ')}`;
    feedbackPanel.append(missed);
  }
}

function renderCurrentQuestion() {
  if (!session) return;
  const question = session.questions[currentIndex];
  const lastQuestion = currentIndex === session.questions.length - 1;
  const typeNames = {
    multiple_choice: 'Escolha múltipla',
    true_false: 'Verdadeiro ou falso',
    short_answer: 'Resposta curta',
    development: 'Desenvolvimento'
  };
  document.getElementById('exerciseQuizTitle').textContent = session.title;
  document.getElementById('exerciseQuizMeta').textContent = `${session.subject} · ${session.topic}`;
  document.getElementById('exerciseModeBadge').textContent =
    mode === 'learning' ? 'Modo de aprendizagem' : 'Modo de prática';
  document.getElementById('exerciseQuestionType').textContent = typeNames[question.type];
  document.getElementById('exerciseQuestionPoints').textContent = `${question.points} ${question.points === 1 ? 'ponto' : 'pontos'}`;
  document.getElementById('exercisePrevious').disabled = currentIndex === 0;
  document.getElementById('exerciseNext').hidden = lastQuestion;
  document.getElementById('finishExercises').hidden = mode === 'learning' && !lastQuestion;
  const canRetry = mode === 'learning' && bestGrades.has(question.id);
  document.getElementById('submitExerciseAnswer').hidden =
    mode !== 'learning' || (canRetry && retryingQuestionId !== question.id);
  document.getElementById('retryExerciseAnswer').hidden =
    mode !== 'learning' || !canRetry || retryingQuestionId === question.id;
  questionContent.replaceChildren(renderQuestion(question, answers.get(question.id) || '', (value) => {
    answers.set(question.id, value);
    updateQuestionProgress();
  }));
  const previousGrade = bestGrades.get(question.id);
  if (mode === 'learning' && previousGrade) showQuestionFeedback(previousGrade);
  else {
    feedbackPanel.hidden = true;
    feedbackPanel.replaceChildren();
  }
  updateQuestionProgress();
}

async function gradeCurrentAnswer() {
  if (grading) return;
  const question = session.questions[currentIndex];
  const answer = (answers.get(question.id) || '').trim();
  if (!answer) {
    showError(quizError, 'Responde à pergunta antes de pedir a correção.');
    return;
  }

  grading = true;
  showError(quizError, '');
  const button = document.getElementById('submitExerciseAnswer');
  button.disabled = true;
  button.textContent = 'A corrigir…';
  try {
    const result = await postJson('/api/study/exercises/grade', {
      sessionToken: session.sessionToken,
      mode: 'single',
      answers: [{ id: question.id, answer }]
    });
    const grade = result.results[0];
    const previous = bestGrades.get(question.id);
    if (!previous || grade.awardedPoints > previous.awardedPoints) {
      bestGrades.set(question.id, grade);
      bestAnswers.set(question.id, answer);
    }
    retryingQuestionId = null;
    showQuestionFeedback(bestGrades.get(question.id));
    document.getElementById('submitExerciseAnswer').hidden = true;
    document.getElementById('retryExerciseAnswer').hidden = false;
  } catch (error) {
    showError(quizError, error.message || 'Não foi possível corrigir a resposta.');
  } finally {
    grading = false;
    button.disabled = false;
    button.textContent = 'Corrigir resposta';
  }
}

async function finishExerciseSet() {
  if (grading) return;
  const questions = session.questions;
  const missing = questions.filter((question) => {
    const answer = mode === 'learning'
      ? bestAnswers.get(question.id)
      : answers.get(question.id);
    return !(answer || '').trim();
  }).length;
  if (missing && !window.confirm(`${missing} pergunta(s) estão sem resposta. Queres terminar e ver o resultado?`)) return;

  grading = true;
  showError(quizError, '');
  const button = document.getElementById('finishExercises');
  button.disabled = true;
  button.textContent = 'A corrigir…';
  try {
    const finalAnswers = questions.map((question) => ({
      id: question.id,
      answer: mode === 'learning'
        ? (bestAnswers.get(question.id) || '')
        : (answers.get(question.id) || '')
    }));
    const result = await postJson('/api/study/exercises/grade', {
      sessionToken: session.sessionToken,
      mode: 'final',
      answers: finalAnswers
    });
    try {
      await saveStudyResult(result);
    } catch {
      document.getElementById('historyMessage').textContent =
        'O resultado foi apresentado, mas não foi possível guardá-lo no histórico deste navegador.';
    }
    renderResults(document.getElementById('exerciseResults'), result);
    showPanel(resultsPanel);
    refreshHistory();
  } catch (error) {
    showError(quizError, error.message || 'Não foi possível calcular o resultado.');
  } finally {
    grading = false;
    button.disabled = false;
    button.textContent = 'Terminar e ver resultado';
  }
}

function resetExercise() {
  session = null;
  answers = new Map();
  bestAnswers = new Map();
  bestGrades = new Map();
  currentIndex = 0;
  grading = false;
  retryingQuestionId = null;
}

document.getElementById('startExercises').addEventListener('click', () => {
  showPanel(formPanel);
  document.getElementById('exerciseTopic').focus();
});

document.getElementById('startAssessment').addEventListener('click', () => {
  if (window.parent === window) window.location.href = 'avaliacao.html';
  else window.parent.postMessage({ type: 'king-open-assessment' }, window.location.origin);
});

document.getElementById('backTools').addEventListener('click', () => {
  window.parent?.postMessage({ type: 'king-study-back' }, window.location.origin);
});

document.getElementById('backToHome').addEventListener('click', () => {
  resetExercise();
  showPanel(homePanel);
});

document.getElementById('exerciseLevel').addEventListener('change', (event) => {
  document.getElementById('exerciseCustomLevelLabel').hidden = event.target.value !== 'custom';
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showError(formError, '');
  const academicLevel = document.getElementById('exerciseLevel').value === 'custom'
    ? document.getElementById('exerciseCustomLevel').value.trim()
    : document.getElementById('exerciseLevel').value;
  if (!academicLevel) {
    showError(formError, 'Escreve o nível académico personalizado.');
    return;
  }

  const button = document.getElementById('generateExercises');
  button.disabled = true;
  button.textContent = 'A preparar exercícios…';
  try {
    const result = await postJson('/api/study/exercises/generate', {
      topic: document.getElementById('exerciseTopic').value.trim(),
      subject: document.getElementById('exerciseSubject').value.trim(),
      academicLevel,
      difficulty: document.getElementById('exerciseDifficulty').value,
      count: Number(document.getElementById('exerciseCount').value),
      questionTypes: [document.getElementById('exerciseType').value],
      sourceText: document.getElementById('exerciseSource').value
    });
    resetExercise();
    session = result;
    session.kind = 'exercise';
    mode = document.getElementById('exerciseMode').value;
    showPanel(quizPanel);
    renderCurrentQuestion();
  } catch (error) {
    showError(formError, error.message || 'Não foi possível gerar os exercícios.');
  } finally {
    button.disabled = false;
    button.textContent = 'Gerar exercícios';
  }
});

document.getElementById('exercisePrevious').addEventListener('click', () => {
  if (currentIndex > 0) {
    currentIndex -= 1;
    renderCurrentQuestion();
  }
});

document.getElementById('exerciseNext').addEventListener('click', () => {
  if (currentIndex < session.questions.length - 1) {
    currentIndex += 1;
    renderCurrentQuestion();
  }
});

document.getElementById('submitExerciseAnswer').addEventListener('click', gradeCurrentAnswer);

document.getElementById('retryExerciseAnswer').addEventListener('click', () => {
  const question = session.questions[currentIndex];
  answers.set(question.id, '');
  retryingQuestionId = question.id;
  feedbackPanel.hidden = true;
  renderCurrentQuestion();
});

document.getElementById('finishExercises').addEventListener('click', finishExerciseSet);

document.getElementById('exerciseRepeat').addEventListener('click', () => {
  resetExercise();
  showPanel(formPanel);
  document.getElementById('exerciseTopic').focus();
});

document.getElementById('exerciseHome').addEventListener('click', () => {
  resetExercise();
  showPanel(homePanel);
  refreshHistory();
});

refreshHistory();
