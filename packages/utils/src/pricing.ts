import { pricingConfig } from '@citygo/config';
import { haversineKm } from './geo.js';

export interface DeliveryFeeInput {
  restaurantLat: number;
  restaurantLng: number;
  customerLat: number;
  customerLng: number;
  restaurantBaseDeliveryFee: number;
  restaurantFreeDeliveryAbove?: number | null;
  subtotal: number;
  surgeMultiplier?: number;
}

export function calculateDeliveryFee(input: DeliveryFeeInput): number {
  if (
    input.restaurantFreeDeliveryAbove != null &&
    input.subtotal >= input.restaurantFreeDeliveryAbove
  ) {
    return 0;
  }

  const distanceKm = haversineKm(
    input.restaurantLat,
    input.restaurantLng,
    input.customerLat,
    input.customerLng
  );

  const distanceBonus = Math.max(0, distanceKm - 2) * pricingConfig.deliveryFeePerKm;
  let fee = input.restaurantBaseDeliveryFee + distanceBonus;
  fee = Math.min(fee, pricingConfig.maxDeliveryFee);

  const surge = input.surgeMultiplier ?? 1.0;
  fee = fee * surge;

  return Math.round(fee * 100) / 100;
}

export function calculateServiceFee(subtotal: number): number {
  const fee = subtotal * pricingConfig.serviceFeeRate;
  return Math.min(Math.round(fee * 100) / 100, pricingConfig.maxServiceFee);
}

export interface CourierPayInput {
  distanceKm: number;
  surgeMultiplier: number;
  tipAmount: number;
}

export function calculateCourierPay(input: CourierPayInput): {
  basePay: number;
  distanceBonus: number;
  peakBonus: number;
  tipAmount: number;
  total: number;
} {
  const basePay = 8;
  const distanceBonus = Math.max(0, input.distanceKm - 2) * 1.5;
  const peakBonus = basePay * (input.surgeMultiplier - 1.0);

  const total =
    Math.round((basePay + distanceBonus + peakBonus + input.tipAmount) * 100) / 100;

  return {
    basePay,
    distanceBonus: Math.round(distanceBonus * 100) / 100,
    peakBonus: Math.round(peakBonus * 100) / 100,
    tipAmount: input.tipAmount,
    total,
  };
}

export function getSurgeMultiplier(demandCount: number, supplyCount: number): number {
  if (supplyCount === 0) return 2.0;
  const ratio = demandCount / supplyCount;
  const threshold = pricingConfig.surgeThresholds
    .slice()
    .reverse()
    .find((t) => ratio >= t.ratio);
  return threshold?.multiplier ?? 1.0;
}
