
const {
  registerCustomer
} = require("../services/customerRegistrationService");

const {
  changeCustomerPassword
} = require("../services/customerPasswordService");
const getCustomerAuthConfig = require(
  "../config/customerAuth"
);

const getClientIp = require("../utils/getClientIp");

const {
  loginCustomer
} = require("../services/customerLoginService");

const {
  rotateCustomerSession,
  revokeCustomerSession,
  revokeSessionByRefreshToken,
  revokeAllCustomerSessions
} = require("../services/customerSessionService");

const {
  verifyAccessToken
} = require("../utils/customerToken");

const {
  setCustomerCookies,
  clearCustomerCookies
} = require("../utils/customerCookies");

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
      "Customer API error:",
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
      ? "CUSTOMER_AUTH_UNAVAILABLE"
      : error.code || "CUSTOMER_AUTH_ERROR"
  });
}

async function login(req, res) {
  try {
    const session = await loginCustomer({
      username: req.body?.username,
      password: req.body?.password,
      clientIp: getClientIp(req)
    });

    setCustomerCookies(
      res,
      session.accessToken,
      session.refreshToken,
      session.expiresAt
    );

    return res.status(200).json({
      success: true,
      message: "Customer login successful",
      data: {
        customer: session.customer
      }
    });

  } catch (error) {
    return handleError(res, error);
  }
}

async function refresh(req, res) {
  try {
    const config = getCustomerAuthConfig();

    const refreshToken = req.cookies?.[
      config.cookies.refreshTokenName
    ];

    if (!refreshToken) {
      return res.status(401).json({
        success: false,
        message: "Refresh token required",
        code: "CUSTOMER_REFRESH_REQUIRED"
      });
    }

    const session =
      await rotateCustomerSession(refreshToken);

    setCustomerCookies(
      res,
      session.accessToken,
      session.refreshToken,
      session.expiresAt
    );

    return res.status(200).json({
      success: true,
      message: "Customer session refreshed",
      data: {
        customer: session.customer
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
      customer: req.customer
    }
  });
}

async function logout(req, res) {
  try {
    const config = getCustomerAuthConfig();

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
        await revokeCustomerSession(
          payload.sub,
          payload.sid
        );
      }
    }

    clearCustomerCookies(res);

    return res.status(200).json({
      success: true,
      message: "Customer logged out successfully"
    });

  } catch (error) {
    return handleError(res, error);
  }
}

async function logoutAll(req, res) {
  try {
    const revokedSessions =
      await revokeAllCustomerSessions(
        req.customer.id
      );

    clearCustomerCookies(res);

    return res.status(200).json({
      success: true,
      message: "All customer sessions logged out",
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
    const result = await changeCustomerPassword({
      customerId: req.customer.id,
      currentPassword: req.body?.currentPassword,
      newPassword: req.body?.newPassword,
      confirmPassword: req.body?.confirmPassword
    });

    clearCustomerCookies(res);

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

async function register(req, res) {
  try {
    const session = await registerCustomer(
      req.body,
      getClientIp(req)
    );

    setCustomerCookies(
      res,
      session.accessToken,
      session.refreshToken,
      session.expiresAt
    );

    return res.status(201).json({
      success: true,
      message: "Customer account created",
      data: {
        customer: session.customer
      }
    });

  } catch (error) {
    return handleError(res, error);
  }
}

module.exports = {
  register,
  login,
  refresh,
  profile,
  logout,
  logoutAll,
  changePassword
};
