export const primaryNavigationItems = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/transactions', label: 'Transactions' },
  { href: '/household', label: 'Household' },
] as const;

export const transactionNavigationItems = [
  { href: '/transactions', label: 'Transactions' },
  { href: '/recurrences', label: 'Recurring' },
  { href: '/installments', label: 'Installments' },
] as const;

export function isTransactionWorkspacePath(pathname: string | null): boolean {
  if (pathname === null) return false;
  return transactionNavigationItems.map(({ href }) => href)
    .some((href) => pathname === href || pathname.startsWith(`${href}/`));
}
