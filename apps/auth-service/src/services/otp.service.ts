import { twilioConfig } from '@citygo/config';
import { prisma } from '@citygo/database';

const OTP_TTL_SECONDS = 300;
const OTP_MAX_ATTEMPTS = 3;
const OTP_RATE_LIMIT = 3; // max sends per phone per hour

export async function sendOtp(phone: string, otp: string): Promise<void> {
  // Rate limit: count OTPs created in the last hour
  const oneHourAgo = new Date(Date.now() - 3600 * 1000);
  const recentCount = await prisma.otpCode.count({
    where: { phone, createdAt: { gte: oneHourAgo } },
  });

  if (recentCount >= OTP_RATE_LIMIT) {
    throw new Error('TOO_MANY_OTP_REQUESTS');
  }

  // Delete any existing OTPs for this phone
  await prisma.otpCode.deleteMany({ where: { phone } });

  // Store new OTP
  await prisma.otpCode.create({
    data: {
      phone,
      code: otp,
      expiresAt: new Date(Date.now() + OTP_TTL_SECONDS * 1000),
    },
  });

  // Send via Twilio or log in dev
  if (twilioConfig.accountSid) {
    const { default: twilio } = await import('twilio');
    const client = twilio(twilioConfig.accountSid, twilioConfig.authToken);
    await client.messages.create({
      body: `קוד האימות שלך ב-CityGO: ${otp}. תקף ל-5 דקות.`,
      from: twilioConfig.fromNumber,
      to: phone,
    });
  } else {
    console.log(`[OTP DEV] Phone: ${phone} → OTP: ${otp}`);
  }
}

export async function verifyOtp(phone: string, inputOtp: string): Promise<boolean> {
  const record = await prisma.otpCode.findFirst({
    where: { phone, expiresAt: { gte: new Date() } },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) return false;

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    await prisma.otpCode.delete({ where: { id: record.id } });
    throw new Error('OTP_MAX_ATTEMPTS_EXCEEDED');
  }

  if (record.code !== inputOtp) {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    return false;
  }

  await prisma.otpCode.delete({ where: { id: record.id } });
  return true;
}
