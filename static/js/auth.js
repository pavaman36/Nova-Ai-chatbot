const authForm = document.querySelector('#auth-form');
const alertBox = document.querySelector('#form-alert');
const nameField = document.querySelector('#name-field');
const password = document.querySelector('#password');
let mode = new URLSearchParams(window.location.search).get('mode') === 'register' ? 'register' : 'login';

function setMode(nextMode) {
  mode = nextMode;
  const registering = mode === 'register';
  document.querySelectorAll('.auth-tab').forEach(tab => tab.classList.toggle('active', tab.dataset.mode === mode));
  nameField.hidden = !registering;
  nameField.querySelector('input').required = registering;
  password.autocomplete = registering ? 'new-password' : 'current-password';
  document.querySelector('#form-eyebrow').textContent = registering ? 'MAKE YOURSELF AT HOME' : 'YOUR NEXT CHAPTER';
  document.querySelector('#form-title').textContent = registering ? 'Create your account' : 'Welcome back';
  document.querySelector('#form-subtitle').textContent = registering ? 'A little space for all the things you’re thinking.' : 'Sign in and pick up where your mind left off.';
  document.querySelector('#submit-button').innerHTML = registering ? 'Create account <span>→</span>' : 'Sign in <span>→</span>';
  document.querySelector('#switch-prompt').textContent = registering ? 'Already have an account?' : 'New to Nova?';
  document.querySelector('#switch-mode').textContent = registering ? 'Sign in' : 'Create an account';
  alertBox.className = 'form-alert';
  alertBox.textContent = '';
}

document.querySelectorAll('.auth-tab').forEach(tab => tab.addEventListener('click', () => setMode(tab.dataset.mode)));
document.querySelector('#switch-mode').addEventListener('click', () => setMode(mode === 'login' ? 'register' : 'login'));
document.querySelector('#toggle-password').addEventListener('click', event => {
  password.type = password.type === 'password' ? 'text' : 'password';
  event.currentTarget.textContent = password.type === 'password' ? 'Show' : 'Hide';
  event.currentTarget.setAttribute('aria-label', password.type === 'password' ? 'Show password' : 'Hide password');
});

authForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = document.querySelector('#submit-button');
  const payload = {
    email: document.querySelector('#email').value.trim(),
    password: password.value
  };
  if (mode === 'register') payload.name = document.querySelector('#name').value.trim();
  if (!payload.email || !payload.password || (mode === 'register' && !payload.name)) {
    alertBox.textContent = 'Please fill in all fields.';
    alertBox.className = 'form-alert show error';
    return;
  }
  if (mode === 'register' && payload.password.length < 8) {
    alertBox.textContent = 'Your password needs at least 8 characters.';
    alertBox.className = 'form-alert show error';
    return;
  }
  button.disabled = true;
  button.textContent = mode === 'register' ? 'Creating your account…' : 'Signing you in…';
  alertBox.className = 'form-alert';
  try {
    const response = await fetch(`/api/${mode}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || 'Something went wrong. Please try again.');
    alertBox.textContent = result.message || 'You’re all set. Taking you to Nova…';
    alertBox.className = 'form-alert show success';
    window.location.assign('/');
  } catch (error) {
    alertBox.textContent = error.message || 'Could not reach Nova. Please try again.';
    alertBox.className = 'form-alert show error';
  } finally {
    button.disabled = false;
    button.innerHTML = mode === 'register' ? 'Create account <span>→</span>' : 'Sign in <span>→</span>';
  }
});

setMode(mode);
