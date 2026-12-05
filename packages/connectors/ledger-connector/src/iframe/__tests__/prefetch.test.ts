import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mainnet } from 'viem/chains';

const originalParent = window.parent;
const providerLoaded = vi.fn();

const createConnector = async () => {
  const { ledgerLiveConnector } = await import('../connector');
  const connector = ledgerLiveConnector({ defaultChain: mainnet })({
    chains: [mainnet],
    emitter: { emit: vi.fn() },
  } as never);
  // Let the dynamic import start.
  await new Promise((resolve) => setTimeout(resolve));
  return connector;
};

beforeEach(() => {
  vi.resetModules();
  providerLoaded.mockClear();
  // A new factory for each test. It runs only when the code imports `../provider`.
  vi.doMock('../provider', () => {
    providerLoaded();
    return { LedgerIFrameProvider: class {} };
  });
});

afterEach(() => {
  Object.defineProperty(window, 'parent', {
    value: originalParent,
    configurable: true,
  });
  window.history.replaceState(null, '', '/');
});

describe('provider code prefetch', () => {
  it('starts when the connector is created in Ledger Live', async () => {
    Object.defineProperty(window, 'parent', { value: {}, configurable: true });
    window.history.replaceState(null, '', '/?embed=true');

    await createConnector();
    expect(providerLoaded).toHaveBeenCalledTimes(1);
  });

  it('does not start outside Ledger Live', async () => {
    await createConnector();
    expect(providerLoaded).not.toHaveBeenCalled();
  });

  it('loads the code at connect time outside Ledger Live', async () => {
    const connector = await createConnector();
    await expect(connector.getProvider()).resolves.toBeDefined();
    expect(providerLoaded).toHaveBeenCalledTimes(1);
  });
});
