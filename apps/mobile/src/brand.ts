/**
 * The brand, in one place. The header, the first screen and the store listing all read these, so changing a word is
 * one edit and never a hunt through screens.
 *
 * The wordmark and the slogan are separate things and are never printed twice on one screen: the header carries the
 * wordmark alone, and the slogan is the headline of the first screen. The promise sits under the slogan there.
 */
export const BRAND_NAME = 'ميعاد';
/**
 * The slogan, and the headline of the first screen: «من البيت للعيادة على ميعاد».
 *
 * Measured in Cairo ExtraBold at 22 it is 242 points wide, and the screen has 358 points for it at 390 and 288 at 320,
 * so it holds on one line at every width the app supports and never breaks across two.
 */
export const BRAND_SLOGAN = 'من البيت للعيادة على ميعاد';
/** The same words, broken where the display step needs them broken: «من البيت للعيادة» then «على ميعاد». The slogan is
 *  fixed text he gave us, so the break is deliberate rather than left to the measure, which at 30 put «ميعاد» alone. */
export const BRAND_SLOGAN_LINES = ['من البيت للعيادة', 'على ميعاد'];
/** The promise, under the slogan on the first screen: «وقتك محفوظ ودورك معروف». */
export const BRAND_PROMISE = 'وقتك محفوظ ودورك معروف';
