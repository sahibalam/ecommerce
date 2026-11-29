import {
  Navigate,
  useLocation
} from "react-router-dom";

import useCustomerAuth from "../../hooks/useCustomerAuth";

import {
  LoadingState,
  ErrorState
} from "../common/AsyncState";

import {
  safeAccountDestination
} from "../../utils/customerAuthValidation";

export default function CustomerRoute({
  children,
  guestOnly = false
}) {
  const auth = useCustomerAuth();
  const location = useLocation();

  if (auth.loading) return <LoadingState />;

  if (auth.sessionError) {
    return (
      <ErrorState
        message={auth.sessionError}
        onRetry={auth.retry}
      />
    );
  }

  if (guestOnly && auth.customer) {
    return (
      <Navigate
        to={safeAccountDestination(location.state?.from)}
        replace
      />
    );
  }

  if (!guestOnly && !auth.customer) {
    return (
      <Navigate
        to="/login"
        state={{ from: location.pathname }}
        replace
      />
    );
  }

  return children;
}
