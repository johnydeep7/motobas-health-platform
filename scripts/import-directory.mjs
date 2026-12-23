import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { importDirectory } from './lib/directory-import.mjs';

const file = process.argv[2] ?? new URL('../prisma/seed/directory-metoubes.json', import.meta.url).pathname;
const prisma = new PrismaClient();
try {
  const r = await importDirectory(prisma, JSON.parse(readFileSync(file, 'utf8')));
  process.stdout.write(JSON.stringify(r) + '\n');
} finally {
  await prisma.$disconnect();
}
