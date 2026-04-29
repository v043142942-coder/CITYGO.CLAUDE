'use client';
import { X, Plus, Minus, ShoppingBag } from 'lucide-react';
import { useCartStore } from '@/lib/store';
import { useRouter } from 'next/navigation';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function CartDrawer({ open, onClose }: CartDrawerProps) {
  const { items, restaurantName, removeItem, updateQuantity, total, clearCart } = useCartStore();
  const router = useRouter();

  const handleCheckout = () => {
    onClose();
    router.push('/checkout');
  };

  return (
    <>
      {open && <div className="fixed inset-0 bg-black/30 z-40" onClick={onClose} />}
      <aside className={`fixed top-0 left-0 h-full w-80 max-w-full bg-white z-50 shadow-2xl flex flex-col transition-transform duration-300 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between p-4 border-b">
          <div className="flex items-center gap-2">
            <ShoppingBag size={20} className="text-[#e85d04]" />
            <h2 className="font-bold text-lg">עגלת הקניות</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100">
            <X size={20} />
          </button>
        </div>

        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-3">
            <ShoppingBag size={48} className="text-gray-200" />
            <p className="text-gray-500 font-medium">העגלה ריקה</p>
            <p className="text-gray-400 text-sm">הוסף פריטים מהמסעדה</p>
          </div>
        ) : (
          <>
            <div className="px-4 py-2 bg-orange-50 border-b border-orange-100">
              <p className="text-sm font-semibold text-[#e85d04]">{restaurantName}</p>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {items.map((item) => (
                <div key={item.menuItemId} className="flex items-center gap-3">
                  <div className="flex items-center gap-1 bg-gray-50 rounded-lg p-1">
                    <button
                      onClick={() => updateQuantity(item.menuItemId, item.quantity - 1)}
                      className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-gray-200 transition-colors"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-6 text-center text-sm font-bold">{item.quantity}</span>
                    <button
                      onClick={() => updateQuantity(item.menuItemId, item.quantity + 1)}
                      className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-gray-200 transition-colors"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{item.name}</p>
                  </div>
                  <p className="text-sm font-bold text-gray-800 shrink-0">₪{(item.unitPrice * item.quantity).toFixed(0)}</p>
                </div>
              ))}
            </div>

            <div className="p-4 border-t space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">סכום ביניים</span>
                <span className="font-semibold">₪{total().toFixed(0)}</span>
              </div>
              <button
                onClick={handleCheckout}
                className="w-full bg-[#e85d04] hover:bg-[#c44e03] text-white font-bold py-3 rounded-xl transition-colors"
              >
                המשך לתשלום — ₪{total().toFixed(0)}
              </button>
              <button
                onClick={clearCart}
                className="w-full text-gray-400 text-sm hover:text-red-500 transition-colors"
              >
                נקה עגלה
              </button>
            </div>
          </>
        )}
      </aside>
    </>
  );
}
