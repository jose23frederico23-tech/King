const MAX_HISTORY = 30;

function createText(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = String(value ?? '');
  return element;
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Data indisponível';
  return new Intl.DateTimeFormat('pt-PT', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(date);
}

function isValidResult(entry) {
  return entry &&
    typeof entry.title === 'string' &&
    typeof entry.subject === 'string' &&
    typeof entry.completedAt === 'string' &&
    Number.isFinite(entry.score) &&
    Number.isFinite(entry.totalPoints);
}

export async function getStudyHistory() {
  const session = await window.KingAuth.getSession();
  const userId = session?.user?.id;
  if (!userId) throw new Error('Inicia sessão para consultar o histórico.');
  let localHistory = await window.KingCache.getStudyResults(userId);
  try {
    const response = await window.KingAuth.apiFetch('/api/assessments');
    const data = await response.json();
    if (!response.ok || !Array.isArray(data.results)) {
      throw new Error(data.error || 'Não foi possível sincronizar o histórico de avaliações.');
    }
    for (const result of data.results) {
      if (isValidResult(result)) await window.KingCache.cacheStudyResult(userId, result, 'synced');
    }
    localHistory = await window.KingCache.getStudyResults(userId);
    const remoteIds = new Set(data.results.map((result) => result?.id));
    const exercises = localHistory.filter((entry) => entry.kind === 'exercise');
    const cachedAssessments = localHistory.filter((entry) => entry.kind === 'assessment' && !remoteIds.has(entry.id));
    return [...data.results, ...exercises, ...cachedAssessments]
      .filter(isValidResult)
      .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt))
      .slice(0, MAX_HISTORY);
  } catch (error) {
    if (localHistory.length) return localHistory.filter(isValidResult).slice(0, MAX_HISTORY);
    throw error;
  }
}

export async function saveStudyResult(result) {
  const session = await window.KingAuth.getSession();
  const userId = session?.user?.id;
  if (!userId) throw new Error('Inicia sessão para guardar o resultado.');
  const record = {
    id: result.id,
    kind: result.kind,
    title: result.title,
    subject: result.subject,
    topic: result.topic,
    completedAt: result.completedAt,
    score: result.score,
    totalPoints: result.totalPoints,
    scoreScale: result.scoreScale,
    percentage: result.percentage,
    correctCount: result.correctCount,
    incorrectCount: result.incorrectCount,
    unansweredCount: result.unansweredCount,
    strengths: result.analysis.strengths,
    pointsToImprove: result.analysis.pointsToImprove,
    recommendations: result.analysis.recommendations
  };
  await window.KingCache.cacheStudyResult(userId, record, result.kind === 'assessment' ? 'synced' : 'local');
}

export function renderStudyHistory(container, history) {
  container.replaceChildren();
  if (!history.length) {
    container.append(createText('p', 'empty-history', 'Ainda não há exercícios ou avaliações concluídos neste navegador.'));
    return;
  }

  for (const record of history) {
    const item = document.createElement('article');
    item.className = 'history-item';
    item.append(
      createText('strong', '', record.title),
      createText('span', '', `${record.subject} · ${record.topic || ''}`),
      createText('span', '', `${record.score}/${record.totalPoints} · ${record.percentage}% · ${formatDate(record.completedAt)}`)
    );
    container.append(item);
  }
}

export function renderResults(container, result) {
  container.replaceChildren();
  const header = document.createElement('header');
  header.className = 'result-summary';
  header.append(
    createText('p', 'eyebrow', 'RESULTADO'),
    createText('h2', '', result.title),
    createText('p', 'result-subtitle', `${result.subject} · ${formatDate(result.completedAt)}`)
  );
  const metrics = document.createElement('div');
  metrics.className = 'result-metrics';
  const scaleLabel = result.kind === 'assessment' ? `Nota: ${result.score}/${result.scoreScale}` : `Pontuação: ${result.score}/${result.totalPoints}`;
  const values = [
    [scaleLabel, `${result.percentage}% de aproveitamento`],
    [`${result.correctCount} corretas`, `${result.incorrectCount} incorretas`],
    [`${result.unansweredCount} sem resposta`, result.timeUsedSeconds === null ? '' : `Tempo utilizado: ${formatDuration(result.timeUsedSeconds)}`]
  ];
  for (const [main, detail] of values) {
    const card = document.createElement('div');
    card.className = 'result-metric';
    card.append(createText('strong', '', main));
    if (detail) card.append(createText('span', '', detail));
    metrics.append(card);
  }
  header.append(metrics);
  container.append(header);

  const analysis = document.createElement('div');
  analysis.className = 'analysis-grid';
  const analysisSections = [
    ['Pontos fortes', result.analysis.strengths],
    ['Pontos a melhorar', result.analysis.pointsToImprove],
    ['Recomendações', result.analysis.recommendations]
  ];
  for (const [title, items] of analysisSections) {
    const section = document.createElement('section');
    section.className = 'analysis-card';
    section.append(createText('h3', '', title));
    const list = document.createElement('ul');
    for (const item of items) list.append(createText('li', '', item));
    section.append(list);
    analysis.append(section);
  }
  container.append(analysis);

  const corrections = document.createElement('section');
  corrections.className = 'corrections';
  corrections.append(createText('h3', '', 'Correção detalhada'));
  for (const [index, item] of result.results.entries()) {
    const details = document.createElement('details');
    details.className = item.correct ? 'correction-item correct' : 'correction-item incorrect';
    const summary = document.createElement('summary');
    summary.textContent = `Pergunta ${index + 1} · ${item.awardedPoints}/${item.points}`;
    details.append(summary);
    details.append(
      createText('p', 'correction-question', item.question),
      createText('p', '', `A tua resposta: ${item.answer || 'Sem resposta'}`),
      createText('p', '', `Resposta esperada: ${item.expectedAnswer}`),
      createText('p', '', `Explicação: ${item.explanation}`),
      createText('p', 'correction-feedback', `Feedback: ${item.feedback}`)
    );
    if (item.matchedCriteria.length) {
      details.append(createText('p', '', `Critérios demonstrados: ${item.matchedCriteria.join('; ')}`));
    }
    if (item.missedCriteria.length) {
      details.append(createText('p', '', `Critérios por completar: ${item.missedCriteria.join('; ')}`));
    }
    corrections.append(details);
  }
  container.append(corrections);
}

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return `${minutes} min ${remaining} s`;
}
