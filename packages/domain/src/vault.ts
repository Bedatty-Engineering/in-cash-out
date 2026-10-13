export type VaultMovementStatus = 'planned' | 'completed' | 'cancelled' | 'reversed';
export type VaultMovementDirection = 'contribution' | 'withdrawal';

export interface VaultMovementAmount {
  readonly amountCents: number;
  readonly direction: VaultMovementDirection;
  readonly status: VaultMovementStatus;
}

export function calculateVaultBalanceCents(movements: readonly VaultMovementAmount[]): number {
  return movements.reduce((balance, movement) => {
    if (!Number.isSafeInteger(movement.amountCents) || movement.amountCents <= 0) {
      throw new RangeError('Vault movement amount must be a positive safe integer');
    }
    if (movement.status !== 'completed') return balance;
    const change = movement.direction === 'contribution' ? movement.amountCents : -movement.amountCents;
    const nextBalance = balance + change;
    if (!Number.isSafeInteger(nextBalance)) throw new RangeError('Vault balance exceeds the supported safe integer range');
    return nextBalance;
  }, 0);
}
