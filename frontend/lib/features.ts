// Feature flags: switch unreleased parts of the site off for the public launch without
// deleting code. Each flag reads a NEXT_PUBLIC_ variable so it works in server and
// browser code alike; the value is fixed at build time, so changing it needs a redeploy.
//
// Unset, a flag is ON in local development (`next dev`) and OFF in production builds,
// so developers keep seeing the feature while the live site hides it. Set the variable
// to "true" or "false" to override either way.

function flag(value: string | undefined) {
  if (value === "true") return true;
  if (value === "false") return false;
  return process.env.NODE_ENV === "development";
}

export const features = {
  /** Sign in, register and everything under /portal. Off: the header button says "Coming soon" and those pages 404. */
  memberPortal: flag(process.env.NEXT_PUBLIC_FEATURE_MEMBER_PORTAL),
};
