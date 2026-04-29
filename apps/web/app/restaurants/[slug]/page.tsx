'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { ArrowRight, Star, Clock, Bike, Plus, Minus, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { restaurantsApi } from '@/lib/api';
import { useCartStore } from '@/lib/store';
import { CartDrawer } from '@/components/CartDrawer';
import toast from 'react-hot-toast';

interface MenuOption { id: string; name: string; priceDelta: number; isAvailable: boolean; }
interface ModifierGroup { id: string; name: string; isRequired: boolean; minSelections: number; maxSelections: number; options: MenuOption[]; }
interface MenuItem { id: string; name: string; description?: string; basePrice: number; imageUrl?: string; calories?: number; dietaryTags: string[]; modifierGroups: ModifierGroup[]; }
interface MenuCategory { id: string; name: string; description?: string; items: MenuItem[]; }
interface Restaurant {
  id: string; name: string; slug: string; description?: string;
  logoUrl?: string; coverImageUrl?: string; cuisineTypes: string[];
  rating: number; ratingCount: number; deliveryFee: number;
  prepTimeMin: number; minOrderAmount: number; isAcceptingOrders: boolean;
  addressCity: string; addressStreet?: string;
  categories: MenuCategory[];
}

export default function RestaurantPage() {
  const { slug } = useParams<{ slug: string }>();
  const [cartOpen, setCartOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const { addItem, itemCount, restaurantName } = useCartStore();

  const { data: restaurant, isLoading } = useQuery({
    queryKey: ['restaurant', slug],
    queryFn: async () => {
      const res = await restaurantsApi.get(slug);
      return res.data.data as Restaurant;
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#f8f8f8]">
        <div className="h-56 bg-gray-200 animate-pulse" />
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
          {[...Array(4)].map((_, i) => <div key={i} className="h-24 bg-white rounded-xl animate-pulse" />)}
        </div>
      </div>
    );
  }

  if (!restaurant) return <div className="text-center py-20">מסעדה לא נמצאה</div>;

  const handleAdd = (item: MenuItem) => {
    addItem(restaurant.id, restaurant.name, {
      menuItemId: item.id,
      name: item.name,
      quantity: 1,
      unitPrice: item.basePrice,
    });
    toast.success(`${item.name} נוסף לעגלה`);
  };

  const cartCount = itemCount();
  const currentRestaurant = restaurantName;

  return (
    <div className="min-h-screen bg-[#f8f8f8] pb-24">
      {/* Cover */}
      <div className="relative h-56 bg-gradient-to-br from-orange-200 to-orange-100">
        {restaurant.coverImageUrl ? (
          <img src={restaurant.coverImageUrl} alt={restaurant.name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-6xl">🍕</div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />

        <Link href="/" className="absolute top-4 right-4 bg-white/90 backdrop-blur-sm p-2 rounded-full shadow">
          <ArrowRight size={20} className="text-gray-700" />
        </Link>

        {cartCount > 0 && (
          <button
            onClick={() => setCartOpen(true)}
            className="absolute top-4 left-4 bg-[#e85d04] text-white px-4 py-2 rounded-full flex items-center gap-2 text-sm font-bold shadow-lg"
          >
            <ShoppingBag size={16} />
            <span>{cartCount}</span>
            {currentRestaurant !== restaurant.name && <span className="text-orange-200">!</span>}
          </button>
        )}

        <div className="absolute bottom-4 right-4 left-4 text-white">
          <h1 className="text-2xl font-black">{restaurant.name}</h1>
          <p className="text-white/80 text-sm">{restaurant.cuisineTypes.join(' · ')}</p>
        </div>
      </div>

      {/* Info bar */}
      <div className="bg-white border-b border-gray-100 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center gap-4 text-sm text-gray-600">
          <div className="flex items-center gap-1">
            <Star size={14} className="text-yellow-400 fill-yellow-400" />
            <span className="font-semibold">{restaurant.rating.toFixed(1)}</span>
            <span className="text-gray-400">({restaurant.ratingCount})</span>
          </div>
          <span className="text-gray-300">·</span>
          <div className="flex items-center gap-1">
            <Clock size={14} />
            <span>{restaurant.prepTimeMin}-{restaurant.prepTimeMin + 10} דק&apos;</span>
          </div>
          <span className="text-gray-300">·</span>
          <div className="flex items-center gap-1">
            <Bike size={14} />
            <span>{restaurant.deliveryFee === 0 ? 'משלוח חינם' : `₪${restaurant.deliveryFee} משלוח`}</span>
          </div>
        </div>
      </div>

      {/* Category tabs */}
      {restaurant.categories.length > 1 && (
        <div className="sticky top-0 z-10 bg-white border-b border-gray-100 shadow-sm">
          <div className="max-w-3xl mx-auto px-4">
            <div className="flex gap-1 overflow-x-auto scrollbar-hide py-2">
              {restaurant.categories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => {
                    setActiveCategory(cat.id);
                    document.getElementById(`cat-${cat.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className={`shrink-0 px-4 py-2 rounded-full text-sm font-semibold transition-colors ${
                    activeCategory === cat.id ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Menu */}
      <div className="max-w-3xl mx-auto px-4 py-4 space-y-8">
        {restaurant.categories.map((cat) => (
          <section key={cat.id} id={`cat-${cat.id}`}>
            <h2 className="text-lg font-bold text-gray-900 mb-3">{cat.name}</h2>
            {cat.description && <p className="text-sm text-gray-500 mb-3">{cat.description}</p>}
            <div className="space-y-2">
              {cat.items.map((item) => (
                <div key={item.id} className="bg-white rounded-xl border border-gray-100 p-4 flex gap-4 hover:shadow-sm transition-shadow">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-gray-900">{item.name}</h3>
                    {item.description && <p className="text-sm text-gray-500 mt-0.5 line-clamp-2">{item.description}</p>}
                    <div className="flex items-center gap-2 mt-2">
                      <span className="font-bold text-gray-900">₪{item.basePrice}</span>
                      {item.calories && <span className="text-xs text-gray-400">{item.calories} קל&apos;</span>}
                      {item.dietaryTags?.map((tag) => (
                        <span key={tag} className="text-xs bg-green-50 text-green-700 px-2 py-0.5 rounded-full">{tag}</span>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    {item.imageUrl && (
                      <div className="w-20 h-20 rounded-xl overflow-hidden bg-gray-100">
                        <img src={item.imageUrl} alt={item.name} className="w-full h-full object-cover" />
                      </div>
                    )}
                    <button
                      onClick={() => handleAdd(item)}
                      disabled={!restaurant.isAcceptingOrders}
                      className="bg-[#e85d04] hover:bg-[#c44e03] disabled:opacity-50 text-white w-8 h-8 rounded-full flex items-center justify-center transition-colors shadow-sm"
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* Floating cart button */}
      {cartCount > 0 && (
        <div className="fixed bottom-6 left-4 right-4 max-w-3xl mx-auto z-30">
          <button
            onClick={() => setCartOpen(true)}
            className="w-full bg-[#e85d04] hover:bg-[#c44e03] text-white font-bold py-4 px-6 rounded-xl shadow-xl flex items-center justify-between transition-colors"
          >
            <span className="bg-white/20 rounded-lg px-2 py-0.5 text-sm">{cartCount}</span>
            <span>צפה בעגלה</span>
            <span>₪{useCartStore.getState().total().toFixed(0)}</span>
          </button>
        </div>
      )}

      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
    </div>
  );
}
