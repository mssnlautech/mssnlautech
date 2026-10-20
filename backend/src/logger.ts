import { pino, stdSerializers, type Logger, type LoggerOptions } from "pino";

/**
 * Anything matching these is replaced with "[redacted]" before it is written.
 * pino's wildcard covers one level, so common nestings are listed explicitly.
 */
export const redactPaths = [
  "authorization",
  "cookie",
  "set-cookie",
  "password",
  "currentPassword",
  "token",
  "email",
  "headers.authorization",
  "headers.cookie",
  'headers["set-cookie"]',
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
  "*.authorization",
  "*.cookie",
  "*.password",
  "*.currentPassword",
  "*.token",
  "*.email",
  "*.*.password",
  "*.*.token",
  "*.*.email",
];

/** Drops the query string (reset links and similar carry tokens there) and everything else about the request. */
const reqSerializer = (req: { id?: string; method?: string; url?: string; ip?: string }) => ({
  id: req.id,
  method: req.method,
  path: req.url?.split("?")[0],
  remoteAddress: req.ip,
});

/** Postgres errors carry the offending values in `detail`/`where`; keep only what is safe to log. */
const errSerializer = (err: Error) => {
  const out = stdSerializers.err(err) as unknown as Record<string, unknown>;
  for (const key of ["detail", "where", "hint", "parameters", "query", "routine"]) delete out[key];
  return out;
};

export function loggerOptions(level: string): LoggerOptions {
  return {
    level,
    redact: { paths: redactPaths, censor: "[redacted]" },
    serializers: { req: reqSerializer, err: errSerializer },
    base: { service: "mssnlautech-backend" },
    timestamp: pino.stdTimeFunctions.isoTime,
  };
}

export function createLogger(level: string): Logger {
  return pino(loggerOptions(level));
}
