import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { InvestmentManager, buildInvestmentMovement, investmentAuditAction, investmentLedgerRefreshStatus, investmentLedgerStaleLabel, nextInvestmentDay, parseInvestmentCents, parseOpeningCents } from '../../src/components/investment-manager.js';
import { LanguageProvider } from '../../src/components/language-provider.js';
import { translate } from '../../src/lib/language.js';

const householdId = '10000000-0000-4000-8000-000000000001';

describe('Investment manager', () => {
  it('keeps investment entry out of the ledger view and moves its explanation into help', () => {
    const markup = renderToStaticMarkup(<InvestmentManager householdId={householdId} />);
    expect(markup).toContain('Consolidated investment balance');
    expect(markup).toContain('aria-label="About investment balance"');
    expect(markup).toContain('role="tooltip"');
    expect(markup).toContain('total of completed investment movements');
    expect(markup).not.toContain('investment-entry');
    expect(markup).not.toContain('class="resource-form"');
    expect(markup).not.toContain('No actual investment movements yet');
  });

  it('localizes the balance help without asking for a starting balance', () => {
    const markup = renderToStaticMarkup(<LanguageProvider initialLanguage="pt-BR"><InvestmentManager householdId={householdId} /></LanguageProvider>);
    expect(markup).toContain('Saldo consolidado dos investimentos');
    expect(markup).toContain('aria-label="Sobre o saldo de investimentos"');
    expect(markup).not.toContain('Salvar saldo inicial');
    expect(markup).not.toContain('Definir saldo inicial');
    expect(markup).not.toContain('class="resource-form"');
  });
});

