import { describe, expect, it, vi } from 'vitest';
import { UnsupportedProviderMethodError, type EIP1193Provider } from 'viem';
import { withUnsupportedMethodsGuard } from '../guard';
import { FakeInjectedProvider } from './fake-injected-provider';

const setup = () => {
  const provider = new FakeInjectedProvider({ eth_chainId: () => '0x1' });
  const guarded = withUnsupportedMethodsGuard(
    provider as unknown as EIP1193Provider,
  );
  return { provider, guarded };
};

describe('withUnsupportedMethodsGuard', () => {
  it.each([
    'wallet_getCapabilities',
    'wallet_sendCalls',
    'wallet_watchAsset',
    'wallet_revokePermissions',
  ])('rejects %s without a call to the provider', async (method) => {
    const { provider, guarded } = setup();
    await expect(guarded.request({ method } as never)).rejects.toBeInstanceOf(
      UnsupportedProviderMethodError,
    );
    await expect(guarded.request({ method } as never)).rejects.toMatchObject({
      code: 4200,
    });
    expect(provider.calls).toEqual([]);
  });

  it('passes other methods to the provider', async () => {
    const { provider, guarded } = setup();
    await expect(guarded.request({ method: 'eth_chainId' })).resolves.toBe(
      '0x1',
    );
    expect(provider.calls).toEqual([{ method: 'eth_chainId' }]);
  });

  it('keeps the provider flags and events', () => {
    const { provider, guarded } = setup();
    const listener = vi.fn();
    expect((guarded as unknown as FakeInjectedProvider).isLedgerLive).toBe(
      true,
    );

    guarded.on('chainChanged', listener);
    provider.emit('chainChanged', '0xa');
    expect(listener).toHaveBeenCalledWith('0xa');

    guarded.removeListener('chainChanged', listener);
    expect(provider.listenerCount('chainChanged')).toBe(0);
  });

  it('returns the same wrapper for the same provider', () => {
    const { provider, guarded } = setup();
    expect(
      withUnsupportedMethodsGuard(provider as unknown as EIP1193Provider),
    ).toBe(guarded);
  });
});
