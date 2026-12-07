import React, { ReactNode, useMemo, useState } from 'react';
import { ReefKnotModalContextProvider } from './reefKnotModalContext';
import { ReefKnotContext } from './reefKnotContext';
import { AutoConnect } from '../components/AutoConnect';
import { ReefKnotProviderConfig } from '../../types';

export interface ReefKnotProviderProps {
  config: ReefKnotProviderConfig;
  children?: ReactNode;
}

export const ReefKnotProvider = ({
  config,
  children,
}: ReefKnotProviderProps) => {
  const [loadingWalletId, setLoadingWalletId] = useState<string | null>(null);
  const { autoConnect } = config;
  const [isAutoConnectSettled, setIsAutoConnectSettled] = useState(false);
  const isAutoConnecting = autoConnect && !isAutoConnectSettled;

  const contextValue = useMemo(
    () => ({
      ...config,
      isAutoConnecting,
      loadingWalletId,
      setLoadingWalletId,
    }),
    [config, isAutoConnecting, loadingWalletId],
  );

  return (
    <ReefKnotContext.Provider value={contextValue}>
      <ReefKnotModalContextProvider>
        {autoConnect && (
          <AutoConnect onSettled={() => setIsAutoConnectSettled(true)} />
        )}
        {children}
      </ReefKnotModalContextProvider>
    </ReefKnotContext.Provider>
  );
};
