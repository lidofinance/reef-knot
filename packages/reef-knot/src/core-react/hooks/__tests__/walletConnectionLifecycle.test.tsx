import React, { StrictMode, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { http, UserRejectedRequestError } from 'viem';
import { mainnet } from 'viem/chains';
import { createConfig, WagmiProvider } from 'wagmi';
import { mock } from 'wagmi/connectors';
import {
  ReefKnotProvider,
  ReefKnotUIProvider,
  useAutoConnect,
  useConnectionFlow,
  useDisconnect,
  useReefKnotModal,
  useWalletConnection,
  useWalletConnectionLifecycle,
  useWalletConnectionLifecycleEvents,
  LS_KEY_RECONNECT_WALLET_ID,
  LS_KEY_TERMS_ACCEPTANCE,
  type WalletConnectionLifecycleEvent,
} from '../../../index';

const createTestConfig = () =>
  createConfig({
    chains: [mainnet],
    transports: { [mainnet.id]: http() },
    multiInjectedProviderDiscovery: false,
  });
const accounts = ['0x0000000000000000000000000000000000000001'] as const;
const connector = mock({ accounts });
const wallet = {
  walletId: 'mock',
  walletName: 'Test',
  type: 'mock',
  createConnectorFn: connector,
};
const pickerConfig = { walletsShown: ['mock'], walletsPinned: [] };
const events: WalletConnectionLifecycleEvent[] = [];
const record = (event: WalletConnectionLifecycleEvent) => events.push(event);
let config: ReturnType<typeof createTestConfig>;
let root: Root;
let lifecycle: ReturnType<typeof useWalletConnectionLifecycle>;
let flow: ReturnType<typeof useConnectionFlow>;
let modal: ReturnType<typeof useReefKnotModal>;
let disconnect: ReturnType<typeof useDisconnect>;
let connectWallet: ReturnType<typeof useWalletConnection>['connect'];
const seen: boolean[] = [];

function Page() {
  lifecycle = useWalletConnectionLifecycle();
  useWalletConnectionLifecycleEvents(record);
  seen.push(lifecycle.isWalletResolving);
  flow = useConnectionFlow();
  modal = useReefKnotModal();
  disconnect = useDisconnect();
  return null;
}

function Wallet() {
  connectWallet = useWalletConnection('mock').connect;
  return null;
}

function PublicAutoConnect() {
  useAutoConnect(true);
  return null;
}

const mount = (autoConnect: boolean, entry = wallet, extra?: ReactNode) =>
  act(async () =>
    root.render(
      <StrictMode>
        <WagmiProvider config={config} reconnectOnMount={false}>
          <QueryClientProvider client={new QueryClient()}>
            <ReefKnotProvider config={{ autoConnect, walletDataList: [entry] }}>
              <Page />
              {extra}
              <ReefKnotUIProvider config={pickerConfig}>
                <Wallet />
              </ReefKnotUIProvider>
            </ReefKnotProvider>
          </QueryClientProvider>
        </WagmiProvider>
      </StrictMode>,
    ),
  );

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  events.length = 0;
  seen.length = 0;
  config = createTestConfig();
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
});

it('reports the page-load gap and lets Strict Mode start reconnect once', async () => {
  vi.useFakeTimers();
  localStorage.setItem(LS_KEY_TERMS_ACCEPTANCE, 'true');
  await config.storage?.setItem('recentConnectorId', 'mock');
  await config.storage?.setItem(LS_KEY_RECONNECT_WALLET_ID, 'mock');
  const saved = vi.fn(
    mock({ accounts, features: { reconnect: true, defaultConnected: true } }),
  );
  await mount(true, { ...wallet, createConnectorFn: saved });

  expect(seen[0]).toBe(true);
  expect(lifecycle.sessionStatus).toBe('disconnected');
  expect(lifecycle.isWalletResolving).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(saved).toHaveBeenCalledOnce();
  expect(
    events.some(
      ({ current }) => current.autoConnection.status === 'reconnecting',
    ),
  ).toBe(true);
  expect(lifecycle.autoConnection).toEqual({
    status: 'settled',
    outcome: 'connected',
  });
  expect(lifecycle.isWalletResolving).toBe(false);
  expect(lifecycle.sessionStatus).toBe('connected');
  // The wagmi session is busy while it restores the saved wallet.
  expect(
    events.some(
      ({ current }) =>
        current.isBusy && current.autoConnection.status === 'reconnecting',
    ),
  ).toBe(true);
  expect(lifecycle.isBusy).toBe(false);
  // Each autoConnection event must change a value, not only the object.
  const autoConnectionEvents = events.filter(
    ({ previous, current }) =>
      previous.autoConnection !== current.autoConnection,
  );
  expect(
    autoConnectionEvents.every(
      ({ previous, current }) =>
        previous.autoConnection.status !== current.autoConnection.status,
    ),
  ).toBe(true);
});

