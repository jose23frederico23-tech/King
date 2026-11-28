function showPanel(panelId) {
  for (const id of ['loginPanel', 'signupPanel', 'recoveryPanel', 'resetPanel']) {
    document.getElementById(id)?.classList.toggle('hidden', id !== panelId);
  }
  document.getElementById('loginTab')?.setAttribute('aria-selected', String(panelId === 'loginPanel'));
  document.getElementById('signupTab')?.setAttribute('aria-selected', String(panelId === 'signupPanel'));
}

function showMessage(element, message, kind = '') {
  element.textContent = message;
  element.dataset.kind = kind;
}

function setBusy(form, busy, label) {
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

function validatePassword(password) {
  if (password.length < 8) return 'A senha deve ter pelo menos 8 caracteres.';
  if (!/\d/.test(password)) return 'A senha deve incluir pelo menos um número.';
  if (!/[^A-Za-z0-9\s]/.test(password)) return 'A senha deve incluir pelo menos um carácter especial.';
  return '';
}

document.addEventListener('DOMContentLoaded', async () => {
  await window.KingAuth.ready;

  document.getElementById('loginTab')?.addEventListener('click', () => showPanel('loginPanel'));
  document.getElementById('signupTab')?.addEventListener('click', () => showPanel('signupPanel'));
  document.getElementById('showRecovery')?.addEventListener('click', () => showPanel('recoveryPanel'));
  document.getElementById('backToLogin')?.addEventListener('click', () => showPanel('loginPanel'));

  document.querySelectorAll('[data-toggle-password]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.getElementById(button.dataset.togglePassword);
      if (!input) return;
      const visible = input.type === 'password';
      input.type = visible ? 'text' : 'password';
      button.textContent = visible ? 'Ocultar' : 'Mostrar';
      button.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
    });
  });

  const loginForm = document.getElementById('loginPanel');
  loginForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = document.getElementById('loginMessage');
    showMessage(message, '');
    setBusy(loginForm, true, 'A iniciar sessão…');
    try {
      await window.KingAuth.signIn(
        document.getElementById('loginEmail').value.trim(),
        document.getElementById('loginPassword').value
      );
      window.location.replace('/app.html');
    } catch (error) {
      showMessage(message, error.message || 'Não foi possível iniciar sessão.', 'error');
    } finally {
      setBusy(loginForm, false);
    }
  });

  const signupForm = document.getElementById('signupPanel');
  signupForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = document.getElementById('signupMessage');
    showMessage(message, '');
    const fullName = document.getElementById('signupName').value.trim();
    const email = document.getElementById('signupEmail').value.trim().toLowerCase();
    const password = document.getElementById('signupPassword').value;
    const passwordError = validatePassword(password);
    if (fullName.length < 2 || fullName.length > 120) {
      showMessage(message, 'Indica o teu nome completo (2 a 120 caracteres).', 'error');
      return;
    }
    if (passwordError) {
      showMessage(message, passwordError, 'error');
      return;
    }

    setBusy(signupForm, true, 'A criar conta…');
    try {
      const result = await window.KingAuth.signUp({ fullName, email, password });
      if (result?.access_token) {
        window.location.replace('/app.html');
      } else {
        showMessage(message, 'Conta criada. Confirma o teu email para poderes iniciar sessão.', 'success');
        signupForm.reset();
      }
    } catch (error) {
      showMessage(message, error.message || 'Não foi possível criar a conta.', 'error');
    } finally {
      setBusy(signupForm, false);
    }
  });

  const recoveryForm = document.getElementById('recoveryPanel');
  recoveryForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = document.getElementById('recoveryMessage');
    showMessage(message, '');
    setBusy(recoveryForm, true, 'A enviar…');
    try {
      await window.KingAuth.sendPasswordRecovery(
        document.getElementById('recoveryEmail').value.trim().toLowerCase()
      );
      showMessage(message, 'Se existir uma conta para este email, receberás um link de recuperação.', 'success');
      recoveryForm.reset();
    } catch (error) {
      showMessage(message, error.message || 'Não foi possível enviar o link de recuperação.', 'error');
    } finally {
      setBusy(recoveryForm, false);
    }
  });

  const resetForm = document.getElementById('resetPanel');
  resetForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = document.getElementById('resetMessage');
    const password = document.getElementById('resetPassword').value;
    const confirmation = document.getElementById('confirmPassword').value;
    showMessage(message, '');
    const passwordError = validatePassword(password);
    if (passwordError) {
      showMessage(message, passwordError, 'error');
      return;
    }
    if (password !== confirmation) {
      showMessage(message, 'As senhas não coincidem.', 'error');
      return;
    }

    setBusy(resetForm, true, 'A guardar…');
    try {
      await window.KingAuth.updatePassword(password);
      showMessage(message, 'Senha alterada. A entrar na tua conta…', 'success');
      window.setTimeout(() => window.location.replace('/app.html'), 700);
    } catch (error) {
      showMessage(message, error.message || 'Não foi possível alterar a senha.', 'error');
    } finally {
      setBusy(resetForm, false);
    }
  });

  if (document.body.dataset.passwordRecovery === 'true') {
    showPanel('resetPanel');
  }
});
