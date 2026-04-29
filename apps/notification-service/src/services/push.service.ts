import { fcmConfig } from '@citygo/config';
import { prisma } from '@citygo/database';

let firebaseApp: any = null;

async function getFirebaseApp() {
  if (firebaseApp) return firebaseApp;
  if (!fcmConfig.projectId) {
    console.warn('[FCM] No Firebase config — push notifications disabled in dev');
    return null;
  }
  const admin = await import('firebase-admin');
  firebaseApp = admin.default.initializeApp({
    credential: admin.default.credential.cert({
      projectId: fcmConfig.projectId,
      privateKey: fcmConfig.privateKey.replace(/\\n/g, '\n'),
      clientEmail: fcmConfig.clientEmail,
    }),
  });
  return firebaseApp;
}

export async function sendPushToUser(
  userId: string,
  notification: { title: string; body: string; data?: Record<string, string> }
): Promise<void> {
  const tokens = await prisma.deviceToken.findMany({ where: { userId } });
  if (tokens.length === 0) return;

  const app = await getFirebaseApp();
  if (!app) {
    console.log(`[FCM DEV] Push to ${userId}: ${notification.title} — ${notification.body}`);
    return;
  }

  const admin = await import('firebase-admin');
  const messaging = admin.default.messaging(app);

  const results = await messaging.sendEachForMulticast({
    tokens: tokens.map((t: { token: string }) => t.token),
    notification: { title: notification.title, body: notification.body },
    data: notification.data ?? {},
    android: { priority: 'high' },
    apns: { payload: { aps: { contentAvailable: true } } },
  });

  // Remove invalid tokens
  const tokensToDelete: string[] = [];
  results.responses.forEach((resp, idx) => {
    if (!resp.success && resp.error?.code === 'messaging/registration-token-not-registered') {
      const token = tokens[idx]?.token;
      if (token) tokensToDelete.push(token);
    }
  });

  if (tokensToDelete.length > 0) {
    await prisma.deviceToken.deleteMany({ where: { token: { in: tokensToDelete } } });
  }
}
