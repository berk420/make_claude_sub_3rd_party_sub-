import { makeAutoObservable, runInAction } from 'mobx';
import * as signalR from '@microsoft/signalr';
import { usageStore } from './UsageStore';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  ts: number;
}

export class TerminalStore {
  status: ConnectionStatus = 'disconnected';
  errorMessage: string | null = null;
  busy = false;
  messages: Message[] = [];
  private _pendingContent = '';

  private _connection: signalR.HubConnection | null = null;
  private _responseCompleteHandlers: (() => void)[] = [];

  constructor() {
    makeAutoObservable<TerminalStore, '_connection' | '_responseCompleteHandlers'>(this, {
      _connection: false,
      _responseCompleteHandlers: false,
    });
  }

  get isConnected() { return this.status === 'connected'; }

  async connect(token: string) {
    runInAction(() => { this.status = 'connecting'; this.errorMessage = null; });

    const conn = new signalR.HubConnectionBuilder()
      .withUrl(`/terminalHub?access_token=${token}`)
      .withAutomaticReconnect([0, 1000, 3000, 5000])
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    conn.on('ReceiveOutput', (text: string) => {
      runInAction(() => {
        this._pendingContent += text;
        // update the last assistant message in-place
        const last = this.messages.at(-1);
        if (last?.role === 'assistant') {
          last.content = this._pendingContent;
        } else {
          this.messages.push({ id: crypto.randomUUID(), role: 'assistant', content: this._pendingContent, ts: Date.now() });
        }
      });
    });

    conn.on('ResponseComplete', () => {
      runInAction(() => { this.busy = false; this._pendingContent = ''; });
      this._responseCompleteHandlers.forEach(h => h());
    });

    conn.on('SessionError', (msg: string) => {
      runInAction(() => { this.status = 'error'; this.errorMessage = msg; this.busy = false; });
    });

    conn.on('UsageUpdate',      (snap: any)  => { usageStore.addUsage(snap); });
    conn.on('RateLimitUpdate',  (data: any)  => { runInAction(() => usageStore.setRateLimit(data)); });
    conn.on('SystemInfo',       (data: any)  => { runInAction(() => usageStore.setSystemInfo(data)); });

    conn.onclose(() => runInAction(() => { this.status = 'disconnected'; this.busy = false; }));
    conn.onreconnecting(() => runInAction(() => { this.status = 'reconnecting'; }));
    conn.onreconnected(() => runInAction(() => { this.status = 'connected'; }));
    this._connection = conn;

    try {
      await conn.start();
      runInAction(() => { this.status = 'connected'; });
    } catch (err) {
      runInAction(() => { this.status = 'error'; this.errorMessage = String(err); });
    }
  }

  async disconnect() {
    if (this._connection) { await this._connection.stop(); this._connection = null; }
    runInAction(() => { this.status = 'disconnected'; this.busy = false; });
  }

  async sendInput(prompt: string) {
    if (!this._connection || this.status !== 'connected' || this.busy) return;
    runInAction(() => {
      this.busy = true;
      this._pendingContent = '';
      this.messages.push({ id: crypto.randomUUID(), role: 'user', content: prompt, ts: Date.now() });
    });
    await this._connection.invoke('SendInput', prompt);
  }

  onResponseComplete(h: () => void) {
    this._responseCompleteHandlers.push(h);
    return () => { this._responseCompleteHandlers = this._responseCompleteHandlers.filter(x => x !== h); };
  }

  clearMessages() { runInAction(() => { this.messages = []; }); usageStore.reset(); }
}

export const terminalStore = new TerminalStore();
