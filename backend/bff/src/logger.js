import pino from 'pino';

export const log = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'ridesync-bff' },
  redact: ['req.headers.authorization', '*.licenseNo', '*.vehicleNo', '*.token'],
  ...(process.stdout.isTTY && { transport: { target: 'pino-pretty', options: { translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname,service' } } }),
});
