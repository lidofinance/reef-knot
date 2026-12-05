import { useCallback, useContext } from 'react';
import { useConfig, type Config } from 'wagmi';
import type { ConnectReturnType } from 'wagmi/actions';
import type { WalletAdapterData } from '../../types';
import type { ReefKnotModalContextValue } from '../context/reefKnotModalContext';
import { EagerConnectionsContext } from '../context/eagerConnectionsContext';
import {
  tryEagerConnect,
  type EagerConnectOptions,
} from '../helpers/eagerConnection';
import { useReefKnotContext } from './useReefKnotContext';
import { useReefKnotModal } from './useReefKnotModal';

export const connectEagerly = async (
  config: Config,
  adapters: WalletAdapterData[],
  openModalAsync: ReefKnotModalContextValue['openModalAsync'],
  canStartConnection?: () => boolean,
): Promise<ConnectReturnType | null> =>
  (await tryEagerConnect(config, adapters, openModalAsync, {
    canStartConnection,
  })) ?? null;

export const useEagerConnection = () => {
  const config = useConfig();
  const { openModalAsync } = useReefKnotModal();
  const { walletDataList, onAutoConnect } = useReefKnotContext();
  const connections = useContext(EagerConnectionsContext);
  if (!connections)
    throw new Error('Eager connection requires ReefKnotModalContextProvider');

  const eagerConnect = useCallback(
    (options: EagerConnectOptions = {}) =>
      tryEagerConnect(
        config,
        walletDataList.filter((adapter) => adapter.autoConnectOnly),
        openModalAsync,
        { ...options, connections, onAutoConnect },
      ),
    [openModalAsync, walletDataList, config, connections, onAutoConnect],
  );

  return { eagerConnect, connections };
};

/**
 * `eagerConnect` returns the wagmi result on success.
 * It returns `undefined` if no adapter detects a wallet, or `null` if a detected wallet does not connect.
 */
export const useEagerConnect = () => {
  const { eagerConnect } = useEagerConnection();
  return { eagerConnect };
};
