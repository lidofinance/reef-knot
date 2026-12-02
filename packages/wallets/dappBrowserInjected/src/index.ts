import 'viem/window';
import {
  WalletAdapterType,
  isMobileOrTablet,
} from '@reef-knot/wallets-helpers';
import { injected } from 'wagmi/connectors';

export const id = 'dappBrowserInjected';
export const name = 'DAppBrowser';

const getDAppBrowserInjectedConnector = () =>
  injected({
    target: () => ({
      id,
      name,
      provider: () => globalThis.window?.ethereum,
    }),
  });

export const DAppBrowserInjected: WalletAdapterType = () => ({
  walletName: name,
  walletId: id,
  type: injected.type,
  autoConnectOnly: true,
  // Ledger Live has its own adapter, so this generic adapter ignores it.
  detector: () =>
    !!globalThis.window?.ethereum &&
    !(globalThis.window.ethereum as { isLedgerLive?: boolean }).isLedgerLive &&
    isMobileOrTablet,
  createConnectorFn: getDAppBrowserInjectedConnector(),
});
