import { UnsupportedProviderMethodError, type EIP1193Provider } from 'viem';

// Ledger Live handles only a small set of wallet methods.
// It sends all other methods to the RPC node of the network.
// Usually the node returns the error -32601 "method not found".
// If the node does not reply, the request waits up to 240 seconds.
// Reject these methods at once with the standard code 4200, so that the dApp can use a fallback.
const UNSUPPORTED_METHODS = new Set<string>([
  'wallet_getCapabilities',
  'wallet_sendCalls',
  'wallet_getCallsStatus',
  'wallet_showCallsStatus',
  'wallet_watchAsset',
  'wallet_addEthereumChain',
  'wallet_requestPermissions',
  'wallet_revokePermissions',
  'wallet_getPermissions',
]);

type RawRequest = (args: {
  method: string;
  params?: unknown;
}) => Promise<unknown>;

// Keep one wrapper for each provider. Then wagmi always gets the same object.
const guardedProviders = new WeakMap<EIP1193Provider, EIP1193Provider>();

export const withUnsupportedMethodsGuard = <TProvider extends EIP1193Provider>(
  provider: TProvider,
): TProvider => {
  const cached = guardedProviders.get(provider);
  if (cached) return cached as TProvider;

  const forward = provider.request.bind(provider) as RawRequest;
  const request = (async (args) => {
    if (UNSUPPORTED_METHODS.has(args.method)) {
      // viem checks this message before it tries eth_sendTransaction.
      throw new UnsupportedProviderMethodError(
        new Error('This request method is not supported'),
        { method: args.method },
      );
    }
    return forward(args);
  }) as RawRequest as EIP1193Provider['request'];

  // A proxy keeps the provider flags and the event methods unchanged.
  const guarded = new Proxy(provider, {
    get(target, property) {
      if (property === 'request') return request;
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === 'function'
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value;
    },
  });

  guardedProviders.set(provider, guarded);
  return guarded;
};
