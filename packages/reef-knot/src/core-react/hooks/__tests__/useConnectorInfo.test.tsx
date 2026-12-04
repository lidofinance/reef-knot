import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useConnectorInfo } from '../useConnectorInfo';

const mocks = vi.hoisted(() => ({
  connector: undefined as { id: string; name: string } | undefined,
  isDappBrowser: false,
}));
vi.mock('wagmi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('wagmi')>()),
  useConnection: () => ({ connector: mocks.connector }),
}));
vi.mock('../../helpers/providerDetectors', () => ({
  hasInjected: () => true,
  isDappBrowserProvider: () => mocks.isDappBrowser,
}));
vi.mock('../useReefKnotContext', () => ({
  useReefKnotContext: () => ({
    walletDataList: [
      { walletId: 'ledgerLive', walletName: 'Ledger Live' },
      { walletId: 'ledgerLiveInjected', walletName: 'Ledger Live' },
    ],
  }),
}));

let info: ReturnType<typeof useConnectorInfo> | undefined;
function Probe() {
  info = useConnectorInfo();
  return null;
}
let root: Root;
let container: HTMLDivElement;

const render = async () => {
  await act(async () => root.render(<Probe />));
  return info;
};

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.connector = undefined;
  mocks.isDappBrowser = false;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('useConnectorInfo', () => {
  it.each(['ledgerLive', 'ledgerLiveInjected'])(
    'marks the %s connector as Ledger Live',
    async (id) => {
      mocks.connector = { id, name: 'Ledger Live' };
      await expect(render()).resolves.toMatchObject({ isLedgerLive: true });
    },
  );

  it('does not mark Ledger Live Mobile as a generic dApp browser', async () => {
    mocks.isDappBrowser = true;
    mocks.connector = { id: 'ledgerLiveInjected', name: 'Ledger Live' };
    await expect(render()).resolves.toMatchObject({
      isLedgerLive: true,
      isDappBrowser: false,
      connectorName: 'Ledger Live',
    });
  });

  it('marks other wallets in a mobile dApp browser', async () => {
    mocks.isDappBrowser = true;
    mocks.connector = { id: 'dappBrowserInjected', name: 'DAppBrowser' };
    await expect(render()).resolves.toMatchObject({
      isLedgerLive: false,
      isDappBrowser: true,
      connectorName: undefined,
    });
  });
});
