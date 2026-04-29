import Link from 'next/link';
import { Star, Clock, Bike } from 'lucide-react';

interface RestaurantCardProps {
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

export function RestaurantCard({
  slug, name, logoUrl, coverImageUrl, cuisineTypes,
  rating, ratingCount, deliveryFee, prepTimeMin,
  minOrderAmount, freeDeliveryAbove, isAcceptingOrders, distanceKm,
}: RestaurantCardProps) {
  return (
    <Link href={`/restaurants/${slug}`} className="group block">
      <div className={`bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100 hover:shadow-md transition-all duration-200 ${!isAcceptingOrders ? 'opacity-70' : ''}`}>
        {/* Cover image */}
        <div className="relative h-44 bg-gradient-to-br from-orange-100 to-orange-50 overflow-hidden">
          {coverImageUrl ? (
            <img src={coverImageUrl} alt={name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <span className="text-5xl">🍕</span>
            </div>
          )}
          {!isAcceptingOrders && (
            <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
              <span className="bg-white text-gray-800 text-sm font-semibold px-3 py-1 rounded-full">סגור כרגע</span>
            </div>
          )}
          {freeDeliveryAbove && deliveryFee > 0 && (
            <div className="absolute top-3 right-3 bg-green-500 text-white text-xs font-bold px-2 py-1 rounded-full">
              משלוח חינם מ-₪{freeDeliveryAbove}
            </div>
          )}
          {logoUrl && (
            <div className="absolute bottom-3 right-3 w-12 h-12 rounded-xl overflow-hidden border-2 border-white shadow-md">
              <img src={logoUrl} alt="" className="w-full h-full object-cover" />
            </div>
          )}
        </div>

        {/* Content */}
        <div className="p-4">
          <h3 className="font-bold text-gray-900 text-base mb-1">{name}</h3>
          <p className="text-sm text-gray-500 mb-3">{cuisineTypes.join(' · ')}</p>

          <div className="flex items-center gap-3 text-sm text-gray-600">
            <div className="flex items-center gap-1">
              <Star size={14} className="text-yellow-400 fill-yellow-400" />
              <span className="font-semibold">{rating.toFixed(1)}</span>
              <span className="text-gray-400">({ratingCount})</span>
            </div>
            <span className="text-gray-300">·</span>
            <div className="flex items-center gap-1">
              <Clock size={14} />
              <span>{prepTimeMin}-{prepTimeMin + 10} דק&apos;</span>
            </div>
            <span className="text-gray-300">·</span>
            <div className="flex items-center gap-1">
              <Bike size={14} />
              <span>{deliveryFee === 0 ? 'חינם' : `₪${deliveryFee}`}</span>
            </div>
            {distanceKm !== undefined && (
              <>
                <span className="text-gray-300">·</span>
                <span>{distanceKm < 1 ? `${Math.round(distanceKm * 1000)}מ` : `${distanceKm.toFixed(1)}ק"מ`}</span>
              </>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
