export function getApiError(error) {
  if (error?.response?.status === 404) {
    return "The requested item could not be found.";
  }

  if (error?.response?.status === 429) {
    return "Too many requests. Please try again shortly.";
  }

  if (error?.response?.status >= 500) {
    return "Our store is temporarily unavailable.";
  }

  if (
    error?.code === "ERR_NETWORK" ||
    error?.code === "ECONNABORTED"
  ) {
    return "Unable to connect. Please check your connection.";
  }

  return "Something went wrong. Please try again.";
}
