
const getCustomerAuthConfig = require(
  "../config/customerAuth"
);

function getCookieOptions(path) {
  const config = getCustomerAuthConfig();

  return {
    httpOnly: true,
    secure: config.cookies.secure,
    sameSite: config.cookies.sameSite,
    path
  };
}

function setCustomerCookies(
  res,
  accessToken,
  refreshToken,
  expiresAt
) {
  const config = getCustomerAuthConfig();

  const remaining = expiresAt
    ? Math.max(
        0,
        new Date(expiresAt).getTime() - Date.now()
      )
    : config.refreshTokenTTL * 1000;

  if (!Number.isFinite(remaining) || remaining <= 0) {
    const error = new Error("Customer session expired");
    error.statusCode = 401;
    throw error;
  }

  res.cookie(
    config.cookies.accessTokenName,
    accessToken,
    {
      ...getCookieOptions(
        config.cookies.accessTokenPath
      ),
      maxAge: Math.min(
        config.accessTokenTTL * 1000,
        remaining
      )
    }
  );

  res.cookie(
    config.cookies.refreshTokenName,
    refreshToken,
    {
      ...getCookieOptions(
        config.cookies.refreshTokenPath
      ),
      maxAge: Math.min(
        config.refreshTokenTTL * 1000,
        remaining
      )
    }
  );
}

function clearCustomerCookies(res) {
  const config = getCustomerAuthConfig();

  res.clearCookie(
    config.cookies.accessTokenName,
    getCookieOptions(
      config.cookies.accessTokenPath
    )
  );

  res.clearCookie(
    config.cookies.refreshTokenName,
    getCookieOptions(
      config.cookies.refreshTokenPath
    )
  );
}

module.exports = {
  setCustomerCookies,
  clearCustomerCookies
};
