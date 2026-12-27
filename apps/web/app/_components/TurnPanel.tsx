'use client';

import QueueBoard from './QueueBoard';

/**
 * The page behind the code printed at the clinic's door.
 *
 * It is the same board the reception screen shows, and it is public: the code is printed, hung on the door, and
 * scanned by whoever walks past it. So this page never speaks to «you» — no «دورك», no «فاضل كذا قبلك». A patient's
 * own place is on the page of their booking, where the number and the follow-up code they already hold identify them.
 */
export default function TurnPanel({ branchId }: { branchId: string }) {
  return <QueueBoard branchId={branchId} mode="patient" />;
}
