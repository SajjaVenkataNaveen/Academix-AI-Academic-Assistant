import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { isEmail } from 'class-validator';
import { PrismaClient, Role } from '../src/generated/prisma/client';

export class DemoSeedError extends Error {}

export function demoAccounts(env: NodeJS.ProcessEnv = process.env) {
  const accounts = [
    { name: 'Faculty Demo', role: Role.FACULTY, email: env.DEMO_FACULTY_EMAIL ?? 'faculty.demo@academix.local', password: env.DEMO_FACULTY_PASSWORD, variable: 'DEMO_FACULTY_PASSWORD' },
    { name: 'Admin Demo', role: Role.ADMIN, email: env.DEMO_ADMIN_EMAIL ?? 'admin.demo@academix.local', password: env.DEMO_ADMIN_PASSWORD, variable: 'DEMO_ADMIN_PASSWORD' },
  ];

  for (const account of accounts) {
    account.email = account.email.trim();
    if (!isEmail(account.email)) throw new DemoSeedError(`Invalid ${account.role} demo email.`);
    if (!account.password || account.password.trim().length < 12 || Buffer.byteLength(account.password, 'utf8') > 72) {
      throw new DemoSeedError(`Set ${account.variable} in backend/.env to a password with at least 12 characters and at most 72 UTF-8 bytes.`);
    }
  }
  if (accounts[0].email.toLowerCase() === accounts[1].email.toLowerCase()) {
    throw new DemoSeedError('Faculty and admin demo email addresses must be different.');
  }
  return accounts as Array<(typeof accounts)[number] & { password: string }>;
}

export async function seedDemoAccounts(prisma: PrismaClient, env: NodeJS.ProcessEnv = process.env) {
  // Validate and hash both passwords before opening the transaction.
  const accounts = await Promise.all(demoAccounts(env).map(async (account) => ({
    ...account, hash: await bcrypt.hash(account.password, 10),
  })));

  return prisma.$transaction(async (tx) => {
    const results: Array<{ email: string; role: Role }> = [];
    for (const account of accounts) {
      const user = await tx.user.upsert({
        where: { email: account.email },
        update: {},
        create: { name: account.name, email: account.email, role: account.role, password: account.hash },
        select: { email: true, role: true, password: true },
      });
      if (user.role !== account.role) {
        throw new DemoSeedError(`${account.email} already exists with a different role. No users were changed. Choose a different demo email.`);
      }
      if (!(await bcrypt.compare(account.password, user.password))) {
        throw new DemoSeedError(`${account.email} already exists with a different password. No passwords were changed. Use its current password or a different demo email.`);
      }
      results.push({ email: user.email, role: user.role });
    }
    return results;
  }, { timeout: 15000 });
}

async function main() {
  if (!process.env.DATABASE_URL) throw new DemoSeedError('Set DATABASE_URL in backend/.env first.');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const users = await seedDemoAccounts(prisma);
    for (const user of users) console.log(`Demo account ready: ${user.email} (${user.role}). Existing credentials preserved.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    // Database/driver errors can include connection details; never print them.
    console.error(error instanceof DemoSeedError ? error.message : 'Demo seed failed. Check database connectivity and schema; no passwords or connection details are logged.');
    process.exitCode = 1;
  });
}
