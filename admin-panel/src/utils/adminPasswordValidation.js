export function validateAdminPassword({
  currentPassword,
  newPassword,
  confirmPassword
}) {
  if (!currentPassword) {
    return "Enter your current password.";
  }

  const encoder = new TextEncoder();

  if (encoder.encode(currentPassword).length > 72) {
    return "Current password is invalid.";
  }

  if (newPassword.length < 12) {
    return "New password must contain at least 12 characters.";
  }

  if (encoder.encode(newPassword).length > 72) {
    return "New password must not exceed 72 UTF-8 bytes.";
  }

  if (currentPassword === newPassword) {
    return "New password must differ from your current password.";
  }

  if (newPassword !== confirmPassword) {
    return "New password and confirmation do not match.";
  }

  return "";
}
