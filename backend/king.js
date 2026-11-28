let chatName = 'King';
let historicoIA = [];
let versaoConversa = 0;
let currentMode = 'online';
let currentConversationId = null;
let recentConversations = [];
const API_CHAT_URL ='/api/chat';
const API_SUMMARY_URL = '/api/study/summary';

function showSection(sectionId) {
  const sections = ['mainMenu', 'studyToolsMenu', 'summaryView', 'mindmapView', 'exercisesView', 'assessmentView', 'capacidadesMenu', 'horariosMenu', 'metodosMenu', 'financasMenu', 'autoconfiancaMenu'];
  sections.forEach((id) => {
    const element = document.getElementById(id);
    if (element) {
      element.classList.toggle('hidden', id !== sectionId);
    }
  });
  document.getElementById('chatView')?.classList.add('hidden');
  document.getElementById('toolWorkspace')?.classList.remove('hidden');
}

function showCapacidades() {
  showSection('capacidadesMenu');
}

function showStudyTools() {
  showSection('studyToolsMenu');
  document.getElementById('toolWorkspaceTitle').textContent = 'Ferramentas de estudo';
  document.getElementById('toolWorkspaceDescription').textContent = 'Escolhe uma ferramenta para apoiar os teus estudos.';
}

function openSummaries() {
  showSection('summaryView');
  document.getElementById('toolWorkspaceTitle').textContent = 'Resumos inteligentes';
  document.getElementById('toolWorkspaceDescription').textContent = 'Transforma um tema ou texto em estudo organizado.';
}

function openMindmaps() {
  showSection('mindmapView');
  document.getElementById('toolWorkspaceTitle').textContent = 'Mapas mentais inteligentes';
  document.getElementById('toolWorkspaceDescription').textContent = 'Organiza visualmente os conceitos e as relações entre ideias.';
}

function openExercises() {
  showSection('exercisesView');
  document.getElementById('toolWorkspaceTitle').textContent = 'Exercícios inteligentes';
  document.getElementById('toolWorkspaceDescription').textContent = 'Pratica conteúdos e recebe feedback pedagógico.';
}

function openAssessments() {
  showSection('assessmentView');
  document.getElementById('toolWorkspaceTitle').textContent = 'Testes e avaliações';
  document.getElementById('toolWorkspaceDescription').textContent = 'Realiza avaliações com pontuação, tempo e análise detalhada.';
}

function voltarMenu() {
  showSection('mainMenu');
}

function voltarCapacidades() {
  showSection('capacidadesMenu');
}

function atualizarModo(modo) {
  currentMode = modo;
  const offline = modo === 'offline';
  const appShell = document.getElementById('appShell');
  const botaoOffline = document.getElementById('offlineModeButton');
  const estadoOffline = document.getElementById('offlineStatus');
  const avisoOffline = document.getElementById('offlineNotice');
  const tituloFerramentas = document.getElementById('toolWorkspaceTitle');
  const descricaoFerramentas = document.getElementById('toolWorkspaceDescription');
  const botaoRegresso = document.getElementById('backToChat');

  appShell?.classList.toggle('offline-mode', offline);
  botaoOffline?.setAttribute('aria-pressed', String(offline));
  estadoOffline?.classList.toggle('hidden', !offline);
  avisoOffline?.classList.toggle('hidden', !offline);
  if (tituloFerramentas) {
    tituloFerramentas.textContent = offline ? 'Ferramentas Offline do King' : 'Capacidades do King';
  }
  if (descricaoFerramentas) {
    descricaoFerramentas.textContent = offline
      ? 'Recursos locais recuperados da versão antiga do King.'
      : 'Recursos para te ajudar a aprender e crescer.';
  }
  if (botaoRegresso) {
    botaoRegresso.textContent = offline ? 'Voltar ao Modo Online' : 'Voltar à conversa';
  }
}

function entrarModoOffline() {
  atualizarModo('offline');
  showSection('mainMenu');
}

function voltarModoOnline() {
  atualizarModo('online');
  document.getElementById('toolWorkspace')?.classList.add('hidden');
  document.getElementById('chatView')?.classList.remove('hidden');
}

function showHorarios() {
  showSection('horariosMenu');
}

function showMetodos() {
  showSection('metodosMenu');
}

