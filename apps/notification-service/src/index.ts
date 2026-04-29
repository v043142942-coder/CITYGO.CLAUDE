import { startOrderConsumer } from './consumers/order.consumer.js';

console.log('[Notification Service] Starting...');

async function main() {
  try {
    await startOrderConsumer();
    console.log('[Notification Service] Running');
  } catch (error) {
    console.error('[Notification Service] Kafka unavailable — notifications disabled:', (error as Error).message);
    // Don't exit — allow other services to run without Kafka
  }
}

main();
