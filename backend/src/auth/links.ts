// Links placed in emails. The frontend must provide the /login and /reset-password pages.

/** Where the browser lands after the verify link: success, or `/login?error=CODE` when it fails. */
export const verifiedLandingPath = "/login?verified=1";

/** The link in the confirmation email. The backend decides where the browser goes next. */
export const verificationUrl = (appUrl: string, token: string) =>
  `${appUrl}/api/auth/verify-email?token=${encodeURIComponent(token)}`;

/** The reset page reads ?token= and POSTs it with the new password to /api/auth/reset-password. */
export const passwordResetUrl = (appUrl: string, token: string) =>
  `${appUrl}/reset-password?token=${encodeURIComponent(token)}`;

export const signInUrl = (appUrl: string) => `${appUrl}/login`;

/** A member portal page, e.g. portalUrl(appUrl, "tickets/T-ABC"). Path segments are built by us, never from input. */
export const portalUrl = (appUrl: string, path = "") => `${appUrl}/portal${path ? `/${path}` : ""}`;
