"use strict";
function copyOrderUpdatePermission(value) {
  const date = new Date(value?.recordedAt || 0);
  const allowed = value?.allowed === true && value.policyVersion === "v1" &&
    Number.isFinite(date.getTime()) && date.getTime() > 0 && date.getTime() <= Date.now();
  return { allowed, recordedAt: allowed ? date : null, policyVersion: allowed ? "v1" : "" };
}
module.exports = { copyOrderUpdatePermission };
