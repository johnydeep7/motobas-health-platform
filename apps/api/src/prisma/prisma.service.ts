import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    // The pg driver adapter serializes DateTime values as UTC strings without an
    // offset, so the database session must run in UTC or stored instants shift.
    super({ adapter: new PrismaPg(new Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
  }
  async onModuleInit() {
    await this.$connect();
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
