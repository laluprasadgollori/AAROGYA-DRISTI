import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { AuthSession, User } from '../models/index.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { attachNotificationSocket } from './notificationSocket.js';

export function createNotificationSocketServer(httpServer, origin) {
  const io = new Server(httpServer, {
    cors: { origin, credentials: true },
    path: '/socket.io',
  });
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== 'string' || !token) return next(new Error('Authentication required.'));
      const claims = verifyAccessToken(token);
      if (claims.typ !== 'access' || !claims.sid) return next(new Error('Invalid session.'));
      const session = await AuthSession.findOne({
        _id: claims.sid,
        userRef: claims.sub,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }).select('_id lastActivityAt');
      const user = session
        ? await User.findOne({ _id: claims.sub, isActive: true }).select('_id mustChangePassword')
        : null;
      if (!session || !user) return next(new Error('Session is unavailable.'));
      const idleCutoff = Date.now() - env.SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000;
      if (session.lastActivityAt.getTime() <= idleCutoff || user.mustChangePassword) {
        return next(new Error('Sign in again or change your temporary password to continue.'));
      }
      await AuthSession.updateOne({ _id: session._id }, { $set: { lastActivityAt: new Date() } });
      socket.data.userId = String(user._id);
      socket.data.sessionId = String(session._id);
      socket.data.tokenExpiresAt = claims.exp ? claims.exp * 1000 : Date.now();
      return next();
    } catch (error) {
      if (['JsonWebTokenError', 'TokenExpiredError'].includes(error?.name)) {
        return next(new Error('Authentication required.'));
      }
      console.error('Notification socket authentication failed.', error);
      return next(new Error('Authentication service unavailable.'));
    }
  });
  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`);
    const expiresIn = Math.max(0, socket.data.tokenExpiresAt - Date.now());
    const tokenExpiry = setTimeout(() => socket.disconnect(true), expiresIn);
    const sessionCheck = setInterval(() => {
      AuthSession.findOne({
        _id: socket.data.sessionId,
        userRef: socket.data.userId,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      })
        .select('_id')
        .then((session) => {
          if (!session) socket.disconnect(true);
        })
        .catch((error) => {
          console.error('Notification socket session check failed.', error);
          socket.disconnect(true);
        });
    }, 60_000);
    sessionCheck.unref();
    socket.on('disconnect', () => {
      clearTimeout(tokenExpiry);
      clearInterval(sessionCheck);
    });
  });
  attachNotificationSocket(io);
  return io;
}
