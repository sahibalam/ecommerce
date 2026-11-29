
const env = require("./env");

function getCustomerAuthConfig() {
  if (!env.CUSTOMER_JWT_SECRET) {
    throw new Error("Customer authentication secret is not configured");
  }

  return {
    jwtSecret: env.CUSTOMER_JWT_SECRET,

    accessTokenTTL: env.CUSTOMER_ACCESS_TOKEN_TTL_SECONDS,

    refreshTokenTTL: env.CUSTOMER_REFRESH_TOKEN_TTL_SECONDS,

    bcryptRounds: env.CUSTOMER_BCRYPT_ROUNDS,

    loginMaxAttempts: env.CUSTOMER_LOGIN_MAX_ATTEMPTS,

    loginWindowSeconds: env.CUSTOMER_LOGIN_WINDOW_SECONDS,

    jwtAlgorithm: "HS256",

    jwtIssuer: `${env.APP_NAME}:customer`,

    jwtAudience: "customer-storefront",

    cookies: {
      accessTokenName: "customer_access_token",

      refreshTokenName: "customer_refresh_token",

      httpOnly: true,

      secure: env.CUSTOMER_COOKIE_SECURE,

      sameSite: env.CUSTOMER_COOKIE_SAME_SITE,

      accessTokenPath: `/api/${env.API_VERSION}/customer`,

      refreshTokenPath: `/api/${env.API_VERSION}/customer/auth`
    }
  };
}

module.exports = getCustomerAuthConfig;
