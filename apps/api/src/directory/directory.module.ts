import { Module } from '@nestjs/common';
import { DirectoryController } from './directory.controller';
import { PaymentsModule } from '../payments/payments.module';
import { DirectoryService } from './directory.service';

@Module({ imports: [PaymentsModule], controllers: [DirectoryController], providers: [DirectoryService] })
export class DirectoryModule {}
