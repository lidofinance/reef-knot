import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createConfig, http, type Config } from 'wagmi';
import { connect, type ConnectReturnType } from 'wagmi/actions';
import { mainnet } from 'wagmi/chains';
import { mock } from 'wagmi/connectors';
import type { WalletAdapterData } from '../../../types';
import { connectEagerly } from '../../hooks/useEagerConnect';
import { checkTermsAccepted } from '../checkTermsAccepted';
import { tryEagerConnect, type EagerConnections } from '../eagerConnection';

vi.mock('wagmi/actions', () => ({ connect: vi.fn() }));
vi.mock('../checkTermsAccepted', () => ({ checkTermsAccepted: vi.fn() }));

const result = {
  accounts: ['0x0000000000000000000000000000000000000001'],
  chainId: mainnet.id,
} as const satisfies ConnectReturnType;
const wallet: WalletAdapterData = {
  walletId: 'test',
  walletName: 'Test',
  type: 'mock',
  detector: () => true,
  createConnectorFn: mock({ accounts: result.accounts }),
};
const openModal = vi.fn(async () => ({ connected: false }));
const onAutoConnect = vi.fn();
let config: Config;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(checkTermsAccepted).mockReturnValue(true);
  vi.mocked(connect).mockResolvedValue(result);
  config = createConfig({
    chains: [mainnet],
    transports: { [mainnet.id]: http() },
    storage: null,
    multiInjectedProviderDiscovery: false,
  });
});

describe('tryEagerConnect', () => {
  it('returns undefined when no detector finds a wallet', async () => {
    const missingWallet = { ...wallet, detector: () => false };
    const attempt = tryEagerConnect(config, [missingWallet], openModal, {
      onAutoConnect,
    });

    await expect(attempt).resolves.toBeUndefined();
    expect(connect).not.toHaveBeenCalled();
    expect(openModal).not.toHaveBeenCalled();
    expect(onAutoConnect).not.toHaveBeenCalled();
  });

  it('returns null when the user dismisses the consent modal', async () => {
    vi.mocked(checkTermsAccepted).mockReturnValue(false);
    const onModalDismissed = vi.fn();
    const attempt = tryEagerConnect(config, [wallet], openModal, {
      onModalDismissed,
      onAutoConnect,
    });

    await expect(attempt).resolves.toBeNull();
    expect(openModal).toHaveBeenCalledOnce();
    expect(onModalDismissed).toHaveBeenCalledOnce();
    expect(connect).not.toHaveBeenCalled();
    expect(onAutoConnect).not.toHaveBeenCalled();
  });

  it('returns null when another modal blocks the detected wallet', async () => {
    const attempt = tryEagerConnect(config, [wallet], openModal, {
      canStartConnection: () => false,
      onAutoConnect,
    });

    await expect(attempt).resolves.toBeNull();
    expect(connect).not.toHaveBeenCalled();
    expect(openModal).not.toHaveBeenCalled();
    expect(onAutoConnect).not.toHaveBeenCalled();
  });

  it('returns null when another connection blocks the retry modal after an error', async () => {
    let canStart = true;
    vi.mocked(connect).mockImplementationOnce(async () => {
      canStart = false;
      throw new Error('Connection failed');
    });
    const attempt = tryEagerConnect(config, [wallet], openModal, {
      canStartConnection: () => canStart,
      onAutoConnect,
    });

    await expect(attempt).resolves.toBeNull();
    expect(connect).toHaveBeenCalledOnce();
    expect(openModal).not.toHaveBeenCalled();
    expect(onAutoConnect).not.toHaveBeenCalled();
  });

  it('shares the wagmi result when a second caller starts a connection during detection', async () => {
    const detection = Promise.withResolvers<boolean>();
    const connection = Promise.withResolvers<ConnectReturnType>();
    const started = Promise.withResolvers<void>();
    vi.mocked(connect).mockImplementationOnce(() => {
      started.resolve();
      return connection.promise;
    });
    const slowWallet = { ...wallet, detector: () => detection.promise };
    const onSlowAutoConnect = vi.fn();
    const connections: EagerConnections = new WeakMap();
    const first = tryEagerConnect(config, [slowWallet], openModal, {
      connections,
      onAutoConnect: onSlowAutoConnect,
    });
    const second = tryEagerConnect(config, [wallet], openModal, {
      connections,
      onAutoConnect,
    });

    await started.promise;
    detection.resolve(true);
    connection.resolve(result);

    await expect(first).resolves.toBe(result);
    await expect(second).resolves.toBe(result);
    expect(connect).toHaveBeenCalledExactlyOnceWith(config, {
      connector: wallet.createConnectorFn,
    });
    expect(openModal).not.toHaveBeenCalled();
    expect(onAutoConnect).toHaveBeenCalledOnce();
    expect(onSlowAutoConnect).not.toHaveBeenCalled();
  });
});

it('runs standalone calls independently even with the same modal handler', async () => {
  vi.mocked(checkTermsAccepted).mockReturnValue(false);

  const results = await Promise.all([
    connectEagerly(config, [wallet], openModal),
    connectEagerly(config, [wallet], openModal),
  ]);

  expect(results).toEqual([null, null]);
  expect(openModal).toHaveBeenCalledTimes(2);
});
