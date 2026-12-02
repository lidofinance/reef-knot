import { injected } from 'wagmi/connectors';
import {
  getLedgerLiveInjectedProvider,
  type ProvidersStoreLike,
} from './helpers';
import { withUnsupportedMethodsGuard } from './guard';

export const idLedgerLiveInjected = 'ledgerLiveInjected';
export const nameLedgerLiveInjected = 'Ledger Live';

export const ledgerLiveInjectedConnector = (
  providersStore?: ProvidersStoreLike,
) =>
  injected({
    // With the shim, wagmi asks for wallet permissions on connect.
    // Ledger Live does not support them. The guard rejects the permission call on disconnect.
    shimDisconnect: false,
    // Always return a target. Without it, wagmi uses `window.ethereum`, which can belong to another wallet.
    target: () => ({
      id: idLedgerLiveInjected,
      name: nameLedgerLiveInjected,
      provider: () => {
        const provider = getLedgerLiveInjectedProvider(providersStore);
        return provider ? withUnsupportedMethodsGuard(provider) : undefined;
      },
    }),
  });
