export const passwordlessProvisioning = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID) || process.env.PASSWORDLESS_PROVISIONING === "true";
