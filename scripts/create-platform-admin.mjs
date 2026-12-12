// The first platform administrator. Run it from the repository root, after `npm run build:api` (the client the API
// uses is generated into apps/api/src/generated and compiled into apps/api/dist), or from a Render shell on the API
// service, where the build has already run.
import 'dotenv/config';
import argon2 from 'argon2';

let PrismaClient;
try {
  // The generated client, the one the API itself uses. @prisma/client on its own is only a stub: importing
  // PrismaClient from it throws "Named export 'PrismaClient' not found" and this script did exactly that.
  ({ PrismaClient } = await import('../apps/api/dist/generated/prisma/client.js'));
} catch {
  throw new Error('The generated Prisma client is not built yet. Run `npm run build:api` first.');
}
const { PrismaPg } = await import('@prisma/adapter-pg');
const { default: pg } = await import('pg');

const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const email = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.PLATFORM_ADMIN_PASSWORD;
const displayName = process.env.PLATFORM_ADMIN_NAME?.trim();

try {
  if (!email || !password || !displayName) {
    throw new Error('Set PLATFORM_ADMIN_EMAIL, PLATFORM_ADMIN_PASSWORD, and PLATFORM_ADMIN_NAME in the root .env file.');
  }
  if (password.length < 16) throw new Error('Platform admin password must contain at least 16 characters.');
  const existing = await prisma.platformAdmin.findUnique({ where: { email }, select: { id: true } });
  if (existing) throw new Error('An administrator with this email already exists. This script never resets passwords.');
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const admin = await prisma.platformAdmin.create({
    data: { email, displayName, passwordHash },
    select: { id: true, email: true, displayName: true, status: true, createdAt: true },
  });
  process.stdout.write(JSON.stringify(admin, null, 2) + '\\n');
} finally {
  await prisma.$disconnect();
}
