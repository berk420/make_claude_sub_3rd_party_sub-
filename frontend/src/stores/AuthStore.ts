import { makeAutoObservable, runInAction } from 'mobx';

export class AuthStore {
  token: string | null = sessionStorage.getItem('ct');
  error: string | null = null;
  loading = false;

  constructor() { makeAutoObservable(this); }

  get isAuthenticated() { return !!this.token; }

  async login(key: string) {
    runInAction(() => { this.loading = true; this.error = null; });
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key }),
      });
      const data = await res.json();
      if (!res.ok) {
        runInAction(() => { this.error = data.error ?? 'Hata oluştu'; this.loading = false; });
        return;
      }
      sessionStorage.setItem('ct', data.token);
      runInAction(() => { this.token = data.token; this.loading = false; });
    } catch {
      runInAction(() => { this.error = 'Sunucuya bağlanılamadı'; this.loading = false; });
    }
  }

  logout() {
    sessionStorage.removeItem('ct');
    runInAction(() => { this.token = null; });
  }
}

export const authStore = new AuthStore();
