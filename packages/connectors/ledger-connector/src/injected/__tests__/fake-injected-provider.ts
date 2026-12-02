type Listener = (...args: unknown[]) => void;
type Handler = (params: unknown) => unknown;
export type HostHandlers = Record<string, Handler>;

// A minimal EIP-1193 provider with the flags that Ledger Live sets.
export class FakeInjectedProvider {
  isLedgerLive: boolean = true;
  isMetaMask = true;
  calls: { method: string; params?: unknown }[] = [];
  private listeners = new Map<string, Set<Listener>>();

  constructor(private handlers: HostHandlers = {}) {}

  async request({ method, params }: { method: string; params?: unknown }) {
    this.calls.push(params === undefined ? { method } : { method, params });
    const handler = this.handlers[method];
    if (!handler) {
      throw Object.assign(new Error('Method not found'), { code: -32601 });
    }
    return handler(params);
  }

  on(event: string, listener: Listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)?.add(listener);
    return this;
  }

  removeListener(event: string, listener: Listener) {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    this.listeners.get(event)?.forEach((listener) => listener(...args));
  }

  listenerCount(event: string) {
    return this.listeners.get(event)?.size ?? 0;
  }
}

export const createStore = (provider?: unknown, rdns = 'com.ledger') => ({
  findProvider: ({ rdns: wanted }: { rdns: string }) =>
    provider && wanted === rdns ? { provider } : undefined,
});
