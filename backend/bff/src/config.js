const need = (k) => {
  if (!process.env[k]) throw new Error(`Missing env ${k} — copy .env.example to .env`);
  return process.env[k];
};

export const cfg = {
  port: Number(process.env.PORT || 4000),
  dev: process.env.NODE_ENV !== 'production',
  databaseUrl: need('DATABASE_URL'),
  mongoUrl: need('MONGO_URL'),
  redisUrl: need('REDIS_URL'),
  kafkaBrokers: need('KAFKA_BROKERS').split(','),
  jwtSecret: need('JWT_SECRET'),
  encryptionKey: need('ENCRYPTION_KEY'),
  alertWebhookSecret: process.env.ALERT_WEBHOOK_SECRET || '',
  corsOrigins: (process.env.CORS_ORIGINS || '').split(',').filter(Boolean),
  soapUrl: process.env.SOAP_URL || 'http://localhost:8088/TransportAuthorityService',
  osrmUrl: process.env.OSRM_URL || 'https://router.project-osrm.org',
  nominatimUrl: process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org',
  geminiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
};
