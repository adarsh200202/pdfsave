import { pathToFileURL } from 'url';
import { connectDB, disconnectDB } from '../config/db.js';
import { env, validateEnv } from '../config/env.js';
import User from '../models/User.js';

const DEFAULT_STAFF_PROFILES = [
  {
    name: 'Rahul Sharma',
    email: 'staff1@docvault.local',
    department: 'Operations',
    jobTitle: 'Operations Associate',
  },
  {
    name: 'Priya Verma',
    email: 'staff2@docvault.local',
    department: 'Compliance',
    jobTitle: 'Compliance Specialist',
  },
];

export async function ensureSeedSuperAdmin() {
  const existingAdmin = await User.findOne({ role: 'super_admin' });
  if (existingAdmin) {
    return { created: false, user: existingAdmin };
  }

  if (!env.adminSeedEmail || !env.adminSeedPassword) {
    return { created: false, user: null };
  }

  const passwordHash = await User.hashPassword(env.adminSeedPassword);
  try {
    const admin = await User.create({
      name: env.adminSeedName,
      email: env.adminSeedEmail.toLowerCase(),
      passwordHash,
      role: 'super_admin',
      department: 'Administration',
      jobTitle: 'System Administrator',
      status: 'active',
    });

    return { created: true, user: admin };
  } catch (err) {
    // Handle concurrent cold-start race on unique email
    if (err?.code === 11000) {
      const existing = await User.findOne({ role: 'super_admin' });
      return { created: false, user: existing };
    }
    throw err;
  }
}

export async function ensureSeedStaff(createdByAdminId = null) {
  const existingStaffCount = await User.countDocuments({ role: 'staff' });
  if (existingStaffCount > 0) {
    return { createdCount: 0, staff: [] };
  }

  if (!env.staffSeedPassword) {
    return { createdCount: 0, staff: [] };
  }

  const passwordHash = await User.hashPassword(env.staffSeedPassword);
  try {
    const created = await User.insertMany(
      DEFAULT_STAFF_PROFILES.map((profile) => ({
        name: profile.name,
        email: profile.email.toLowerCase(),
        passwordHash,
        role: 'staff',
        department: profile.department,
        jobTitle: profile.jobTitle,
        status: 'active',
        createdBy: createdByAdminId,
      })),
      { ordered: false }
    );

    return { createdCount: created.length, staff: created };
  } catch (err) {
    if (err?.code === 11000) {
      return { createdCount: 0, staff: [] };
    }
    throw err;
  }
}

const seedCache = globalThis.__docvaultSeedCache || { done: false, promise: null };
globalThis.__docvaultSeedCache = seedCache;

/**
 * Run idempotent initial admin/staff seeding once per runtime instance when enabled via env.
 */
export async function ensureInitialSeed() {
  if (!env.autoSeedAdmin && !env.autoSeedStaff) {
    return;
  }
  if (seedCache.done) {
    return;
  }

  if (!seedCache.promise) {
    seedCache.promise = (async () => {
      let adminUser = null;
      if (env.autoSeedAdmin) {
        const res = await ensureSeedSuperAdmin();
        adminUser = res.user;
      }
      if (env.autoSeedStaff) {
        await ensureSeedStaff(adminUser?._id || null);
      }
      seedCache.done = true;
    })().catch((err) => {
      seedCache.promise = null;
      throw err;
    });
  }

  await seedCache.promise;
}

const isMainModule =
  process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isMainModule) {
  (async () => {
    try {
      validateEnv();
      await connectDB();
      const adminRes = await ensureSeedSuperAdmin();
      if (adminRes.created) {
        console.log(`Seeded Super Admin account: ${adminRes.user.email}`);
      } else if (adminRes.user) {
        console.log(`Super Admin already exists: ${adminRes.user.email}`);
      }

      const staffRes = await ensureSeedStaff(adminRes.user?._id || null);
      if (staffRes.createdCount > 0) {
        console.log(
          `Seeded ${staffRes.createdCount} staff accounts: ${staffRes.staff
            .map((s) => s.email)
            .join(', ')}`
        );
      } else {
        const count = await User.countDocuments({ role: 'staff' });
        console.log(`Staff accounts already present (${count}).`);
      }

      await disconnectDB();
      process.exit(0);
    } catch (err) {
      console.error('Seed failed:', err.message);
      process.exit(1);
    }
  })();
}
