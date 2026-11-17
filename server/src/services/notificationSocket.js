let io;

export function attachNotificationSocket(socketServer) {
  io = socketServer;
}

export function publishNotification(userId, notification) {
  if (io && userId) io.to(`user:${String(userId)}`).emit('notification', notification);
}
