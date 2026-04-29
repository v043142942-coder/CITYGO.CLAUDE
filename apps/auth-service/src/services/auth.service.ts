import bcrypt from 'bcrypt';
import { prisma } from '@citygo/database';
import type { UserRole } from '@citygo/types';
import { ConflictError, UnauthorizedError, NotFoundError, AppError } from '@citygo/utils';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  generateOtp,
} from './token.service.js';
import { sendOtp, verifyOtp } from './otp.service.js';

const SALT_ROUNDS = 12;

export async function register(input: {
  phone: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  role?: UserRole;
}): Promise<{ userId: string }> {
  const [existingPhone, existingEmail] = await Promise.all([
    prisma.user.findUnique({ where: { phone: input.phone } }),
    prisma.user.findUnique({ where: { email: input.email } }),
  ]);

  if (existingPhone) throw new ConflictError('Phone number already registered');
  if (existingEmail) throw new ConflictError('Email already registered');

  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);

  const user = await prisma.user.create({
    data: {
      phone: input.phone,
      email: input.email,
      passwordHash,
      firstName: input.firstName,
      lastName: input.lastName,
      role: input.role ?? 'CUSTOMER',
    },
  });

  // Send OTP for phone verification
  const otp = generateOtp();
  await sendOtp(input.phone, otp);

  return { userId: user.id };
}

export async function verifyPhoneOtp(
  phone: string,
  otp: string,
  deviceInfo?: object,
  ipAddress?: string
): Promise<{ accessToken: string; refreshToken: string; user: object }> {
  const valid = await verifyOtp(phone, otp);
  if (!valid) throw new UnauthorizedError('Invalid or expired OTP');

  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user) throw new NotFoundError('User');

  // Mark phone as verified
  await prisma.user.update({
    where: { id: user.id },
    data: { phoneVerified: true },
  });

  return createSession(user, deviceInfo, ipAddress);
}

export async function login(
  phoneOrEmail: string,
  password: string,
  deviceInfo?: object,
  ipAddress?: string
): Promise<{ accessToken: string; refreshToken: string; user: object }> {
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: phoneOrEmail }, { phone: phoneOrEmail }],
      status: 'ACTIVE',
      deletedAt: null,
    },
  });

  if (!user || !user.passwordHash) {
    throw new UnauthorizedError('Invalid credentials');
  }

  const passwordValid = await bcrypt.compare(password, user.passwordHash);
  if (!passwordValid) throw new UnauthorizedError('Invalid credentials');

  return createSession(user, deviceInfo, ipAddress);
}

async function createSession(
  user: { id: string; role: string; firstName: string; lastName: string; email: string; phone: string; avatarUrl: string | null },
  deviceInfo?: object,
  ipAddress?: string
): Promise<{ accessToken: string; refreshToken: string; user: object }> {
  const refreshToken = signRefreshToken(user.id);
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 30);

  await prisma.session.create({
    data: {
      userId: user.id,
      refreshToken,
      deviceInfo: deviceInfo ?? {},
      ipAddress,
      expiresAt,
    },
  });

  const restaurantId =
    user.role === 'BUSINESS_OWNER'
      ? (await prisma.restaurant.findUnique({ where: { ownerId: user.id } }))?.id
      : undefined;

  const accessToken = signAccessToken({
    userId: user.id,
    role: user.role as UserRole,
    restaurantId,
  });

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      phone: user.phone,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      avatarUrl: user.avatarUrl,
    },
  };
}

export async function refreshTokens(
  refreshToken: string
): Promise<{ accessToken: string; refreshToken: string }> {
  let payload: { sub: string };
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new UnauthorizedError('Invalid refresh token');
  }

  const session = await prisma.session.findUnique({
    where: { refreshToken },
    include: { user: true },
  });

  if (!session || session.revoked || session.expiresAt < new Date()) {
    throw new UnauthorizedError('Session expired or revoked');
  }

  if (session.userId !== payload.sub) {
    throw new UnauthorizedError('Token mismatch');
  }

  // Rotate: revoke old, create new
  const newRefreshToken = signRefreshToken(session.userId);
  const newExpiresAt = new Date();
  newExpiresAt.setDate(newExpiresAt.getDate() + 30);

  await prisma.$transaction([
    prisma.session.update({ where: { id: session.id }, data: { revoked: true } }),
    prisma.session.create({
      data: {
        userId: session.userId,
        refreshToken: newRefreshToken,
        deviceInfo: session.deviceInfo ?? {},
        ipAddress: session.ipAddress,
        expiresAt: newExpiresAt,
      },
    }),
  ]);

  const user = session.user;
  const restaurantId =
    user.role === 'BUSINESS_OWNER'
      ? (await prisma.restaurant.findUnique({ where: { ownerId: user.id } }))?.id
      : undefined;

  const accessToken = signAccessToken({
    userId: user.id,
    role: user.role as UserRole,
    restaurantId,
  });

  return { accessToken, refreshToken: newRefreshToken };
}

export async function logout(refreshToken: string): Promise<void> {
  await prisma.session.updateMany({
    where: { refreshToken },
    data: { revoked: true },
  });
}

export async function sendPasswordReset(phoneOrEmail: string): Promise<void> {
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: phoneOrEmail }, { phone: phoneOrEmail }],
      status: 'ACTIVE',
    },
  });

  if (!user) return; // Silent fail — don't reveal if user exists

  const otp = generateOtp();
  await sendOtp(user.phone, otp);
}

export async function resetPassword(
  phone: string,
  otp: string,
  newPassword: string
): Promise<void> {
  const valid = await verifyOtp(phone, otp);
  if (!valid) throw new UnauthorizedError('Invalid or expired OTP');

  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  const updated = await prisma.user.updateMany({
    where: { phone, status: 'ACTIVE' },
    data: { passwordHash },
  });

  if (updated.count === 0) throw new NotFoundError('User');

  // Revoke all sessions
  await prisma.session.updateMany({
    where: { userId: (await prisma.user.findFirst({ where: { phone } }))!.id },
    data: { revoked: true },
  });
}
