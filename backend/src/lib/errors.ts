import { ZodError, type ZodType } from "zod";

/**
 * An error whose message is safe to show the client. Throw this for expected failures
 * (not found, conflict, forbidden). Anything else that reaches the error handler is
 * treated as a bug and answered with a generic 500.
 */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    /** For 429s: seconds until the client may retry (sent as Retry-After). */
    public readonly retryAfterSec?: number,
    /** Facts the client may show beside the code, sent as error.details. Never secrets or echoed input. */
    public readonly details?: ErrorDetails,
  ) {
    super(message);
    this.name = "AppError";
  }
}

/** Fixed public wording per status, so framework messages (which can quote input) never reach the client. */
const statusText: Record<number, { code: string; message: string }> = {
  400: { code: "bad_request", message: "The request could not be understood." },
  401: { code: "unauthorized", message: "Sign in to continue." },
  403: { code: "forbidden", message: "You do not have access to this." },
  404: { code: "not_found", message: "Not found." },
  405: { code: "method_not_allowed", message: "That method is not allowed here." },
  408: { code: "request_timeout", message: "The request took too long." },
  409: { code: "conflict", message: "That conflicts with existing data." },
  413: { code: "payload_too_large", message: "The request is too large." },
  415: { code: "unsupported_media_type", message: "Unsupported content type." },
  422: { code: "unprocessable", message: "The request could not be processed." },
  429: { code: "rate_limited", message: "Too many requests. Please slow down." },
};

export type ErrorDetails = Record<string, string | number | boolean | null>;

export type PublicError = {
  statusCode: number;
  code: string;
  message: string;
  issues?: { path: string; message: string }[];
  retryAfterSec?: number;
  details?: ErrorDetails;
};

/** Maps any thrown value to what the client may see. Pure, so it is easy to test. */
export function toPublicError(error: unknown): PublicError {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
      ...(error.retryAfterSec ? { retryAfterSec: error.retryAfterSec } : {}),
      ...(error.details ? { details: error.details } : {}),
    };
  }
  if (error instanceof ZodError) {
    return {
      statusCode: 400,
      code: "validation_error",
      message: "Some fields are invalid.",
      // zod issue messages describe the rule, not the submitted value.
      issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    };
  }
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  if (typeof status === "number" && status >= 400 && status < 500) {
    const known = statusText[status];
    return { statusCode: status, ...(known ?? { code: "client_error", message: "The request was rejected." }) };
  }
  return { statusCode: 500, code: "internal_error", message: "Something went wrong. Please try again." };
}

/**
 * Validate untrusted input with a zod schema. The frontend's schemas are for UX only;
 * every route must run its own input through this. Throws a ZodError (answered as 400).
 */
export function parseInput<T extends ZodType>(schema: T, input: unknown) {
  return schema.parse(input);
}