function showFinancas() {
  showSection('financasMenu');
  const conteudo = document.getElementById('financasConteudo');
  if (conteudo) {
    conteudo.innerHTML = `
      <h3>Educação Financeira</h3>
      <p><strong>O que é:</strong> controlar o dinheiro, gastar menos do que ganha e investir com planejamento.</p>
      <p><strong>Regras básicas:</strong> pagar primeiro as necessidades, criar reserva de emergência e evitar dívidas caras.</p>
      <p><strong>Objetivo:</strong> transformar gastos impulsivos em hábitos inteligentes e construir liberdade financeira.</p>
    `;
  }
}

function showAutoconfianca() {
  showSection('autoconfiancaMenu');
  const conteudo = document.getElementById('autoconfiancaConteudo');
  if (conteudo) {
    conteudo.innerHTML = `
      <h3>Autoconfiança e Autodisciplina</h3>
      <p>Progresso diário vence motivação momentânea.</p>
      <p>Defina metas pequenas, revise seu desempenho e trate erros como parte do processo.</p>
      <p>Estudar com rotina, foco e consistência fortalece confiança e disciplina.</p>
    `;
  }
}

function alterarNome() {
  const novoNome = prompt('Digite o novo nome:', chatName);
  if (novoNome && novoNome.trim() !== '') {
    chatName = novoNome.trim();
    const nomeElemento = document.getElementById('chatName');
    if (nomeElemento) {
      nomeElemento.textContent = chatName;
    }
  }
}

function gerarHorario() {
  const periodo = document.getElementById('periodoInput').value
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const resultado = document.getElementById('horarioResultado');

  const mapa = {
    manha: 'Estudar das 9h às 11h : <br> 1º - 9:00-9:10 Organização dos materias. <br> 2º - 9:10-9:40 estudar os temas  principais ou o que tens mais dificuldade. <br>3º - 9:40-9:45 pausa de 5 minutos. <br> 9:45-10:25 práticar os temas estudados. <br> 4º - 10:25-10:30 pausa novamente para o descanso. <br> 5º - 10:30-10:55 revisão para finalizar.',
    tarde: 'Estudar das 16h às 18h : <br> 1º -16:00-16:10 Preparação do conteudo. <br> 2º - 16:10-16:50 estudar os temas com maior dificuldade. <br> 3º - 16:50-17:00 pausa os estudos por 5 minutos. <br> 4º - 17:00-17:40 práticar o que estudaste. <br> 5º - 17:40-17:55 revisão final dos conteudos.<br> 17:55-18:00 fechamento dos estudos.',
    noite: 'Estudar das 20h às 22h: 20:00-20:20 revisão, 20:20-20:50 foco, 20:50-21:20 exercícios, 21:20-21:50 resumos, 21:50-22:00 planejamento.'
  };

  if (resultado) {
    resultado.innerHTML = Object.hasOwn(mapa, periodo)
      ? mapa[periodo]
      : 'Período inválido. Tente: manhã, tarde ou noite.';
  }
}

function mostrarIndicadorEspera(resposta) {
  const indicador = document.createElement('span');
  indicador.className = 'ia-loading';
  indicador.setAttribute('role', 'status');

  const texto = document.createElement('span');
  texto.textContent = 'O King está a pensar';

  const pontos = document.createElement('span');
  pontos.className = 'ia-loading-dots';
  pontos.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 3; i += 1) {
    pontos.append(document.createElement('span'));
  }

  indicador.append(texto, pontos);
  resposta.setAttribute('aria-busy', 'true');
  resposta.replaceChildren(indicador);
}

function criarMensagem(tipo) {
  const mensagem = document.createElement('article');
  mensagem.className = `message message-${tipo}`;

  const avatar = document.createElement('span');
  avatar.className = 'message-avatar';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = tipo === 'assistant' ? 'K' : 'Tu';

  const corpo = document.createElement('div');
  corpo.className = 'message-body';
  const identificacao = document.createElement('div');
  identificacao.className = 'message-heading';
  identificacao.textContent = tipo === 'assistant' ? 'King' : 'Tu';

  const texto = document.createElement('div');
  texto.className = 'message-content';
  corpo.append(identificacao, texto);
  mensagem.append(avatar, corpo);
  return { mensagem, corpo, texto };
}

