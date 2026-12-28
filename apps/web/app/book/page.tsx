import BookFlow from '../_components/BookFlow';
import { getSiteTexts } from '../_lib/texts';
import { getWhatsappTemplates } from '../_lib/whatsapp';

/**
 * «احجز موعدًا»: the flow itself lives in BookFlow, which is a client component and cannot read the text table on its
 * own. This page reads it once and hands it down, so every sentence the patient reads in the flow comes from «النصوص».
 */
export default async function BookPage() {
  return <BookFlow texts={await getSiteTexts()} whatsapp={await getWhatsappTemplates()} />;
}
