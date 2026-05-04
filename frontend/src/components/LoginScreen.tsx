import { useState, type FormEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { authStore } from '../stores/AuthStore';
import './LoginScreen.css';

const LoginScreen = observer(() => {
  const [key, setKey] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (key.trim()) authStore.login(key.trim());
  };

  return (
    <div className="login-bg">
      <div className="login-card">
        <div className="login-logo">
          <svg width="56" height="56" viewBox="0 0 46 46" fill="none">
            <path d="M22.997 4C12.507 4 4 12.507 4 23s8.507 19 18.997 19C33.49 42 42 33.493 42 23S33.49 4 22.997 4zm8.577 21.808-8.07 4.663a1.04 1.04 0 0 1-1.044 0l-8.07-4.663A1.044 1.044 0 0 1 13.866 24V14.674c0-.38.204-.731.524-.921l8.07-4.663a1.04 1.04 0 0 1 1.044 0l8.07 4.663c.32.19.524.541.524.921V24c0 .38-.204.731-.524.921z" fill="#D97706"/>
          </svg>
        </div>

        <h1 className="login-title">Claude Terminal</h1>
        <p className="login-sub">Erişim anahtarınızı girin</p>

        <form className="login-form" onSubmit={submit}>
          <input
            className="login-input"
            type="password"
            placeholder="Erişim anahtarı"
            value={key}
            onChange={e => setKey(e.target.value)}
            autoFocus
            autoComplete="off"
            spellCheck={false}
          />
          <button className="login-btn" type="submit" disabled={authStore.loading || !key.trim()}>
            {authStore.loading ? (
              <span className="spinner" />
            ) : 'Giriş Yap'}
          </button>
        </form>

        {authStore.error && (
          <p className="login-error">{authStore.error}</p>
        )}
      </div>
    </div>
  );
});

export default LoginScreen;
