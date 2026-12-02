import { describe, expect, it, vi } from 'vitest';
import type { Address } from 'viem';
import { mainnet, optimism } from 'viem/chains';
import {
  idLedgerLiveInjected,
  ledgerLiveInjectedConnector,
  nameLedgerLiveInjected,
} from '../connector';
import {
  FakeInjectedProvider,
  createStore,
  type HostHandlers,
} from './fake-injected-provider';

const CHECKSUMMED: Address = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const LOWERCASE = CHECKSUMMED.toLowerCase();

// wagmi waits for a `change` event on the config emitter after it switches the chain.
const createEmitter = () => {
  const listeners = new Map<string, Set<(data: unknown) => void>>();
  return {
    on: (event: string, listener: (data: unknown) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)?.add(listener);
    },
    off: (event: string, listener: (data: unknown) => void) => {
      listeners.get(event)?.delete(listener);
    },
    emit: vi.fn((event: string, data?: unknown) => {
      listeners.get(event)?.forEach((listener) => listener(data));
    }),
  };
};

const setup = (store = createStore()) => {
  const emitter = createEmitter();
  const connector = ledgerLiveInjectedConnector(store)({
    chains: [mainnet, optimism],
    emitter,
  } as never);
  return { emitter, connector };
};

const setupWithProvider = (handlers: HostHandlers) => {
  const provider = new FakeInjectedProvider(handlers);
  return { provider, ...setup(createStore(provider)) };
};

describe('ledgerLiveInjectedConnector', () => {
  it('has a stable id and name', () => {
    const { connector } = setup();
    expect(connector.id).toBe(idLedgerLiveInjected);
    expect(connector.name).toBe(nameLedgerLiveInjected);
  });

  it('has no provider outside Ledger Live', async () => {
    const { connector } = setup();
    await expect(connector.getProvider()).resolves.toBeUndefined();
    await expect(connector.connect()).rejects.toThrow();
  });

  it('connects without permission requests', async () => {
    const { connector, provider } = setupWithProvider({
      eth_requestAccounts: () => [LOWERCASE],
      eth_chainId: () => '0x1',
    });

    await expect(connector.connect()).resolves.toEqual({
      accounts: [CHECKSUMMED],
      chainId: mainnet.id,
    });
    expect(provider.calls.map(({ method }) => method)).not.toContain(
      'wallet_requestPermissions',
    );
  });

  it('forwards host account and chain changes', async () => {
    const { connector, provider, emitter } = setupWithProvider({
      eth_requestAccounts: () => [LOWERCASE],
      eth_chainId: () => '0x1',
    });
    await connector.connect();
    emitter.emit.mockClear();

    provider.emit('chainChanged', '0xa');
    expect(emitter.emit).toHaveBeenCalledWith('change', {
      chainId: optimism.id,
    });
  });

  it('switches the chain through the host', async () => {
    const { connector, provider } = setupWithProvider({
      eth_requestAccounts: () => [LOWERCASE],
      eth_chainId: () => '0x1',
      wallet_switchEthereumChain: () => {
        // The host emits the event after the user selects an account.
        setTimeout(() => provider.emit('chainChanged', '0xa'));
        return null;
      },
    });
    await connector.connect();

    await expect(
      connector.switchChain?.({ chainId: optimism.id }),
    ).resolves.toMatchObject({ id: optimism.id });
    expect(provider.calls).toContainEqual({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0xa' }],
    });
  });

  it('disconnects without a hang on wallet_revokePermissions', async () => {
    const { connector, provider } = setupWithProvider({
      eth_requestAccounts: () => [LOWERCASE],
      eth_chainId: () => '0x1',
    });
    await connector.connect();
    await expect(connector.disconnect()).resolves.toBeUndefined();
    expect(provider.calls.map(({ method }) => method)).not.toContain(
      'wallet_revokePermissions',
    );
  });
});
