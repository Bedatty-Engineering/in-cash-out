import type { Meta, StoryObj } from '@storybook/react-vite';
import { createElement } from 'react';

import { AnnualDashboardView } from '../components/annual-dashboard';
import { LanguageProvider } from '../components/language-provider';
import { annualStoryCases } from './annual-dashboard-fixtures';
import { AnnualDashboardLoadingStory } from './annual-dashboard-loading';

const meta: Meta<typeof AnnualDashboardView> = {
  title: 'Dashboard/Annual investments stock',
  component: AnnualDashboardView,
  parameters: { layout: 'fullscreen' },
  args: {
    filters: { responsibleParty: '', accountId: '', categoryId: '' },
    accounts: [],
    categories: [],
    onYearChange: () => undefined,
    onFilterChange: () => undefined,
  },
  render: (args) => createElement(LanguageProvider, null, createElement(AnnualDashboardView, args)),
};

export default meta;
type Story = StoryObj<typeof meta>;

function markedStory(label: string, args: NonNullable<Story['args']>): Story {
  return {
    args,
    render: (storyArgs) => createElement(LanguageProvider, null, createElement('div', null,
      createElement('p', { 'data-testid': 'annual-story-state-marker' }, label),
      createElement(AnnualDashboardView, storyArgs))),
  };
}

export const AllUnconfigured: Story = markedStory('Annual investment state: all months unconfigured', annualStoryCases.all_unconfigured);
export const PartialYear: Story = markedStory('Annual investment state: partial year configured', annualStoryCases.partial_year);
export const AllYearConfigured: Story = markedStory('Annual investment state: all year configured', annualStoryCases.all_year_configured);
export const LoadingOnly: Story = {
  args: annualStoryCases.loading_only,
  render: () => createElement(LanguageProvider, null, createElement('div', null,
    createElement('p', { 'data-testid': 'annual-story-state-marker' }, 'Loading dashboard state'),
    createElement(AnnualDashboardLoadingStory))),
};