it('reports the public useAutoConnect hook as automatic work', async () => {
  localStorage.setItem(LS_KEY_TERMS_ACCEPTANCE, 'true');
  const embedded = {
    ...wallet,
    detector: async () => true,
    autoConnectOnly: true,
  };
  await mount(false, embedded, <PublicAutoConnect />);
  await act(async () => {});

  expect(lifecycle.sessionStatus).toBe('connected');
  // The provider owns `autoConnection`, and its autoConnect option is off.
  expect(lifecycle.autoConnection.status).toBe('disabled');
  expect(events.some(({ current }) => current.isCheckingWallets)).toBe(false);
  expect(
    events.some(({ current }) =>
      current.attempts.some(({ source }) => source === 'manual'),
    ),
  ).toBe(false);
  expect(lifecycle.lastResult?.outcome).toBe('connected');
  expect(lifecycle.lastResult?.attempt.source).toBe('auto');
});

it('keeps resolving until discovery finishes, even after one second', async () => {
  vi.useFakeTimers();
  localStorage.setItem(LS_KEY_TERMS_ACCEPTANCE, 'true');
  await config.storage?.setItem('recentConnectorId', 'test.missing.wallet');
  await config.storage?.setItem(
    LS_KEY_RECONNECT_WALLET_ID,
    'test.missing.wallet',
  );
  await mount(true);
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(lifecycle.autoConnection.status).toBe('waiting-for-provider');
  expect(lifecycle.isWalletResolving).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(lifecycle.autoConnection).toEqual({
    status: 'settled',
    outcome: 'not-connected',
  });
  expect(lifecycle.isWalletResolving).toBe(false);
});

it('waits for consent without holding the page-load placeholder', async () => {
  const detect = vi.fn(async () => true);
  const embedded = { ...wallet, detector: detect, autoConnectOnly: true };
  await mount(true, embedded);
  expect(detect).toHaveBeenCalledOnce();
  expect(lifecycle.autoConnection.status).toBe('awaiting-user');
  expect(lifecycle.screen).toBe('eager');
  expect(lifecycle.needsTerms).toBe(true);
  expect(lifecycle.isWalletResolving).toBe(false);
  await act(async () => modal.closeModal({ connected: false }));
  expect(lifecycle.autoConnection).toEqual({
    status: 'settled',
    outcome: 'not-connected',
  });
});

it.each(['app', 'wallet'] as const)(
  'reports disconnection from the %s outside the picker',
  async (source) => {
    localStorage.setItem(LS_KEY_TERMS_ACCEPTANCE, 'true');
    await mount(false);
    await act(async () => {
      void flow.startConnection();
    });
    expect(lifecycle.screen).toBe('wallet');
    await act(async () => connectWallet());
    expect(
      events.some(({ current }) =>
        current.attempts.some(({ stage }) => stage === 'connecting'),
      ),
    ).toBe(true);
    expect(lifecycle.lastResult?.outcome).toBe('connected');
    expect(lifecycle.autoConnection.status).toBe('disabled');
    expect(lifecycle.isWalletResolving).toBe(false);
    expect(lifecycle.screen).toBeNull();
    expect(lifecycle.sessionStatus).toBe('connected');
    expect(lifecycle.isBusy).toBe(false);
    events.length = 0;
    if (source === 'app') {
      await act(async () => disconnect.disconnectAsync?.());
    } else {
      const active = config.state.connections.get(config.state.current ?? '');
      await act(async () => active?.connector.emitter.emit('disconnect'));
    }
    expect(events.some(({ current }) => current.isDisconnecting)).toBe(
      source === 'app',
    );
    expect(events.some(({ current }) => current.isBusy)).toBe(source === 'app');
    expect(lifecycle.isDisconnecting).toBe(false);
    expect(lifecycle.isBusy).toBe(false);
    expect(lifecycle.sessionStatus).toBe('disconnected');
  },
);

it.each([
  { close: false, outcome: 'rejected' },
  { close: true, outcome: 'cancelled' },
])(
  'reports $outcome when the wallet rejects (screen closed: $close)',
  async ({ close, outcome }) => {
    localStorage.setItem(LS_KEY_TERMS_ACCEPTANCE, 'true');
    let rejectWallet!: (error: Error) => void;
    const response = new Promise<never>((_, reject) => {
      rejectWallet = reject;
    });
    await mount(false, {
      ...wallet,
      createConnectorFn: (args) => ({
        ...connector(args),
        connect: () => response,
      }),
    });
    await act(async () => {
      void flow.startConnection();
    });
    let attempt!: Promise<void>;
    await act(async () => {
      attempt = connectWallet();
    });
    expect(lifecycle.attempts[0]?.stage).toBe('connecting');
    expect(lifecycle.isBusy).toBe(true);
    if (close) {
      await act(async () => modal.forceCloseAllModals());
    }
    expect(lifecycle.lastResult?.outcome).toBe(close ? 'cancelled' : undefined);
    await act(async () => {
      rejectWallet(new UserRejectedRequestError(new Error('Rejected')));
      await attempt;
    });
    expect(lifecycle.attempts).toEqual([]);
    expect(lifecycle.isBusy).toBe(false);
    expect(lifecycle.lastResult?.outcome).toBe(outcome);
    expect(lifecycle.sessionStatus).toBe('disconnected');
  },
);
