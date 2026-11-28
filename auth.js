(function () {
  const SESSION_KEY = 'king.auth.session.v1';
  const root = document.documentElement;
  let currentSession = null;
  let configPromise = null;
  let refreshPromise = null;

  function readStoredSession() {
    try {
      const value = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (
        value &&
        typeof value.access_token === 'string' &&
        typeof value.refresh_token === 'string' &&
        Number.isFinite(value.expires_at) &&
        typeof value.user?.id === 'string'
      ) {
        return value;
      }
    } catch (error) {
      console.error('A sessão local do King está inválida:', error?.message || error);
    }
    localStorage.removeItem(SESSION_KEY);
    return null;
  }

  function storeSession(value) {
    if (!value || typeof value.access_token !== 'string' || typeof value.refresh_token !== 'string') {
      throw new Error('O Supabase não devolveu uma sessão válida.');
    }
    const expiresIn = Number(value.expires_in);
    if (!Number.isFinite(expiresIn) || !value.user?.id) {
      throw new Error('A resposta de autenticação do Supabase está incompleta.');
    }
    currentSession = {
      access_token: value.access_token,
      refresh_token: value.refresh_token,
      expires_at: Date.now() + expiresIn * 1000,
      user: value.user
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(currentSession));
    window.dispatchEvent(new CustomEvent('king:auth-state', { detail: { user: currentSession.user } }));
    return currentSession;
  }

  async function getConfig() {
    if (!configPromise) {
      configPromise = fetch('/api/auth/config', { cache: 'no-store' })
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'A autenticação não está configurada.');
          if (!data.supabaseUrl || !data.anonKey) throw new Error('A configuração do Supabase está incompleta.');
          return data;
        })
        .catch((error) => {
          configPromise = null;
          throw error;
        });
    }
    return configPromise;
  }

  async function authRequest(path, { method = 'POST', body, accessToken } = {}) {
    const config = await getConfig();
    const headers = {
      apikey: config.anonKey,
      'Content-Type': 'application/json'
    };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const response = await fetch(`${config.supabaseUrl}/auth/v1/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store'
    });
    let data;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      const message = data?.msg || data?.message || data?.error_description || data?.error;
      throw new Error(typeof message === 'string' ? message : 'A operação de autenticação falhou.');
    }
    return data;
  }

  async function refreshSession() {
    if (refreshPromise) return refreshPromise;
    if (!currentSession?.refresh_token) throw new Error('A sessão expirou. Inicia sessão novamente.');
    refreshPromise = authRequest('token?grant_type=refresh_token', {
      body: { refresh_token: currentSession.refresh_token }
    }).then(storeSession).catch((error) => {
      if (!(error instanceof TypeError)) {
        localStorage.removeItem(SESSION_KEY);
        currentSession = null;
      }
      throw error;
    }).finally(() => {
      refreshPromise = null;
    });
    return refreshPromise;
  }

  async function getSession() {
    if (!currentSession) currentSession = readStoredSession();
    if (!currentSession) return null;
    if (currentSession.expires_at <= Date.now() + 30000) {
      try {
        await refreshSession();
      } catch (error) {
        if (currentSession?.expires_at <= Date.now()) throw error;
      }
    }
    return currentSession;
  }

  async function apiFetch(url, options = {}) {
    const session = await getSession();
    if (!session) throw new Error('Inicia sessão para continuar.');
    const send = (accessToken) => fetch(url, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: `Bearer ${accessToken}`
      }
    });
    let response = await send(session.access_token);
    if (response.status === 401) {
      const refreshed = await refreshSession();
      response = await send(refreshed.access_token);
    }
    return response;
  }

  async function signUp({ fullName, email, password }) {
    const redirectTo = `${window.location.origin}/pages/login.html`;
    const data = await authRequest(`signup?redirect_to=${encodeURIComponent(redirectTo)}`, {
      body: {
        email,
        password,
        data: { full_name: fullName }
      }
    });
    if (data?.access_token) storeSession(data);
    return data;
  }

  async function signIn(email, password) {
    const data = await authRequest('token?grant_type=password', {
      body: { email, password }
    });
    return storeSession(data);
  }

  async function sendPasswordRecovery(email) {
    const redirectTo = `${window.location.origin}/pages/login.html`;
    return authRequest(`recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
      body: { email }
    });
  }

  async function updateEmail(email) {
    const session = await getSession();
    if (!session) throw new Error('Inicia sessão novamente para alterar o email.');
    return authRequest('user', {
      method: 'PUT',
      accessToken: session.access_token,
      body: { email }
    });
  }

  async function updatePassword(password) {
    const session = await getSession();
    if (!session) throw new Error('Inicia sessão novamente para alterar a senha.');
    const data = await authRequest('user', {
      method: 'PUT',
      accessToken: session.access_token,
      body: { password }
    });
    if (data?.access_token) storeSession(data);
    return data;
  }

  async function restoreRecoverySession() {
    const params = new URLSearchParams(window.location.hash.slice(1));
    if (params.get('type') !== 'recovery') return false;
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    const expiresIn = Number(params.get('expires_in') || 3600);
    if (!accessToken || !refreshToken || !Number.isFinite(expiresIn)) {
      throw new Error('O link de recuperação é inválido ou expirou.');
    }
    const user = await authRequest('user', { method: 'GET', accessToken });
    storeSession({
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: expiresIn,
      user
    });
    document.body.dataset.passwordRecovery = 'true';
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#reset-password`);
    return true;
  }

  async function signOut() {
    const session = await getSession().catch(() => null);
    try {
      if (session) {
        await authRequest('logout', {
          accessToken: session.access_token
        });
      }
    } finally {
      currentSession = null;
      localStorage.removeItem(SESSION_KEY);
      window.dispatchEvent(new CustomEvent('king:auth-state', { detail: { user: null } }));
      window.location.replace('/pages/login.html');
    }
  }

  async function initialize() {
    const isAuthPage = document.body?.dataset.authPage === 'true';
    if (isAuthPage) {
      root.classList.remove('auth-pending');
      try {
        const isRecovery = await restoreRecoverySession();
        const session = await getSession();
        if (session && !isRecovery) window.location.replace('/');
      } catch (error) {
        console.error('Não foi possível recuperar a sessão:', error?.message || error);
      }
      return;
    }

    try {
      const session = await getSession();
      if (!session) {
        window.location.replace('/pages/login.html');
        return;
      }
      root.classList.remove('auth-pending');
      root.classList.add('authenticated');
      window.dispatchEvent(new CustomEvent('king:auth-state', { detail: { user: session.user } }));
    } catch {
      currentSession = null;
      localStorage.removeItem(SESSION_KEY);
      window.location.replace('/pages/login.html');
    }
  }

  window.KingAuth = {
    apiFetch,
    getConfig,
    getSession,
    sendPasswordRecovery,
    signIn,
    signOut,
    signUp,
    updateEmail,
    updatePassword,
    ready: Promise.resolve()
  };
  window.KingAuth.ready = initialize();
})();
