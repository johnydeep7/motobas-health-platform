import { ArrayMaxSize, IsArray, IsIn, IsString } from 'class-validator';
import { REPORT_KEYS, type ReportKey } from './report-settings.defaults';

/** The whole list of hidden reports, in one save. A key that is not a report is refused rather than stored. */
export class UpdateReportSwitchesDto {
  @IsArray()
  @ArrayMaxSize(REPORT_KEYS.length)
  @IsIn(REPORT_KEYS as unknown as string[], { each: true, message: 'فيه تقرير مش معروف في القايمة.' })
  @IsString({ each: true })
  hidden!: ReportKey[];
}
