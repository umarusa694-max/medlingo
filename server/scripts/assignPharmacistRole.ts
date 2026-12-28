import dotenv from 'dotenv';
dotenv.config();

import { getAuth } from 'firebase-admin/auth';
import { userService } from '../services/userService.js';
import { auditService } from '../services/auditService.js';
import { getFirebaseAdminApp } from '../middleware/auth.js';

/**
 * Trusted Administrative CLI Tool for Pharmacist Role Assignment.
 * Usage:
 *   npx tsx server/scripts/assignPharmacistRole.ts <uid> --verified-license
 *
 * Security: Never exposed via HTTP routes. Requires local server/admin access
 * and explicit --verified-license confirmation flag.
 */
async function main() {
  const args = process.argv.slice(2);
  const uid = args[0]?.trim();
  const hasLicenseFlag = args.includes('--verified-license');
  const hasRevokeFlag = args.includes('--revoke');

  if (!uid || (!hasLicenseFlag && !hasRevokeFlag) || (hasLicenseFlag && hasRevokeFlag)) {
    console.error(
      'Usage:\n' +
        '  npx tsx server/scripts/assignPharmacistRole.ts <firebase_uid> --verified-license\n' +
        '  npx tsx server/scripts/assignPharmacistRole.ts <firebase_uid> --revoke'
    );
    process.exit(1);
  }

  const adminApp = getFirebaseAdminApp();

  if (hasRevokeFlag) {
    const updated = userService.revokePharmacistRole(uid);
    if (adminApp) {
      await getAuth(adminApp).setCustomUserClaims(uid, {});
      await getAuth(adminApp).revokeRefreshTokens(uid);
      console.log(`[Admin] Revoked Firebase pharmacist claims & refresh tokens for ${uid}`);
    }
    auditService.log({
      actorUid: 'cli-admin',
      actorRole: 'admin',
      action: 'revoke_pharmacist_role',
      resourceType: 'user',
      resourceId: uid,
      outcome: 'success',
      ipAddress: 'localhost',
      metadata: { licenseRevoked: true },
    });
    console.log(`[Admin] Successfully revoked pharmacist license for ${updated.uid} (${updated.displayName}).`);
    return;
  }

  const updated = userService.assignPharmacistRole(uid);

  if (adminApp) {
    await getAuth(adminApp).setCustomUserClaims(uid, { role: 'pharmacist' });
    console.log(`[Admin] Updated Firebase custom claims for ${uid} -> role: pharmacist`);
  } else {
    console.warn('[Admin] Firebase Admin SDK not configured; updated local SQLite role only.');
  }

  auditService.log({
    actorUid: 'cli-admin',
    actorRole: 'admin',
    action: 'assign_pharmacist_role',
    resourceType: 'user',
    resourceId: uid,
    outcome: 'success',
    ipAddress: 'localhost',
    metadata: { verifiedLicense: true },
  });

  console.log(`[Admin] Successfully assigned 'pharmacist' role to ${updated.uid} (${updated.displayName}).`);
}

main().catch((err) => {
  console.error('[Admin] Error:', err?.message || err);
  process.exit(1);
});
