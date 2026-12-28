import dotenv from 'dotenv';
dotenv.config();

import { createApp } from './server/app.js';
import { aiProvider } from './server/providers/aiProvider.js';
import { db } from './server/db/database.js';
import { migrateLegacyHistory } from './server/db/migrateLegacyHistory.js';
import { isFirebaseAdminConfigured } from './server/middleware/auth.js';

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '127.0.0.1';

// Run repeatable, non-destructive legacy history.json migration into quarantine table
try {
  const migration = migrateLegacyHistory(db);
  if (migration.sourceExists) {
    console.log(
      `[DB Migration] Legacy history.json checked: ${migration.totalRead} record(s), ${migration.quarantinedCount} newly quarantined, ${migration.skippedAlreadyMigrated} already migrated.`
    );
  }
} catch (migErr: any) {
  console.warn('[DB Migration] Legacy migration warning:', migErr?.message || migErr);
}

const app = createApp();

// Process-level crash guards
process.on('uncaughtException', (err) => {
  console.error('[Server Uncaught Exception]:', err?.message || err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Server Unhandled Rejection]:', reason);
});

// Start Server bound to localhost by default
app.listen(Number(PORT), HOST, () => {
  const status = aiProvider.getStatus();
  console.log(`=======================================================`);
  console.log(` MedLingo AI Server Running on http://${HOST}:${PORT}`);
  console.log(` Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(` Firebase Admin Auth: ${isFirebaseAdminConfigured() ? 'Configured ✅' : 'Missing ⚠️ (Protected routes locked)'}`);
  console.log(` 1. Primary AI (Gemini): ${status.geminiConfigured ? 'Configured ✅' : 'Missing ⚠️'}`);
  console.log(` 2. Secondary Fallback (OpenRouter): ${status.openrouterConfigured ? 'Configured ✅' : 'Missing ⚠️'}`);
  console.log(` 3. Final Fallback (Grok/xAI): ${status.grokConfigured ? 'Configured ⚠️' : 'Missing ⚠️'}`);
  console.log(`=======================================================`);
});
