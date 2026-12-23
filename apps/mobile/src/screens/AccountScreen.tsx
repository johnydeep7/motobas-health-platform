import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, ScrollView } from 'react-native';
import { accountDeletionImpact, deleteStaffAccount, DeletionImpact } from '../api';
import { LegalLinks, SUPPORT_EMAIL } from '../legal';
import { Btn, Card, Loading, Notice, T, type } from '../ui';

/**
 * The signed-in staff member's own page: who they are, the two published pages, and deleting their own account.
 *
 * Deleting is never a surprise. The API is asked first what would happen, and when the answer is that the clinic would
 * be left without an owner the app says exactly that and offers the support address instead of deleting anything.
 */
export default function AccountScreen({ name, onDeleted, onExpired }: { name: string; onDeleted: () => void; onExpired: () => void }) {
  const [impact, setImpact] = useState<DeletionImpact | null>(null);
  const [busy, setBusy] = useState(true);
  const [msg, setMsg] = useState('');
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    const r = await accountDeletionImpact();
    setBusy(false);
    if (r.ok) setImpact(r.data);
    else if (r.status === 401) onExpired();
    else setMsg('مش قادرين نجيب حالة الحساب دلوقتي. جرّب تاني.');
  }, [onExpired]);
  useEffect(() => {
    void load();
  }, [load]);

  async function remove() {
    setDeleting(true);
    setMsg('');
    const r = await deleteStaffAccount();
    setDeleting(false);
    if (r.ok) {
      onDeleted();
      return;
    }
    if (r.status === 401) {
      onExpired();
      return;
    }
    const body = r.data as { message?: string; blockers?: Array<{ message: string }> };
    setMsg(
      body.blockers?.[0]?.message ??
        (typeof body.message === 'string' ? body.message : 'مش قادرين نمسح الحساب دلوقتي. جرّب تاني أو كلم الدعم.'),
    );
    await load();
  }

  function confirm() {
    Alert.alert(
      'حذف حسابك',
      'هيتحذف حسابك ودخولك وكل الجلسات المفتوحة، ومش هتقدر تدخل تاني بنفس البيانات. الحجوزات والتقارير بتاعة العيادة بتفضل زي ما هي. متأكد؟',
      [{ text: 'لا' }, { text: 'احذف حسابي', style: 'destructive', onPress: () => void remove() }],
    );
  }

  if (busy && !impact) return <Loading text="بنشوف حالة الحساب..." />;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <T bold size={type.display}>
        الحساب
      </T>
      <Card>
        <T bold>{name}</T>
        {impact?.memberships.length ? (
          impact.memberships.map((m) => (
            <T key={`${m.organizationName}-${m.role}`} muted>
              {m.organizationName}
            </T>
          ))
        ) : (
          <T muted>الحساب مش مربوط بعيادة دلوقتي.</T>
        )}
      </Card>

      <Notice text={msg} />

      {impact && !impact.canDelete ? (
        <Card>
          <T bold>مش هنقدر نمسح الحساب من هنا</T>
          {impact.blockers.map((b) => (
            <T key={b.code}>{b.message}</T>
          ))}
          <T muted>لو محتاج مساعدة في نقل ملكية العيادة، كلم الدعم:</T>
          <Btn
            label={SUPPORT_EMAIL}
            kind="ghost"
            onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('حذف حساب - دليل مطوبس')}`)}
          />
        </Card>
      ) : (
        <>
          <Card>
            <T bold>حذف حسابك</T>
            <T>هيتحذف حسابك ودخولك، وتخرج من كل الأجهزة. بيانات العيادة وحجوزاتها مش بتتأثر.</T>
            <T muted>لو إنت المالك الوحيد للعيادة، الحذف بيتمنع لأن العيادة هتفضل من غير مالك. انقل الملكية الأول.</T>
          </Card>
          {impact?.canDelete && <Btn label="حذف حسابي" kind="danger" onPress={confirm} busy={deleting} />}
        </>
      )}

      <T muted size={type.small}>
        الصفحات الرسمية:
      </T>
      <LegalLinks />
    </ScrollView>
  );
}
