import { notFound } from 'next/navigation';
import PersonalLibraryPage from '@/components/PersonalLibraryPage';

export default async function MyPage({
  params,
}: {
  params: Promise<{ view: string }>;
}) {
  const { view } = await params;
  if (!['favorites', 'history', 'watch-later'].includes(view)) notFound();
  return <PersonalLibraryPage view={view} />;
}
