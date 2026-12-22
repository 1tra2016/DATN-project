export default () => ({
  port: parseInt(process.env.PORT as string, 10),
  nodeEnv: process.env.NODE_ENV,
  apiPrefix: process.env.API_PREFIX,
  corsOrigin: process.env.CORS_ORIGIN,
  publicApiBaseUrl: process.env.PUBLIC_API_BASE_URL ?? 'http://localhost:3000/api',
  customerAppUrl: process.env.CUSTOMER_APP_URL ?? 'http://localhost:8080',
  adminAppUrl: process.env.ADMIN_APP_URL ?? 'http://localhost:3001',
  database: {
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT as string, 10),
    username: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_NAME,
    ssl: process.env.DB_SSL === 'true',
  },
  vnpay: {
    tmnCode: process.env.VNPAY_TMN_CODE,
    secureSecret: process.env.VNPAY_SECURE_SECRET,
    returnUrl: process.env.VNPAY_RETURN_URL,
  },
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  },
});
