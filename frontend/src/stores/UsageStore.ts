import { makeAutoObservable } from 'mobx';

export interface UsageSnapshot {
  costUsd: number; durationMs: number;
  inTokens: number; outTokens: number;
  cacheRead: number; cacheWrite: number;
}

export interface RateLimit {
  resetsAt: number;   // unix ms
  limitType: string;  // "five_hour", "weekly" etc.
  status: string;
}

export class UsageStore {
  history: UsageSnapshot[] = [];
  lastSession: UsageSnapshot | null = null;
  plan = 'Pro';
  model = '';
  rateLimit: RateLimit | null = null;
  weeklyLimit: RateLimit | null = null;

  get totalCost()     { return this.history.reduce((s, h) => s + h.costUsd, 0); }
  get totalIn()       { return this.history.reduce((s, h) => s + h.inTokens, 0); }
  get totalOut()      { return this.history.reduce((s, h) => s + h.outTokens, 0); }
  get totalMessages() { return this.history.length; }
  get totalTokens()   { return this.totalIn + this.totalOut; }

  // % of 5-hour window elapsed (time-based estimate)
  get sessionPct(): number {
    if (!this.rateLimit || this.rateLimit.resetsAt <= 0) return 0;
    const windowMs = 5 * 60 * 60 * 1000; // 5 hours in ms
    const resetsAtMs = this.rateLimit.resetsAt;
    const elapsed = windowMs - (resetsAtMs - Date.now());
    return Math.min(100, Math.max(0, (elapsed / windowMs) * 100));
  }

  get sessionResetLabel(): string {
    if (!this.rateLimit || this.rateLimit.resetsAt <= 0) return '';
    const ms = this.rateLimit.resetsAt - Date.now();
    if (ms <= 0) return 'Yakında sıfırlanır';
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    return h > 0 ? `${h} sa ${m} dk içinde sıfırlanır` : `${m} dk içinde sıfırlanır`;
  }

  get weeklyPct(): number {
    if (!this.weeklyLimit || this.weeklyLimit.resetsAt <= 0) return 0;
    const windowMs = 7 * 24 * 60 * 60 * 1000;
    const elapsed = windowMs - (this.weeklyLimit.resetsAt - Date.now());
    return Math.min(100, Math.max(0, (elapsed / windowMs) * 100));
  }

  get weeklyResetLabel(): string {
    if (!this.weeklyLimit || this.weeklyLimit.resetsAt <= 0) return '';
    const d = new Date(this.weeklyLimit.resetsAt);
    const days = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
    return `${days[d.getDay()]} ${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')} sıfırlanır`;
  }

  constructor() { makeAutoObservable(this); }

  addUsage(snap: UsageSnapshot) { this.history.push(snap); this.lastSession = snap; }

  setRateLimit(data: { resetsAt: number; limitType: string; status: string }) {
    const rl: RateLimit = {
      resetsAt: data.resetsAt > 1e12 ? data.resetsAt : data.resetsAt * 1000, // seconds → ms
      limitType: data.limitType,
      status: data.status,
    };
    if (data.limitType.includes('week')) this.weeklyLimit = rl;
    else this.rateLimit = rl;
  }

  setSystemInfo(data: { model: string; plan: string }) {
    this.model = data.model ?? '';
    this.plan  = data.plan  ?? 'Pro';
  }

  reset() { this.history = []; this.lastSession = null; }
}

export const usageStore = new UsageStore();
