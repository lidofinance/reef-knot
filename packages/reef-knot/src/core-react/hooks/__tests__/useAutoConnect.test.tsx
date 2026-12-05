import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createConfig, createStorage, http, type Config } from 'wagmi';
import { getConnection } from 'wagmi/actions';
import { mainnet } from 'viem/chains';
import {
  isLedgerLiveInjected,
  ledgerLiveInjectedConnector,
} from '@reef-knot/ledger-connector';
import type { WalletAdapterData } from '@reef-knot/wallets-helpers';
import { useConnectionFlow } from '../useConnectionFlow';
import { useReefKnotModal } from '../useReefKnotModal';
import {
  ReefKnotContext,
  ReefKnotModalContextProvider,
  ReefKnotProvider,
  useAutoConnect,
} from '../../index';
import { LS_KEY_RECONNECT_WALLET_ID } from '../../constants';

type ProviderDetail = {
  info: { rdns: string; name: string };
  provider: unknown;
};
const mocks = vi.hoisted(() => ({
  reconnect: vi.fn(async () => []),
  providers: [] as ProviderDetail[],
  listeners: new Set<(providers: ProviderDetail[]) => void>(),
  onAutoConnect: vi.fn(),
  detectEagerWallet: vi.fn(async () => false),
  termsAccepted: true,
  readyState: 'complete',
  onUnsubscribe: vi.fn(),
}));
vi.mock('wagmi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('wagmi')>()),
  useConfig: () => config,
  useReconnect: () => ({ mutateAsync: mocks.reconnect }),
  useConnection: () => ({ isConnected: false }),
}));
vi.mock('../../helpers/checkTermsAccepted', () => ({
  checkTermsAccepted: () => mocks.termsAccepted,
}));
vi.mock('../../eip6963', () => ({
  providersStore: {
    getProviders: () => mocks.providers,
    subscribe: (listener: (providers: ProviderDetail[]) => void) => {
      mocks.listeners.add(listener);
      return () => mocks.listeners.delete(listener);
    },
  },
}));

let config: Config;
const storage = createStorage({ storage: sessionStorage });
const ledgerStore = {
  findProvider: ({ rdns }: { rdns: string }) =>
    mocks.providers.find((detail) => detail.info.rdns === rdns),
};
const createEagerConnector = vi.fn(ledgerLiveInjectedConnector(ledgerStore));
const createLedger = vi.fn();
const createMetaMask = vi.fn();
const createOkx = vi.fn();
const walletDataList = [
  {
    autoConnectOnly: true,
    detector: mocks.detectEagerWallet,
    createConnectorFn: createEagerConnector,
  },
  { walletId: 'ledgerHID', createConnectorFn: createLedger },
  {
    walletId: 'metaMask',
    type: 'metaMask',
    rdns: 'io.metamask',
    createConnectorFn: createMetaMask,
  },
  {
    walletId: 'okx',
    type: 'injected',
    rdns: 'com.okex.wallet',
    createConnectorFn: createOkx,
  },
] as unknown as WalletAdapterData[];
const reefKnotConfig = {
  autoConnect: true,
  walletDataList,
  onAutoConnect: mocks.onAutoConnect,
};

let modal: ReturnType<typeof useReefKnotModal>;
let flow: ReturnType<typeof useConnectionFlow>;
function Probe() {
  modal = useReefKnotModal();
  flow = useConnectionFlow();
  return null;
}
function AutoConnectProbe() {
  useAutoConnect(true);
  return null;
}
let root: Root;
let container: HTMLDivElement;

const save = async (recentConnectorId: string | null, walletId: unknown) => {
  await storage.setItem('recentConnectorId', recentConnectorId);
  await storage.setItem(LS_KEY_RECONNECT_WALLET_ID, walletId);
};
const mount = (key = 0) =>
  act(async () =>
    root.render(
      <ReefKnotProvider key={key} config={reefKnotConfig}>
        <Probe />
      </ReefKnotProvider>,
    ),
  );
