const test = require('node:test');
const assert = require('node:assert/strict');
const {
  generateStudySession,
  gradeSessionRequest,
  validateGenerationInput
} = require('./exercises');
const { readSessionToken } = require('./session');

function createQuestion(index, type = 'multiple_choice') {
  return {
    id: `model-q${index}`,
    type,
    question: `Pergunta ${index} sobre a matéria`,
    topicTag: 'Conceitos essenciais',
    options: type === 'multiple_choice'
      ? [
        { id: 'a', text: `Opção correta ${index}` },
        { id: 'b', text: 'Distrator B' },
        { id: 'c', text: 'Distrator C' },
        { id: 'd', text: 'Distrator D' }
      ]
      : [],
    correctAnswer: type === 'multiple_choice' ? 'a' : `Resposta de referência ${index}`,
    explanation: `Explicação da pergunta ${index}.`,
    weight: (index % 3) + 1,
    rubric: type === 'multiple_choice'
      ? []
      : [
        { criterion: 'Conceito principal', weight: 2 },
        { criterion: 'Aplicação correta', weight: 1 }
      ]
  };
}

function mockGroq(payload) {
  return async (_url, options) => {
    mockGroq.request = JSON.parse(options.body);
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(payload) } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

test('assessment generation encrypts answer keys, withholds them, and allocates exact total points', async () => {
  const originalFetch = global.fetch;
  const questions = Array.from({ length: 10 }, (_, index) => createQuestion(index + 1));
  global.fetch = mockGroq({ questions });
  try {
    const generated = await generateStudySession({
      title: 'Teste de Biologia',
      subject: 'Biologia',
      topic: 'A célula',
      academicLevel: 'Ensino Médio',
      difficulty: 'mixed',
      count: 10,
      questionTypes: ['multiple_choice'],
      durationSeconds: 900,
      scoreScale: 20,
      sourceText: ''
    }, 'assessment', 'test-secret', 'test-model');

    assert.equal(validateGenerationInput({
      title: 'Teste de Biologia',
      subject: 'Biologia',
      topic: 'A célula',
      academicLevel: 'Ensino Médio',
      difficulty: 'mixed',
      count: 10,
      questionTypes: ['multiple_choice'],
      durationSeconds: 900,
      scoreScale: 20
    }, 'assessment'), null);
    assert.equal(mockGroq.request.response_format.type, 'json_schema');
    assert.equal(generated.questions.length, 10);
    assert.equal(JSON.stringify(generated).includes('Resposta correta 1'), false);
    assert.equal('correctAnswer' in generated.questions[0], false);
    assert.equal('explanation' in generated.questions[0], false);

    const session = readSessionToken(generated.sessionToken, 'test-secret', 'assessment');
    assert.equal(session.questions[0].correctAnswer, 'a');
    assert.equal(JSON.stringify(generated.sessionToken).includes('Resposta correta 1'), false);
    assert.equal(session.questions.reduce((sum, question) => sum + question.points, 0), 20);

    const answers = session.questions.map((question) => ({ id: question.id, answer: 'a' }));
    const result = await gradeSessionRequest(
      session,
      { sessionToken: generated.sessionToken, answers },
      'test-secret',
      'test-model'
    );
    assert.equal(result.score, 20);
    assert.equal(result.percentage, 100);
    assert.equal(result.correctCount, 10);
    assert.equal(result.totalPoints, 20);

    const replay = await gradeSessionRequest(
      session,
      { sessionToken: generated.sessionToken, answers: answers.map((item) => ({ ...item, answer: 'b' })) },
      'test-secret',
      'test-model'
    );
    assert.equal(replay.score, result.score);
    assert.deepEqual(replay.results, result.results);
  } finally {
    global.fetch = originalFetch;
  }
});

test('objective questions ignore unused rubric content from the model', async () => {
  const originalFetch = global.fetch;
  const questions = Array.from({ length: 5 }, (_, index) => ({
    ...createQuestion(index + 1),
    rubric: [{ criterion: 'Critério não aplicável', weight: 1 }]
  }));
  global.fetch = mockGroq({ questions });
  try {
    const generated = await generateStudySession({
      subject: 'Matemática',
      topic: 'Frações equivalentes',
      academicLevel: 'Ensino Primário',
      difficulty: 'easy',
      count: 5,
      questionTypes: ['multiple_choice'],
      sourceText: ''
    }, 'exercise', 'test-secret', 'test-model');

    assert.equal(generated.questions.length, 5);
    assert.equal(JSON.stringify(generated).includes('Critério não aplicável'), false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('exercise learning mode grades open answers by rubric and awards partial credit', async () => {
  const originalFetch = global.fetch;
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    const schemaName = body.response_format.json_schema.name;
    const payload = schemaName === 'study_open_answer_grades'
      ? {
        results: [{
          questionId: 'q1',
          pointsAwarded: 0.5,
          feedback: 'Identificaste o conceito, mas falta explicar a aplicação.',
          matchedCriteria: ['Conceito principal'],
          missedCriteria: ['Aplicação correta']
        }]
      }
      : { questions: Array.from({ length: 5 }, (_, index) => createQuestion(index + 1, 'short_answer')) };
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(payload) } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  try {
    const generated = await generateStudySession({
      subject: 'Biologia',
      topic: 'A célula',
      academicLevel: 'Ensino Médio',
      difficulty: 'medium',
      count: 5,
      questionTypes: ['short_answer'],
      sourceText: ''
    }, 'exercise', 'test-secret', 'test-model');
    const session = readSessionToken(generated.sessionToken, 'test-secret', 'exercise');
    const result = await gradeSessionRequest(session, {
      sessionToken: generated.sessionToken,
      mode: 'single',
      answers: [{ id: 'q1', answer: 'Resposta parcial do estudante.' }]
    }, 'test-secret', 'test-model');

    assert.equal(result.results.length, 1);
    assert.equal(result.results[0].awardedPoints, 0.5);
    assert.equal(result.results[0].correct, false);
    assert.deepEqual(result.results[0].matchedCriteria, ['Conceito principal']);
    assert.equal(result.results[0].expectedAnswer, 'Resposta de referência 1');
  } finally {
    global.fetch = originalFetch;
  }
});