function acrescentarTextoSimples(elemento, texto) {
  if (!texto) {
    return;
  }

  texto.split(/(`[^`\n]+`)/g).forEach((parte) => {
    if (parte.startsWith('`') && parte.endsWith('`')) {
      const codigo = document.createElement('code');
      codigo.textContent = parte.slice(1, -1);
      elemento.append(codigo);
    } else {
      elemento.append(document.createTextNode(parte));
    }
  });
}

function acrescentarTextoFormatado(elemento, texto) {
  if (/<\/?(?:p|br|strong|b|em|i|ul|ol|li|code|pre|h2|h3|blockquote)\b/i.test(texto)) {
    const documento = new DOMParser().parseFromString(texto, 'text/html');
    acrescentarHtmlSeguro(elemento, documento.body);
    return;
  }

  const partesCodigo = /```([^\n`]*)\n([\s\S]*?)```/g;
  let inicio = 0;
  let correspondencia;

  while ((correspondencia = partesCodigo.exec(texto)) !== null) {
    acrescentarTextoSimples(elemento, texto.slice(inicio, correspondencia.index));
    const bloco = document.createElement('pre');
    const codigo = document.createElement('code');
    codigo.textContent = correspondencia[2].replace(/\n$/, '');
    bloco.append(codigo);
    elemento.append(bloco);
    inicio = partesCodigo.lastIndex;
  }

  acrescentarTextoSimples(elemento, texto.slice(inicio));
}

function acrescentarHtmlSeguro(destino, origem) {
  const elementosPermitidos = new Set([
    'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'UL', 'OL', 'LI',
    'CODE', 'PRE', 'H2', 'H3', 'BLOCKQUOTE'
  ]);
  const elementosDescartados = new Set([
    'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'SVG', 'MATH'
  ]);

  origem.childNodes.forEach((no) => {
    if (no.nodeType === Node.TEXT_NODE) {
      destino.append(document.createTextNode(no.textContent));
      return;
    }
    if (no.nodeType !== Node.ELEMENT_NODE || elementosDescartados.has(no.tagName)) {
      return;
    }

    if (!elementosPermitidos.has(no.tagName)) {
      acrescentarHtmlSeguro(destino, no);
      return;
    }

    const elemento = document.createElement(no.tagName.toLowerCase());
    acrescentarHtmlSeguro(elemento, no);
    destino.append(elemento);
  });
}

function acrescentarAcoes(corpo, resposta) {
  const acoes = document.createElement('div');
  acoes.className = 'message-actions';
  acoes.innerHTML = `
    <button class="message-action" type="button" data-action="copy" aria-label="Copiar resposta">
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg><span>Copiar</span>
    </button>
    <button class="message-action" type="button" data-action="repeat" aria-label="Repetir resposta, demonstração visual">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9A7 7 0 0 1 17 6l3 6M4 12l3 6a7 7 0 0 0 11.4-3"/></svg><span>Repetir</span>
    </button>
    <button class="message-action" type="button" data-action="rate" aria-label="Avaliar resposta" aria-pressed="false">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v11H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zm0 0 5-8a3 3 0 0 1 2 3l-1 5h6a2 2 0 0 1 2 2l-1 7a2 2 0 0 1-2 2H7"/></svg><span>Avaliar</span>
    </button>`;
  acoes.dataset.answer = resposta;
  corpo.append(acoes);
}

function mostrarConversa() {
  document.getElementById('welcomeScreen')?.classList.add('hidden');
  document.getElementById('conversation')?.classList.remove('hidden');
  document.getElementById('chatView')?.classList.remove('hidden');
  document.getElementById('toolWorkspace')?.classList.add('hidden');
}

function ajustarCampo(campoPergunta) {
  campoPergunta.style.height = 'auto';
  campoPergunta.style.height = `${Math.min(campoPergunta.scrollHeight, 180)}px`;
}

async function refreshConversations() {
  const list = document.getElementById('recentConversations');
  const empty = document.getElementById('conversationHistoryEmpty');
  if (!list || !window.KingAuth) return;
  const session = await window.KingAuth.getSession();
  if (!session?.user?.id) return;
  try {
    const response = await window.KingAuth.apiFetch('/api/conversations');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Não foi possível carregar as conversas.');
    recentConversations = Array.isArray(data.conversations) ? data.conversations : [];
    if (window.KingCache) {
      for (const conversation of recentConversations) {
        await window.KingCache.cacheConversation(session.user.id, conversation).catch((error) => {
          console.error('Não foi possível guardar a conversa no cache:', error?.message || error);
        });
      }
      const cached = await window.KingCache.getConversations(session.user.id).catch((error) => {
        console.error('Não foi possível ler o cache de conversas:', error?.message || error);
        return [];
      });
      const knownIds = new Set(recentConversations.map((conversation) => conversation.id));
      recentConversations.push(...cached
        .filter((conversation) => conversation.syncStatus !== 'synced' && !knownIds.has(conversation.id))
        .map((conversation) => ({
          id: conversation.id,
          title: conversation.title,
          updated_at: conversation.updatedAt,
          syncStatus: conversation.syncStatus
        })));
    }
    renderRecentConversations(list, empty);
  } catch (error) {
    console.error('Não foi possível sincronizar as conversas:', error?.message || error);
    if (window.KingCache) {
      const cached = await window.KingCache.getConversations(session.user.id).catch((cacheError) => {
        console.error('Não foi possível ler o cache de conversas:', cacheError?.message || cacheError);
        return [];
      });
      recentConversations = cached.map((conversation) => ({
        id: conversation.id,
        title: conversation.title,
        updated_at: conversation.updatedAt,
        syncStatus: conversation.syncStatus
      }));
      renderRecentConversations(list, empty);
      if (recentConversations.length) return;
    }
    if (empty) {
      empty.textContent = 'Não foi possível carregar o histórico. Tenta novamente mais tarde.';
      empty.classList.remove('hidden');
    }
  }
}

function renderRecentConversations(list, empty) {
    list.replaceChildren();
    empty?.classList.toggle('hidden', recentConversations.length > 0);

    recentConversations.forEach((conversation) => {
      const item = document.createElement('div');
      item.className = 'recent-conversation';
      item.dataset.conversationId = conversation.id;
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'recent-conversation-open';
      open.title = conversation.title;
      open.textContent = `${conversation.title || 'Nova conversa'}${conversation.syncStatus && conversation.syncStatus !== 'synced' ? ' · não sincronizada' : ''}`;
      open.addEventListener('click', () => openSavedConversation(conversation.id));

      const rename = document.createElement('button');
      rename.type = 'button';
      rename.className = 'recent-conversation-action';
      rename.setAttribute('aria-label', `Alterar título: ${conversation.title}`);
      rename.title = 'Alterar título';
      rename.textContent = '…';
      rename.addEventListener('click', async () => {
        const title = prompt('Novo título da conversa:', conversation.title);
        if (!title || !title.trim()) return;
        const result = await window.KingAuth.apiFetch('/api/conversations', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: conversation.id, title: title.trim() })
        });
        const body = await result.json();
        if (!result.ok) {
          alert(body.error || 'Não foi possível alterar o título.');
          return;
        }
        const session = await window.KingAuth.getSession();
        await window.KingCache?.cacheConversation(session.user.id, body.conversation);
        await refreshConversations();
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'recent-conversation-action';
      remove.setAttribute('aria-label', `Eliminar conversa: ${conversation.title}`);
      remove.title = 'Eliminar conversa';
      remove.textContent = '×';
      remove.addEventListener('click', async () => {
        if (!confirm(`Eliminar a conversa "${conversation.title}"?`)) return;
        const result = await window.KingAuth.apiFetch('/api/conversations', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: conversation.id })
        });
        const body = await result.json();
        if (!result.ok) {
          alert(body.error || 'Não foi possível eliminar a conversa.');
          return;
        }
        if (currentConversationId === conversation.id) startNewConversation();
        const session = await window.KingAuth.getSession();
        await window.KingCache?.deleteConversation(session.user.id, conversation.id);
        await refreshConversations();
      });
      rename.classList.toggle('hidden', Boolean(conversation.syncStatus && conversation.syncStatus !== 'synced'));
      remove.classList.toggle('hidden', Boolean(conversation.syncStatus && conversation.syncStatus !== 'synced'));
      item.append(open, rename, remove);
      list.append(item);
    });
    filterConversations();
}

