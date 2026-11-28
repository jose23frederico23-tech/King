import { renderQuestion, renderQuestionNavigation } from './quiz-ui.js';
import { getStudyHistory, renderResults, renderStudyHistory, saveStudyResult } from './resultados.js';
import { bindReferenceFileUpload } from './reference-upload.js';

const formPanel = document.getElementById('assessmentFormPanel');
const quizPanel = document.getElementById('assessmentQuizPanel');
const resultsPanel = document.getElementById('assessmentResultsPanel');
const form = document.getElementById('assessmentForm');
const formError = document.getElementById('assessmentError');
const quizError = document.getElementById('assessmentQuizError');
const questionContent = document.getElementById('assessmentQuestionContent');

bindReferenceFileUpload({
  inputId: 'assessmentSourceFile',
  textareaId: 'assessmentSource',
  statusId: 'assessmentFileStatus'
});

let session = null;
let currentIndex = 0;
let answers = new Map();
let attemptState = 'idle';
let timerInterval = null;
let deadlineReached = false;
let submitting = false;

function showPanel(panel) {
  for (const candidate of [formPanel, quizPanel, resultsPanel]) {
    candidate.hidden = candidate !== panel;
  }
}

function setMessage(element, message) {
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
  const message = document.getElementById('assessmentHistoryMessage');
  try {
    message.textContent = '';
    const assessments = (await getStudyHistory()).filter((entry) => entry.kind === 'assessment');
    renderStudyHistory(document.getElementById('assessmentHistoryList'), assessments);
  } catch {
    message.textContent = 'Não foi possível ler o histórico local deste navegador.';
    document.getElementById('assessmentHistoryList').replaceChildren();
  }
}

