const form = document.querySelector('#chat-form');
const input = document.querySelector('#message-input');
const messages = document.querySelector('#messages');
const welcome = document.querySelector('#welcome');
const sendButton = document.querySelector('#send-button');
const toast = document.querySelector('#toast');
let history = [];
let toastTimer;

function notify(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3600);
}

function addMessage(text, role, extraClass = '') {
  const row = document.createElement('div');
  row.className = `message-row ${role} ${extraClass}`;
  const avatar = document.createElement('span');
  avatar.className = 'message-avatar';
  avatar.textContent = role === 'user' ? '◌' : '✦';
  const bubble = document.createElement('div');
  bubble.className = 'message-bubble';
  bubble.textContent = text;
  row.append(avatar, bubble);
  messages.append(row);
  messages.scrollTop = messages.scrollHeight;
  return row;
}

async function sendMessage(value) {
  const message = value.trim();
  if (!message || sendButton.disabled) return;
  welcome.hidden = true;
  addMessage(message, 'user');
  const previousHistory = history;
  history = [...history, { role: 'user', text: message }];
  input.value = '';
  input.style.height = 'auto';
  sendButton.disabled = true;
  const typing = addMessage('Thinking...', 'assistant', 'typing');
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history: previousHistory })
    });
    const data = await response.json();
    typing.remove();
    if (!response.ok || !data.success) {
      addMessage(data.message || 'I could not send that just now. Please try again.', 'assistant');
      return;
    }
    addMessage(data.reply || 'I did not get a response. Try asking again.', 'assistant');
    history = [...history, { role: 'model', text: data.reply || '' }];
  } catch (error) {
    typing.remove();
    addMessage('I could not reach Nova. Check that the app is running, then try again.', 'assistant');
  } finally {
    sendButton.disabled = false;
    input.focus();
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  sendMessage(input.value);
});
input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
});
input.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});
document.querySelectorAll('.suggestion').forEach(button => {
  button.addEventListener('click', () => sendMessage(button.dataset.prompt));
});
document.querySelector('#new-chat').addEventListener('click', () => {
  history = [];
  messages.replaceChildren();
  welcome.hidden = false;
  input.focus();
});
document.querySelector('#account-button').addEventListener('click', () => { window.location.href = '/auth'; });
document.querySelector('#profile-button').addEventListener('click', () => {
  const signedIn = document.querySelector('#profile-status').dataset.signedIn === 'true';
  if (!signedIn) window.location.href = '/auth';
  else fetch('/api/logout', { method: 'POST' }).then(() => window.location.reload());
});
document.querySelector('#menu-toggle').addEventListener('click', () => document.querySelector('#sidebar').classList.toggle('open'));
document.querySelector('#home-link').addEventListener('click', () => document.querySelector('#sidebar').classList.remove('open'));

fetch('/api/me').then(response => response.json()).then(data => {
  if (!data.logged_in) return;
  document.querySelector('#profile-name').textContent = data.name || 'Account';
  document.querySelector('#profile-status').textContent = 'Signed in';
  document.querySelector('#profile-status').dataset.signedIn = 'true';
  document.querySelector('#avatar').textContent = (data.name || 'N').trim().charAt(0).toUpperCase();
  document.querySelector('#account-button').textContent = 'You’re signed in';
}).catch(() => {});
