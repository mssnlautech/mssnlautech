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
  'headers["x-mssn-proxy-secret"]',
  'req.headers["x-mssn-proxy-secret"]',
  '*["x-mssn-proxy-secret"]',
];

/** Drops the query string (reset links and similar carry tokens there) and everything else about the request. */
// remoteAddress is the TCP peer (on Render, its proxy). The forwarded client address is not
// logged here: this line is written before the proxy secret has been checked, so it could be forged.
const reqSerializer = (req: { id?: string; method?: string; url?: string; socket?: { remoteAddress?: string } }) => ({
  id: req.id,
  method: req.method,
  path: req.url?.split("?")[0],
  remoteAddress: req.socket?.remoteAddress,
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
