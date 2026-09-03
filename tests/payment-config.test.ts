import { describe, expect, it } from 'vitest';
import { config } from '../src/config';

describe('Arc Testnet native USDC payment configuration', () => {
  it('uses an 18-decimal native raw amount by default', () => {
    expect(config.paymentAmountUsdc).toBe('5');
    expect(config.paymentAmountRaw).toBe('5000000000000000000');
  });

  it('directs users to the official Circle faucet by default', () => {
    expect(config.faucetUrl).toBe('https://faucet.circle.com');
    expect(config.faucetAmountUsdc).toBe('20');
  });
});
