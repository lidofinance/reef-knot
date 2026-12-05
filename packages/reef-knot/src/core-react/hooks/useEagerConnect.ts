import { useCallback } from 'react';
import { useConfig, type Config } from 'wagmi';
import type { ConnectReturnType } from 'wagmi/actions';
import type { WalletAdapterData } from '../../types';
import type { ReefKnotModalContextValue } from '../context/reefKnotModalContext';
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

/**
 * `eagerConnect` returns the wagmi result on success.
 * It returns `undefined` if no adapter detects a wallet, or `null` if a detected wallet does not connect.
 */
export const useEagerConnect = () => {
  const config = useConfig();
  const { openModalAsync } = useReefKnotModal();
  const { walletDataList, onAutoConnect } = useReefKnotContext();

  const eagerConnect = useCallback(
    (options: EagerConnectOptions = {}) =>
      tryEagerConnect(
        config,
        walletDataList.filter((adapter) => adapter.autoConnectOnly),
        openModalAsync,
        options,
        onAutoConnect,
      ),
    [openModalAsync, walletDataList, config, onAutoConnect],
  );

  return { eagerConnect };
};
