import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import * as authService from '../services/auth.service.js';
import { AppError } from '@citygo/utils';

const registerSchema = z.object({
  phone: z.string().regex(/^\+?[0-9]{9,15}$/, 'Invalid phone number'),
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
});

const verifyOtpSchema = z.object({
  phone: z.string(),
  otp: z.string().length(6),
});

const loginSchema = z.object({
  phoneOrEmail: z.string().min(1),
  password: z.string().min(1),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

const forgotPasswordSchema = z.object({
  phoneOrEmail: z.string().min(1),
});

const resetPasswordSchema = z.object({
  phone: z.string(),
  otp: z.string().length(6),
  newPassword: z.string().min(8),
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // POST /auth/register
  app.post('/register', async (req, reply) => {
    const body = registerSchema.parse(req.body);
    const result = await authService.register(body);
    reply.code(201).send({ success: true, data: result });
  });

  // POST /auth/verify-otp
  app.post('/verify-otp', async (req, reply) => {
    const body = verifyOtpSchema.parse(req.body);
    const deviceInfo = { userAgent: req.headers['user-agent'] };
    const result = await authService.verifyPhoneOtp(
      body.phone,
      body.otp,
      deviceInfo,
      req.ip
    );
    reply.send({ success: true, data: result });
  });

  // POST /auth/login
  app.post('/login', async (req, reply) => {
    const body = loginSchema.parse(req.body);
    const deviceInfo = { userAgent: req.headers['user-agent'] };
    const result = await authService.login(
      body.phoneOrEmail,
      body.password,
      deviceInfo,
      req.ip
    );
    reply.send({ success: true, data: result });
  });

  // POST /auth/refresh
  app.post('/refresh', async (req, reply) => {
    const body = refreshSchema.parse(req.body);
    const result = await authService.refreshTokens(body.refreshToken);
    reply.send({ success: true, data: result });
  });

  // POST /auth/logout
  app.post('/logout', async (req, reply) => {
    const body = refreshSchema.parse(req.body);
    await authService.logout(body.refreshToken);
    reply.send({ success: true, data: { message: 'Logged out' } });
  });

  // POST /auth/forgot-password
  app.post('/forgot-password', async (req, reply) => {
    const body = forgotPasswordSchema.parse(req.body);
    await authService.sendPasswordReset(body.phoneOrEmail);
    reply.send({ success: true, data: { message: 'If the account exists, an OTP has been sent' } });
  });

  // POST /auth/reset-password
  app.post('/reset-password', async (req, reply) => {
    const body = resetPasswordSchema.parse(req.body);
    await authService.resetPassword(body.phone, body.otp, body.newPassword);
    reply.send({ success: true, data: { message: 'Password updated successfully' } });
  });
}
