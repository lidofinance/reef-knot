import { afterEach, describe, expect, it } from 'vitest';
import {
  getLedgerLiveInjectedProvider,
  isLedgerLiveInjected,
} from '../helpers';
import { FakeInjectedProvider, createStore } from './fake-injected-provider';

const originalParent = window.parent;

const embedInIframe = () => {
  Object.defineProperty(window, 'parent', { value: {}, configurable: true });
};

const injectIntoWindow = (provider: unknown) => {
  Object.defineProperty(window, 'ethereum', {
    value: provider,
    configurable: true,
    writable: true,
  });
};

afterEach(() => {
  Object.defineProperty(window, 'parent', {
    value: originalParent,
    configurable: true,
  });
  injectIntoWindow(undefined);
});

describe('getLedgerLiveInjectedProvider', () => {
  it('finds the provider announced via EIP-6963', () => {
    const provider = new FakeInjectedProvider();
    expect(getLedgerLiveInjectedProvider(createStore(provider))).toBe(provider);
  });

  it('falls back to window.ethereum', () => {
    const provider = new FakeInjectedProvider();
    injectIntoWindow(provider);
    expect(getLedgerLiveInjectedProvider(createStore())).toBe(provider);
    expect(getLedgerLiveInjectedProvider()).toBe(provider);
  });

  it('prefers the announced provider over window.ethereum', () => {
    const announced = new FakeInjectedProvider();
    injectIntoWindow(new FakeInjectedProvider());
    expect(getLedgerLiveInjectedProvider(createStore(announced))).toBe(
      announced,
    );
  });

  it('ignores providers without the isLedgerLive flag', () => {
    const provider = new FakeInjectedProvider();
    provider.isLedgerLive = false;
    injectIntoWindow(provider);
    expect(getLedgerLiveInjectedProvider(createStore(provider))).toBe(
      undefined,
    );
  });

  it('ignores other wallets announced with a different rdns', () => {
    const provider = new FakeInjectedProvider();
    expect(
      getLedgerLiveInjectedProvider(createStore(provider, 'io.metamask')),
    ).toBe(undefined);
  });

  it('ignores the provider inside an iframe', () => {
    const provider = new FakeInjectedProvider();
    injectIntoWindow(provider);
    embedInIframe();
    expect(getLedgerLiveInjectedProvider(createStore(provider))).toBe(
      undefined,
    );
  });
});

describe('isLedgerLiveInjected', () => {
  it('is false without a provider', () => {
    expect(isLedgerLiveInjected(createStore())).toBe(false);
  });

  it('is true with the Ledger Live provider', () => {
    expect(isLedgerLiveInjected(createStore(new FakeInjectedProvider()))).toBe(
      true,
    );
  });
});
