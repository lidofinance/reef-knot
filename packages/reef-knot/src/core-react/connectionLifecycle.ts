/**
 * Store that tells the UI what Reef Knot does with the wallet.
 * Each ReefKnotProvider creates one store. React reads it with useSyncExternalStore.
 * Public behavior is described in docs/wallet-connection-lifecycle.md.
 */
import { createContext, useContext } from 'react';
import type { Config } from 'wagmi';
import type {
  ModalStateEntry,
  ModalTypes,
} from './context/reefKnotModalContext';
import {
  getConnectionErrorMessage,
  isUserRejectedError,
  toConnectionError,
} from './helpers/getConnectionErrorMessage';

/** An error and the message that the UI can show to the user. */
export type WalletConnectionFailure = Readonly<{
  error: Error;
  errorMessage: string;
}>;

/** Step of the automatic connection on page load. */
export type WalletAutoConnection =
  | Readonly<{ status: 'disabled' | 'checking' }>
  | Readonly<{
      status:
        | 'connecting'
        | 'waiting-for-provider'
        | 'reconnecting'
        | 'awaiting-user';
      /** A walletId from the wallet list, or the rdns of a wallet outside the list. */
      walletId: string;
    }>
  | Readonly<{ status: 'settled'; outcome: 'connected' | 'not-connected' }>
  | Readonly<{
      status: 'settled';
      outcome: 'failed';
      failure: WalletConnectionFailure;
    }>;

/** One try to connect one wallet. */
export type WalletConnectionAttempt = Readonly<{
  id: number;
  source: 'auto' | 'manual';
  walletId?: string;
  rdns?: string;
  /** `preparing`: no request went to the wallet yet. `connecting`: the wallet has the request. */
  stage: 'preparing' | 'connecting';
}>;

/** How an attempt ended. Only `rejected` and `failed` have a `failure`. */
export type WalletConnectionResult = Readonly<{
  attempt: WalletConnectionAttempt;
}> &
  (
    | Readonly<{ outcome: 'connected' | 'cancelled' | 'external' | 'skipped' }>
    | Readonly<{
        outcome: 'rejected' | 'failed';
        failure: WalletConnectionFailure;
      }>
  );

export type WalletConnectionLifecycle = Readonly<{
  autoConnection: WalletAutoConnection;
  /** True while the automatic connection runs and no session is connected. Use it for a placeholder. */
  isWalletResolving: boolean;
  /** A copy of the wagmi session status. */
  sessionStatus: Config['state']['status'];
  /** Type of the top modal screen. */
  screen: ModalTypes['type'] | null;
  /** True when the top screen asks for consent and the user did not give it. */
  needsTerms: boolean;
  /** True while a manual flow looks for an embedded wallet. */
  isCheckingWallets: boolean;
  checkFailure: WalletConnectionFailure | null;
  /** Attempts that did not finish. Usually there is zero or one. */
  attempts: readonly WalletConnectionAttempt[];
  /** Result of the last finished attempt. A new check or attempt clears it. */
  lastResult: WalletConnectionResult | null;
  isDisconnecting: boolean;
  disconnectFailure: WalletConnectionFailure | null;
  /** True while a check, an attempt, a disconnection or a wagmi (re)connection runs. */
  isBusy: boolean;
}>;

// The store calculates these fields. Callers cannot set them.
type DerivedField = 'isWalletResolving' | 'isBusy';
type LifecycleInput = Omit<WalletConnectionLifecycle, DerivedField>;

// Compute the derived fields again on every change, so they cannot go stale.
const withDerived = (input: LifecycleInput): WalletConnectionLifecycle => {
  const { status } = input.autoConnection;
  return {
    ...input,
    // During `awaiting-user`, the eager screen replaces the placeholder.
    isWalletResolving:
      input.sessionStatus !== 'connected' &&
      status !== 'disabled' &&
      status !== 'settled' &&
      status !== 'awaiting-user',
    isBusy:
      input.isCheckingWallets ||
      input.attempts.length > 0 ||
      input.isDisconnecting ||
      input.sessionStatus === 'connecting' ||
      input.sessionStatus === 'reconnecting',
  };
};

