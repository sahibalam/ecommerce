
const env = require("./env");

function getAdminAuthConfig() {
  if (!env.ADMIN_JWT_SECRET) {
    throw new Error("Admin authentication secret is not configured");
  }

  return {
    jwtSecret: env.ADMIN_JWT_SECRET,

    accessTokenTTL: env.ADMIN_ACCESS_TOKEN_TTL_SECONDS,

    refreshTokenTTL: env.ADMIN_REFRESH_TOKEN_TTL_SECONDS,

    bcryptRounds: env.ADMIN_BCRYPT_ROUNDS,

    loginMaxAttempts: env.ADMIN_LOGIN_MAX_ATTEMPTS,

    loginWindowSeconds: env.ADMIN_LOGIN_WINDOW_SECONDS,

    jwtAlgorithm: "HS256",

    jwtIssuer: `${env.APP_NAME}:admin`,

    jwtAudience: "admin-panel",

    cookies: {
      accessTokenName: "admin_access_token",

      refreshTokenName: "admin_refresh_token",

      httpOnly: true,

      secure: env.ADMIN_COOKIE_SECURE,

      sameSite: env.ADMIN_COOKIE_SAME_SITE,

      accessTokenPath: `/api/${env.API_VERSION}/admin`,

      refreshTokenPath: `/api/${env.API_VERSION}/admin/auth`
    }
  };
}

module.exports = getAdminAuthConfig;
