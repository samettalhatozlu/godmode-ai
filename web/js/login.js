// Giriş ekranı: kullanıcı adı ve şifre ile oturum açar; oturum sunucuda tutulur, tarayıcıda yalnızca HttpOnly çerez bulunur
import { api, esc } from './core.js';

export function renderLogin(container, { hasUsers = true, onSuccess }) {
  container.innerHTML = `
    <main class="login-card" aria-labelledby="login-title">
      <div class="login-brand">
        <img src="/assets/logo.svg" alt="">
        <div><h1 id="login-title">GodMode AI</h1><p>Toplantı sonrası karar destek sistemi</p></div>
      </div>
      ${hasUsers ? `
      <form id="login-form" novalidate>
        <div class="field"><label for="login-username">Kullanıcı adı</label>
          <input class="input" id="login-username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
        <div class="field"><label for="login-password">Şifre</label>
          <div class="password-field"><input class="input" id="login-password" name="password" type="password" autocomplete="current-password" required>
          <button type="button" id="toggle-password" aria-label="Şifreyi göster">Göster</button></div></div>
        <label class="checkbox"><input type="checkbox" id="login-remember"> Bu cihazda oturumu açık tut (30 gün)</label>
        <div class="login-error" id="login-error" role="alert" hidden></div>
        <button class="btn btn-primary" type="submit" id="login-submit">Giriş yap</button>
      </form>` : `
      <div class="callout warning"><div><div class="callout-title">Henüz kullanıcı yok</div>
        İlk yönetici hesabını sunucunun çalıştığı bilgisayarda oluşturun:
        <pre class="code">python3 -m godmode create-user --admin --name "Ad Soyad" --username kullanici</pre></div></div>`}
      <div class="login-footer">
        <strong>GodMode AI</strong> : toplantıdan karara, kanıta dayalı yapay zeka desteği
      </div>
    </main>`;

  const form = container.querySelector('#login-form');
  if (!form) return;
  const username = container.querySelector('#login-username');
  const password = container.querySelector('#login-password');
  const errorEl = container.querySelector('#login-error');
  const submit = container.querySelector('#login-submit');
  const toggle = container.querySelector('#toggle-password');
  username.focus();

  toggle.addEventListener('click', () => {
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    toggle.textContent = show ? 'Gizle' : 'Göster';
    toggle.setAttribute('aria-label', show ? 'Şifreyi gizle' : 'Şifreyi göster');
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    errorEl.hidden = true;
    if (!username.value.trim() || !password.value) {
      errorEl.textContent = 'Kullanıcı adı ve şifre girin.';
      errorEl.hidden = false;
      return;
    }
    submit.disabled = true;
    submit.innerHTML = '<span class="spinner"></span> Giriş yapılıyor';
    try {
      const res = await api('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.value.trim(), password: password.value, remember: container.querySelector('#login-remember').checked }),
      });
      password.value = '';
      onSuccess(res.user);
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.hidden = false;
      password.select();
    } finally {
      submit.disabled = false;
      submit.textContent = 'Giriş yap';
    }
  });
}

export function initials(name) {
  return esc(String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toLocaleUpperCase('tr')).join(''));
}
