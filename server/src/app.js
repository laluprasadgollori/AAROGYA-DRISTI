import compression from 'compression';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import express from 'express';
import mongoSanitize from 'express-mongo-sanitize';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { requestId } from './middleware/requestId.js';
import healthRoutes from './routes/healthRoutes.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import patientRoutes from './routes/patientRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import aiDoctorRoutes from './routes/aiDoctorRoutes.js';
import locationRoutes from './routes/locationRoutes.js';
import syncRoutes from './routes/syncRoutes.js';
import videoRoutes from './routes/videoRoutes.js';
import screeningRoutes from './routes/screeningRoutes.js';
import doctorRoutes from './routes/doctorRoutes.js';
import navigationRoutes from './routes/navigationRoutes.js';
import districtRoutes from './routes/districtRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import privacyRoutes from './routes/privacyRoutes.js';
import governanceRoutes from './routes/governanceRoutes.js';
import qrRoutes from './routes/qrRoutes.js';
import { recordSystemError } from './services/systemErrorBuffer.js';
import { writeAuditLog } from './services/auditService.js';

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use(requestId);
app.use((req, res, next) => {
  res.on('finish', () => {
    if (res.statusCode >= 500) {
      recordSystemError({
        requestId: req.id,
        method: req.method,
        path: req.baseUrl + (req.route?.path || req.path),
        statusCode: res.statusCode,
      });
    }
    if ([403, 404].includes(res.statusCode) && req.user) {
      writeAuditLog({
        req,
        actor: req.user,
        action: 'access_denied',
        result: 'denied',
        severity: 'medium',
        resourceType: req.baseUrl + (req.route?.path || req.path),
        resourceId: req.params?.patientId || req.params?.id,
        reasonCode: 'access_rejected',
      }).catch((error) => {
        console.error('Denied-access audit write failed.', error);
      });
    }
  });
  next();
});
app.use(
  pinoHttp({
    customProps: (req) => ({ requestId: req.id }),
    redact: ['req.url', 'req.headers.authorization', 'req.headers.cookie'],
  }),
);
app.use((req, res, next) => {
  if (env.NODE_ENV === 'production' && !req.secure) {
    return res.status(426).json({
      error: {
        code: 'HTTPS_REQUIRED',
        message: 'Use the secure HTTPS address to continue.',
        requestId: req.id,
      },
    });
  }
  return next();
});
app.use(
  helmet({
    hsts: { maxAge: 63072000, includeSubDomains: true, preload: true },
    contentSecurityPolicy: {
      directives: {
        connectSrc: [
          "'self'",
          'https://maps.googleapis.com',
          'https://*.daily.co',
          'https://*.dailywebrtc.com',
          'https://*.dailywebrtc.net',
          'https://prod-ks.pluot.blue',
          'wss://*.daily.co',
          'wss://*.dailywebrtc.com',
          'wss://*.dailywebrtc.net',
        ],
        frameSrc: ["'self'"],
        imgSrc: [
          "'self'",
          'data:',
          'https://maps.googleapis.com',
          'https://maps.gstatic.com',
          'https://*.google.com',
          'https://*.googleapis.com',
          'https://*.gstatic.com',
        ],
        mediaSrc: ["'self'", 'blob:', 'https:'],
        scriptSrc: [
          "'self'",
          'https://maps.googleapis.com',
          'https://*.daily.co',
          'https://*.dailywebrtc.com',
          'https://*.dailywebrtc.net',
        ],
        workerSrc: ["'self'", 'blob:'],
      },
    },
  }),
);
app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
app.use(compression());
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(mongoSanitize());
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait a few minutes and try again.',
          requestId: req.id,
        },
      }),
  }),
);

app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api', patientRoutes);
app.use('/api', doctorRoutes);
app.use('/api', privacyRoutes);
app.use('/api', notificationRoutes);
app.use('/api/qr', qrRoutes);
app.use('/api/v1', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1', patientRoutes);
app.use('/api/v1/qr', qrRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1', patientRoutes);
app.use('/api/ai-doctor', aiDoctorRoutes);
app.use('/api/v1/ai-doctor', aiDoctorRoutes);
app.use('/api/locations', locationRoutes);
app.use('/api/v1/locations', locationRoutes);
app.use('/api/v1/ai', aiRoutes);
app.use('/api/v1', syncRoutes);
app.use('/api/v1', videoRoutes);
app.use('/api/v1', screeningRoutes);
app.use('/api/v1', doctorRoutes);
app.use('/api/v1', navigationRoutes);
app.use('/api/v1', districtRoutes);
app.use('/api/v1', notificationRoutes);
app.use('/api/v1', privacyRoutes);
app.use('/api/v1/admin', governanceRoutes);
app.use(notFound);
app.use(errorHandler);

export default app;
