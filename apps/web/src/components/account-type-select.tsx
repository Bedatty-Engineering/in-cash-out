'use client';

import { ACCOUNT_TYPES, type AccountBalanceClass } from '../lib/account-type';
import { useLanguage } from './language-provider';

interface AccountTypeSelectProps {
  readonly defaultValue?: string;
  readonly name?: string;
  readonly compatibleWithBalanceClass?: AccountBalanceClass;
}

export function AccountTypeSelect({ defaultValue = '', name = 'type', compatibleWithBalanceClass }: AccountTypeSelectProps) {
  const { t } = useLanguage();
  const options = compatibleWithBalanceClass === undefined
    ? ACCOUNT_TYPES
    : ACCOUNT_TYPES.filter((accountType) => accountType.balanceClass === compatibleWithBalanceClass);

  return (
    <select defaultValue={defaultValue} name={name} required>
      <option disabled value="">{t('Select an account type')}</option>
      {!ACCOUNT_TYPES.some((accountType) => accountType.value === defaultValue) && defaultValue.length > 0 ? <option value={defaultValue}>{defaultValue}</option> : null}
      {options.map((accountType) => <option key={accountType.value} value={accountType.value}>{t(accountType.label)}</option>)}
    </select>
  );
}