function formatClock(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  if (hours) return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remaining).padStart(2, '0')}`;
  return `${String(minutes).padStart(2, '0')}:${String(remaining).padStart(2, '0')}`;
}

function updateTimer() {
  if (!session || attemptState !== 'active') return;
  const elapsed = Math.max(0, Math.floor((Date.now() - session.issuedAt) / 1000));
  if (session.durationSeconds === 0) {
    document.getElementById('timerLabel').textContent = 'Tempo decorrido';
    document.getElementById('assessmentTimer').textContent = formatClock(elapsed);
    return;
  }

  const remaining = Math.max(0, session.durationSeconds - elapsed);
  document.getElementById('timerLabel').textContent = 'Tempo restante';
  document.getElementById('assessmentTimer').textContent = formatClock(remaining);
  if (remaining === 0 && !deadlineReached) {
    deadlineReached = true;
    finishAssessment(true);
  }
}

function updateQuestionProgress() {
  const answeredCount = [...answers.values()].filter((value) => value.trim()).length;
  document.getElementById('assessmentProgress').style.width =
    `${Math.round((answeredCount / session.questions.length) * 100)}%`;
  document.getElementById('assessmentProgressLabel').textContent =
    `${answeredCount} de ${session.questions.length} respondidas`;
  document.getElementById('assessmentQuestionNav').replaceChildren(
    renderQuestionNavigation(session.questions, currentIndex, answers, (index) => {
      if (attemptState !== 'active') return;
      currentIndex = index;
      renderCurrentQuestion();
    })
  );
}

function renderCurrentQuestion() {
  if (!session || attemptState !== 'active') return;
  const question = session.questions[currentIndex];
  const typeNames = {
    multiple_choice: 'Escolha múltipla',
    true_false: 'Verdadeiro ou falso',
    short_answer: 'Resposta curta',
    development: 'Desenvolvimento'
  };
  document.getElementById('assessmentQuizTitle').textContent = session.title;
  document.getElementById('assessmentQuizMeta').textContent =
    `${session.subject} · Pergunta ${currentIndex + 1} de ${session.questions.length}`;
  document.getElementById('assessmentQuestionType').textContent = typeNames[question.type];
  document.getElementById('assessmentQuestionPoints').textContent = `${question.points} pontos`;
  document.getElementById('assessmentPrevious').disabled = currentIndex === 0;
  document.getElementById('assessmentNext').disabled = currentIndex === session.questions.length - 1;
  questionContent.replaceChildren(renderQuestion(question, answers.get(question.id) || '', (value) => {
    answers.set(question.id, value);
    updateQuestionProgress();
  }));
  updateQuestionProgress();
}

function setQuizControlsDisabled(disabled) {
  quizPanel.querySelectorAll('button, input, textarea').forEach((element) => {
    element.disabled = disabled;
  });
}

async function finishAssessment(automatic = false) {
  if (!session || attemptState !== 'active' || submitting) return;
  const unanswered = session.questions.length - [...answers.values()].filter((value) => value.trim()).length;
  if (!automatic && unanswered > 0) {
    const confirmed = window.confirm(
      `${unanswered} pergunta(s) estão sem resposta. Queres finalizar a avaliação agora?`
    );
    if (!confirmed) return;
  }

  submitting = true;
  attemptState = 'submitting';
  if (timerInterval) window.clearInterval(timerInterval);
  setQuizControlsDisabled(true);
  document.getElementById('finishAssessment').textContent =
    automatic ? 'Tempo terminado — a submeter…' : 'A submeter…';
  setMessage(quizError, '');

  try {
    const result = await postJson('/api/study/assessment/grade', {
      sessionToken: session.sessionToken,
      answers: [...answers.entries()].map(([id, answer]) => ({ id, answer }))
    });
    attemptState = 'completed';
    try {
      await saveStudyResult(result);
    } catch {
      document.getElementById('assessmentHistoryMessage').textContent =
        'O resultado foi apresentado, mas não foi possível guardá-lo no histórico deste navegador.';
    }
    renderResults(document.getElementById('assessmentResults'), result);
    showPanel(resultsPanel);
    refreshHistory();
  } catch (error) {
    attemptState = 'active';
    setQuizControlsDisabled(false);
    setMessage(quizError, error.message || 'Não foi possível submeter a avaliação.');
    document.getElementById('finishAssessment').textContent =
      deadlineReached ? 'Tentar submeter novamente' : 'Finalizar avaliação';
    updateTimer();
  } finally {
    submitting = false;
  }
}

function leaveAssessment(messageType) {
  if (attemptState === 'active' || attemptState === 'submitting') {
    const confirmed = window.confirm('A avaliação em curso será abandonada e as respostas não serão guardadas. Queres sair?');
    if (!confirmed) return;
  }
  attemptState = 'abandoned';
  if (timerInterval) window.clearInterval(timerInterval);
  window.parent?.postMessage({ type: messageType }, window.location.origin);
}

document.getElementById('backTools').addEventListener('click', () => leaveAssessment('king-study-back'));
document.getElementById('backToExercises').addEventListener('click', () => leaveAssessment('king-assessment-to-exercises'));

document.getElementById('assessmentLevel').addEventListener('change', (event) => {
  document.getElementById('assessmentCustomLevelLabel').hidden = event.target.value !== 'custom';
});

document.getElementById('assessmentDuration').addEventListener('change', (event) => {
  document.getElementById('customDurationLabel').hidden = event.target.value !== 'custom';
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage(formError, '');
  const selectedLevel = document.getElementById('assessmentLevel').value;
  const academicLevel = selectedLevel === 'custom'
    ? document.getElementById('assessmentCustomLevel').value.trim()
    : selectedLevel;
  if (!academicLevel) {
    setMessage(formError, 'Escreve o nível académico personalizado.');
    return;
  }

  const selectedDuration = document.getElementById('assessmentDuration').value;
  const durationSeconds = selectedDuration === 'custom'
    ? Number(document.getElementById('customDuration').value) * 60
    : Number(selectedDuration);
  if (selectedDuration === 'custom' && (!Number.isInteger(durationSeconds) || durationSeconds < 300 || durationSeconds > 14400)) {
    setMessage(formError, 'A duração personalizada deve estar entre 5 e 240 minutos.');
    return;
  }

  const button = document.getElementById('generateAssessment');
  button.disabled = true;
  button.textContent = 'A preparar avaliação…';
  try {
    const generated = await postJson('/api/study/assessment/generate', {
      title: document.getElementById('assessmentTitle').value.trim(),
      subject: document.getElementById('assessmentSubject').value.trim(),
      topic: document.getElementById('assessmentTopic').value.trim(),
      academicLevel,
      difficulty: document.getElementById('assessmentDifficulty').value,
      count: Number(document.getElementById('assessmentCount').value),
      questionTypes: [document.getElementById('assessmentType').value],
      durationSeconds,
      scoreScale: Number(document.getElementById('assessmentScale').value),
      sourceText: document.getElementById('assessmentSource').value
    });
    session = generated;
    session.kind = 'assessment';
    currentIndex = 0;
    answers = new Map();
    deadlineReached = false;
    attemptState = 'active';
    setMessage(quizError, '');
    showPanel(quizPanel);
    renderCurrentQuestion();
    updateTimer();
    timerInterval = window.setInterval(updateTimer, 1000);
  } catch (error) {
    setMessage(formError, error.message || 'Não foi possível gerar a avaliação.');
  } finally {
    button.disabled = false;
    button.textContent = 'Gerar avaliação';
  }
});

document.getElementById('assessmentPrevious').addEventListener('click', () => {
  if (attemptState === 'active' && currentIndex > 0) {
    currentIndex -= 1;
    renderCurrentQuestion();
  }
});

document.getElementById('assessmentNext').addEventListener('click', () => {
  if (attemptState === 'active' && currentIndex < session.questions.length - 1) {
    currentIndex += 1;
    renderCurrentQuestion();
  }
});

document.getElementById('finishAssessment').addEventListener('click', () => finishAssessment(false));

document.getElementById('assessmentRepeat').addEventListener('click', () => {
  attemptState = 'idle';
  session = null;
  answers = new Map();
  showPanel(formPanel);
});

document.getElementById('assessmentHome').addEventListener('click', () => {
  leaveAssessment('king-study-back');
});

window.addEventListener('beforeunload', (event) => {
  if (attemptState === 'active' || attemptState === 'submitting') {
    event.preventDefault();
    event.returnValue = '';
  }
});

refreshHistory();
