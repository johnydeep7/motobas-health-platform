import { Controller, Get, Header } from '@nestjs/common';
import { PlatformRulesService } from './platform-rules.service';

/**
 * The two rules a page has to know before it can draw itself: how long a password has to be, and how many places fit on
 * a directory page.
 *
 * Nothing else is published here. The rest of «قواعد المنصة» decides limits, windows and lockouts, and a visitor has no
 * business reading them — this controller exists so the web app does not keep its own copy of two numbers the owner can
 * move from the panel, which is how a hint ends up saying 12 while the API insists on 16.
 */
@Controller('public/platform-rules')
export class PlatformRulesPublicController {
  constructor(private readonly rules: PlatformRulesService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  read() {
    return this.rules.readPublic();
  }
}
