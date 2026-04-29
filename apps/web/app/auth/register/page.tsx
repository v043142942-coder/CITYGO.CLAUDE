'use client';
import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { authApi } from '@/lib/api';
import { useAuthStore } from '@/lib/store';
import toast from 'react-hot-toast';
import { Loader2, Phone } from 'lucide-react';

type Step = 'form' | 'otp';

export default function RegisterPage() {
  const [step, setStep] = useState<Step>('form');
  const [phone, setPhone] = useState('');
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '' });
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);
  const { setUser } = useAuthStore();
  const router = useRouter();
  const searchParams = useSearchParams();

  // Countdown for resend
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const update = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  // ─── Step 1: Register ────────────────────────────────────────────────────────

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await authApi.register(form);
      setPhone(form.phone);
      setStep('otp');
      setResendCooldown(60);
      toast.success('קוד אימות נשלח לנייד שלך');
      setTimeout(() => otpRefs.current[0]?.focus(), 100);
    } catch (err: any) {
      toast.error(err.response?.data?.error?.message ?? 'שגיאה בהרשמה');
    } finally {
      setLoading(false);
    }
  }

  // ─── Step 2: OTP ─────────────────────────────────────────────────────────────

  function handleOtpChange(index: number, value: string) {
    if (!/^\d*$/.test(value)) return;
    const newOtp = [...otp];
    newOtp[index] = value.slice(-1);
    setOtp(newOtp);
    if (value && index < 5) otpRefs.current[index + 1]?.focus();
  }

  function handleOtpKeyDown(index: number, e: React.KeyboardEvent) {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  }

  function handleOtpPaste(e: React.ClipboardEvent) {
    const paste = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (paste.length === 6) {
      setOtp(paste.split(''));
      otpRefs.current[5]?.focus();
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    const code = otp.join('');
    if (code.length < 6) { toast.error('הכנס את כל 6 הספרות'); return; }
    setLoading(true);
    try {
      const res = await authApi.verifyOtp({ phone, otp: code });
      const { accessToken, refreshToken, user } = res.data.data;
      setUser(user, accessToken, refreshToken);
      toast.success(`ברוך הבא, ${user.firstName}! 🎉`);
      const returnTo = searchParams.get('returnTo') ?? '/';
      router.push(returnTo);
    } catch (err: any) {
      toast.error(err.response?.data?.error?.message ?? 'קוד שגוי או פג תוקף');
      setOtp(['', '', '', '', '', '']);
      otpRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (resendCooldown > 0) return;
    try {
      await authApi.register({ ...form, phone });
      setResendCooldown(60);
      toast.success('קוד חדש נשלח');
    } catch {
      toast.error('לא ניתן לשלוח קוד כרגע');
    }
  }

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-[#f8f8f8] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <Link href="/" className="block text-center mb-8">
          <span className="text-3xl font-black text-[#e85d04]">CityGO</span>
        </Link>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          {step === 'form' ? (
            <>
              <h1 className="text-xl font-bold text-gray-900 mb-1">יצירת חשבון</h1>
              <p className="text-sm text-gray-500 mb-6">הירשם חינם ותתחיל להזמין</p>

              <form onSubmit={handleRegister} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">שם פרטי</label>
                    <input
                      type="text" value={form.firstName}
                      onChange={(e) => update('firstName', e.target.value)}
                      placeholder="ישראל" required
                      className="w-full px-3 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#e85d04] focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">שם משפחה</label>
                    <input
                      type="text" value={form.lastName}
                      onChange={(e) => update('lastName', e.target.value)}
                      placeholder="ישראלי" required
                      className="w-full px-3 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#e85d04] focus:border-transparent"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">אימייל</label>
                  <input
                    type="email" value={form.email}
                    onChange={(e) => update('email', e.target.value)}
                    placeholder="you@example.com" required
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#e85d04] focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">טלפון</label>
                  <input
                    type="tel" value={form.phone}
                    onChange={(e) => update('phone', e.target.value)}
                    placeholder="+972501234567" required
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#e85d04] focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">סיסמה</label>
                  <input
                    type="password" value={form.password}
                    onChange={(e) => update('password', e.target.value)}
                    placeholder="לפחות 8 תווים" required minLength={8}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#e85d04] focus:border-transparent"
                  />
                </div>

                <button
                  type="submit" disabled={loading}
                  className="w-full bg-[#e85d04] hover:bg-[#c44e03] disabled:opacity-60 text-white font-bold py-3 rounded-xl transition-colors flex items-center justify-center gap-2"
                >
                  {loading ? <><Loader2 size={18} className="animate-spin" /> נרשם...</> : 'הרשמה'}
                </button>
              </form>

              <p className="text-center text-sm text-gray-500 mt-5">
                כבר יש לך חשבון?{' '}
                <Link href="/auth/login" className="text-[#e85d04] font-semibold hover:underline">כניסה</Link>
              </p>
            </>
          ) : (
            <>
              <div className="text-center mb-6">
                <div className="inline-flex items-center justify-center w-14 h-14 bg-orange-100 rounded-full mb-3">
                  <Phone size={24} className="text-[#e85d04]" />
                </div>
                <h1 className="text-xl font-bold text-gray-900">אימות מספר טלפון</h1>
                <p className="text-sm text-gray-500 mt-1">
                  שלחנו קוד של 6 ספרות ל-<span className="font-medium text-gray-700">{phone}</span>
                </p>
              </div>

              <form onSubmit={handleVerify}>
                <div className="flex gap-2 justify-center mb-6" onPaste={handleOtpPaste} dir="ltr">
                  {otp.map((digit, i) => (
                    <input
                      key={i}
                      ref={(el) => { otpRefs.current[i] = el; }}
                      type="text" inputMode="numeric" maxLength={1}
                      value={digit}
                      onChange={(e) => handleOtpChange(i, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(i, e)}
                      className={`w-12 h-14 text-center text-2xl font-bold border-2 rounded-xl focus:outline-none transition-colors ${
                        digit ? 'border-[#e85d04] bg-orange-50 text-[#e85d04]' : 'border-gray-200 focus:border-[#e85d04]'
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="submit" disabled={loading || otp.join('').length < 6}
                  className="w-full bg-[#e85d04] hover:bg-[#c44e03] disabled:opacity-60 text-white font-bold py-3 rounded-xl transition-colors flex items-center justify-center gap-2"
                >
                  {loading ? <><Loader2 size={18} className="animate-spin" /> מאמת...</> : 'אמת ועבור לאפליקציה'}
                </button>
              </form>

              <div className="text-center mt-4">
                {resendCooldown > 0 ? (
                  <p className="text-sm text-gray-400">שלח שוב בעוד {resendCooldown}s</p>
                ) : (
                  <button onClick={handleResend} className="text-sm text-[#e85d04] hover:underline">
                    שלח קוד שוב
                  </button>
                )}
              </div>

              <button
                onClick={() => { setStep('form'); setOtp(['', '', '', '', '', '']); }}
                className="w-full text-sm text-gray-400 hover:text-gray-600 mt-3"
              >
                ← חזרה לפרטים
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
