import type { Metadata } from 'next';
import QueueBoard from '../../_components/QueueBoard';

export const metadata: Metadata = {
  title: 'شاشة الانتظار',
  robots: { index: false, follow: false },
};

/**
 * The screen the clinic hangs at reception: one page, no navigation, large type, and a list that refreshes itself.
 * It is the same read the patient's phone does, so the wall and the phone can never disagree.
 */
export default async function QueueScreenPage({ params }: { params: Promise<{ branchId: string }> }) {
  const { branchId } = await params;
  return (
    <main className="queue-shell">
      <QueueBoard branchId={branchId} mode="screen" />
    </main>
  );
}
