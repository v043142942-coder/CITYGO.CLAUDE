'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authApi } from '@/lib/api';
import { useAuthStore } from '@/lib/store';
import toast from 'react-hot-toast';

export default function LoginPage() {
  const [form, setForm] = useState({ phoneOrEmail: '', password: '' });
  const [loading, setLoading] = useState(false);
  const { setUser } = useAuthStore();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await authApi.login(form);
      const { accessToken, refreshToken, user } = res.data.data;
      setUser(user, accessToken, refreshToken);
      toast.success(`ברוך הבא, ${user.firstName}!`);
      router.push('/');
    } catch (err: any) {
      toast.error(err.response?.data?.error?.message ?? 'שגיאה בכניסה');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f8f8] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <Link href="/" className="block text-center mb-8">
          <span className="text-3xl font-black text-[#e85d04]">CityGO</span>
        </Link>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <h1 className="text-xl font-bold text-gray-900 mb-1">כניסה לחשבון</h1>
          <p className="text-sm text-gray-500 mb-6">הזן את פרטיך כדי להמשיך</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">אימייל או טלפון</label>
              <input
                type="text"
                value={form.phoneOrEmail}
                onChange={(e) => setForm({ ...form, phoneOrEmail: e.target.value })}
                placeholder="customer@test.com"
                required
                className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#e85d04] focus:border-transparent"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">סיסמה</label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••"
                required
                className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#e85d04] focus:border-transparent"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#e85d04] hover:bg-[#c44e03] disabled:opacity-60 text-white font-bold py-3 rounded-xl transition-colors"
            >
              {loading ? 'מתחבר...' : 'כניסה'}
            </button>
          </form>

          <p className="text-center text-sm text-gray-500 mt-5">
            אין לך חשבון?{' '}
            <Link href="/auth/register" className="text-[#e85d04] font-semibold hover:underline">
              הרשמה חינם
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
