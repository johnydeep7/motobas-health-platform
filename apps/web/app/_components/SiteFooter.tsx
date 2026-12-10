import { SUPPORT_EMAIL } from '../_lib/support';

/**
 * The one footer on the site. The three pages this release adds are linked from here, and so is everything a visitor
 * might need to reach: who runs the directory, how to reach a person, the policies, and the line that keeps the site
 * honest about the information it shows.
 */
export default function SiteFooter() {
  return <footer>
    <a href="/about">عن مطوبس</a> · <a href="/contact">تواصل ودعم</a> · <a href="/partner">كن شريك نجاح</a> · <a href="/privacy">الخصوصية وبياناتك</a> · <a href="/terms">شروط الاستخدام</a> · <a href="/trust">التوثيق والتقييمات</a> · <a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr">تواصل معانا</a><br />
    المعلومات والمواعيد تخضع لتأكيد مقدم الخدمة. الحجز لا يُعد مؤكدًا إلا بعد ظهور حالة التأكيد.
  </footer>;
}
