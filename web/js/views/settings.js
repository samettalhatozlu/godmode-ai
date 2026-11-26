// Profil ve ayarlar: profil bilgileri, şifre değiştirme ve (yalnızca yönetici için) kullanıcı yönetimi
import { api, esc, card, table, pageHeader, toast, date } from '../core.js';
import { currentUser } from '../session.js';

const PASSWORD_RULE = 'En az 10 karakter; büyük harf, küçük harf, rakam ve özel karakter içermeli.';

function profileCard(user) {
  return card({ title: 'Profil', body: `<dl class="definition">
    <dt>Ad soyad</dt><dd>${esc(user.full_name)}</dd>
    <dt>Kullanıcı adı</dt><dd>${esc(user.username)}</dd>
    <dt>Rol</dt><dd>${esc(user.role_label)}</dd>
    <dt>Hesap oluşturma</dt><dd>${date(user.created_at)}</dd>
    <dt>Son giriş</dt><dd>${user.last_login_at ? esc(user.last_login_at) : '-'}</dd></dl>` });
}

function passwordCard() {
  return card({ title: 'Şifre değiştir', subtitle: 'Şifre değişince diğer cihazlardaki oturumlarınız kapatılır.', body: `
    <form id="password-form" class="stack" novalidate>
      <div class="field"><label for="pw-current">Mevcut şifre</label><input class="input" id="pw-current" type="password" autocomplete="current-password" required></div>
      <div class="field"><label for="pw-new">Yeni şifre</label><input class="input" id="pw-new" type="password" autocomplete="new-password" required><span class="hint">${PASSWORD_RULE}</span></div>
      <div class="field"><label for="pw-repeat">Yeni şifre (tekrar)</label><input class="input" id="pw-repeat" type="password" autocomplete="new-password" required></div>
      <div><button class="btn btn-primary" type="submit">Şifreyi değiştir</button></div>
    </form>` });
}

function usersCard() {
  return `<section class="card mt-16">
    <div class="card-header"><div><h2>Kullanıcılar</h2><p>Yalnızca yönetici yeni kullanıcı oluşturabilir ve hesapları açıp kapatabilir.</p></div></div>
    <div class="card-body">
      <form id="user-form" class="form-grid" novalidate>
        <div class="field"><label for="nu-name">Ad soyad</label><input class="input" id="nu-name" autocomplete="off" required></div>
        <div class="field"><label for="nu-username">Kullanıcı adı</label><input class="input" id="nu-username" autocomplete="off" autocapitalize="none" spellcheck="false" required>
          <span class="hint">Küçük harf, rakam, nokta, alt çizgi veya tire (3-32 karakter)</span></div>
        <div class="field"><label for="nu-password">Geçici şifre</label><input class="input" id="nu-password" type="password" autocomplete="new-password" required><span class="hint">${PASSWORD_RULE}</span></div>
        <div class="field"><label for="nu-role">Rol</label><select class="select" id="nu-role"><option value="user">Kullanıcı</option><option value="admin">Yönetici</option></select></div>
        <div class="field full"><div><button class="btn btn-primary" type="submit">Kullanıcı oluştur</button></div></div>
      </form>
    </div>
    <div class="card-body flush" id="users-table"></div>
  </section>`;
}

export default async function settingsView(root, ctx) {
  const user = currentUser();
  if (!user) return;
  root.innerHTML = pageHeader({ eyebrow: 'Hesap', title: 'Profil ve Ayarlar', description: 'Hesap bilgileriniz ve şifreniz. Yönetici hesabıyla bu sayfadan yeni kullanıcı da oluşturabilirsiniz.' })
    + `<div class="grid grid-2">${profileCard(user)}${passwordCard()}</div>`
    + (user.role === 'admin' ? usersCard() : '');

  root.querySelector('#password-form').addEventListener('submit', async e => {
    e.preventDefault();
    const current = root.querySelector('#pw-current').value;
    const next = root.querySelector('#pw-new').value;
    if (next !== root.querySelector('#pw-repeat').value) { toast('Yeni şifreler eşleşmiyor.', 'error'); return; }
    try {
      const res = await api('/api/v1/auth/password', { method: 'POST', body: JSON.stringify({ current_password: current, new_password: next }) });
      e.target.reset();
      toast(res.message);
    } catch (err) { toast(err.message, 'error'); }
  });

  if (user.role !== 'admin') return;

  async function loadUsers() {
    const { users } = await api('/api/v1/users');
    if (!ctx.isCurrent()) return;
    root.querySelector('#users-table').innerHTML = table({
      columns: [
        { label: 'Ad soyad', render: u => `<div class="cell-title">${esc(u.full_name)}</div><div class="muted">${esc(u.username)}</div>` },
        { label: 'Rol', render: u => `<span class="badge ${u.role === 'admin' ? 'badge-primary' : 'badge-neutral'}">${esc(u.role_label)}</span>` },
        { label: 'Durum', render: u => u.is_active ? '<span class="badge badge-dot badge-success">Aktif</span>' : '<span class="badge badge-dot badge-neutral">Kapalı</span>' },
        { label: 'Son giriş', render: u => u.last_login_at ? esc(u.last_login_at) : '<span class="muted">Henüz yok</span>' },
        { label: '', render: u => u.id === user.id ? '<span class="muted text-sm">Siz</span>'
          : `<button class="btn btn-sm" data-toggle-user="${u.id}" data-active="${u.is_active ? 0 : 1}">${u.is_active ? 'Hesabı kapat' : 'Hesabı aç'}</button>` },
      ],
      rows: users,
    });
    root.querySelectorAll('[data-toggle-user]').forEach(b => b.addEventListener('click', async () => {
      try {
        await api(`/api/v1/users/${b.dataset.toggleUser}/status`, { method: 'POST', body: JSON.stringify({ active: b.dataset.active === '1' }) });
        toast(b.dataset.active === '1' ? 'Hesap açıldı.' : 'Hesap kapatıldı ve oturumları sonlandırıldı.');
        loadUsers();
      } catch (err) { toast(err.message, 'error'); }
    }));
  }

  root.querySelector('#user-form').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const res = await api('/api/v1/users', {
        method: 'POST',
        body: JSON.stringify({
          full_name: root.querySelector('#nu-name').value, username: root.querySelector('#nu-username').value,
          password: root.querySelector('#nu-password').value, role: root.querySelector('#nu-role').value,
        }),
      });
      e.target.reset();
      toast(`${res.user.full_name} (${res.user.username}) oluşturuldu.`);
      loadUsers();
    } catch (err) { toast(err.message, 'error'); }
  });
  loadUsers();
}
