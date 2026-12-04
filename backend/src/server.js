import app from './app.js';
import { connectDB } from './config/db.js';
import { env, validateEnv } from './config/env.js';
import { ensureUploadDirectories } from './utils/fileStorage.js';
import { ensureSeedStaff, ensureSeedSuperAdmin } from './utils/seedAdmin.js';

async function startServer() {
  validateEnv();
  await ensureUploadDirectories();
  await connectDB();

  let adminUser = null;
  if (env.autoSeedAdmin) {
    const seedRes = await ensureSeedSuperAdmin();
    adminUser = seedRes.user;
    if (seedRes.created) {
      console.log(`Initial Super Admin seeded: ${seedRes.user.email}`);
    }
  }

  if (env.autoSeedStaff) {
    const staffSeedRes = await ensureSeedStaff(adminUser?._id || null);
    if (staffSeedRes.createdCount > 0) {
      console.log(
        `Initial Staff seeded: ${staffSeedRes.staff.map((s) => s.email).join(', ')}`
      );
    }
  }

  app.listen(env.port, () => {
    console.log(`DocVault backend server listening on http://localhost:${env.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
