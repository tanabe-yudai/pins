import 'dotenv/config';
import express, { Application } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';

import routes from './routes';
import authMiddleware from './middleware/auth';
import { notFoundHandler, errorHandler } from './middleware/errorHandler';

const app: Application = express();
const port = parseInt(process.env.PORT || '3001', 10);

// Middleware
app.use(cors());
app.use(express.json());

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

// Apply authentication to all API routes
app.use('/api', authMiddleware);

// Mount API routes
app.use('/api', routes);

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

app.listen(port, () => {
  console.log(`API server listening on port ${port}`);
});

export default app;
