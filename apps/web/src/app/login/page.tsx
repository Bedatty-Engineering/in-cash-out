import { LoginPageContent } from '../../components/login-page-content';

export default async function LoginPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly next?: string }>;
}) {
  const { next } = await searchParams;
  const nextPath = next?.startsWith('/') && !next.startsWith('//') ? next : '/';
  return <LoginPageContent nextPath={nextPath} />;
}
