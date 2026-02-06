import 'dotenv/config';
import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import hpp from 'hpp';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';

import routes from './routes';
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import keysRoutes from './routes/keys';
import { authMiddleware, csrfMiddleware } from './middleware/auth';
import { tenantMiddleware } from './middleware/tenant';
import { adminAuthMiddleware } from './middleware/adminAuth';
import { notFoundHandler, errorHandler } from './middleware/errorHandler';

const app: Application = express();
const port = parseInt(process.env.PORT || '3001', 10);
const baseDomain = process.env.BASE_DOMAIN || 'localhost';

// Security middleware
app.use(
  helmet({
    contentSecurityPolicy: false, // CSP is handled by nginx for frontend
    crossOriginEmbedderPolicy: false, // Allow embedding maps
  })
);
app.use(hpp()); // Prevent HTTP Parameter Pollution

// CORS configuration - support wildcard subdomains
const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, etc.)
    if (!origin) return callback(null, true);

    // Allow any subdomain of the base domain
    const pattern = new RegExp(`^https?://([a-z0-9-]+\\.)?${baseDomain.replace('.', '\\.')}(:\\d+)?$`);
    if (pattern.test(origin)) {
      return callback(null, true);
    }

    callback(new Error('CORS policy: origin not allowed'));
  },
  credentials: true, // Allow cookies
};
app.use(cors(corsOptions));

// Middleware
app.use(cookieParser());
app.use(express.json({ limit: '10kb' })); // Limit request body size

// Rate limiting middleware
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  message: { error: 'リクエストが多すぎます。しばらくしてからお試しください。' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Apply rate limiting to all API routes
app.use('/api/', limiter);

// Tenant resolution (before auth, skips /api/admin and /api/health)
app.use('/api', tenantMiddleware);

// SaaS admin routes (no tenant context, separate auth)
app.use('/api/admin', adminAuthMiddleware, adminRoutes);

// Apply authentication middleware to all tenant API routes
app.use('/api', authMiddleware);

// Apply CSRF protection for state-changing requests
app.use('/api', csrfMiddleware);

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api/keys', keysRoutes);
app.use('/api', routes);

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

app.listen(port, () => {
  console.log(`API server listening on port ${port}`);
  console.log(`Base domain: ${baseDomain}`);
});

export default app;
