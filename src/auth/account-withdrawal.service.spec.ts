import {
  isV2OrderInProgress,
  isWithdrawalAvailable,
} from './account-withdrawal.service';

describe('isWithdrawalAvailable', () => {
  it('is closed before 2026-12-30 00:00 KST', () => {
    expect(isWithdrawalAvailable(new Date('2026-12-29T23:59:59+09:00'))).toBe(
      false,
    );
  });

  it('opens at 2026-12-30 00:00 KST', () => {
    expect(isWithdrawalAvailable(new Date('2026-12-30T00:00:00+09:00'))).toBe(
      true,
    );
  });
});

describe('isV2OrderInProgress', () => {
  const order = (
    order_status: string,
    payment_status: string,
    fulfillment_status: string,
  ) => ({ order_status, payment_status, fulfillment_status });

  it('blocks paid orders that are not fulfilled yet', () => {
    expect(
      isV2OrderInProgress(order('CONFIRMED', 'CAPTURED', 'UNFULFILLED')),
    ).toBe(true);
    expect(
      isV2OrderInProgress(order('CONFIRMED', 'AUTHORIZED', 'UNFULFILLED')),
    ).toBe(true);
  });

  it('blocks orders waiting for payment', () => {
    expect(
      isV2OrderInProgress(order('PENDING', 'PENDING', 'UNFULFILLED')),
    ).toBe(true);
  });

  it('allows fulfilled, canceled, refunded and failed orders', () => {
    expect(
      isV2OrderInProgress(order('CONFIRMED', 'CAPTURED', 'FULFILLED')),
    ).toBe(false);
    expect(
      isV2OrderInProgress(order('CONFIRMED', 'REFUNDED', 'UNFULFILLED')),
    ).toBe(false);
    expect(isV2OrderInProgress(order('CANCELED', 'CANCELED', 'CANCELED'))).toBe(
      false,
    );
    expect(
      isV2OrderInProgress(order('COMPLETED', 'CAPTURED', 'FULFILLED')),
    ).toBe(false);
    expect(isV2OrderInProgress(order('PENDING', 'FAILED', 'UNFULFILLED'))).toBe(
      false,
    );
  });
});
