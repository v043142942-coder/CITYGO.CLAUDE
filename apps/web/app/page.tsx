'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, MapPin, ChevronDown } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { RestaurantCard } from '@/components/RestaurantCard';
import { restaurantsApi } from '@/lib/api';

const CATEGORIES = [
  { label: 'הכל', value: '' },
  { label: '🍕 פיצה', value: 'pizza' },
  { label: '🍔 המבורגר', value: 'burger' },
  { label: '🥙 אוכל מזרחי', value: 'middle-eastern' },
  { label: '🍣 סושי', value: 'sushi' },
  { label: '🥗 בריאות', value: 'healthy' },
  { label: '🍜 אסיאתי', value: 'asian' },
];

const SORTS = [
  { label: 'מרחק', value: 'distance' },
  { label: 'דירוג', value: 'rating' },
  { label: 'זמן הכנה', value: 'delivery_time' },
];

// Default location: Tel Aviv center
const DEFAULT_LAT = 32.0853;
const DEFAULT_LNG = 34.7818;

interface Restaurant {
  id: string;
  slug: string;
  name: string;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  cuisineTypes: string[];
  rating: number;
  ratingCount: number;
  deliveryFee: number;
  prepTimeMin: number;
  minOrderAmount: number;
  freeDeliveryAbove?: number | null;
  isAcceptingOrders: boolean;
  distanceKm?: number;
}

export default function HomePage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('distance');

  const { data, isLoading } = useQuery({
    queryKey: ['restaurants', { category, sort, search }],
    queryFn: async () => {
      const res = await restaurantsApi.list({
        lat: DEFAULT_LAT,
        lng: DEFAULT_LNG,
        radius: 15,
        category: category || undefined,
        search: search || undefined,
        sort,
      });
      return res.data.data as Restaurant[];
    },
  });

  return (
    <div className="min-h-screen bg-[#f8f8f8]">
      <Navbar />

      {/* Hero */}
      <div className="bg-gradient-to-br from-[#e85d04] to-[#f4a261] text-white">
        <div className="max-w-6xl mx-auto px-4 py-10">
          <div className="flex items-center gap-2 text-sm mb-3 opacity-90">
            <MapPin size={16} />
            <span>תל אביב</span>
            <ChevronDown size={14} />
          </div>
          <h1 className="text-3xl md:text-4xl font-black mb-2">
            מה אוכלים היום? 🍽️
          </h1>
          <p className="text-white/80 mb-6">משלוח מהיר מהמסעדות הכי טובות בעיר</p>

          <div className="relative max-w-lg">
            <Search size={18} className="absolute top-1/2 -translate-y-1/2 right-4 text-gray-400" />
            <input
              type="text"
              placeholder="חפש מסעדה או מנה..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-white text-gray-900 placeholder-gray-400 pr-11 pl-4 py-3.5 rounded-xl text-sm shadow-lg focus:outline-none focus:ring-2 focus:ring-white/50"
            />
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6">
        {/* Categories */}
        <div className="flex gap-2 overflow-x-auto pb-2 mb-6 scrollbar-hide">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.value}
              onClick={() => setCategory(cat.value)}
              className={`shrink-0 px-4 py-2 rounded-full text-sm font-semibold transition-colors ${
                category === cat.value
                  ? 'bg-[#e85d04] text-white'
                  : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Sort + count */}
        <div className="flex items-center justify-between mb-4">
          <p className="text-sm text-gray-500">
            {data ? `${data.length} מסעדות` : ''}
          </p>
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500">מיין לפי:</span>
            <div className="flex gap-1">
              {SORTS.map((s) => (
                <button
                  key={s.value}
                  onClick={() => setSort(s.value)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    sort === s.value
                      ? 'bg-gray-900 text-white'
                      : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Restaurant grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="bg-white rounded-2xl h-64 animate-pulse" />
            ))}
          </div>
        ) : data && data.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.map((r) => (
              <RestaurantCard key={r.id} {...r} />
            ))}
          </div>
        ) : (
          <div className="text-center py-20">
            <p className="text-4xl mb-3">🔍</p>
            <p className="text-gray-600 font-medium">לא נמצאו מסעדות</p>
            <p className="text-gray-400 text-sm mt-1">נסה לשנות את הסינון או לחפש משהו אחר</p>
          </div>
        )}
      </div>
    </div>
  );
}