/** One state change. Listeners get the state before and after it. */
export type WalletConnectionLifecycleEvent = Readonly<{
  previous: WalletConnectionLifecycle;
  current: WalletConnectionLifecycle;
}>;

type Listener = (event: WalletConnectionLifecycleEvent) => void;
type AttemptTarget = Pick<
  WalletConnectionAttempt,
  'source' | 'walletId' | 'rdns'
>;
type AttemptOptions = {
  stage: WalletConnectionAttempt['stage'];
  /** True cancels the attempt when its modal screen closes. */
  scopedToScreen: boolean;
};
type Outcome = WalletConnectionResult['outcome'];

// Shallow comparison. `failure` is an object, so it matches only by reference.
const isSameAutoConnection = (
  a: WalletAutoConnection,
  b: WalletAutoConnection,
) => {
  const left: Record<string, unknown> = a;
  const right: Record<string, unknown> = b;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => left[key] === right[key])
  );
};

/**
 * Creates the store. ReefKnotProvider calls it one time.
 * @param autoConnect The `autoConnect` option. It sets the first `autoConnection` status.
 * @param chains Chains for the error messages.
 * @param sessionStatus The wagmi status when the store is created.
 */
export function createConnectionLifecycle(
  autoConnect: boolean,
  chains: Config['chains'] | undefined,
  sessionStatus: Config['state']['status'],
) {
  const input: LifecycleInput = {
    autoConnection: { status: autoConnect ? 'checking' : 'disabled' },
    sessionStatus: 'disconnected',
    screen: null,
    needsTerms: false,
    isCheckingWallets: false,
    checkFailure: null,
    attempts: [],
    lastResult: null,
    isDisconnecting: false,
    disconnectFailure: null,
  };
  // The server does not know the wagmi session. Use 'disconnected' on the server and
  // during hydration, so that the server HTML and the first client render are the same.
  const initial = withDerived(input);
  let state = withDerived({ ...input, sessionStatus });

  // The top modal entry. Keep the object, not only its type, to link attempts to it.
  let screen: ModalStateEntry | undefined;
  // Attempt id -> the screen that started it. When that screen closes, the attempt is cancelled.
  const attemptScreens = new Map<number, ModalStateEntry>();
  let attemptId = 0;
  // Counters, because checks and disconnections can overlap.
  // The flag becomes false only when the last one ends.
  let checking = 0;
  let disconnecting = 0;
  const listeners = new Set<Listener>();
  const events: WalletConnectionLifecycleEvent[] = [];

  function update(patch: Partial<LifecycleInput>) {
    const current = withDerived({ ...state, ...patch });
    const keys = Object.keys(current) as (keyof WalletConnectionLifecycle)[];
    // Keep the same object if no field changed.
    // useSyncExternalStore then does not render again.
    if (keys.every((key) => current[key] === state[key])) return;
    events.push({ previous: state, current });
    state = current;
    // Queue changes made by listeners to keep the event order.
    // Only the first call sends events. The loop also sends events that listeners add.
    if (events.length !== 1) return;
    for (const event of events) {
      // Copy the set. A listener can unsubscribe while the loop runs.
      for (const listener of [...listeners]) {
        try {
          listener(event);
        } catch (error) {
          // One broken listener must not stop the other listeners.
          console.error(error);
        }
      }
    }
    events.length = 0;
  }

  const failure = (error: unknown): WalletConnectionFailure => ({
    error: toConnectionError(error),
    errorMessage: getConnectionErrorMessage(error, chains),
  });

  function result(
    attempt: WalletConnectionAttempt,
    outcome: Outcome,
    error?: unknown,
  ): WalletConnectionResult {
    return outcome === 'failed' || outcome === 'rejected'
      ? { attempt, outcome, failure: failure(error) }
      : { attempt, outcome };
  }

  // An unknown or finished id does nothing. So an attempt can safely finish twice,
  // for example when abort cancels it and the connection fails later.
  function finishAttempt(
    id: number | undefined,
    outcome: Outcome,
    error?: unknown,
  ) {
    const attempt = state.attempts.find((entry) => entry.id === id);
    if (!attempt) return;
    attemptScreens.delete(attempt.id);
    update({
      attempts: state.attempts.filter((entry) => entry !== attempt),
      lastResult: result(attempt, outcome, error),
    });
  }

  return {
    getSnapshot: () => state,
    getServerSnapshot: () => initial,
    subscribe: (listener: Listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setAutoConnection(autoConnection: WalletAutoConnection) {
      // A new object with the same values must not send an event.
      if (isSameAutoConnection(autoConnection, state.autoConnection)) return;
      update({ autoConnection });
    },
    failAutoConnection(error: unknown) {
      update({
        autoConnection: {
          status: 'settled',
          outcome: 'failed',
          failure: failure(error),
        },
      });
    },
    setSession: (status: Config['state']['status']) =>
      update({ sessionStatus: status }),
    /**
     * The modal context calls this when the modal stack or the consent changes.
     * @param connected True when a screen closes because the wallet connected.
     * Then the attempts finish as `connected`, so do not cancel them here.
     */
    setScreen(
      stack: readonly ModalStateEntry[],
      termsChecked: boolean,
      connected = false,
    ) {
      screen = stack.at(-1);
      const needsTerms =
        !termsChecked &&
        (screen?.type === 'wallet' || screen?.type === 'eager');
      update({ screen: screen?.type ?? null, needsTerms });
      if (connected) return;
      // Cancel the attempts whose screen is not in the stack now.
      for (const [id, owner] of attemptScreens) {
        if (!stack.includes(owner)) finishAttempt(id, 'cancelled');
      }
    },
    /** Starts a check. Call the returned function when the check ends. */
    startChecking() {
      checking += 1;
      // A new check starts a new flow, so clear the old result and failure.
      update({ isCheckingWallets: true, checkFailure: null, lastResult: null });
      return (error?: { cause: unknown }) => {
        checking -= 1;
        update({
          isCheckingWallets: checking > 0,
          ...(error ? { checkFailure: failure(error.cause) } : {}),
        });
      };
    },
    /** Adds an attempt and returns its id. Pass the id to the other attempt methods. */
    startAttempt(
      target: AttemptTarget,
      { stage, scopedToScreen }: AttemptOptions,
    ) {
      const id = ++attemptId;
      if (scopedToScreen && screen) attemptScreens.set(id, screen);
      update({
        attempts: [...state.attempts, { ...target, id, stage }],
        lastResult: null,
      });
      return id;
    },
    /** Moves the attempt from `preparing` to `connecting`. A second call does nothing. */
    setConnecting(id: number | undefined) {
      const attempt = state.attempts.find((entry) => entry.id === id);
      if (!attempt || attempt.stage === 'connecting') return;
      update({
        attempts: state.attempts.map((entry) =>
          entry === attempt ? { ...entry, stage: 'connecting' } : entry,
        ),
      });
    },
    finishAttempt,
    /** Finishes the attempt as `rejected` if the user declined in the wallet, else as `failed`. */
    failAttempt(id: number | undefined, error: unknown) {
      finishAttempt(
        id,
        isUserRejectedError(error) ? 'rejected' : 'failed',
        error,
      );
    },
    startDisconnect() {
      disconnecting += 1;
      update({ isDisconnecting: true, disconnectFailure: null });
    },
    endDisconnect(error?: { cause: unknown }) {
      disconnecting -= 1;
      update({
        isDisconnecting: disconnecting > 0,
        ...(error ? { disconnectFailure: failure(error.cause) } : {}),
      });
    },
  };
}

// Null outside ReefKnotProvider. Each hook decides if it must throw.
export const ConnectionLifecycleContext = createContext<ReturnType<
  typeof createConnectionLifecycle
> | null>(null);

export const useConnectionLifecycleStore = () =>
  useContext(ConnectionLifecycleContext);
