import {
  useEffect,
  useRef,
  useState
} from "react";

import CustomerAuthContext from "./CustomerAuthContext";

import {
  customerSessionRefresh
} from "../api/customerApiClient";

import {
  getCustomerProfile,
  loginCustomer,
  registerCustomer,
  logoutCustomer,
  logoutAllCustomerSessions,
  changeCustomerPassword,
  updateCustomerProfile
} from "../services/customerAuthService";

let bootstrapPromise = null;

function bootstrap() {
  if (!bootstrapPromise) {
    bootstrapPromise = getCustomerProfile()
      .catch(error => {
        if (error.response?.status === 401) {
          return null;
        }

        throw error;
      })
      .finally(() => {
        bootstrapPromise = null;
      });
  }

  return bootstrapPromise;
}

export default function CustomerAuthProvider({ children }) {
  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sessionError, setSessionError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);

  const operationRef = useRef(false);

  useEffect(() => {
    let active = true;

    const unsubscribe = customerSessionRefresh.subscribe(() => {
      if (active) {
        setCustomer(null);
        setNotice("Please sign in to continue.");
      }
    });

    bootstrap()
      .then(result => {
        if (active) {
          setCustomer(result);
          setSessionError("");
        }
      })
      .catch(() => {
        if (active) {
          setSessionError(
            "Unable to connect to the account service."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [revision]);

  function retry() {
    if (operationRef.current) return;

    customerSessionRefresh.resume();
    setLoading(true);
    setSessionError("");
    setRevision(value => value + 1);
  }

  async function run(operation) {
    if (loading || operationRef.current) {
      throw new Error("Another account operation is in progress.");
    }

    operationRef.current = true;
    setBusy(true);

    try {
      return await operation();
    } finally {
      operationRef.current = false;
      setBusy(false);
    }
  }

  function login(username, password) {
    return run(async () => {
      const result = await loginCustomer(username, password);
      setCustomer(result);
      setSessionError("");
      setNotice("");
      return result;
    });
  }

  function register(payload) {
    return run(async () => {
      const result = await registerCustomer(payload);
      setCustomer(result);
      setSessionError("");
      setNotice("");
      return result;
    });
  }

  function updateProfile(payload) {
    return run(async () => {
      const result = await updateCustomerProfile(payload);
      setCustomer(result);
      setSessionError("");
      return result;
    });
  }

  function logout() {
    return run(async () => {
      await logoutCustomer();
      setCustomer(null);
      setNotice("You have been signed out.");
    });
  }

  function logoutAll() {
    return run(async () => {
      await logoutAllCustomerSessions();
      setCustomer(null);
      setNotice("All devices have been signed out.");
    });
  }

  function changePassword(payload) {
    return run(async () => {
      await changeCustomerPassword(payload);
      setCustomer(null);
      setNotice(
        "Password changed successfully. Please sign in again."
      );
    });
  }

  return (
    <CustomerAuthContext.Provider value={{
      customer,
      loading,
      busy,
      sessionError,
      notice,
      retry,
      login,
      register,
      updateProfile,
      logout,
      logoutAll,
      changePassword
    }}>
      {children}
    </CustomerAuthContext.Provider>
  );
}
