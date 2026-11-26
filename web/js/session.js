// Oturum açmış kullanıcının bilgisi (oturum anahtarı tarayıcıda değil, HttpOnly çerezde tutulur)
let user = null;

export function currentUser() {
  return user;
}

export function setCurrentUser(value) {
  user = value;
}
