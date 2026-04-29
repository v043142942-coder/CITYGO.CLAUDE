import jwt, { type SignOptions } from 'jsonwebtoken';
import { jwtConfig } from '@citygo/config';
import type { UserRole } from '@citygo/types';

export interface JwtPayload {
  sub: string;
  role: UserRole;
  restaurantId?: string;
  jti: string;
  iat: number;
  exp: number;
}

export function signAccessToken(payload: {
  userId: string;
  role: UserRole;
  restaurantId?: string;
}): string {
  const jwtPayload: { sub: string; role: UserRole; jti: string; restaurantId?: string } = {
    sub: payload.userId,
    role: payload.role,
    jti: crypto.randomUUID(),
  };
  if (payload.restaurantId !== undefined) jwtPayload.restaurantId = payload.restaurantId;

  return jwt.sign(jwtPayload, jwtConfig.accessSecret, { expiresIn: 900 }); // 15 min
}

export function signRefreshToken(userId: string): string {
  return jwt.sign({ sub: userId, jti: crypto.randomUUID() }, jwtConfig.refreshSecret, { expiresIn: 2592000 }); // 30 days
}

export function verifyAccessToken(token: string): JwtPayload {
  return jwt.verify(token, jwtConfig.accessSecret) as JwtPayload;
}

export function verifyRefreshToken(token: string): { sub: string; jti: string } {
  return jwt.verify(token, jwtConfig.refreshSecret) as { sub: string; jti: string };
}

export function generateOtp(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}
