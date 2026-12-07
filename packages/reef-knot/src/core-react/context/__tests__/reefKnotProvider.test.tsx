import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReefKnotProvider } from '../reefKnotProvider';
import { useReefKnotContext } from '../../hooks/useReefKnotContext';
import type { ReefKnotProviderConfig } from '../../../types';

const mocks = vi.hoisted(() => ({
  onSettled: undefined as (() => void) | undefined,
}));
vi.mock('../../components/AutoConnect', () => ({
  AutoConnect: ({ onSettled }: { onSettled: () => void }) => {
    mocks.onSettled = onSettled;
    return null;
  },
}));
vi.mock('../reefKnotModalContext', () => ({
  ReefKnotModalContextProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}));

const seen: boolean[] = [];
function Reader() {
  seen.push(useReefKnotContext().isAutoConnecting);
  return null;
}
const config = (autoConnect: boolean) =>
  ({ autoConnect, walletDataList: [] }) as unknown as ReefKnotProviderConfig;

let root: Root;
let container: HTMLDivElement;
const render = (autoConnect: boolean) =>
  act(async () =>
    root.render(
      <ReefKnotProvider config={config(autoConnect)}>
        <Reader />
      </ReefKnotProvider>,
    ),
  );

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  seen.length = 0;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('ReefKnotProvider isAutoConnecting', () => {
  it('is true on the first render, false once auto-connect settles', async () => {
    await render(true);
    expect(seen[0]).toBe(true);
    await act(async () => mocks.onSettled?.());
    expect(seen.at(-1)).toBe(false);
  });
  it('is false on the first render when autoConnect is off', async () => {
    await render(false);
    expect(seen).toEqual([false]);
  });
});
