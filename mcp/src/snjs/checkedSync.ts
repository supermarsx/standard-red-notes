// Pinned SNJS can resolve sync() after a failed HTTP operation. In that case
// SyncOpStatus retains the error until the next successful server response.
export async function checkedSync(sync: any, sourceDescription: string) {
  // When the frequency guard is full SNJS defers until another sync runs.
  // Waiting for that while holding the bridge mutex would block that very sync.
  if (sync.syncFrequencyGuard?.isSyncCallsThresholdReachedThisMinute?.())
    throw new Error("Sync rate limit reached. Wait before refreshing.");
  if (sync.clientLocked) throw new Error("Sync is locked.");
  const result = await sync.sync({ sourceDescription, awaitAll: true });
  const status = sync.getSyncStatus?.();
  if (
    status?.hasError?.() ||
    status?.error ||
    result?.error ||
    result?.successful === false
  )
    throw new Error("SNJS sync failed.", {
      cause: status?.error ?? result?.error,
    });
}
