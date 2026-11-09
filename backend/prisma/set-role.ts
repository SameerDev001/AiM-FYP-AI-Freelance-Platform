/**
 * Grant or change a user's role from the command line. ADMIN can never be
 * self-assigned through the API, so this is how platform admins are created.
 *
 * Usage (after the user has signed up and completed onboarding):
 *   npm run user:set-role -- someone@example.com ADMIN
 */
import 'dotenv/config';
import { PrismaClient, Role } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

const [email, roleArg = 'ADMIN'] = process.argv.slice(2);
const role = roleArg.toUpperCase();

if (!email || !(role in Role)) {
  console.error('Usage: npm run user:set-role -- <email> <CLIENT|DEVELOPER|ADMIN>');
  process.exit(1);
}

const connectionString = process.env.DATABASE_URL;
const pool = new pg.Pool({
  connectionString,
  ssl: connectionString?.includes('supabase') ? { rejectUnauthorized: false } : undefined,
});
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

try {
  const user = await prisma.user.update({
    where: { email },
    data: { role: role as Role },
    select: { id: true, email: true, role: true },
  });
  console.log(`Updated ${user.email} (${user.id}) to role ${user.role}.`);
} catch (err: any) {
  console.error(
    err?.code === 'P2025'
      ? `No user with email ${email}. They must sign up and finish onboarding first.`
      : err,
  );
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
  await pool.end();
}
