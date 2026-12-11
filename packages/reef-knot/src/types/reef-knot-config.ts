import type { WalletAdapterData } from '@reef-knot/wallets-helpers';

export type ReefKnotProviderConfig = {
  autoConnect: boolean;
  walletDataList: WalletAdapterData[];
  /**
   * Runs after an `autoConnectOnly` wallet connects through the eager flow.
   * It runs for automatic connections on page load and for connections that the user starts.
   */
  onAutoConnect?: () => void;
  /**
   * Runs after the wagmi reconnect call to the last used wallet ends without an error.
   * It runs on page load. It can run even if no wallet connected.
   */
  onReconnect?: () => void;
};

export type ReefKnotContextValue = ReefKnotProviderConfig & {
  loadingWalletId: string | null;
  setLoadingWalletId: React.Dispatch<React.SetStateAction<string | null>>;
};

export type ReefKnotConfig = Omit<ReefKnotProviderConfig, 'walletDataList'>;
