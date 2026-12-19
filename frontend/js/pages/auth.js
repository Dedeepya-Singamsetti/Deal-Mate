import { Api } from '../api.js';
import { Store } from '../store.js';
import { initShell, showToast } from '../ui.js';

initShell('auth');

const tabsWrap = document.getElementById('auth-tabs');
const tabLogin = document.getElementById('tab-login');
const tabSignup = document.getElementById('tab-signup');
const loginForm = document.getElementById('login-form');
const signupForm = document.getElementById('signup-form');
const resetForm = document.getElementById('reset-form');

function showView(view) {
  loginForm.style.display = view === 'login' ? 'flex' : 'none';
  signupForm.style.display = view === 'signup' ? 'flex' : 'none';
  resetForm.style.display = view === 'reset' ? 'flex' : 'none';
  tabsWrap.style.display = view === 'reset' ? 'none' : 'grid';
  tabLogin.classList.toggle('active', view === 'login');
  tabSignup.classList.toggle('active', view === 'signup');
}

const initialMode = new URLSearchParams(window.location.search).get('mode');
showView(initialMode === 'signup' ? 'signup' : 'login');

tabLogin.addEventListener('click', () => showView('login'));
tabSignup.addEventListener('click', () => showView('signup'));
document.getElementById('goto-reset-btn').addEventListener('click', () => showView('reset'));
document.getElementById('back-login-btn').addEventListener('click', () => showView('login'));

document.querySelectorAll('.toggle-pw').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.target);
    if (!input) return;
    input.type = input.type === 'password' ? 'text' : 'password';
  });
});

document.getElementById('demo-fill-btn').addEventListener('click', () => {
  document.getElementById('login-ident').value = 'alex.chen';
  document.getElementById('login-pass').value = 'demo1234';
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('login-error');
  errEl.style.display = 'none';
  try {
    const res = await Api.login(
      document.getElementById('login-ident').value.trim(),
      document.getElementById('login-pass').value
    );
    Store.setAuth(res);
    Store.setRole(res.user.role || 'buyer');
    showToast(`Welcome back, ${res.user.full_name}!`, 'success');
    setTimeout(() => {
      window.location.href = res.user.role === 'seller' ? 'seller.html' : 'buyer.html';
    }, 450);
  } catch (err) {
    errEl.textContent = err.message || 'Login failed';
    errEl.style.display = 'block';
  }
});

signupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('signup-error');
  errEl.style.display = 'none';
  const pw = document.getElementById('su-pass').value;
  const confirm = document.getElementById('su-confirm').value;
  if (pw !== confirm) {
    errEl.textContent = 'Passwords do not match.';
    errEl.style.display = 'block';
    return;
  }

  try {
    const res = await Api.signup({
      full_name: document.getElementById('su-name').value.trim(),
      username: document.getElementById('su-user').value.trim(),
      email: document.getElementById('su-email').value.trim(),
      password: pw,
      role: document.getElementById('su-role').value,
    });
    Store.setAuth(res);
    Store.setRole(res.user.role || 'buyer');
    showToast('Account created! Opening workspace...', 'success');
    setTimeout(() => {
      window.location.href = res.user.role === 'seller' ? 'seller.html' : 'buyer.html';
    }, 450);
  } catch (err) {
    errEl.textContent = err.message || 'Sign up failed';
    errEl.style.display = 'block';
  }
});

resetForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const msgEl = document.getElementById('reset-msg');
  msgEl.style.display = 'none';
  try {
    const res = await Api.resetPassword(document.getElementById('reset-email').value.trim());
    msgEl.textContent = res.message;
    msgEl.style.display = 'block';
  } catch (err) {
    showToast(err.message || 'Request failed', 'error');
  }
});
