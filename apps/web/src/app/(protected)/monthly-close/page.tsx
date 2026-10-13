import { redirect } from 'next/navigation';

export default function MonthlyClosePage(): never {
  redirect('/dashboard');
}
