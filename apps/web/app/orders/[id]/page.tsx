'use client';
import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2, Clock, ChefHat, PackageCheck, Bike, Home,
  XCircle, AlertTriangle, Phone, ChevronRight, Loader2, MapPin,
} from 'lucide-react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { ordersApi } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

type OrderStatus =
  | 'PENDING' | 'PAYMENT_AUTHORIZED' | 'PAYMENT_FAILED'
  | 'CONFIRMED' | 'PREPARING' | 'READY_FOR_PICKUP'
  | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED'
  | 'CANCELLED' | 'DELIVERY_FAILED';

interface TimelineStep {
  status: OrderStatus;
  label: string;
  timestamp?: string;
  completed: boolean;
}

interface OrderTracking {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  etaMinutes: number | null;
  courier: {
    id: string;
    name: string;
    phone: string;
    vehicleType: string;
    rating: number;
    location: { lat: number; lng: number } | null;
  } | null;
  restaurant: {
    name: string;
    address: string;
    location: { lat: number; lng: number };
  };
  deliveryAddress: {
    street: string;
    city: string;
  } | null;
  timeline: TimelineStep[];
}

// ─── Status config ─────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<OrderStatus, { label: string; icon: React.FC<{ size?: number; className?: string }>; color: string; bg: string }> = {
  PENDING:            { label: 'ממתין לאישור', icon: Clock,         color: 'text-amber-600', bg: 'bg-amber-50' },
  PAYMENT_AUTHORIZED: { label: 'תשלום אושר',   icon: CheckCircle2,  color: 'text-blue-600',  bg: 'bg-blue-50' },
  PAYMENT_FAILED:     { label: 'תשלום נכשל',   icon: XCircle,       color: 'text-red-600',   bg: 'bg-red-50' },
  CONFIRMED:          { label: 'הזמנה אושרה',  icon: CheckCircle2,  color: 'text-green-600', bg: 'bg-green-50' },
  PREPARING:          { label: 'בהכנה',         icon: ChefHat,       color: 'text-orange-600',bg: 'bg-orange-50' },
  READY_FOR_PICKUP:   { label: 'מוכן לאיסוף',  icon: PackageCheck,  color: 'text-purple-600',bg: 'bg-purple-50' },
  PICKED_UP:          { label: 'נאסף על ידי שליח',icon: Bike,        color: 'text-blue-600',  bg: 'bg-blue-50' },
  IN_TRANSIT:         { label: 'בדרך אליך',    icon: Bike,          color: 'text-blue-600',  bg: 'bg-blue-50' },
  DELIVERED:          { label: 'נמסר!',         icon: Home,          color: 'text-green-600', bg: 'bg-green-50' },
  CANCELLED:          { label: 'בוטלה',         icon: XCircle,       color: 'text-red-600',   bg: 'bg-red-50' },
  DELIVERY_FAILED:    { label: 'מסירה נכשלה',  icon: AlertTriangle, color: 'text-red-600',   bg: 'bg-red-50' },
};

