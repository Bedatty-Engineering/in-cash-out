'use client';

import { useEffect, useState } from 'react';

import { AccountsContent } from '../accounts/page';
import { IncomeContent } from '../income/page';
import { VaultContent } from '../vault/page';
import { FundPixManager } from '../../../components/fund-pix-manager';
import { InvestmentManager } from '../../../components/investment-manager';
import { FoodBudgetContent } from '../food/page';
import { useCurrentHouseholdId } from '../../../components/app-shell';
import { useLanguage } from '../../../components/language-provider';

export default function HouseholdPage() {
  const { t } = useLanguage();
  const householdId = useCurrentHouseholdId();
  const [activeArea, setActiveArea] = useState<'accounts' | 'income' | 'food' | 'reserve' | 'loans' | 'investments'>('accounts');

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('section') === 'food') setActiveArea('food');
  }, []);

  return (
    <main className="content household-content">
      <header className="page-heading">
        <div>
          <p className="panel-kicker">{t('Your household setup')}</p>
          <h1>{t('Household finances')}</h1>
          <p className="muted-copy">{t('Manage accounts, income, food resources, reserve, loans, and investments in one place.')}</p>
        </div>
      </header>
      <div className="household-section-switcher" role="group" aria-label={t('Household sections')}>
        <button aria-controls="household-accounts-panel" aria-pressed={activeArea === 'accounts'} onClick={() => setActiveArea('accounts')} type="button">{t('Accounts')}</button>
        <button aria-controls="household-income-panel" aria-pressed={activeArea === 'income'} onClick={() => setActiveArea('income')} type="button">{t('Income')}</button>
        <button aria-controls="household-food-panel" aria-pressed={activeArea === 'food'} onClick={() => setActiveArea('food')} type="button">{t('Food')}</button>
        <button aria-controls="household-reserve-panel" aria-pressed={activeArea === 'reserve'} onClick={() => setActiveArea('reserve')} type="button">{t('Vault')}</button>
        <button aria-controls="household-loans-panel" aria-pressed={activeArea === 'loans'} onClick={() => setActiveArea('loans')} type="button">{t('Loans & repayments')}</button>
        <button aria-controls="household-investments-panel" aria-pressed={activeArea === 'investments'} onClick={() => setActiveArea('investments')} type="button">{t('Investments')}</button>
      </div>
      <section className="household-area-panel" id="household-accounts-panel" hidden={activeArea !== 'accounts'} aria-labelledby="household-accounts-title">
        <header className="household-area-heading">
          <h2 id="household-accounts-title">{t('Accounts')}</h2>
        </header>
        <AccountsContent />
      </section>
      <section className="household-area-panel" id="household-income-panel" hidden={activeArea !== 'income'} aria-labelledby="household-income-title">
        <header className="household-area-heading"><h2 id="household-income-title">{t('Income')}</h2></header>
        <IncomeContent />
      </section>
      <section className="household-area-panel" id="household-food-panel" hidden={activeArea !== 'food'} aria-labelledby="household-food-title">
        <header className="household-area-heading"><h2 id="household-food-title">{t('Food')}</h2><p className="muted-copy">{t('Track the food allowance separately from salary and account balances.')}</p></header>
        <FoodBudgetContent />
      </section>
      <section className="household-area-panel" id="household-reserve-panel" hidden={activeArea !== 'reserve'} aria-labelledby="household-reserve-title">
        <header className="household-area-heading"><h2 id="household-reserve-title">{t('Vault')}</h2></header>
        <VaultContent />
      </section>
      <section className="household-area-panel" id="household-loans-panel" hidden={activeArea !== 'loans'} aria-labelledby="household-loans-title">
        <header className="household-area-heading"><h2 id="household-loans-title">{t('Loans & repayments')}</h2></header>
        {householdId === undefined ? null : <FundPixManager householdId={householdId} />}
      </section>
      <section className="household-area-panel" id="household-investments-panel" hidden={activeArea !== 'investments'} aria-labelledby="household-investments-title">
        <header className="household-area-heading"><h2 id="household-investments-title">{t('Investments')}</h2></header>
        {householdId === undefined ? null : <InvestmentManager householdId={householdId} />}
      </section>
    </main>
  );
}
