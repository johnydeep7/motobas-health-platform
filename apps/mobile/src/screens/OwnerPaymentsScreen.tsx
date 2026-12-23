import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, View } from 'react-native';
import { ownerBackToClinic, ownerDeleteAccount, ownerPaymentOverview, ownerSaveAccount, ownerTogglePayment, PaymentOverview } from '../api';
import { Btn, Card, Field, Notice, T, type } from '../ui';
import { formatPrice, PRICE_UNVERIFIED_TAG_AR } from '../facility';

const confirm = (title: string, run: () => void) => {
  if (Platform.OS === 'web') {
    run();
    return;
  }
  Alert.alert(title, undefined, [{ text: 'لا' }, { text: 'نعم', onPress: run }]);
};

/** Clinic-wide owner: connect the clinic's own Paymob account and choose which services take online payment. Keys are sent once and never shown again. */
export default function OwnerPaymentsScreen({ organizationId, onExpired }: { organizationId: string; onExpired: () => void }) {
  const [o, setO] = useState<PaymentOverview | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ publicKey: '', secretKey: '', hmacSecret: '', integrationIds: '' });
  const load = useCallback(async () => {
    const r = await ownerPaymentOverview(organizationId);
    if (r.ok) setO(r.data);
    else if (r.status === 401) onExpired();
    else setMsg(r.status === 403 ? 'الشاشة دي للمالك بس.' : 'مقدرناش نحمّل إعدادات الدفع.');
  }, [organizationId, onExpired]);
  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    setBusy(true);
    setMsg('');
    const ids = f.integrationIds
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => (/^\d+$/.test(x) ? Number(x) : x));
    const r = await ownerSaveAccount(organizationId, {
      publicKey: f.publicKey.trim(),
      secretKey: f.secretKey.trim(),
      hmacSecret: f.hmacSecret.trim(),
      integrationIds: ids,
    });
    setBusy(false);
    if (r.ok) {
      setF({ publicKey: '', secretKey: '', hmacSecret: '', integrationIds: '' });
      setMsg('تم حفظ حساب الدفع. المفاتيح اتخزنت مشفرة ومش هتظهر تاني.');
      void load();
    } else
      setMsg(
        r.status === 400
          ? 'الدفع مش متفعل على ميعاد، أو البيانات ناقصة.'
          : r.status === 401
            ? 'انتهت الجلسة.'
            : 'الحفظ فشل أو دورك مش بيسمح.',
      );
  }
  const run = async (fn: () => Promise<{ ok: boolean; status: number }>, ok: string, bad = 'العملية فشلت.') => {
    const r = await fn();
    setMsg(r.ok ? ok : r.status === 400 ? 'لازم السعر يكون مؤكد وحساب الدفع متربط الأول.' : bad);
    void load();
  };

  if (!o)
    return (
      <View style={{ padding: 16 }}>
        <T bold size={type.h2}>
          الدفع الأونلاين
        </T>
        <Notice text={msg} />
      </View>
    );
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <T bold size={type.h2}>
        الدفع الأونلاين
      </T>
      <Notice text={msg} />
      {o.providerMode === 'none' && <Notice text="الدفع الأونلاين مقفول على ميعاد. المرضى هيدفعوا كاش في العيادة." />}
      <T>
        الفلوس بتروح لـ: <T bold>{o.destination === 'PLATFORM' ? 'حساب المنصة (الأدمن بيحول لك)' : 'حساب العيادة نفسها'}</T>
      </T>
      {o.destination === 'PLATFORM' && (
        <Btn
          label="التحويل لحساب العيادة"
          kind="ghost"
          onPress={() =>
            confirm(
              'التحويل لحساب العيادة؟',
              () => void run(() => ownerBackToClinic(organizationId), 'الفلوس دلوقتي بتروح لحساب العيادة. فعّل الخدمات تاني.'),
            )
          }
        />
      )}
      {o.destination === 'CLINIC' && (
        <Card>
          <T muted>
            {o.account
              ? `حساب Paymob متربط (المفتاح العام ينتهي بـ ${o.account.publicKeyHint}). ممكن تستبدله بمفاتيح جديدة.`
              : 'لسه مفيش حساب دفع متربط.'}
          </T>
          <Field
            label="المفتاح العام (Public key)"
            value={f.publicKey}
            onChangeText={(v) => setF({ ...f, publicKey: v })}
            autoCapitalize="none"
            autoCorrect={false}
            style={{ writingDirection: 'ltr' }}
          />
          <Field
            label="المفتاح السري (Secret key)"
            value={f.secretKey}
            onChangeText={(v) => setF({ ...f, secretKey: v })}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Field
            label="HMAC secret"
            value={f.hmacSecret}
            onChangeText={(v) => setF({ ...f, hmacSecret: v })}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Field
            label="أرقام Integration IDs (بفاصلة)"
            value={f.integrationIds}
            onChangeText={(v) => setF({ ...f, integrationIds: v })}
            keyboardType="numbers-and-punctuation"
            autoCapitalize="none"
          />
          <Btn
            label="حفظ حساب الدفع"
            busy={busy}
            disabled={
              f.publicKey.trim().length < 8 || f.secretKey.trim().length < 8 || f.hmacSecret.trim().length < 8 || !f.integrationIds.trim()
            }
            onPress={() => void save()}
          />
          <T muted size={type.micro}>
            رابط الإشعارات (Webhook) اللي تحطه في Paymob: …/api/v1/payments/webhook/paymob/{organizationId}
          </T>
          {o.account && (
            <Btn
              label="حذف حساب الدفع"
              kind="danger"
              onPress={() =>
                confirm(
                  'حذف حساب الدفع؟ الدفع الأونلاين هيتوقف على كل الخدمات.',
                  () => void run(() => ownerDeleteAccount(organizationId), 'تم الحذف.'),
                )
              }
            />
          )}
        </Card>
      )}
      <T bold size={type.body}>
        الخدمات
      </T>
      {o.services.length ? (
        o.services.map((sv) => (
          <Card key={sv.id}>
            <T bold>
              {sv.name} · {sv.branch}
            </T>
            <T muted>
              {sv.price !== null
                ? `السعر ${formatPrice(sv.price, 'EGP')}${sv.priceVerified ? '' : ` · ${PRICE_UNVERIFIED_TAG_AR}`}`
                : 'مفيش سعر'}{' '}
              · {sv.acceptsOnlinePayment ? 'الدفع الأونلاين شغال' : 'كاش في العيادة بس'}
            </T>
            <Btn
              label={sv.acceptsOnlinePayment ? 'إيقاف الدفع الأونلاين' : 'تفعيل الدفع الأونلاين'}
              kind={sv.acceptsOnlinePayment ? 'ghost' : 'primary'}
              disabled={!sv.acceptsOnlinePayment && (!sv.priceVerified || !o.canTakeOnline)}
              onPress={() =>
                void run(() => ownerTogglePayment(organizationId, sv.branchId, sv.id, !sv.acceptsOnlinePayment), '', 'العملية فشلت.')
              }
            />
            {!sv.acceptsOnlinePayment && !o.canTakeOnline && (
              <T muted size={type.micro}>
                اربط حساب الدفع الأول.
              </T>
            )}
          </Card>
        ))
      ) : (
        <T muted>مفيش خدمات.</T>
      )}
    </ScrollView>
  );
}