const TERMINAL_STATUSES: OrderStatus[] = ['DELIVERED', 'CANCELLED', 'PAYMENT_FAILED', 'DELIVERY_FAILED'];
const CANCELLABLE_STATUSES: OrderStatus[] = ['PENDING', 'PAYMENT_AUTHORIZED', 'CONFIRMED'];

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function OrderTrackingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [cancelReason, setCancelReason] = useState('');
  const [showCancel, setShowCancel] = useState(false);

  const { data: order, isLoading, isError } = useQuery<OrderTracking>({
    queryKey: ['order', id],
    queryFn: async () => {
      const res = await ordersApi.get(id);
      return res.data.data as OrderTracking;
    },
    // Poll every 10s while order is active; stop when terminal
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (!status || TERMINAL_STATUSES.includes(status)) return false;
      return 10_000;
    },
    refetchIntervalInBackground: false,
  });

  const cancelMutation = useMutation({
    mutationFn: () => ordersApi.cancel(id, cancelReason || 'ביטול על ידי לקוח'),
    onSuccess: () => {
      toast.success('ההזמנה בוטלה');
      queryClient.invalidateQueries({ queryKey: ['order', id] });
      setShowCancel(false);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error?.message ?? 'לא ניתן לבטל');
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center" dir="rtl">
        <Loader2 size={40} className="animate-spin text-orange-500" />
      </div>
    );
  }

  if (isError || !order) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-4" dir="rtl">
        <AlertTriangle size={48} className="text-red-400" />
        <p className="text-gray-600">לא ניתן לטעון את ההזמנה</p>
        <Link href="/" className="text-orange-500 underline">חזרה לדף הבית</Link>
      </div>
    );
  }

  const cfg = STATUS_CONFIG[order.status] ?? STATUS_CONFIG.PENDING;
  const StatusIcon = cfg.icon;
  const isTerminal = TERMINAL_STATUSES.includes(order.status);
  const canCancel = CANCELLABLE_STATUSES.includes(order.status);

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      {/* Header */}
      <div className="bg-white shadow-sm sticky top-0 z-10">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-3">
          <button onClick={() => router.push('/')} className="p-2 hover:bg-gray-100 rounded-full">
            <ChevronRight size={20} className="text-gray-600" />
          </button>
          <div>
            <h1 className="font-bold text-gray-900">מעקב הזמנה</h1>
            <p className="text-sm text-gray-500">#{order.orderNumber}</p>
          </div>
          {!isTerminal && (
            <div className="mr-auto flex items-center gap-1 text-xs text-gray-400">
              <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
              עדכון אוטומטי
            </div>
          )}
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-6 space-y-4">
        {/* Status hero */}
        <section className={`rounded-2xl p-6 ${cfg.bg} text-center`}>
          <div className={`inline-flex items-center justify-center w-16 h-16 rounded-full bg-white shadow-sm mb-3 ${cfg.color}`}>
            <StatusIcon size={28} />
          </div>
          <h2 className={`text-2xl font-bold ${cfg.color}`}>{cfg.label}</h2>
          {order.etaMinutes !== null && order.etaMinutes > 0 && !isTerminal && (
            <p className="text-gray-600 mt-1 text-sm">זמן משוער: ~{order.etaMinutes} דקות</p>
          )}
          {order.status === 'PAYMENT_FAILED' && (
            <p className="text-red-600 text-sm mt-2">התשלום לא הושלם. ניתן לנסות הזמנה חדשה.</p>
          )}
          {order.status === 'DELIVERY_FAILED' && (
            <p className="text-red-600 text-sm mt-2">המשלוח לא הושלם. צור קשר עם התמיכה.</p>
          )}
          {order.status === 'DELIVERED' && (
            <p className="text-green-700 text-sm mt-2 font-medium">תהנה מהאוכל!</p>
          )}
        </section>

        {/* Courier card */}
        {order.courier && ['PICKED_UP', 'IN_TRANSIT'].includes(order.status) && (
          <section className="bg-white rounded-2xl p-5 shadow-sm">
            <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
              <Bike size={18} className="text-orange-500" /> השליח שלך
            </h3>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center text-orange-600 font-bold text-lg">
                {order.courier.name[0]}
              </div>
              <div className="flex-1">
                <p className="font-medium text-gray-900">{order.courier.name}</p>
                <p className="text-sm text-gray-500">
                  {order.courier.vehicleType === 'SCOOTER' ? '🛵' : order.courier.vehicleType === 'BICYCLE' ? '🚲' : '🚗'} ·
                  ⭐ {order.courier.rating.toFixed(1)}
                </p>
              </div>
              <a
                href={`tel:${order.courier.phone}`}
                className="w-10 h-10 bg-orange-500 text-white rounded-full flex items-center justify-center hover:bg-orange-600"
              >
                <Phone size={18} />
              </a>
            </div>
            {order.courier.location && (
              <a
                href={`https://www.google.com/maps?q=${order.courier.location.lat},${order.courier.location.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 flex items-center gap-2 text-sm text-orange-500 hover:underline"
              >
                <MapPin size={14} /> פתח מפה
              </a>
            )}
          </section>
        )}

        {/* Timeline */}
        {order.timeline.length > 0 && (
          <section className="bg-white rounded-2xl p-5 shadow-sm">
            <h3 className="font-semibold text-gray-900 mb-4">מצב ההזמנה</h3>
            <ol className="space-y-3">
              {order.timeline.map((step, i) => {
                const isActive = step.status === order.status;
                return (
                  <li key={step.status} className="flex items-start gap-3">
                    <div className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${
                      step.completed
                        ? 'bg-green-500 text-white'
                        : isActive
                        ? 'bg-orange-500 text-white animate-pulse'
                        : 'bg-gray-100 text-gray-400'
                    }`}>
                      {step.completed ? <CheckCircle2 size={14} /> : <span className="text-xs">{i + 1}</span>}
                    </div>
                    <div className="flex-1">
                      <p className={`text-sm font-medium ${step.completed || isActive ? 'text-gray-900' : 'text-gray-400'}`}>
                        {step.label}
                      </p>
                      {step.timestamp && (
                        <p className="text-xs text-gray-400">
                          {new Date(step.timestamp).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {/* Addresses */}
        <section className="bg-white rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 bg-orange-100 rounded-full flex items-center justify-center flex-shrink-0">
              <ChefHat size={16} className="text-orange-600" />
            </div>
            <div>
              <p className="text-xs text-gray-400">איסוף מ</p>
              <p className="text-sm font-medium text-gray-900">{order.restaurant.name}</p>
              <p className="text-xs text-gray-500">{order.restaurant.address}</p>
            </div>
          </div>
          {order.deliveryAddress && (
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 bg-green-100 rounded-full flex items-center justify-center flex-shrink-0">
                <Home size={16} className="text-green-600" />
              </div>
              <div>
                <p className="text-xs text-gray-400">מסירה ל</p>
                <p className="text-sm font-medium text-gray-900">{order.deliveryAddress.street}</p>
                <p className="text-xs text-gray-500">{order.deliveryAddress.city}</p>
              </div>
            </div>
          )}
        </section>

        {/* Cancel */}
        {canCancel && !showCancel && (
          <button
            onClick={() => setShowCancel(true)}
            className="w-full text-sm text-red-500 py-3 hover:bg-red-50 rounded-xl transition-colors"
          >
            ביטול הזמנה
          </button>
        )}
        {showCancel && (
          <section className="bg-white rounded-2xl p-5 shadow-sm border border-red-100">
            <h3 className="font-semibold text-red-600 mb-3">ביטול הזמנה</h3>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="סיבת ביטול (אופציונלי)"
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-red-200"
            />
            <div className="flex gap-2">
              <button
                onClick={() => cancelMutation.mutate()}
                disabled={cancelMutation.isPending}
                className="flex-1 bg-red-500 hover:bg-red-600 disabled:bg-gray-300 text-white py-2 rounded-xl text-sm font-medium"
              >
                {cancelMutation.isPending ? 'מבטל...' : 'אשר ביטול'}
              </button>
              <button
                onClick={() => setShowCancel(false)}
                className="flex-1 border border-gray-200 py-2 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50"
              >
                חזרה
              </button>
            </div>
          </section>
        )}

        {/* Rate after delivery */}
        {order.status === 'DELIVERED' && (
          <section className="bg-gradient-to-r from-orange-500 to-amber-500 rounded-2xl p-5 text-white text-center">
            <p className="font-semibold text-lg mb-1">איך היה?</p>
            <p className="text-sm opacity-90 mb-3">דרג את ההזמנה וצבור נקודות</p>
            <button className="bg-white text-orange-600 font-bold px-6 py-2 rounded-xl text-sm hover:bg-orange-50">
              דרג עכשיו
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
