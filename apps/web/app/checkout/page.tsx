'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { MapPin, Tag, ChevronRight, Plus, AlertCircle, Loader2 } from 'lucide-react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { useCartStore, useAuthStore } from '@/lib/store';
import { ordersApi, userApi } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Address {
  id: string;
  label: string;
  addressLine1: string;
  city: string;
  lat: number;
  lng: number;
}

interface PriceBreakdown {
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  discountAmount: number;
  tipAmount: number;
  total: number;
}

// ─── Stripe setup ─────────────────────────────────────────────────────────────

const stripePromise = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
  ? loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY)
  : null;

// ─── Inner form (inside Stripe Elements context) ──────────────────────────────

function PaymentForm({
  addresses,
  onSuccess,
}: {
  addresses: Address[];
  onSuccess: (orderId: string) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const { items, restaurantId, restaurantName, total, clearCart } = useCartStore();
  const { isLoggedIn } = useAuthStore();

  const [selectedAddressId, setSelectedAddressId] = useState<string>(addresses[0]?.id ?? '');
  const [promoCode, setPromoCode] = useState('');
  const [promoApplied, setPromoApplied] = useState(false);
  const [orderType, setOrderType] = useState<'DELIVERY' | 'PICKUP'>('DELIVERY');
  const [submitting, setSubmitting] = useState(false);
  const [preview, setPreview] = useState<PriceBreakdown | null>(null);

  const isDevMode = !stripePromise;
  const subtotal = total();

  useEffect(() => {
    if (!isLoggedIn) router.push('/auth/login?returnTo=/checkout');
  }, [isLoggedIn, router]);

  useEffect(() => {
    if (items.length === 0) router.push('/');
  }, [items, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (orderType === 'DELIVERY' && !selectedAddressId) {
      toast.error('בחר כתובת למשלוח');
      return;
    }

    setSubmitting(true);
    try {
      // Step 1: Create order
      const orderPayload: Record<string, unknown> = {
        restaurantId,
        items: items.map((i) => ({
          menuItemId: i.menuItemId,
          quantity: i.quantity,
          notes: i.notes,
        })),
        orderType,
        ...(orderType === 'DELIVERY' && { deliveryAddressId: selectedAddressId }),
        ...(promoApplied && promoCode && { promoCode }),
        // paymentMethodId is intentionally omitted for CASH / dev mode
        ...(orderType !== 'PICKUP' && !isDevMode && { paymentMethodId: 'card' }),
      };

      const { data: createRes } = await ordersApi.create(orderPayload);
      const { orderId, clientSecret } = createRes.data as { orderId: string; clientSecret?: string; priceBreakdown: PriceBreakdown };

      setPreview(createRes.data.priceBreakdown ?? null);

      // Step 2: Payment
      if (clientSecret) {
        if (clientSecret.startsWith('pi_dev_')) {
          // Dev mode: mock payment — extract paymentIntentId and confirm directly
          const paymentIntentId = clientSecret.split('_secret_')[0];
          await ordersApi.confirmPayment(orderId, paymentIntentId);
        } else {
          // Production: confirm with Stripe.js
          if (!stripe || !elements) {
            toast.error('Stripe לא נטען');
            setSubmitting(false);
            return;
          }
          const cardElement = elements.getElement(CardElement);
          if (!cardElement) {
            toast.error('פרטי כרטיס חסרים');
            setSubmitting(false);
            return;
          }
          const { error, paymentIntent } = await stripe.confirmCardPayment(clientSecret, {
            payment_method: { card: cardElement },
          });
          if (error) {
            toast.error(error.message ?? 'תשלום נכשל');
            setSubmitting(false);
            return;
          }
          if (paymentIntent?.id) {
            await ordersApi.confirmPayment(orderId, paymentIntent.id);
          }
        }
      }

      clearCart();
      toast.success('ההזמנה נשלחה!');
      onSuccess(orderId);
    } catch (err: any) {
      const msg = err.response?.data?.error?.message ?? 'שגיאה ביצירת הזמנה';
      toast.error(msg);
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Order type */}
      <section className="bg-white rounded-2xl p-5 shadow-sm">
        <h2 className="font-semibold text-gray-900 mb-3">סוג הזמנה</h2>
        <div className="flex gap-3">
          {(['DELIVERY', 'PICKUP'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setOrderType(t)}
              className={`flex-1 py-2 rounded-xl border-2 text-sm font-medium transition-colors ${
                orderType === t
                  ? 'border-orange-500 bg-orange-50 text-orange-600'
                  : 'border-gray-200 text-gray-600 hover:border-gray-300'
              }`}
            >
              {t === 'DELIVERY' ? 'משלוח' : 'איסוף עצמי'}
            </button>
          ))}
        </div>
      </section>

      {/* Delivery address */}
      {orderType === 'DELIVERY' && (
        <section className="bg-white rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-gray-900 flex items-center gap-2">
              <MapPin size={18} className="text-orange-500" /> כתובת משלוח
            </h2>
            <Link href="/profile/addresses" className="text-sm text-orange-500 flex items-center gap-1">
              הוסף <Plus size={14} />
            </Link>
          </div>
          {addresses.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-gray-500 bg-gray-50 p-3 rounded-xl">
              <AlertCircle size={16} />
              אין כתובות שמורות —{' '}
              <Link href="/profile/addresses" className="text-orange-500 underline">הוסף כתובת</Link>
            </div>
          ) : (
            <div className="space-y-2">
              {addresses.map((addr) => (
                <label
                  key={addr.id}
                  className={`flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition-colors ${
                    selectedAddressId === addr.id
                      ? 'border-orange-500 bg-orange-50'
                      : 'border-gray-100 hover:border-gray-200'
                  }`}
                >
                  <input
                    type="radio"
                    name="address"
                    value={addr.id}
                    checked={selectedAddressId === addr.id}
                    onChange={() => setSelectedAddressId(addr.id)}
                    className="mt-0.5 accent-orange-500"
                  />
                  <div>
                    <p className="text-sm font-medium text-gray-900">{addr.label}</p>
                    <p className="text-xs text-gray-500">{addr.addressLine1}, {addr.city}</p>
                  </div>
                </label>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Promo code */}
      <section className="bg-white rounded-2xl p-5 shadow-sm">
        <h2 className="font-semibold text-gray-900 flex items-center gap-2 mb-3">
          <Tag size={18} className="text-orange-500" /> קוד קופון
        </h2>
        <div className="flex gap-2">
          <input
            type="text"
            value={promoCode}
            onChange={(e) => { setPromoCode(e.target.value.toUpperCase()); setPromoApplied(false); }}
            placeholder="הכנס קוד..."
            className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
          />
          <button
            type="button"
            onClick={() => { if (promoCode) setPromoApplied(true); }}
            className="px-4 py-2 bg-orange-500 text-white rounded-xl text-sm font-medium hover:bg-orange-600"
          >
            החל
          </button>
        </div>
        {promoApplied && <p className="text-xs text-green-600 mt-1">קוד יוחל עם ביצוע ההזמנה</p>}
      </section>

      {/* Payment */}
      <section className="bg-white rounded-2xl p-5 shadow-sm">
        <h2 className="font-semibold text-gray-900 mb-3">תשלום</h2>
        {isDevMode ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-700">
            מצב פיתוח — תשלום אמיתי מושבת (אין STRIPE_PUBLISHABLE_KEY)
          </div>
        ) : (
          <div className="border border-gray-200 rounded-xl p-3">
            <CardElement
              options={{
                style: {
                  base: { fontSize: '16px', color: '#1f2937', '::placeholder': { color: '#9ca3af' } },
                },
              }}
            />
          </div>
        )}
      </section>

      {/* Order summary */}
      <section className="bg-white rounded-2xl p-5 shadow-sm">
        <h2 className="font-semibold text-gray-900 mb-3">סיכום הזמנה</h2>
        <div className="space-y-2 text-sm">
          {items.map((item) => (
            <div key={item.menuItemId} className="flex justify-between text-gray-700">
              <span>{item.quantity}× {item.name}</span>
              <span>₪{(item.unitPrice * item.quantity).toFixed(2)}</span>
            </div>
          ))}
          <div className="border-t pt-2 mt-2 space-y-1">
            <div className="flex justify-between text-gray-500">
              <span>סכום ביניים</span>
              <span>₪{subtotal.toFixed(2)}</span>
            </div>
            {preview ? (
              <>
                <div className="flex justify-between text-gray-500">
                  <span>דמי משלוח</span>
                  <span>₪{preview.deliveryFee.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-gray-500">
                  <span>עמלת שירות</span>
                  <span>₪{preview.serviceFee.toFixed(2)}</span>
                </div>
                {preview.discountAmount > 0 && (
                  <div className="flex justify-between text-green-600">
                    <span>הנחה</span>
                    <span>−₪{preview.discountAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-gray-900 border-t pt-2 mt-1 text-base">
                  <span>סה"כ לתשלום</span>
                  <span>₪{preview.total.toFixed(2)}</span>
                </div>
              </>
            ) : (
              <p className="text-xs text-gray-400">דמי משלוח ועמלות יחושבו בעת הגשת ההזמנה</p>
            )}
          </div>
        </div>
      </section>

      <button
        type="submit"
        disabled={submitting || (orderType === 'DELIVERY' && !selectedAddressId && addresses.length > 0)}
        className="w-full bg-orange-500 hover:bg-orange-600 disabled:bg-gray-300 text-white font-bold py-4 rounded-2xl text-lg transition-colors flex items-center justify-center gap-2"
      >
        {submitting ? (
          <><Loader2 size={20} className="animate-spin" /> מעבד...</>
        ) : (
          <>{isDevMode ? 'בצע הזמנה (Dev)' : 'שלם ובצע הזמנה'} <ChevronRight size={20} /></>
        )}
      </button>
    </form>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function CheckoutPage() {
  const router = useRouter();
  const { restaurantName } = useCartStore();

  const { data: addresses = [], isLoading } = useQuery<Address[]>({
    queryKey: ['addresses'],
    queryFn: async () => {
      const res = await userApi.getAddresses();
      return res.data.data ?? [];
    },
  });

  function handleSuccess(orderId: string) {
    router.push(`/orders/${orderId}`);
  }

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      {/* Header */}
      <div className="bg-white shadow-sm sticky top-0 z-10">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-3">
          <button onClick={() => router.back()} className="p-2 hover:bg-gray-100 rounded-full">
            <ChevronRight size={20} className="text-gray-600" />
          </button>
          <div>
            <h1 className="font-bold text-gray-900">סיכום הזמנה</h1>
            {restaurantName && <p className="text-sm text-gray-500">{restaurantName}</p>}
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-6">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={32} className="animate-spin text-orange-500" />
          </div>
        ) : stripePromise ? (
          <Elements stripe={stripePromise}>
            <PaymentForm addresses={addresses} onSuccess={handleSuccess} />
          </Elements>
        ) : (
          <PaymentForm addresses={addresses} onSuccess={handleSuccess} />
        )}
      </div>
    </div>
  );
}
