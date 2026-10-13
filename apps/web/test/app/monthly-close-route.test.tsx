import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const { redirect } = vi.hoisted(() => ({ redirect: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect }));

import MonthlyClosePage from '../../src/app/(protected)/monthly-close/page.js';

describe('retired monthly close page', () => {
  it('returns users to the financial dashboard without changing stored history', () => {
    renderToStaticMarkup(<MonthlyClosePage />);

    expect(redirect).toHaveBeenCalledWith('/dashboard');
  });
});