describe('Investment entry rules', () => {
  it('starts the date control after the immutable opening, including month and year boundaries', () => {
    expect(nextInvestmentDay('2026-01-31')).toBe('2026-02-01');
    expect(nextInvestmentDay('2026-12-31')).toBe('2027-01-01');
  });

  it('names the two investment audit actions explicitly', () => {
    expect(investmentAuditAction('INSERT')).toBe('Created');
    expect(investmentAuditAction('UPDATE')).toBe('Updated');
    expect(investmentAuditAction('unknown')).toBe('Audit event');
    expect(translate(investmentAuditAction('INSERT'), 'pt-BR')).toBe('Criado');
    expect(translate(investmentAuditAction('UPDATE'), 'pt-BR')).toBe('Atualizado');
  });
  it('accepts zero opening and exact cents, rejecting unsafe or imprecise values', () => {
    expect(parseOpeningCents('0.00')).toBe(0);
    expect(parseOpeningCents('0,00', 'pt-BR')).toBe(0);
    expect(parseOpeningCents('10000.00', 'pt-BR')).toBe(1_000_000);
    expect(parseInvestmentCents('10000.00', false, 'pt-BR')).toBe(1_000_000);
    expect(parseInvestmentCents('12.34', false)).toBe(1234);
    expect(parseInvestmentCents('-12.34', true)).toBe(-1234);
    expect(parseInvestmentCents('1.234', true)).toBeUndefined();
    expect(parseInvestmentCents('90071992547409.92', true)).toBeUndefined();
  });

  it('parses decimal separators according to the selected language and rejects mixed separators', () => {
    expect(parseInvestmentCents('12,34', false, 'pt-BR')).toBe(1234);
    expect(parseInvestmentCents('-12,34', true, 'pt-BR')).toBe(-1234);
    expect(parseInvestmentCents('12.34', false, 'en')).toBe(1234);
    expect(parseInvestmentCents('12.3', false, 'pt-BR')).toBeUndefined();
    expect(parseInvestmentCents('12,34', false, 'en')).toBeUndefined();
    expect(parseInvestmentCents('1.234,56', false, 'pt-BR')).toBeUndefined();
    expect(parseInvestmentCents('1,234.56', false, 'en')).toBeUndefined();
    expect(buildInvestmentMovement({ householdId, kind: 'contribution', movementDate: '2026-01-01', amount: '12,34', investmentName: 'Treasury bond', institutionName: 'XP', accountId: 'account-1' }, 'pt-BR')).toMatchObject({ amountCents: 1234, institutionName: 'XP' });
  });

  it('marks previously loaded investment data stale after a failed refresh', () => {
    expect(investmentLedgerRefreshStatus(false, true)).toBe('fresh');
    expect(investmentLedgerRefreshStatus(true, true)).toBe('stale');
    expect(investmentLedgerRefreshStatus(true, false)).toBe('fresh');
    expect(investmentLedgerStaleLabel('en')).toBe('Displayed investment data may be out of date.');
    expect(investmentLedgerStaleLabel('pt-BR')).toBe('Os dados de investimentos exibidos podem estar desatualizados.');
  });

  it('requires a named product and source account only for contributions', () => {
    expect(buildInvestmentMovement({ householdId, kind: 'contribution', movementDate: '2026-01-02', amount: '10.25', reason: 'Deposit', investmentName: 'Treasury bond', institutionName: 'XP', accountId: 'account-1' })).toEqual({
      householdId, kind: 'contribution', movementDate: '2026-01-02', amountCents: 1025, reason: 'Deposit', investmentName: 'Treasury bond', institutionName: 'XP', sourceAccountId: 'account-1',
    });
    expect(buildInvestmentMovement({ householdId, kind: 'contribution', movementDate: '2026-01-02', amount: '10', investmentName: '', institutionName: 'XP', accountId: 'account-1' })).toMatchObject({ field: 'investmentName' });
  });

  it('allows planned investment movements without applying them to an account yet', () => {
    expect(buildInvestmentMovement({ householdId, kind: 'contribution', movementDate: '2026-01-02', amount: '10.25', investmentName: 'Treasury bond', institutionName: 'XP', accountId: '', status: 'planned' })).toEqual({
      householdId, kind: 'contribution', movementDate: '2026-01-02', amountCents: 1025, reason: 'Investment application: Treasury bond — XP', investmentName: 'Treasury bond', institutionName: 'XP', status: 'planned',
    });
  });

  it('requires a destination account for withdrawals without a product name', () => {
    expect(buildInvestmentMovement({ householdId, kind: 'withdrawal', movementDate: '2026-01-02', amount: '4.50', investmentName: 'Treasury', institutionName: 'XP', accountId: 'account-2' })).toEqual({
      householdId, kind: 'withdrawal', movementDate: '2026-01-02', amountCents: 450, reason: 'Investment withdrawal: Treasury — XP', investmentName: 'Treasury', institutionName: 'XP', destinationAccountId: 'account-2',
    });
    expect(buildInvestmentMovement({ householdId, kind: 'withdrawal', movementDate: '2026-01-02', amount: '4.50', investmentName: 'Treasury', institutionName: 'XP', accountId: '' })).toMatchObject({ field: 'accountId' });
  });

  it('accepts signed valuation adjustments without account or product', () => {
    expect(buildInvestmentMovement({ householdId, kind: 'valuation_adjustment', movementDate: '2026-01-02', amount: '-1.25', reason: 'Correction', investmentName: '', institutionName: '', accountId: '' })).toEqual({
      householdId, kind: 'valuation_adjustment', movementDate: '2026-01-02', amountCents: -125, reason: 'Correction',
    });
    expect(buildInvestmentMovement({ householdId, kind: 'valuation_adjustment', movementDate: '2026-01-01', amount: '1', reason: 'Correction', investmentName: '', institutionName: '', accountId: '' })).toMatchObject({ amountCents: 100 });
  });

  it('requires exact cents and supplies internal descriptions automatically', () => {
    expect(buildInvestmentMovement({ householdId, kind: 'valuation_adjustment', movementDate: '2026-01-02', amount: '0', reason: 'Correction', investmentName: '', institutionName: '', accountId: '' })).toMatchObject({ field: 'amount' });
    expect(buildInvestmentMovement({ householdId, kind: 'valuation_adjustment', movementDate: '2026-01-02', amount: '1', investmentName: '', institutionName: '', accountId: '' })).toMatchObject({ reason: 'Investment valuation adjustment' });
  });
});
