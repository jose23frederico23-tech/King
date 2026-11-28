(function () {
  const overlay = document.getElementById('accountOverlay');
  const message = document.getElementById('accountMessage');
  let profile = null;

  function showMessage(text, isError = false) {
    if (!message) return;
    message.textContent = text;
    message.classList.toggle('error', isError);
  }

  async function requestProfile(method = 'GET', body) {
    const response = await window.KingAuth.apiFetch('/api/profile', {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    });
    const result = await response.json();
    return { response, result };
  }

  function renderProfile(user) {
    if (!user || !profile) return;
    const name = profile.full_name || user.user_metadata?.full_name || 'Utilizador King';
    const initial = Array.from(name.trim())[0] || 'U';
    document.getElementById('userDisplayName').textContent = name;
    document.getElementById('userDisplayEmail').textContent = user.email || '';
    document.getElementById('userAvatar').textContent = initial.toUpperCase();
    document.getElementById('profileEmail').textContent = user.email || '—';
    document.getElementById('profileUid').textContent = user.id;
    document.getElementById('profileCreated').textContent = profile.created_at
      ? new Date(profile.created_at).toLocaleDateString('pt-PT')
      : '—';
    document.getElementById('profileName').value = name;
    document.getElementById('newEmail').value = user.email || '';
  }

  async function loadProfile(user) {
    if (!user) return;
    try {
      let { response, result } = await requestProfile();
      if (response.status === 404) {
        ({ response, result } = await requestProfile('POST', {}));
      }
      if (!response.ok || !result.profile) {
        throw new Error(result.error || 'Não foi possível carregar o perfil.');
      }
      profile = result.profile;
      renderProfile(user);
    } catch (error) {
      showMessage(error.message || 'Não foi possível carregar o perfil.', true);
    }
  }

  function setFormBusy(form, busy, label) {
    const button = form.querySelector('button[type="submit"]');
    if (!button) return;
    if (busy) {
      button.dataset.originalLabel = button.textContent;
      button.textContent = label;
      button.disabled = true;
    } else {
      button.textContent = button.dataset.originalLabel || button.textContent;
      button.disabled = false;
    }
  }

  document.getElementById('profileButton')?.addEventListener('click', async () => {
    overlay?.classList.remove('hidden');
    showMessage('');
    try {
      await loadProfile((await window.KingAuth.getSession())?.user);
    } catch (error) {
      showMessage(error.message || 'Não foi possível carregar o perfil.', true);
    }
  });

  document.getElementById('closeAccount')?.addEventListener('click', () => {
    overlay?.classList.add('hidden');
  });
  overlay?.addEventListener('click', (event) => {
    if (event.target === overlay) overlay.classList.add('hidden');
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') overlay?.classList.add('hidden');
  });

  const nameForm = document.getElementById('profileNameForm');
  nameForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fullName = document.getElementById('profileName').value.trim();
    showMessage('');
    setFormBusy(nameForm, true, 'A guardar…');
    try {
      const { response, result } = await requestProfile('PATCH', { full_name: fullName });
      if (!response.ok || !result.profile) throw new Error(result.error || 'Não foi possível atualizar o nome.');
      profile = result.profile;
      renderProfile((await window.KingAuth.getSession())?.user);
      showMessage('Nome atualizado.');
    } catch (error) {
      showMessage(error.message || 'Não foi possível atualizar o nome.', true);
    } finally {
      setFormBusy(nameForm, false);
    }
  });

  const emailForm = document.getElementById('profileEmailForm');
  emailForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = document.getElementById('newEmail').value.trim().toLowerCase();
    const currentPassword = document.getElementById('emailCurrentPassword').value;
    showMessage('');
    setFormBusy(emailForm, true, 'A atualizar…');
    try {
      const session = await window.KingAuth.getSession();
      if (!session?.user?.email) throw new Error('Não foi possível identificar o email atual.');
      await window.KingAuth.signIn(session.user.email, currentPassword);
      await window.KingAuth.updateEmail(email);
      document.getElementById('emailCurrentPassword').value = '';
      showMessage('Pedido enviado. Confirma o novo email através da mensagem do Supabase.');
    } catch (error) {
      showMessage(error.message || 'Não foi possível atualizar o email.', true);
    } finally {
      setFormBusy(emailForm, false);
    }
  });

  const passwordForm = document.getElementById('profilePasswordForm');
  passwordForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const currentPassword = document.getElementById('passwordCurrentPassword').value;
    const password = document.getElementById('newPassword').value;
    const confirmation = document.getElementById('confirmNewPassword').value;
    showMessage('');
    if (password.length < 8 || !/\d/.test(password) || !/[^A-Za-z0-9\s]/.test(password)) {
      showMessage('A nova senha precisa de 8 caracteres, um número e um carácter especial.', true);
      return;
    }
    if (password !== confirmation) {
      showMessage('As novas senhas não coincidem.', true);
      return;
    }
    setFormBusy(passwordForm, true, 'A atualizar…');
    try {
      const session = await window.KingAuth.getSession();
      if (!session?.user?.email) throw new Error('Não foi possível identificar a conta.');
      await window.KingAuth.signIn(session.user.email, currentPassword);
      await window.KingAuth.updatePassword(password);
      passwordForm.reset();
      showMessage('Senha atualizada com sucesso.');
    } catch (error) {
      showMessage(error.message || 'Não foi possível atualizar a senha.', true);
    } finally {
      setFormBusy(passwordForm, false);
    }
  });

  const signOut = () => {
    window.KingAuth.signOut().catch((error) => {
      showMessage(error.message || 'Não foi possível terminar sessão.', true);
    });
  };
  document.getElementById('logoutButton')?.addEventListener('click', signOut);
  document.getElementById('profileLogoutButton')?.addEventListener('click', signOut);

  window.addEventListener('king:auth-state', (event) => {
    if (!event.detail?.user) return;
    loadProfile(event.detail.user);
  });
})();
