import { api } from './api';
import { offlineVault } from './offlineVault';

export interface OfflineSyncReport {
  checkedCount: number;
  updatedTimestamps: number;
  markedStaleIds: string[];
  removedIds: string[];
}

/**
 * Reconnection reconciliation:
 * Validates every locally saved offline record against authoritative backend status, ownership, and version.
 * - Removes unauthorized (401/403), deleted (404), rejected, or unverified records immediately.
 * - Marks outdated local versions as stale so patients never mistake outdated instructions as current.
 * - Refreshes sync timestamps only when server record matches exact verified version.
 */
export async function reconcileOfflineVaultOnReconnect(uid: string): Promise<OfflineSyncReport> {
  const savedMeta = await offlineVault.listSavedMetaForUid(uid);
  const report: OfflineSyncReport = {
    checkedCount: savedMeta.length,
    updatedTimestamps: 0,
    markedStaleIds: [],
    removedIds: [],
  };

  if (savedMeta.length === 0) return report;

  for (const item of savedMeta) {
    try {
      const res = await api.getPrescriptionById(item.prescriptionId);
      if (res.status === 401 || res.status === 403 || res.status === 404 || !res.success || !res.data) {
        await offlineVault.deleteRecord(uid, item.prescriptionId);
        report.removedIds.push(item.prescriptionId);
        continue;
      }

      const serverRecord = res.data;
      if (serverRecord.verificationStatus !== 'verified' || serverRecord.analysis?.isUncertain) {
        await offlineVault.deleteRecord(uid, item.prescriptionId);
        report.removedIds.push(item.prescriptionId);
        continue;
      }

      const serverVersion = Number(serverRecord.reviewedVersion ?? 0);
      if (serverVersion !== Number(item.sourceVersion)) {
        await offlineVault.markRecordStale(
          uid,
          item.prescriptionId,
          `Prescription was updated on server (v${serverVersion} vs saved v${item.sourceVersion}). Re-save for offline to update.`
        );
        report.markedStaleIds.push(item.prescriptionId);
        continue;
      }

      await offlineVault.refreshSyncTimestamps(uid, item.prescriptionId);
      report.updatedTimestamps++;
    } catch {
      // Transient network error: do not falsely invalidate or confirm sync
    }
  }

  return report;
}
