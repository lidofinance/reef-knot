import type { WalletAdapterType } from '@reef-knot/wallets-helpers';
import { injected } from 'wagmi/connectors';
import {
  LEDGER_LIVE_RDNS,
  idLedgerLiveInjected,
  isLedgerLiveInjected,
  ledgerLiveInjectedConnector,
  nameLedgerLiveInjected,
} from '@reef-knot/ledger-connector';
import { WalletIcon, WalletIconInverted } from './icons/index.js';

// Ledger Live dApp Browser v3 opens the dApp in a webview and injects the provider.
// The `ledgerLive` adapter covers the older iframe dApp Browser.
export const id = idLedgerLiveInjected;
export const name = nameLedgerLiveInjected;
export const rdns = LEDGER_LIVE_RDNS;

export const LedgerLiveInjected: WalletAdapterType = ({ providersStore }) => ({
  walletId: id,
  walletName: name,
  type: injected.type,
  // The generic Browser wallet list does not show wallets with a known rdns.
  rdns,
  icon: {
    light: WalletIcon,
    dark: WalletIconInverted,
  },
  autoConnectOnly: true,
  detector: () => isLedgerLiveInjected(providersStore),
  createConnectorFn: ledgerLiveInjectedConnector(providersStore),
});
