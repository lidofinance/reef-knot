import 'viem/window';
import type { EIP1193Provider } from 'viem';
import { isIframe } from '../iframe/helpers';

export const LEDGER_LIVE_RDNS = 'com.ledger';

export type LedgerLiveInjectedProvider = EIP1193Provider & {
  isLedgerLive: true;
};

// The part of the mipd store that the helpers use.
// A structural type keeps mipd out of the connector dependencies.
export type ProvidersStoreLike = {
  findProvider(args: { rdns: string }): { provider: unknown } | undefined;
};

const isLedgerLiveProvider = (
  provider: unknown,
): provider is LedgerLiveInjectedProvider =>
  typeof provider === 'object' &&
  provider !== null &&
  (provider as { isLedgerLive?: unknown }).isLedgerLive === true &&
  typeof (provider as { request?: unknown }).request === 'function';

// Ledger Live injects the provider into the top-level page of its webview.
// It does not inject it into iframes, so a provider in an iframe is not from Ledger Live.
export const getLedgerLiveInjectedProvider = (
  providersStore?: ProvidersStoreLike,
): LedgerLiveInjectedProvider | undefined => {
  if (typeof window === 'undefined' || isIframe()) return undefined;

  const announced = providersStore?.findProvider({
    rdns: LEDGER_LIVE_RDNS,
  })?.provider;
  if (isLedgerLiveProvider(announced)) return announced;

  const injected = window.ethereum;
  if (isLedgerLiveProvider(injected)) return injected;

  return undefined;
};

export const isLedgerLiveInjected = (
  providersStore?: ProvidersStoreLike,
): boolean => !!getLedgerLiveInjectedProvider(providersStore);
