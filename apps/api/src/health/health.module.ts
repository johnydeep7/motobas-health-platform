import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { ErrorCheckController } from './error-check.controller';

@Module({ controllers: [HealthController, ErrorCheckController] })
export class HealthModule {}
