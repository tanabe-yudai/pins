import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import hpp from 'hpp';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';

import { env } from './config/env';
import routes from './routes';
import { authMiddleware, csrfMiddleware, sessionMiddleware } from './middleware/auth';
import { notFoundHandler, errorHandler } from './middleware/errorHandler';

const app: Application = express();

// Without this, everyone behind a proxy has the same IP address for the rate limits
app.set('trust proxy', env.trustProxyHops);

// Security middleware
app.use(
  helmet({
    contentSecurityPolicy: false, // CSP is handled by nginx for frontend
    crossOriginEmbedderPolicy: false, // Allow embedding maps
  })
);
app.use(hpp()); // Prevent HTTP Parameter Pollution
app.use(cors({ origin: env.frontendUrl, credentials: true })); // Allow cookies

app.use(cookieParser());
app.use(express.json({ limit: '10kb' })); // Limit request body size

app.use(
  '/api',
  sessionMiddleware,
  rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // Limit each user, or each IP without a login, to 100 requests per windowMs
    // Devices on a store's Wi-Fi share one IP address, so it would be too strict for users
    keyGenerator: req => (req.user ? `user:${req.user.id}` : (req.ip ?? '')),
    message: { error: 'リクエストが多すぎます。しばらくしてからお試しください。' },
    standardHeaders: true,
    legacyHeaders: false,
  }),
  authMiddleware,
  csrfMiddleware,
  routes
);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
