import {
  useState,
  useEffect,
  useRef
} from "react";

import AuthContext from "./AuthContext";

import {
  sessionRefresh
} from "../api/apiClient";

import {
  loginAdmin,
  getAdminProfile,
  logoutAdmin,
  logoutAllAdminSessions,
  changeAdminPassword
} from "../services/adminAuthService";

let bootstrapPromise = null;

async function restoreSession() {
  try {
    const response = await getAdminProfile();

    return response.data.admin;
  } catch (error) {
    if (error.response?.status === 401) {
      return null;
    }

    throw error;
  }
}

function bootstrapSession() {
  if (!bootstrapPromise) {
    bootstrapPromise = restoreSession().finally(() => {
      bootstrapPromise = null;
    });
  }

  return bootstrapPromise;
}

export default function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const operationRef = useRef(false);

  useEffect(() => {
    let active = true;

    const unsubscribe = sessionRefresh.subscribe(() => {
      if (active) {
        setAdmin(null);
        setSessionError(
          "Your session has expired. Please sign in again."
        );
      }
    });

    bootstrapSession()
      .then(result => {
        if (active) {
          setAdmin(result);
          setSessionError("");
        }
      })
      .catch(() => {
        if (active) {
          setSessionError(
            "Unable to connect to the authentication service."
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
  }, []);

  async function runOperation(operation) {
    if (operationRef.current) {
      throw new Error(
        "Another account operation is in progress."
      );
    }

    operationRef.current = true;
    setAuthBusy(true);

    try {
      return await operation();
    } finally {
      operationRef.current = false;
      setAuthBusy(false);
    }
  }

  function login(username, password) {
    return runOperation(async () => {
      const response = await loginAdmin(username, password);

      setAdmin(response.data.admin);
      setSessionError("");

      return response.data.admin;
    });
  }

  function logout() {
    return runOperation(async () => {
      await logoutAdmin();

      setAdmin(null);
      setSessionError("");
    });
  }

  function logoutAll() {
    return runOperation(async () => {
      const response = await logoutAllAdminSessions();

      setAdmin(null);
      setSessionError(
        "All sessions have been signed out. Please sign in again."
      );

      return response;
    });
  }

  function changePassword(passwords) {
    return runOperation(async () => {
      const response = await changeAdminPassword(passwords);

      setAdmin(null);
      setSessionError(
        "Password changed successfully. Sign in with your new password."
      );

      return response;
    });
  }

  return (
    <AuthContext.Provider
      value={{
        admin,
        loading,
        sessionError,
        authBusy,
        isAuthenticated: Boolean(admin),
        login,
        logout,
        logoutAll,
        changePassword
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