function filterConversations() {
  const query = document.querySelector('.conversation-search input')?.value.trim().toLocaleLowerCase() || '';
  document.querySelectorAll('.recent-conversation').forEach((item) => {
    const conversation = recentConversations.find((entry) => entry.id === item.dataset.conversationId);
    item.classList.toggle('hidden', Boolean(query) && !String(conversation?.title || '').toLocaleLowerCase().includes(query));
  });
}

async function openSavedConversation(conversationId) {
  const version = ++versaoConversa;
  const session = await window.KingAuth.getSession();
  try {
    let messages;
    if (conversationId.startsWith('local-')) {
      messages = await window.KingCache.getMessages(session.user.id, conversationId);
    } else {
      const response = await window.KingAuth.apiFetch(`/api/messages?conversationId=${encodeURIComponent(conversationId)}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível abrir a conversa.');
      messages = Array.isArray(data.messages) ? data.messages : [];
      for (const entry of messages) {
        await window.KingCache?.cacheMessage(session.user.id, entry).catch((error) => {
          console.error('Não foi possível guardar a mensagem no cache:', error?.message || error);
        });
      }
    }
    if (version !== versaoConversa) return;
    currentConversationId = conversationId.startsWith('local-') ? null : conversationId;
    historicoIA = [];
    const target = document.getElementById('respostaIA');
    target.replaceChildren();
    messages.forEach((entry) => {
      const role = entry.role === 'assistant' ? 'assistant' : 'user';
      const message = criarMensagem(role);
      if (role === 'assistant') {
        acrescentarTextoFormatado(message.texto, entry.content);
        acrescentarAcoes(message.corpo, entry.content);
      } else {
        message.texto.textContent = entry.content;
      }
      target.append(message.mensagem);
      historicoIA.push({ role, content: entry.content });
    });
    historicoIA = historicoIA.slice(-20);
    mostrarConversa();
    document.getElementById('chatStage')?.scrollTo({ top: document.getElementById('chatStage').scrollHeight });
  } catch (error) {
    const cached = await window.KingCache?.getMessages(session.user.id, conversationId).catch((cacheError) => {
      console.error('Não foi possível ler as mensagens guardadas:', cacheError?.message || cacheError);
      return [];
    });
    if (cached?.length && version === versaoConversa) {
      currentConversationId = conversationId.startsWith('local-') ? null : conversationId;
      const target = document.getElementById('respostaIA');
      target.replaceChildren();
      cached.forEach((entry) => {
        const role = entry.role === 'assistant' ? 'assistant' : 'user';
        const bubble = criarMensagem(role);
        if (role === 'assistant') {
          acrescentarTextoFormatado(bubble.texto, entry.content);
          acrescentarAcoes(bubble.corpo, entry.content);
        } else {
          bubble.texto.textContent = entry.content;
        }
        target.append(bubble.mensagem);
        historicoIA.push({ role, content: entry.content });
      });
      historicoIA = historicoIA.slice(-20);
      mostrarConversa();
      return;
    }
    if (version === versaoConversa) alert(error.message || 'Não foi possível abrir a conversa.');
  }
}

function startNewConversation() {
  currentConversationId = null;
  versaoConversa += 1;
  historicoIA = [];
  const botaoEnvio = document.getElementById('btn-IA');
  if (botaoEnvio) botaoEnvio.disabled = false;
  document.getElementById('respostaIA')?.replaceChildren();
  document.getElementById('conversation')?.classList.add('hidden');
  document.getElementById('welcomeScreen')?.classList.remove('hidden');
  document.getElementById('toolWorkspace')?.classList.add('hidden');
  document.getElementById('chatView')?.classList.remove('hidden');
  const campoPergunta = document.getElementById('perguntaIA');
  if (campoPergunta) {
    campoPergunta.value = '';
    ajustarCampo(campoPergunta);
    campoPergunta.focus();
  }
}

function createLocalId(prefix) {
  const suffix = window.crypto?.randomUUID
    ? window.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${suffix}`;
}

async function copiarTexto(texto, botao) {
  try {
    await navigator.clipboard.writeText(texto);
    botao.querySelector('span').textContent = 'Copiado';
  } catch {
    botao.querySelector('span').textContent = 'Não foi possível copiar';
  }
}

async function responderIA() {
  const campoPergunta = document.getElementById('perguntaIA');
  const resposta = document.getElementById('respostaIA');
  const botao = document.getElementById('btn-IA');

  if (!campoPergunta || !resposta) {
    return;
  }
  if (botao?.disabled) {
    return;
  }

  const pergunta = campoPergunta.value.trim();

  if (!pergunta) {
    campoPergunta.focus();
    return;
  }

  const versaoAtual = versaoConversa;
  if (botao) {
    botao.disabled = true;
  }
  mostrarConversa();
  const mensagensUI = document.getElementById('respostaIA');
  const mensagemUtilizador = criarMensagem('user');
  mensagemUtilizador.texto.textContent = pergunta;
  mensagensUI.append(mensagemUtilizador.mensagem);
  const mensagemKing = criarMensagem('assistant');
  mensagensUI.append(mensagemKing.mensagem);
  mostrarIndicadorEspera(mensagemKing.texto);
  const chatStage = document.getElementById('chatStage');
  chatStage?.scrollTo({ top: chatStage.scrollHeight, behavior: 'smooth' });
  campoPergunta.value = '';
  ajustarCampo(campoPergunta);

  let sessionUserId = null;
  let temporaryConversationId = null;
  let temporaryMessageId = null;
  let conversationTitle = '';
  try {
    const session = await window.KingAuth.getSession();
    sessionUserId = session?.user?.id || null;
    temporaryConversationId = currentConversationId || createLocalId('local');
    temporaryMessageId = createLocalId('local-message');
    conversationTitle = recentConversations.find((item) => item.id === currentConversationId)?.title || pergunta.slice(0, 100);
    if (sessionUserId && window.KingCache) {
      if (!currentConversationId) {
        await window.KingCache.cacheConversation(sessionUserId, {
          id: temporaryConversationId,
          title: conversationTitle
        }, 'pending').catch((error) => console.error('Não foi possível guardar a conversa pendente:', error?.message || error));
      }
      await window.KingCache.cacheMessage(sessionUserId, {
        id: temporaryMessageId,
        conversationId: temporaryConversationId,
        role: 'user',
        content: pergunta
      }, 'pending').catch((error) => console.error('Não foi possível guardar a mensagem pendente:', error?.message || error));
    }
    const mensagens = [
      ...historicoIA,
      { role: 'user', content: pergunta }
    ];
    const requisicao = await window.KingAuth.apiFetch(API_CHAT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: pergunta }], conversationId: currentConversationId || undefined })
    });
    let dados;
    try {
      dados = await requisicao.json();
    } catch {
      throw new Error('O servidor não devolveu uma resposta válida. Inicie a aplicação com npm start.');
    }
    if (versaoAtual !== versaoConversa) {
      return;
    }
    if (!requisicao.ok) {
      throw new Error(dados.error || 'Não foi possível obter uma resposta.');
    }
    if (typeof dados.answer !== 'string' || !dados.answer.trim()) {
      throw new Error('O servidor devolveu uma resposta vazia.');
    }

    mensagemKing.texto.replaceChildren();
    mensagemKing.texto.removeAttribute('aria-busy');
    acrescentarTextoFormatado(mensagemKing.texto, dados.answer);
    mensagemKing.texto.classList.add('response-arrived');
    acrescentarAcoes(mensagemKing.corpo, dados.answer);
    currentConversationId = dados.conversationId;
    historicoIA = [
      ...mensagens,
      { role: 'assistant', content: dados.answer }
    ].slice(-20);
    if (sessionUserId && window.KingCache) {
      if (!currentConversationId || currentConversationId !== temporaryConversationId) {
        await window.KingCache.deleteConversation(sessionUserId, temporaryConversationId).catch((error) => {
          console.error('Não foi possível remover a conversa temporária do cache:', error?.message || error);
        });
      } else {
        await window.KingCache.removeMessage(sessionUserId, temporaryMessageId).catch((error) => {
          console.error('Não foi possível atualizar a mensagem do cache:', error?.message || error);
        });
      }
      const savedConversation = recentConversations.find((item) => item.id === dados.conversationId);
      await window.KingCache.cacheConversation(sessionUserId, {
        id: dados.conversationId,
        title: savedConversation?.title || conversationTitle
      }).catch((error) => console.error('Não foi possível sincronizar a conversa no cache:', error?.message || error));
      for (const entry of dados.messages || []) {
        await window.KingCache.cacheMessage(sessionUserId, entry).catch((error) => {
          console.error('Não foi possível sincronizar a mensagem no cache:', error?.message || error);
        });
      }
    }
    refreshConversations();
  } catch (erro) {
    if (versaoAtual !== versaoConversa) {
      return;
    }
    const mensagem = erro instanceof TypeError
      ? 'Não foi possível contactar a API King. Confirme que o servidor está em execução e tente novamente.'
      : erro.message || 'Ocorreu um erro ao enviar a pergunta.';
    mensagemKing.mensagem.classList.add('message-error');
    mensagemKing.texto.removeAttribute('aria-busy');
    mensagemKing.texto.classList.add('response-arrived');
    mensagemKing.texto.textContent = mensagem;
    if (sessionUserId && temporaryMessageId && window.KingCache) {
      await window.KingCache.removeMessage(sessionUserId, temporaryMessageId).catch((error) => {
        console.error('Não foi possível atualizar a mensagem pendente:', error?.message || error);
      });
      await window.KingCache.cacheMessage(sessionUserId, {
        id: temporaryMessageId,
        conversationId: temporaryConversationId,
        role: 'user',
        content: pergunta
      }, 'failed').catch((error) => console.error('Não foi possível marcar a mensagem como falhada:', error?.message || error));
      if (temporaryConversationId?.startsWith('local-')) {
        await window.KingCache.cacheConversation(sessionUserId, {
          id: temporaryConversationId,
          title: conversationTitle
        }, 'failed').catch((error) => console.error('Não foi possível marcar a conversa como falhada:', error?.message || error));
      }
      refreshConversations();
    }
  } finally {
    if (botao && versaoAtual === versaoConversa) {
      botao.disabled = false;
    }
    if (versaoAtual === versaoConversa) {
      chatStage?.scrollTo({ top: chatStage.scrollHeight, behavior: 'smooth' });
    }
  }
}

