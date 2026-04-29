import Stripe from 'stripe';
import { stripeConfig } from '@citygo/config';
import { PaymentError } from '@citygo/utils';

const stripe = new Stripe(stripeConfig.secretKey || 'sk_test_placeholder');

export async function createPaymentIntent(
  amountIls: number,
  customerId: string,
  orderNumber: string
): Promise<{ paymentIntentId: string; clientSecret: string }> {
  if (!stripeConfig.secretKey) {
    // Dev mode: return mock
    return {
      paymentIntentId: `pi_dev_${Date.now()}`,
      clientSecret: `pi_dev_${Date.now()}_secret_mock`,
    };
  }

  try {
    const amountAgorot = Math.round(amountIls * 100);
    const intent = await stripe.paymentIntents.create({
      amount: amountAgorot,
      currency: 'ils',
      capture_method: 'manual',
      metadata: { customerId, orderNumber },
    });

    return {
      paymentIntentId: intent.id,
      clientSecret: intent.client_secret!,
    };
  } catch (error) {
    throw new PaymentError('Failed to initialize payment', error);
  }
}

export async function capturePayment(paymentIntentId: string): Promise<void> {
  if (!stripeConfig.secretKey || paymentIntentId.startsWith('pi_dev_')) return;

  try {
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
    if (intent.status === 'requires_capture') {
      await stripe.paymentIntents.capture(paymentIntentId);
    } else if (intent.status !== 'succeeded') {
      throw new PaymentError(`Payment intent status: ${intent.status}`);
    }
  } catch (error) {
    if (error instanceof PaymentError) throw error;
    throw new PaymentError('Payment capture failed', error);
  }
}

export async function refundPayment(
  paymentIntentId: string,
  amountIls: number
): Promise<string> {
  if (!stripeConfig.secretKey || paymentIntentId.startsWith('pi_dev_')) {
    return `re_dev_${Date.now()}`;
  }

  const amountAgorot = Math.round(amountIls * 100);
  const refund = await stripe.refunds.create({
    payment_intent: paymentIntentId,
    amount: amountAgorot,
  });
  return refund.id;
}
