import { Controller, Get } from '@nestjs/common';

/**
 * TEMPORARY. A route that always throws, so the error tracker can be proven end to end on the live deployment.
 * It is deleted in the commit right after that check.
 */
@Controller('diagnostics')
export class ErrorCheckController {
  @Get('error-check')
  boom(): never {
    throw new Error('Miaad error tracking check: this failure is deliberate and is removed straight after it is confirmed');
  }
}
