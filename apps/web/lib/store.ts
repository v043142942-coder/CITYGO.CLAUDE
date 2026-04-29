'use client';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface User {
  id: string;
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  role: string;
  avatarUrl: string | null;
}

export interface CartItem {
  menuItemId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  notes?: string;
}

export interface CartState {
  restaurantId: string | null;
  restaurantName: string;
  items: CartItem[];
  addItem: (restaurantId: string, restaurantName: string, item: CartItem) => void;
  removeItem: (menuItemId: string) => void;
  updateQuantity: (menuItemId: string, qty: number) => void;
  clearCart: () => void;
  total: () => number;
  itemCount: () => number;
}

export interface AuthState {
  user: User | null;
  isLoggedIn: boolean;
  setUser: (user: User, accessToken: string, refreshToken: string) => void;
  logout: () => void;
}

// ─── Auth Store ───────────────────────────────────────────────────────────────

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      isLoggedIn: false,
      setUser: (user, accessToken, refreshToken) => {
        if (typeof window !== 'undefined') {
          localStorage.setItem('accessToken', accessToken);
          localStorage.setItem('refreshToken', refreshToken);
        }
        set({ user, isLoggedIn: true });
      },
      logout: () => {
        if (typeof window !== 'undefined') {
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
        }
        set({ user: null, isLoggedIn: false });
      },
    }),
    { name: 'citygo-auth', partialize: (s) => ({ user: s.user, isLoggedIn: s.isLoggedIn }) }
  )
);

// ─── Cart Store ───────────────────────────────────────────────────────────────

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      restaurantId: null,
      restaurantName: '',
      items: [],

      addItem: (restaurantId, restaurantName, item) => {
        const state = get();
        // Clear cart if switching restaurants
        if (state.restaurantId && state.restaurantId !== restaurantId) {
          set({ restaurantId, restaurantName, items: [item] });
          return;
        }
        const existing = state.items.find((i) => i.menuItemId === item.menuItemId);
        if (existing) {
          set({
            restaurantId,
            restaurantName,
            items: state.items.map((i) =>
              i.menuItemId === item.menuItemId ? { ...i, quantity: i.quantity + item.quantity } : i
            ),
          });
        } else {
          set({ restaurantId, restaurantName, items: [...state.items, item] });
        }
      },

      removeItem: (menuItemId) =>
        set((s) => ({ items: s.items.filter((i) => i.menuItemId !== menuItemId) })),

      updateQuantity: (menuItemId, qty) =>
        set((s) => ({
          items: qty <= 0
            ? s.items.filter((i) => i.menuItemId !== menuItemId)
            : s.items.map((i) => (i.menuItemId === menuItemId ? { ...i, quantity: qty } : i)),
        })),

      clearCart: () => set({ restaurantId: null, restaurantName: '', items: [] }),

      total: () => get().items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0),
      itemCount: () => get().items.reduce((sum, i) => sum + i.quantity, 0),
    }),
    { name: 'citygo-cart' }
  )
);
