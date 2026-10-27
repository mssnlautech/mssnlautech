import { LogController, type FastifyReply, type FastifyRequest } from "fastify";

const isHealthCheck = (request: FastifyRequest) =>
  (request.method === "GET" || request.method === "HEAD") && request.routeOptions.url === "/health";

/**
 * Render calls GET /health every few seconds, and its two automatic lines per call (incoming
 * request, request completed) bury everything else. Those two lines are skipped for /health only.
 * A /health request that errors or answers 400 or above is still logged, and every other route
 * and log line is unchanged.
 */
export class QuietHealthLogController extends LogController {
  override incomingRequest(request: FastifyRequest, reply: FastifyReply, metadata?: Record<string, unknown>) {
    if (isHealthCheck(request)) return;
    super.incomingRequest(request, reply, metadata);
  }

  override requestCompleted(
    error: Error | null | undefined,
    request: FastifyRequest,
    reply: FastifyReply,
    metadata?: Record<string, unknown>,
  ) {
    if (!error && reply.statusCode < 400 && isHealthCheck(request)) return;
    super.requestCompleted(error, request, reply, metadata);
  }
}
