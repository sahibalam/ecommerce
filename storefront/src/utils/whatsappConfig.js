export function parseWhatsAppConfig(response) {
  const config = response?.data?.whatsapp;

  if (
    response?.success !== true ||
    config?.enabled !== true ||
    typeof config.whatsappNumber !== "string" ||
    config.whatsappNumber.length < 8 ||
    config.whatsappNumber.length > 15 ||
    !/^[1-9][0-9]+$/.test(config.whatsappNumber)
  ) {
    return {
      enabled: false,
      whatsappNumber: ""
    };
  }

  return {
    enabled: true,
    whatsappNumber: config.whatsappNumber
  };
}
