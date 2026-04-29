'use client';
import Link from 'next/link';
import { ShoppingBag, User, LogOut, ClipboardList } from 'lucide-react';
import { useAuthStore, useCartStore } from '@/lib/store';
import { authApi } from '@/lib/api';
import { useRouter } from 'next/navigation';

export function Navbar() {
  const { user, isLoggedIn, logout } = useAuthStore();
  const itemCount = useCartStore((s) => s.itemCount());
  const router = useRouter();

  const handleLogout = async () => {
    try { await authApi.logout(); } catch {}
    logout();
    router.push('/');
  };

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-gray-100 shadow-sm">
      <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2">
          <span className="text-2xl font-black text-[#e85d04]">CityGO</span>
        </Link>

        <nav className="flex items-center gap-3">
          {isLoggedIn ? (
            <>
              <Link
                href="/orders"
                className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 rounded-lg hover:bg-gray-50 transition-colors"
              >
                <ClipboardList size={18} />
                <span className="hidden sm:inline">ההזמנות שלי</span>
              </Link>

              <Link
                href="/profile"
                className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 rounded-lg hover:bg-gray-50 transition-colors"
              >
                <User size={18} />
                <span className="hidden sm:inline">{user?.firstName}</span>
              </Link>

              <button
                onClick={handleLogout}
                className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-500 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"
              >
                <LogOut size={18} />
              </button>
            </>
          ) : (
            <>
              <Link
                href="/auth/login"
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-900 rounded-lg hover:bg-gray-50 transition-colors"
              >
                כניסה
              </Link>
              <Link
                href="/auth/register"
                className="px-4 py-2 text-sm font-semibold text-white bg-[#e85d04] hover:bg-[#c44e03] rounded-lg transition-colors"
              >
                הרשמה
              </Link>
            </>
          )}

          {itemCount > 0 && (
            <Link
              href="/checkout"
              className="relative flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#e85d04] hover:bg-[#c44e03] rounded-lg transition-colors"
            >
              <ShoppingBag size={18} />
              <span>{itemCount}</span>
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
