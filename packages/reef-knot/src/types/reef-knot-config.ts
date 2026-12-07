import type { WalletAdapterData } from '@reef-knot/wallets-helpers';

export type ReefKnotProviderConfig = {
  autoConnect: boolean;
  walletDataList: WalletAdapterData[];
  onAutoConnect?: () => void;
  onReconnect?: () => void;
};

export type ReefKnotContextValue = ReefKnotProviderConfig & {
  /** True until auto-connect finishes, whatever the outcome. */
  isAutoConnecting: boolean;
  loadingWalletId: string | null;
  setLoadingWalletId: React.Dispatch<React.SetStateAction<string | null>>;
};

export type ReefKnotConfig = Omit<ReefKnotProviderConfig, 'walletDataList'>;
