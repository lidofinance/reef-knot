import { ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { WagmiContext } from 'wagmi';
import { ReefKnotModalContextProvider } from './reefKnotModalContext';
import { ReefKnotContext } from './reefKnotContext';
import { AutoConnect } from '../components/AutoConnect';
import { ReefKnotProviderConfig } from '../../types';
import {
  ConnectionLifecycleContext,
  createConnectionLifecycle,
} from '../connectionLifecycle';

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
  const wagmiConfig = useContext(WagmiContext);
  const [lifecycle] = useState(() =>
    createConnectionLifecycle(
      autoConnect,
      wagmiConfig?.chains,
      wagmiConfig?.state.status ?? 'disconnected',
    ),
  );
  useEffect(() => {
    if (!wagmiConfig) return;
    lifecycle.setSession(wagmiConfig.state.status);
    return wagmiConfig.subscribe((state) => state.status, lifecycle.setSession);
  }, [lifecycle, wagmiConfig]);
  useEffect(() => {
    if (!autoConnect) lifecycle.setAutoConnection({ status: 'disabled' });
  }, [autoConnect, lifecycle]);

  const contextValue = useMemo(
    () => ({
      ...config,
      loadingWalletId,
      setLoadingWalletId,
    }),
    [config, loadingWalletId],
  );

  return (
    <ConnectionLifecycleContext.Provider value={lifecycle}>
      <ReefKnotContext.Provider value={contextValue}>
        <ReefKnotModalContextProvider>
          {autoConnect && <AutoConnect autoConnect />}
          {children}
        </ReefKnotModalContextProvider>
      </ReefKnotContext.Provider>
    </ConnectionLifecycleContext.Provider>
  );
};
