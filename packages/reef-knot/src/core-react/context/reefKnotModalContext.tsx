import React, {
  ReactNode,
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocalStorage } from '../helpers/useLocalStorage';
import { LS_KEY_TERMS_ACCEPTANCE } from '../constants';
import type { EIP6963ProviderDetail } from '../eip6963';
import { useConnectionLifecycleStore } from '../connectionLifecycle';

/// MODAL STATE

export type RequirementsData = {
  kind?: 'no-wallets';
  icon?: ReactNode;
  title?: string;
  text?: ReactNode;
};

type EIP6963ModalData = {
  providers: readonly EIP6963ProviderDetail[];
  onSelect: (provider: EIP6963ProviderDetail) => void | Promise<void>;
};

export type ModalTypes =
  | {
      type: 'wallet' | 'ledger';
      props?: undefined;
    }
  | {
      type: 'eager';
      props: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        tryConnection: () => Promise<any>;
        initialError?: Error;
        walletId?: string;
        source?: 'auto' | 'manual';
      };
    }
  | {
      type: 'requirements';
      props: RequirementsData;
    }
  | {
      type: 'eip6963';
      props: EIP6963ModalData;
    };

export type ModalResult = {
  /** False when the screen closed without a wallet connection. */
  connected: boolean;
};

export type ModalStateEntry = {
  onClose: (props: ModalResult) => void;
} & ModalTypes;

type ModalOpenParams = {
  onClose?: (props: ModalResult) => void;
} & ModalTypes;

type AsyncModalOpenParams = Omit<ModalOpenParams, 'onClose'>;

export type ReefKnotModalContextValue = {
  openModal: (params: ModalOpenParams) => void;
  openModalAsync: (params: AsyncModalOpenParams) => Promise<ModalResult>;
  forceCloseAllModals: () => void;
  closeModal: (result: ModalResult) => void;
  /** Removes the top screen. The screen below becomes active again. */
  goBack: () => void;
  modalStack: ModalStateEntry[];
  currentModal: ModalStateEntry | undefined;
  termsChecked: boolean;
  setTermsChecked: (isChecked: boolean) => void;
};

const NOOP = () => {};

export const ReefKnotModalContext =
  createContext<ReefKnotModalContextValue | null>(null);
ReefKnotModalContext.displayName = 'ReefKnotModalContext';

export const ReefKnotModalContextProvider = ({
  children,
}: React.PropsWithChildren) => {
  const [termsChecked, saveTermsChecked] = useLocalStorage(
    LS_KEY_TERMS_ACCEPTANCE,
    false,
  );
  const [modalStack, updateModalStack] = useState<ModalStateEntry[]>([]);
  const modalStackRef = useRef<ModalStateEntry[]>([]);
  const lifecycle = useConnectionLifecycleStore();
  const termsRef = useRef(termsChecked);
  const setTermsChecked = useCallback(
    (checked: boolean) => {
      saveTermsChecked(checked);
      termsRef.current = checked;
      lifecycle?.setScreen(modalStackRef.current, checked);
    },
    [lifecycle, saveTermsChecked],
  );
  useEffect(() => {
    termsRef.current = termsChecked;
    lifecycle?.setScreen(modalStackRef.current, termsChecked);
  }, [lifecycle, termsChecked]);
  const stableCallbacks = useMemo(() => {
    const setStack = (next: ModalStateEntry[], connected = false) => {
      modalStackRef.current = next;
      updateModalStack(next);
      lifecycle?.setScreen(next, termsRef.current, connected);
    };
    const closeModal = (result: ModalResult) => {
      const old = modalStackRef.current;
      const modal = old[old.length - 1];
      const next = old.slice(0, -1);

      setStack(next, result.connected);
      modal?.onClose(result);
    };
    return {
      openModal: ({ onClose = NOOP, ...props }: ModalOpenParams) => {
        const next = [...modalStackRef.current, { ...props, onClose }];

        setStack(next);
      },
      openModalAsync: async (params: AsyncModalOpenParams) => {
        return new Promise<ModalResult>((resolve) => {
          const next = [
            ...modalStackRef.current,
            // Omit does not preserve the discriminated union in AsyncModalOpenParams.
            {
              type: params.type,
              props: params.props,
              onClose: resolve,
            } as ModalStateEntry,
          ];

          setStack(next);
        });
      },
      closeModal,
      goBack: () => closeModal({ connected: false }),
      forceCloseAllModals: () => {
        const old = modalStackRef.current;

        setStack([]);
        for (let i = old.length - 1; i >= 0; i -= 1) {
          old[i]?.onClose({ connected: false });
        }
      },
    };
  }, [lifecycle]);

  const contextValue = useMemo(
    () => ({
      modalStack,
      currentModal: modalStack[modalStack.length - 1],
      termsChecked,
      setTermsChecked,
      ...stableCallbacks,
    }),
    [stableCallbacks, termsChecked, modalStack, setTermsChecked],
  );
  return (
    <ReefKnotModalContext.Provider value={contextValue}>
      {children}
    </ReefKnotModalContext.Provider>
  );
};
