const MAX_BACKOFF_MS = 32_000;
const CHECK_MS = 5000;
const PING_TIMEOUT_MS = 10_000;

interface SocketOptions {
  url: string;
  onOpen(send: (text: string) => void): void;
  onMessage(text: string): void;
  onDrop?(): void;
  /** After this much silence the connection is checked with `ping`, or dropped if there is no ping. */
  silenceMs?: number;
  ping?: string;
}

/** A WebSocket that reconnects by itself, also after the Mac has slept. */
export class LiveSocket {
  lastDataAt = 0;
  silenceMs: number;
  private socket: WebSocket | null = null;
  private attempts = 0;
  private pingedAt = 0;
  private retryTimer = 0;
  private readonly checkTimer: number;
  private closed = false;

  constructor(private readonly options: SocketOptions) {
    this.silenceMs = options.silenceMs ?? Infinity;
    this.checkTimer = window.setInterval(() => this.check(), CHECK_MS);
    this.connect();
  }

  private connect(): void {
    const socket = new WebSocket(this.options.url);
    this.socket = socket;
    this.pingedAt = 0;
    socket.onopen = () => {
      this.lastDataAt = Date.now();
      this.options.onOpen((text) => socket.send(text));
    };
    socket.onmessage = (event) => {
      this.attempts = 0;
      this.pingedAt = 0;
      this.lastDataAt = Date.now();
      this.options.onMessage(String(event.data));
    };
    socket.onclose = () => this.drop(socket);
  }

  private drop(socket: WebSocket): void {
    if (this.closed || socket !== this.socket) return;
    const wasOpen = this.lastDataAt > 0 && this.attempts === 0;
    this.detach();
    if (wasOpen) this.options.onDrop?.();
    const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** this.attempts++);
    this.retryTimer = window.setTimeout(() => this.connect(), delay);
  }

  private detach(): void {
    const socket = this.socket;
    this.socket = null;
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
  }

  send(text: string): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(text);
  }

  reconnect(): void {
    if (this.socket) this.drop(this.socket);
  }

  private check(): void {
    const { socket } = this;
    if (socket?.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    if (this.pingedAt) {
      if (now - this.pingedAt > PING_TIMEOUT_MS) this.drop(socket);
    } else if (now - this.lastDataAt > this.silenceMs) {
      if (!this.options.ping) return this.drop(socket);
      this.pingedAt = now;
      socket.send(this.options.ping);
    }
  }

  close(): void {
    this.closed = true;
    clearInterval(this.checkTimer);
    clearTimeout(this.retryTimer);
    this.detach();
  }
}
