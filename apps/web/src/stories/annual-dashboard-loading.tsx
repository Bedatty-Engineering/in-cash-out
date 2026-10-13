import { useLanguage } from '../components/language-provider';
import { LoadingIndicator } from '../components/loading-indicator';

export function AnnualDashboardLoadingStory() {
  const { t } = useLanguage();
  return <main className="content"><LoadingIndicator label={t('Loading your dashboard…')} size="section" /></main>;
}
