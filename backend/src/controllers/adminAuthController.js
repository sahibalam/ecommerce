const {
  changeAdminPassword
} = require("../services/adminPasswordService");
const getAdminAuthConfig = require(
  "../config/adminAuth"
);

const getClientIp = require("../utils/getClientIp");

const {
  loginAdmin
} = require("../services/adminLoginService");

const {
  rotateAdminSession,
  revokeAdminSession,
  revokeSessionByRefreshToken,
  revokeAllAdminSessions
} = require("../services/adminSessionService");

const {
  verifyAccessToken
} = require("../utils/adminToken");

const {
  setAdminCookies,
  clearAdminCookies
} = require("../utils/adminCookies");

function handleError(res, error) {
const allowedStatuses = [
  400, 401, 403, 409, 429, 503
];

  const status = allowedStatuses.includes(
    error.statusCode
  )
    ? error.statusCode
    : 500;

  if (status >= 500) {
    console.error(
      "Admin API error:",
      error.name
    );
  }

  if (status === 429 && error.retryAfter) {
    res.set(
      "Retry-After",
      String(error.retryAfter)
    );
  }

  return res.status(status).json({
    success: false,
    message: status >= 500
      ? "Authentication temporarily unavailable"
      : error.message,
    code: status >= 500
      ? "ADMIN_AUTH_UNAVAILABLE"
      : error.code || "ADMIN_AUTH_ERROR"
  });
}

async function login(req, res) {
  try {
    const session = await loginAdmin({
      username: req.body?.username,
      password: req.body?.password,
      clientIp: getClientIp(req)
    });

    setAdminCookies(
      res,
      session.accessToken,
      session.refreshToken,
      session.expiresAt
    );

    return res.status(200).json({
      success: true,
      message: "Admin login successful",
      data: {
        admin: session.admin
      }
    });

  } catch (error) {
    return handleError(res, error);
  }
}

async function refresh(req, res) {
  try {
    const config = getAdminAuthConfig();

    const refreshToken = req.cookies?.[
      config.cookies.refreshTokenName
    ];

    if (!refreshToken) {
      return res.status(401).json({
        success: false,
        message: "Refresh token required",
        code: "ADMIN_REFRESH_REQUIRED"
      });
    }

    const session =
      await rotateAdminSession(refreshToken);

    setAdminCookies(
      res,
      session.accessToken,
      session.refreshToken,
      session.expiresAt
    );

    return res.status(200).json({
      success: true,
      message: "Admin session refreshed",
      data: {
        admin: session.admin
      }
    });

  } catch (error) {
    return handleError(res, error);
  }
}

function profile(req, res) {
  return res.status(200).json({
    success: true,
    data: {
      admin: req.admin
    }
  });
}

async function logout(req, res) {
  try {
    const config = getAdminAuthConfig();

    const refreshToken = req.cookies?.[
      config.cookies.refreshTokenName
    ];

    const accessToken = req.cookies?.[
      config.cookies.accessTokenName
    ];

    if (refreshToken) {
      await revokeSessionByRefreshToken(
        refreshToken
      );
    }

    if (accessToken) {
      let payload;

      try {
        payload = verifyAccessToken(accessToken);
      } catch {
        payload = null;
      }

      if (payload) {
        await revokeAdminSession(
          payload.sub,
          payload.sid
        );
      }
    }

    clearAdminCookies(res);

    return res.status(200).json({
      success: true,
      message: "Admin logged out successfully"
    });

  } catch (error) {
    return handleError(res, error);
  }
}

async function logoutAll(req, res) {
  try {
    const revokedSessions =
      await revokeAllAdminSessions(
        req.admin.id
      );

    clearAdminCookies(res);

    return res.status(200).json({
      success: true,
      message: "All admin sessions logged out",
      data: {
        revokedSessions
      }
    });

  } catch (error) {
    return handleError(res, error);
  }
}
async function changePassword(req, res) {
  try {
    const result = await changeAdminPassword({
      adminId: req.admin.id,
      currentPassword: req.body?.currentPassword,
      newPassword: req.body?.newPassword,
      confirmPassword: req.body?.confirmPassword
    });

    clearAdminCookies(res);

    return res.status(200).json({
      success: true,
      message: "Password changed successfully. Please sign in again.",
      data: {
        requiresLogin: result.requiresLogin,
        passwordChangedAt: result.passwordChangedAt
      }
    });

  } catch (error) {
    return handleError(res, error);
  }
}
module.exports = {
  login,
  refresh,
  profile,
  logout,
  logoutAll,
  changePassword
};
