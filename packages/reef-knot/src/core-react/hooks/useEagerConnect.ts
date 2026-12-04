import { useCallback } from 'react';
import { useConfig } from 'wagmi';
import { useReefKnotContext } from './useReefKnotContext';
import { useReefKnotModal } from './useReefKnotModal';

import { connect } from 'wagmi/actions';
import { checkTermsAccepted } from '../helpers/checkTermsAccepted';

import type { WalletAdapterData } from '../../types/index';
import type { Config } from 'wagmi';
import type { ConnectReturnType } from 'wagmi/actions';
import type { ReefKnotModalContextValue } from '../context/reefKnotModalContext';

type ConnectResult = ConnectReturnType;
type EagerConnectOptions = {
  onModalDismissed: () => void;
  canStartConnection?: () => boolean;
};
type EagerConnect = {
  (options: EagerConnectOptions): Promise<ConnectResult | null>;
  (): Promise<ConnectResult | null>;
};

export const connectEagerly = async (
  config: Config,
  adapters: WalletAdapterData[],
  openModalAsync: ReefKnotModalContextValue['openModalAsync'],
  canStartConnection: () => boolean = () => true,
): Promise<ConnectResult | null> => {
  const isTermsAccepted = checkTermsAccepted();

  for (const adapter of adapters) {
    if (await adapter.detector?.()) {
      // Another wallet can start connecting while the detector runs.
      if (!canStartConnection()) return null;

      let connectionResult: ConnectResult | null = null;
      const tryConnection = async () => {
        const result = await connect(config, {
          connector: adapter.createConnectorFn,
        });
        connectionResult = result;
        return result;
      };

      // if terms are not accepted, show modal and wait for user to try to connect from it
      if (!isTermsAccepted) {
        // Terms of service were not accepted previously.
        // So, for legal reasons, we must ask a user to accept the terms before connecting.
        await openModalAsync({
          type: 'eager',
          props: {
            tryConnection,
          },
        });
      } else {
        // happy path - try connection
        try {
          await tryConnection();
        } catch (e) {
          if (!canStartConnection()) return null;
          // when failed, open the terms modal, allow user to see the error and retry the connection
          await openModalAsync({
            type: 'eager',
            props: {
              tryConnection,
              initialError: e as Error,
            },
          });
        }
      }
      return connectionResult;
    }
  }
  return null;
};

export const useEagerConnect = () => {
  const config = useConfig();
  const { openModalAsync } = useReefKnotModal();
  const { walletDataList, onAutoConnect } = useReefKnotContext();

  const eagerConnect: EagerConnect = useCallback(
    async (options?: EagerConnectOptions) => {
      const autoConnectOnlyAdapters = walletDataList.filter(
        ({ autoConnectOnly }) => autoConnectOnly,
      );

      const connectionResult = await connectEagerly(
        config,
        autoConnectOnlyAdapters,
        async (params) => {
          const result = await openModalAsync(params);
          // A load event can queue a retry while the modal is open.
          // Cancel the retry if the user dismisses the modal.
          if (!result.connected) {
            options?.onModalDismissed?.();
          }
          return result;
        },
        options?.canStartConnection,
      );
      if (connectionResult && onAutoConnect) {
        onAutoConnect();
      }

      return connectionResult;
    },
    [openModalAsync, walletDataList, config, onAutoConnect],
  );

  return { eagerConnect };
};
