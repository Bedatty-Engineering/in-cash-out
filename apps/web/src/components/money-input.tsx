'use client';

import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';

type NativeInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'defaultValue' | 'inputMode' | 'name' | 'onBlur' | 'onChange' | 'onFocus' | 'type' | 'value'>;

interface MoneyInputProps extends NativeInputProps {
  readonly allowNegative?: boolean;
  readonly defaultAmountCents?: number;
  readonly defaultValue?: string;
  readonly emptyAsZero?: boolean;
  readonly name: string;
  readonly onAmountCentsChange?: (amountCents: number | undefined) => void;
  readonly valueCents?: number | null;
}

export function parseBrlAmountCents(value: string, allowNegative = false): number | undefined {
  let normalized = value.trim().replace(/^R\$\s*/u, '').replace(/\s/g, '');
  if (normalized === '') return undefined;
  let sign = 1;
  if (normalized.startsWith('-') || normalized.startsWith('+')) {
    if (normalized.startsWith('-')) sign = -1;
    normalized = normalized.slice(1);
  }
  if (sign < 0 && !allowNegative) return undefined;

  const comma = normalized.lastIndexOf(',');
  const dot = normalized.lastIndexOf('.');
  let whole = normalized;
  let fraction = '';
  if (comma >= 0 && dot >= 0) {
    const decimalSeparator = comma > dot ? ',' : '.';
    const groupingSeparator = decimalSeparator === ',' ? '.' : ',';
    const decimalIndex = Math.max(comma, dot);
    whole = normalized.slice(0, decimalIndex).split(groupingSeparator).join('');
    fraction = normalized.slice(decimalIndex + 1);
    if (normalized.slice(decimalIndex + 1).includes(groupingSeparator)) return undefined;
  } else if (comma >= 0) {
    if (normalized.indexOf(',') !== comma) return undefined;
    whole = normalized.slice(0, comma);
    fraction = normalized.slice(comma + 1);
  } else if (dot >= 0) {
    if (normalized.indexOf('.') !== dot) {
      if (!/^\d{1,3}(?:\.\d{3})+$/.test(normalized)) return undefined;
      whole = normalized.split('.').join('');
    } else {
      const trailing = normalized.length - dot - 1;
      if (trailing === 3 && /^\d{1,3}(?:\.\d{3})+$/.test(normalized)) {
        whole = normalized.split('.').join('');
      } else {
        whole = normalized.slice(0, dot);
        fraction = normalized.slice(dot + 1);
      }
    }
  }
  if (!/^\d+$/.test(whole) || (fraction !== '' && !/^\d{1,2}$/.test(fraction))) return undefined;
  const cents = (Number(whole) * 100 + Number(fraction.padEnd(2, '0'))) * sign;
  return Number.isSafeInteger(cents) ? cents : undefined;
}

export function formatBrlInput(amountCents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(amountCents / 100);
}

function decimalDraft(amountCents: number): string {
  const sign = amountCents < 0 ? '-' : '';
  const absolute = Math.abs(amountCents);
  return `${sign}${Math.floor(absolute / 100)},${String(absolute % 100).padStart(2, '0')}`;
}

function decimalFormValue(amountCents: number | undefined): string {
  if (amountCents === undefined) return '';
  const sign = amountCents < 0 ? '-' : '';
  const absolute = Math.abs(amountCents);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

export function MoneyInput({ allowNegative = false, defaultAmountCents, defaultValue, emptyAsZero = false, name, onAmountCentsChange, valueCents, ...inputProps }: MoneyInputProps) {
  const initialAmountCents = defaultAmountCents ?? (defaultValue === undefined ? undefined : parseBrlAmountCents(defaultValue, allowNegative));
  const [internalAmountCents, setInternalAmountCents] = useState<number | undefined>(initialAmountCents);
  const amountCents = valueCents === undefined ? internalAmountCents : valueCents ?? undefined;
  const [draft, setDraft] = useState(initialAmountCents === undefined ? '' : decimalDraft(initialAmountCents));
  const [editing, setEditing] = useState(false);
  const hiddenInputRef = useRef<HTMLInputElement>(null);
  const visibleValue = editing ? draft : amountCents === undefined ? draft : formatBrlInput(amountCents);

  useEffect(() => {
    const form = hiddenInputRef.current?.form;
    if (form === null || form === undefined) return;
    function resetToInitialValue() {
      setInternalAmountCents(initialAmountCents);
      setDraft(initialAmountCents === undefined ? '' : decimalDraft(initialAmountCents));
      setEditing(false);
      onAmountCentsChange?.(initialAmountCents);
    }
    form.addEventListener('reset', resetToInitialValue);
    return () => form.removeEventListener('reset', resetToInitialValue);
  }, [initialAmountCents, onAmountCentsChange]);

  return <>
    <input {...inputProps} className={`money-input ${inputProps.className ?? ''}`.trim()} inputMode="decimal" onBlur={() => {
      setEditing(false);
      if (draft.trim() === '' && emptyAsZero) {
        setInternalAmountCents(0);
        setDraft('');
        onAmountCentsChange?.(0);
      }
    }} onChange={(event) => {
      const nextDraft = event.currentTarget.value;
      const nextAmount = parseBrlAmountCents(nextDraft, allowNegative);
      setDraft(nextDraft);
      setInternalAmountCents(nextAmount);
      onAmountCentsChange?.(nextAmount);
    }} onFocus={() => {
      setEditing(true);
      setDraft(amountCents === undefined ? '' : decimalDraft(amountCents));
    }} type="text" value={visibleValue} />
    <input name={name} ref={hiddenInputRef} type="hidden" value={decimalFormValue(amountCents)} />
  </>;
}
