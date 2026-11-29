import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();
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
