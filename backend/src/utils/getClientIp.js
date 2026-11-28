
const { isIP } = require("node:net");

function getClientIp(req) {
  const event = req.apiGateway?.event;

  if (event) {
    const sourceIp =
      event.requestContext?.http?.sourceIp ||
      event.requestContext?.identity?.sourceIp;

    return isIP(sourceIp || "")
      ? sourceIp
      : null;
  }

  if (
    process.env.NODE_ENV === "production" ||
    process.env.AWS_LAMBDA_FUNCTION_NAME
  ) {
    return null;
  }

  const localIp = req.socket?.remoteAddress;

  return isIP(localIp || "")
    ? localIp
    : null;
}

module.exports = getClientIp;
