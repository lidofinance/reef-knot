import { useCallback } from 'react';
import { useEagerConnect } from './useEagerConnect';
import { useReefKnotModal } from './useReefKnotModal';

/** Starts eager connection or wallet selection and returns the outcome of that flow. */
export const useConnectionFlow = () => {
  const { openModalAsync } = useReefKnotModal();
  const { eagerConnect } = useEagerConnect();

  const startConnection = useCallback(async () => {
    const result = await eagerConnect();
    // Only undefined opens the picker. For a detected wallet, null means no connection and a wagmi result means success.
    if (result !== undefined) return { connected: !!result };

    // An early click can precede Ledger Live injection. Waiting here would delay the picker in ordinary browsers.
    return openModalAsync({ type: 'wallet' });
  }, [eagerConnect, openModalAsync]);
  return { startConnection };
};