function mostrarMetodo(numero) {
  const resultado = document.getElementById('metodoResultado');
  const metodos = {
    1: 'Pomodoro: <br> Estude por 25 minutos e descanse 5 minutos para manter foco sem cansaço.',
    2: 'Feynman: <br> Explique o tema como se estivesse ensinando a uma criança para entender de verdade.',
    3: 'Active Recall: <br> Leia, feche o material e tente lembrar sem olhar. Isso fortalece a memória.',
    4: 'Spaced Repetition:<br> Revise em intervalos crescentes, como 1, 3, 6 e 12 dias de pausas controladas.',
    5: 'Interleaving:<br> Misture assuntos diferentes em uma mesma sessão para melhorar comparação e raciocínio.'
  };

  if (resultado) {
    resultado.innerHTML = metodos[numero] || 'Opção inválida. Escolha um método válido.';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('chatName')) {
    document.getElementById('chatName').textContent = chatName;
  }

  const campoPergunta = document.getElementById('perguntaIA');
  if (campoPergunta) {
    campoPergunta.addEventListener('input', () => ajustarCampo(campoPergunta));
    campoPergunta.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        responderIA();
      }
    });
  }

  document.getElementById('composerForm')?.addEventListener('submit', (event) => {
    event.preventDefault();
    responderIA();
  });

  const appShell = document.getElementById('appShell');
  const menuToggle = document.getElementById('menuToggle');
  const sidebar = document.getElementById('appSidebar');
  const fecharMenu = () => {
    appShell?.classList.remove('sidebar-open');
    sidebar?.setAttribute('aria-hidden', 'true');
    if (sidebar) {
      sidebar.inert = true;
    }
    menuToggle?.setAttribute('aria-expanded', 'false');
    menuToggle?.setAttribute('aria-label', 'Abrir menu');
  };
  const abrirMenu = () => {
    appShell?.classList.add('sidebar-open');
    sidebar?.setAttribute('aria-hidden', 'false');
    if (sidebar) {
      sidebar.inert = false;
    }
    menuToggle?.setAttribute('aria-expanded', 'true');
    menuToggle?.setAttribute('aria-label', 'Fechar menu');
  };

  menuToggle?.addEventListener('click', () => {
    if (appShell?.classList.contains('sidebar-open')) {
      fecharMenu();
    } else {
      abrirMenu();
    }
  });
  document.getElementById('sidebarClose')?.addEventListener('click', fecharMenu);
  document.getElementById('sidebarBackdrop')?.addEventListener('click', fecharMenu);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      fecharMenu();
    }
  });

  const novaConversa = () => {
    startNewConversation();
    fecharMenu();
  };
  document.getElementById('newChatButton')?.addEventListener('click', novaConversa);
  document.getElementById('sidebarNewChat')?.addEventListener('click', novaConversa);
  document.querySelector('.conversation-search input')?.addEventListener('input', filterConversations);
  window.KingChat = {
    refreshConversations,
    openConversation: openSavedConversation,
    newConversation: startNewConversation
  };
  window.KingAuth?.ready.then(refreshConversations).catch((error) => {
    console.error('Não foi possível iniciar o histórico:', error?.message || error);
  });

  document.querySelectorAll('[data-prompt]').forEach((botao) => {
    botao.addEventListener('click', () => {
      if (campoPergunta) {
        campoPergunta.value = botao.dataset.prompt || '';
        ajustarCampo(campoPergunta);
        campoPergunta.focus();
        fecharMenu();
      }
    });
  });

  document.getElementById('capabilitiesButton')?.addEventListener('click', () => {
    showCapacidades();
    fecharMenu();
  });
  document.getElementById('toolsButton')?.addEventListener('click', () => {
    showStudyTools();
  });
  document.getElementById('studyToolsButton')?.addEventListener('click', showStudyTools);
  document.getElementById('openSummaries')?.addEventListener('click', openSummaries);
  document.getElementById('openMindmaps')?.addEventListener('click', openMindmaps);
  document.getElementById('openExercises')?.addEventListener('click', openExercises);
  document.getElementById('openAssessments')?.addEventListener('click', openAssessments);
  document.getElementById('backFromStudyTools')?.addEventListener('click', () => {
    showSection('mainMenu');
  });
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type === 'king-summary-back' || event.data?.type === 'king-mindmap-back') {
      showStudyTools();
    } else if (event.data?.type === 'king-study-back') {
      showStudyTools();
    } else if (event.data?.type === 'king-open-assessment') {
      openAssessments();
    } else if (event.data?.type === 'king-assessment-to-exercises') {
      openExercises();
    }
  });
  document.getElementById('offlineModeButton')?.addEventListener('click', () => {
    if (currentMode === 'offline') {
      voltarModoOnline();
    } else {
      entrarModoOffline();
    }
    fecharMenu();
  });
  document.getElementById('backToChat')?.addEventListener('click', () => {
    if (currentMode === 'offline') {
      voltarModoOnline();
    } else {
      document.getElementById('toolWorkspace')?.classList.add('hidden');
      document.getElementById('chatView')?.classList.remove('hidden');
    }
  });

  const alternarTema = document.getElementById('themeToggle');
  alternarTema?.addEventListener('click', () => {
    const escuro = document.documentElement.dataset.theme !== 'dark';
    document.documentElement.dataset.theme = escuro ? 'dark' : 'light';
    alternarTema.setAttribute('aria-pressed', String(escuro));
    alternarTema.querySelector('span').textContent = escuro ? 'Modo claro' : 'Modo escuro';
  });

  document.getElementById('respostaIA')?.addEventListener('click', (event) => {
    const botao = event.target.closest('[data-action]');
    if (!botao) {
      return;
    }
    const acoes = botao.closest('.message-actions');
    if (botao.dataset.action === 'copy') {
      copiarTexto(acoes.dataset.answer, botao);
    } else if (botao.dataset.action === 'repeat') {
      botao.querySelector('span').textContent = 'Sem nova chamada';
      botao.setAttribute('aria-label', 'Ação demonstrativa; não foi feita nova chamada à IA');
    } else if (botao.dataset.action === 'rate') {
      const avaliado = botao.getAttribute('aria-pressed') !== 'true';
      botao.setAttribute('aria-pressed', String(avaliado));
      botao.querySelector('span').textContent = avaliado ? 'Obrigado' : 'Avaliar';
    }
  });

});
