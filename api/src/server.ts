import 'dotenv/config';
import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import hpp from 'hpp';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';

import routes from './routes';
import authRoutes from './routes/auth';
import { authMiddleware, csrfMiddleware } from './middleware/auth';
import { notFoundHandler, errorHandler } from './middleware/errorHandler';

const app: Application = express();
const port = parseInt(process.env.PORT || '3001', 10);

// Security middleware
app.use(
  helmet({
    contentSecurityPolicy: false, // CSP is handled by nginx for frontend
    crossOriginEmbedderPolicy: false, // Allow embedding maps
  })
);
app.use(hpp()); // Prevent HTTP Parameter Pollution

// CORS configuration
const corsOptions = {
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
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

// Apply authentication middleware to all API routes
app.use('/api', authMiddleware);

// Apply CSRF protection for state-changing requests
app.use('/api', csrfMiddleware);

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api', routes);

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

app.listen(port, () => {
  console.log(`API server listening on port ${port}`);
});

export default app;
