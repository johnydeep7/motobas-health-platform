/**
 * A doctor's name as the screens write it: the stored name already begins with «د.» for most doctors, so a screen that
 * prefixes it again reads «د. د. مني». Every place that shows a doctor next to a «د.» goes through this.
 */
export const doctorName = (fullName: string) => fullName.replace(/^\s*د\.?\s*/, '').trim() || fullName;
