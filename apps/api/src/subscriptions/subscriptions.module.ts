import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { SubscriptionsAdminController } from './subscriptions.controller';
import { SubscriptionsJobs } from './subscriptions.jobs';
import { SubscriptionsService } from './subscriptions.service';

/**
 * «الماكينة التجارية» — سجل الاشتراك، فترة السماح، تعليق المميزات، تذكير الانتهاء، وتقرير المتأخرات. سجل فقط: مفيش أي
 * عملية دفع هنا.
 */
@Module({
  controllers: [SubscriptionsAdminController],
  providers: [SubscriptionsService, SubscriptionsJobs, PlatformAdminGuard],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