const mountWithPublicContexts = (key = 0) =>
  act(async () =>
    root.render(
      <ReefKnotContext.Provider
        value={{
          ...reefKnotConfig,
          loadingWalletId: null,
          setLoadingWalletId: vi.fn(),
        }}
      >
        <ReefKnotModalContextProvider key={key}>
          <AutoConnectProbe />
          <Probe />
        </ReefKnotModalContextProvider>
      </ReefKnotContext.Provider>,
    ),
  );
const providerSetups = [
  ['ReefKnotProvider', mount],
  ['public contexts', mountWithPublicContexts],
] as const;
async function mountAndWait(duringDelay?: () => void | Promise<void>) {
  await mount();
  await duringDelay?.();
  await act(async () => vi.advanceTimersByTimeAsync(100));
}
const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const announce = (detail: ProviderDetail) =>
  act(async () => {
    mocks.providers = [...mocks.providers, detail];
    mocks.listeners.forEach((listener) => listener(mocks.providers));
  });
const okxDetail = {
  info: { rdns: 'com.okex.wallet', name: 'OKX Wallet' },
  provider: {},
};

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  vi.clearAllMocks();
  sessionStorage.clear();
  config = createConfig({
    chains: [mainnet],
    transports: { [mainnet.id]: http() },
    multiInjectedProviderDiscovery: false,
    storage,
  });
  const subscribe = config.subscribe.bind(config);
  vi.spyOn(config, 'subscribe').mockImplementation((...args) => {
    const unsubscribe = subscribe(...args);
    return () => {
      unsubscribe();
      mocks.onUnsubscribe();
    };
  });
  mocks.providers = [];
  mocks.listeners.clear();
  mocks.detectEagerWallet.mockImplementation(async () =>
    isLedgerLiveInjected(ledgerStore),
  );
  mocks.termsAccepted = true;
  mocks.readyState = 'complete';
  Object.defineProperty(document, 'readyState', {
    get: () => mocks.readyState,
    configurable: true,
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('useAutoConnect', () => {
  it('restores a wallet id saved by v8', async () => {
    await save('metaMask', 'metaMask');
    await mountAndWait();
    expect(mocks.reconnect).toHaveBeenCalledExactlyOnceWith({
      connectors: [createMetaMask],
    });
  });
  it('reconnects a saved EIP-6963 wallet by rdns', async () => {
    const provider = { info: { rdns: 'org.test', name: 'Test' }, provider: {} };
    mocks.providers = [provider];
    await save('org.test', 'org.test');
    await mountAndWait();
    expect(mocks.reconnect).toHaveBeenCalledOnce();
  });
  it.each([
    ['no recent connector', null, 'metaMask'],
    ['no saved wallet', 'metaMask', null],
    ['an empty wallet id', 'metaMask', ''],
    ['an invalid wallet id', 'metaMask', 123],
  ])('does not reconnect with %s', async (_, recent, walletId) => {
    await save(recent, walletId);
    await mountAndWait();
    expect(mocks.reconnect).not.toHaveBeenCalled();
  });
  it('uses the keys stored after the discovery delay', async () => {
    await save('ledgerHID', 'ledgerHID');
    await mountAndWait(() => save('metaMask', 'metaMask'));
    expect(mocks.reconnect).toHaveBeenCalledExactlyOnceWith({
      connectors: [createMetaMask],
    });
  });

  describe('waiting for an EIP-6963 wallet', () => {
    it('reconnects an injected wallet after its late announcement', async () => {
      await save('com.okex.wallet', 'okx');
      await mountAndWait();
      expect(mocks.reconnect).not.toHaveBeenCalled();

      await announce(okxDetail);
      expect(mocks.reconnect).toHaveBeenCalledExactlyOnceWith({
        connectors: [createOkx],
      });
      expect(mocks.listeners.size).toBe(0);
    });

    it('leaves wagmi to skip an injected wallet that never announces', async () => {
      await save('com.okex.wallet', 'okx');
      await mountAndWait();
      await wait(999);
      expect(mocks.reconnect).not.toHaveBeenCalled();

      // The connector has no provider now, so wagmi does not authorize it.
      await wait(1);
      expect(mocks.reconnect).toHaveBeenCalledExactlyOnceWith({
        connectors: [createOkx],
      });
      expect(mocks.listeners.size).toBe(0);
    });

    it('reconnects a wallet outside the list after its late announcement', async () => {
      await save('org.test', 'org.test');
      await mountAndWait();
      await announce({
        info: { rdns: 'org.test', name: 'Test' },
        provider: {},
      });
      expect(mocks.reconnect).toHaveBeenCalledOnce();
    });

    it('stays disconnected when a wallet outside the list never announces', async () => {
      await save('org.test', 'org.test');
      await mountAndWait();
      await wait(1000);
      expect(mocks.reconnect).not.toHaveBeenCalled();
      expect(mocks.listeners.size).toBe(0);
    });

    it.each([
      ['recentConnectorId', null],
      ['recentConnectorId', 'metaMask'],
      [LS_KEY_RECONNECT_WALLET_ID, null],
      [LS_KEY_RECONNECT_WALLET_ID, 'metaMask'],
    ] as const)(
      'does not reconnect when %s becomes %s during the wait',
      async (key, value) => {
        await save('com.okex.wallet', 'okx');
        await mountAndWait();
        await storage.setItem(key, value);
        await announce(okxDetail);
        expect(mocks.reconnect).not.toHaveBeenCalled();
      },
    );

    it('does not reconnect while a manual connection is in progress', async () => {
      await save('com.okex.wallet', 'okx');
      await mountAndWait();
      config.setState((state) => ({ ...state, status: 'connecting' }));
      await announce(okxDetail);
      expect(mocks.reconnect).not.toHaveBeenCalled();
    });

    it('does not wait for a wallet with an SDK connector', async () => {
      // MetaMask has an rdns, but its connector does not read EIP-6963.
      await save('metaMask', 'metaMask');
      await mountAndWait();
      expect(mocks.reconnect).toHaveBeenCalledOnce();
      expect(mocks.listeners.size).toBe(0);
    });
  });

  describe('late eager connection', () => {
    const address = '0x0000000000000000000000000000000000000001';
    const ledgerLiveDetail = {
      info: { rdns: 'com.ledger', name: 'Ledger Live' },
      provider: {
        isLedgerLive: true,
        request: async ({ method }: { method: string }) => {
          if (method === 'eth_requestAccounts') return [address];
          if (method === 'eth_chainId') return '0x1';
          throw new Error(`Unexpected method ${method}`);
        },
        on: vi.fn(),
        removeListener: vi.fn(),
      },
    };

    // Ledger Live injects its provider on the `load` event, after the mount.
    const mountBeforeLoad = async (mountProvider = mount) => {
      mocks.readyState = 'loading';
      await mountProvider();
      await wait(100);
      expect(mocks.detectEagerWallet).toHaveBeenCalledOnce();
    };
    const injectLateWallet = async () => {
      await announce(ledgerLiveDetail);
      await wait(50);
    };
    const finishLoad = async () => {
      mocks.readyState = 'complete';
      await act(async () => window.dispatchEvent(new Event('load')));
    };

    const expectLedgerConnected = () => {
      expect(getConnection(config)).toMatchObject({
        status: 'connected',
        connector: { id: 'ledgerLiveInjected' },
        address,
      });
      expect(mocks.onAutoConnect).toHaveBeenCalledOnce();
    };

    it('connects a wallet that announces after the mount', async () => {
      await mountBeforeLoad();
      expect(getConnection(config).status).toBe('disconnected');
      await injectLateWallet();
      expectLedgerConnected();
    });

    it('reports a late detector error and connects on the next provider announcement', async () => {
      await mountBeforeLoad();
      const error = new Error('Detector failed');
      mocks.detectEagerWallet.mockRejectedValueOnce(error);
      using report = vi.spyOn(console, 'error').mockImplementation(() => {});

      await announce(okxDetail);
      await wait(50);
      expect(report).toHaveBeenCalledExactlyOnceWith(
        'Late eager connection failed',
        error,
      );
      expect(modal.currentModal).toBeUndefined();
      expect(getConnection(config).status).toBe('disconnected');

      await injectLateWallet();
      expectLedgerConnected();
    });

    it('connects a wallet that injects on the load event', async () => {
      await mountBeforeLoad();
      expect(getConnection(config).status).toBe('disconnected');
      vi.stubGlobal('ethereum', ledgerLiveDetail.provider);
      await finishLoad();
      await wait(50);
      expectLedgerConnected();
    });

    it('connects a wallet that announces just before discovery ends', async () => {
      await mountBeforeLoad();
      await finishLoad();
      await wait(980);
      await announce(ledgerLiveDetail);
      expect(getConnection(config).status).toBe('disconnected');

      await wait(20);
      expectLedgerConnected();
    });

    it('tries the late connection only once', async () => {
      await mountBeforeLoad();
      await injectLateWallet();
      await announce(okxDetail);
      await wait(50);
      expect(mocks.detectEagerWallet).toHaveBeenCalledTimes(2);
      expect(mocks.listeners.size).toBe(0);
    });

    it('does not watch when the page is loaded at mount', async () => {
      await mountAndWait();
      await injectLateWallet();
      expect(mocks.detectEagerWallet).toHaveBeenCalledOnce();
    });

    it('does not watch when the first eager modal is dismissed at mount', async () => {
      mocks.termsAccepted = false;
      mocks.detectEagerWallet.mockResolvedValue(true);
      await mountBeforeLoad();
      expect(modal.currentModal?.type).toBe('eager');
      await act(async () => modal.closeModal({ connected: false }));
      await injectLateWallet();
      expect(mocks.detectEagerWallet).toHaveBeenCalledOnce();
    });

    it('does not reopen the eager modal after load and dismissal', async () => {
      mocks.termsAccepted = false;
      mocks.detectEagerWallet.mockResolvedValue(true);
      await mountBeforeLoad();
      expect(modal.currentModal?.type).toBe('eager');

      await finishLoad();
      await wait(50);
      await act(async () => modal.closeModal({ connected: false }));
      await wait(1000);

      expect(modal.modalStack).toHaveLength(0);
      expect(mocks.listeners.size).toBe(0);
    });

    it('does not restore the saved wallet after the user dismisses a Ledger Live connection error', async () => {
      await save('metaMask', 'metaMask');
      mocks.providers = [ledgerLiveDetail];
      createEagerConnector.mockImplementationOnce(() => {
        throw new Error('Ledger connection failed');
      });
      await mountBeforeLoad();
      expect(modal.currentModal?.type).toBe('eager');

      await act(async () => modal.goBack());
      await finishLoad();
      await wait(1050);
      expect(mocks.reconnect).not.toHaveBeenCalled();
      expect(createEagerConnector).toHaveBeenCalledOnce();
      expect(getConnection(config).status).toBe('disconnected');
    });

    it.each(providerSetups)(
      '%s keeps the eager modal closed after manual cancellation before load',
      async (_, mountProvider) => {
        mocks.termsAccepted = false;
        await mountBeforeLoad(mountProvider);
        vi.stubGlobal('ethereum', ledgerLiveDetail.provider);

        let result: ReturnType<typeof flow.startConnection>;
        await act(async () => {
          result = flow.startConnection();
        });
        expect(modal.currentModal?.type).toBe('eager');
        await act(async () => modal.goBack());
        await expect(result!).resolves.toEqual({ connected: false });

        await finishLoad();
        await wait(50);
        expect(modal.modalStack).toHaveLength(0);
        expect(mocks.listeners.size).toBe(0);
        expect(createEagerConnector).not.toHaveBeenCalled();
      },
    );

    it('opens the picker before load if no eager wallet is available', async () => {
      await mountBeforeLoad();
      let result!: ReturnType<typeof flow.startConnection>;
      await act(async () => {
        result = flow.startConnection();
      });
      expect(modal.currentModal?.type).toBe('wallet');

      await injectLateWallet();
      expect(modal.modalStack.map(({ type }) => type)).toEqual(['wallet']);
      expect(createEagerConnector).not.toHaveBeenCalled();
      await act(async () => modal.goBack());
      await expect(result).resolves.toEqual({ connected: false });
    });

    it.each(providerSetups)(
      '%s shares automatic consent and its connection result with a manual click',
      async (_, mountProvider) => {
        mocks.termsAccepted = false;
        await mountBeforeLoad(mountProvider);
        await injectLateWallet();
        expect(modal.currentModal?.type).toBe('eager');
        expect(mocks.listeners.size).toBe(0);

        let result!: ReturnType<typeof flow.startConnection>;
        await act(async () => {
          result = flow.startConnection();
        });
        await finishLoad();
        await wait(50);
        expect(modal.modalStack.map(({ type }) => type)).toEqual(['eager']);

        const screen = modal.currentModal;
        if (screen?.type !== 'eager')
          throw new Error('Expected the eager modal');
        await act(async () => {
          await screen.props.tryConnection();
          modal.closeModal({ connected: true });
        });
        await expect(result).resolves.toEqual({ connected: true });
        expect(createEagerConnector).toHaveBeenCalledOnce();
        expectLedgerConnected();
      },
    );

    it.each([
      ['ReefKnotProvider', 'consent', mount],
      ['ReefKnotProvider', 'retry', mount],
      ['public contexts', 'consent', mountWithPublicContexts],
    ] as const)(
      '%s connects after remount with the same config and an open %s modal',
      async (_, screenType, mountProvider) => {
        const error = new Error('Ledger connection failed');
        mocks.providers = [ledgerLiveDetail];
        mocks.termsAccepted = screenType === 'retry';
        if (mocks.termsAccepted) {
          createEagerConnector.mockImplementationOnce(() => {
            throw error;
          });
        }
        await mountProvider();
        const oldScreen = modal.currentModal;
        if (oldScreen?.type !== 'eager')
          throw new Error('Expected the eager modal');
        expect(oldScreen.props.initialError).toBe(
          screenType === 'retry' ? error : undefined,
        );

        mocks.termsAccepted = false;
        await mountProvider(1);

        const screen = modal.currentModal;
        if (screen?.type !== 'eager')
          throw new Error('Expected the eager modal');
        expect(screen).not.toBe(oldScreen);

        let result!: ReturnType<typeof flow.startConnection>;
        await act(async () => {
          result = flow.startConnection();
        });
        expect(mocks.detectEagerWallet).toHaveBeenCalledTimes(2);
        expect(modal.modalStack).toEqual([screen]);
        await act(async () => {
          await screen.props.tryConnection();
          modal.closeModal({ connected: true });
        });
        await expect(result).resolves.toEqual({ connected: true });
        expectLedgerConnected();
      },
    );

    it('does not interrupt a modal that is open', async () => {
      await mountBeforeLoad();
      await act(async () => modal.openModal({ type: 'wallet' }));
      await injectLateWallet();
      expect(mocks.detectEagerWallet).toHaveBeenCalledOnce();
    });

    const setStatus = (status: Config['state']['status']) =>
      act(async () => config.setState((state) => ({ ...state, status })));

    it('does not connect when the wallet is already connected', async () => {
      await mountBeforeLoad();
      await setStatus('connected');
      await injectLateWallet();
      expect(mocks.detectEagerWallet).toHaveBeenCalledOnce();
    });

    it('retries when another connection fails after discovery ends', async () => {
      await mountBeforeLoad();
      await setStatus('reconnecting');
      await injectLateWallet();
      await finishLoad();
      await wait(1000);
      expect(mocks.detectEagerWallet).toHaveBeenCalledOnce();
      expect(mocks.listeners.size).toBe(0);

      await setStatus('disconnected');
      expect(mocks.detectEagerWallet).toHaveBeenCalledTimes(2);
      expect(mocks.onUnsubscribe).toHaveBeenCalledOnce();
    });

    it('cancels the retry on connection success after discovery ends', async () => {
      await mountBeforeLoad();
      await setStatus('connecting');
      await injectLateWallet();
      await finishLoad();
      await wait(1000);

      expect(mocks.onUnsubscribe).not.toHaveBeenCalled();
      await setStatus('connected');
      expect(mocks.onUnsubscribe).toHaveBeenCalledOnce();
      await setStatus('disconnected');
      expect(mocks.detectEagerWallet).toHaveBeenCalledOnce();
    });

    it.each([true, false])(
      'defers the late wallet if reconnect starts during its detector (terms accepted: %s)',
      async (termsAccepted) => {
        mocks.termsAccepted = termsAccepted;
        await mountBeforeLoad();
        let finishDetection = (_: boolean) => {};
        mocks.detectEagerWallet.mockImplementationOnce(
          () => new Promise((resolve) => (finishDetection = resolve)),
        );
        await injectLateWallet();
        expect(mocks.detectEagerWallet).toHaveBeenCalledTimes(2);
        await setStatus('reconnecting');
        await act(async () => finishDetection(true));

        expect(getConnection(config).status).toBe('reconnecting');
        expect(createEagerConnector).not.toHaveBeenCalled();
        expect(modal.modalStack).toHaveLength(0);
        expect(mocks.onAutoConnect).not.toHaveBeenCalled();

        await setStatus('disconnected');
        expect(mocks.onAutoConnect).toHaveBeenCalledTimes(
          termsAccepted ? 1 : 0,
        );
        expect(modal.currentModal?.type).toBe(
          termsAccepted ? undefined : 'eager',
        );
      },
    );

    it('cancels a pending detector when another wallet connects and disconnects', async () => {
      await mountBeforeLoad();
      let finishDetection = (_: boolean) => {};
      mocks.detectEagerWallet.mockImplementationOnce(
        () => new Promise((resolve) => (finishDetection = resolve)),
      );
      await injectLateWallet();
      await setStatus('connected');
      await setStatus('disconnected');
      await act(async () => finishDetection(true));

      expect(createEagerConnector).not.toHaveBeenCalled();
      expect(modal.modalStack).toHaveLength(0);
      expect(mocks.onAutoConnect).not.toHaveBeenCalled();
    });

    it('retries after discovery ends if a wallet appeared during the first attempt', async () => {
      mocks.readyState = 'loading';
      mocks.termsAccepted = false;
      let finishFirstAttempt = (_: boolean) => {};
      mocks.detectEagerWallet.mockImplementationOnce(
        () => new Promise((resolve) => (finishFirstAttempt = resolve)),
      );
      await mount();

      mocks.detectEagerWallet.mockResolvedValue(true);
      await finishLoad();
      await wait(1000);
      expect(mocks.detectEagerWallet).toHaveBeenCalledOnce();

      await act(async () => finishFirstAttempt(false));
      expect(mocks.detectEagerWallet).toHaveBeenCalledTimes(2);
      expect(modal.currentModal?.type).toBe('eager');
    });

    it('stops the watch after the page loads', async () => {
      await mountBeforeLoad();
      await finishLoad();
      await wait(1050);
      expect(mocks.listeners.size).toBe(0);
      expect(mocks.onUnsubscribe).toHaveBeenCalledOnce();
      await injectLateWallet();
      expect(mocks.detectEagerWallet).toHaveBeenCalledTimes(2);
    });

    it('stops the watch and discards a pending announcement on unmount', async () => {
      await mountBeforeLoad();
      await announce(ledgerLiveDetail);
      await act(async () => root.unmount());
      await wait(50);
      expect(mocks.listeners.size).toBe(0);
      expect(mocks.onUnsubscribe).toHaveBeenCalledOnce();
      expect(mocks.detectEagerWallet).toHaveBeenCalledOnce();
      root = createRoot(container);
    });
  });
});
