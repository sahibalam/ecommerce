
const getAdminAuthConfig = require(
  "../config/adminAuth"
);

function getCookieOptions(path) {
  const config = getAdminAuthConfig();

  return {
    httpOnly: true,
    secure: config.cookies.secure,
    sameSite: config.cookies.sameSite,
    path
  };
}

function setAdminCookies(
  res,
  accessToken,
  refreshToken,
  expiresAt
) {
  const config = getAdminAuthConfig();

  const remaining = expiresAt
    ? Math.max(
        0,
        new Date(expiresAt).getTime() - Date.now()
      )
    : config.refreshTokenTTL * 1000;

  if (!Number.isFinite(remaining) || remaining <= 0) {
    const error = new Error("Admin session expired");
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

function clearAdminCookies(res) {
  const config = getAdminAuthConfig();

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
  setAdminCookies,
  clearAdminCookies
};
