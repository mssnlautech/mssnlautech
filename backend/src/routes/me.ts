import type { FastifyPluginAsync } from "fastify";

/** The signed-in member's profile, roles and verification status. Nothing else. */
export const meRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/me", async (request) => {
    const me = request.auth!;
    return {
      profile: me.profile,
      roles: me.roles,
      verificationStatus: me.verificationStatus,
    };
  });
};
