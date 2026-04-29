import type { FastifyInstance } from 'fastify';
import Stripe from 'stripe';
import { stripeConfig } from '@citygo/config';
import { handlePaymentSuccess, handlePaymentFailure } from '../services/order.service.js';

const stripe = new Stripe(stripeConfig.secretKey || 'sk_test_placeholder');

export async function webhookRoutes(app: FastifyInstance): Promise<void> {
  // Stripe requires the raw request body for signature verification.
  // We register a custom content-type parser to capture it before Fastify parses JSON.
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'buffer' },
    (_req, body, done) => done(null, body)
  );

  app.post('/stripe', async (req, reply) => {
    const sig = req.headers['stripe-signature'];

    if (!stripeConfig.webhookSecret) {
      // Dev mode: skip signature verification and process directly
      const body = req.body as Buffer;
      const event = JSON.parse(body.toString()) as Stripe.Event;
      await processStripeEvent(event);
      return reply.send({ received: true });
    }

    if (!sig) {
      return reply.code(400).send({ error: 'Missing stripe-signature header' });
    }

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(
        req.body as Buffer,
        sig,
        stripeConfig.webhookSecret
      );
    } catch (err: any) {
      app.log.error(`Stripe webhook signature verification failed: ${err.message}`);
      return reply.code(400).send({ error: `Webhook Error: ${err.message}` });
    }

    await processStripeEvent(event);
    return reply.send({ received: true });
  });
}

async function processStripeEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'payment_intent.succeeded': {
      const pi = event.data.object as Stripe.PaymentIntent;
      await handlePaymentSuccess(pi.id);
      break;
    }
    case 'payment_intent.payment_failed': {
      const pi = event.data.object as Stripe.PaymentIntent;
      const reason =
        pi.last_payment_error?.message ??
        pi.last_payment_error?.code ??
        'Unknown failure';
      await handlePaymentFailure(pi.id, reason);
      break;
    }
    case 'payment_intent.canceled': {
      const pi = event.data.object as Stripe.PaymentIntent;
      await handlePaymentFailure(pi.id, 'Payment intent canceled');
      break;
    }
    default:
      // Unhandled event types are silently ignored
      break;
  }
}
