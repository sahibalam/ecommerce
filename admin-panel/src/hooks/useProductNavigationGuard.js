import {
  useCallback,
  useEffect,
  useRef
} from "react";

import { useBlocker } from "react-router-dom";

import {
  navigationRegistry
} from "../utils/navigationRegistry";

import {
  shouldProtectNavigation,
  isSameNavigation
} from "../utils/productUnsavedChanges";

export default function useProductNavigationGuard({
  dirty = false,
  busy = false,
  uncertain = false
}) {
  const allowedPath = useRef(null);
  const guardId = useRef(Symbol("product-navigation"));

  useEffect(() => {
    return navigationRegistry.register(
      guardId.current,
      () => ({ dirty, busy, uncertain })
    );
  }, [dirty, busy, uncertain]);

  const protectedState = shouldProtectNavigation({
    dirty,
    busy,
    uncertain
  });

  const shouldBlock = useCallback(
    ({ currentLocation, nextLocation }) => {
      const destination =
        nextLocation.pathname +
        nextLocation.search +
        nextLocation.hash;

      if (nextLocation.pathname === "/login") {
        return false;
      }

      if (allowedPath.current === destination) {
        allowedPath.current = null;
        return false;
      }

      if (isSameNavigation(currentLocation, nextLocation)) {
        return false;
      }

      return protectedState;
    },
    [protectedState]
  );

  const blocker = useBlocker(shouldBlock);

  useEffect(() => {
    if (!protectedState) return;

    function handleBeforeUnload(event) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener(
      "beforeunload",
      handleBeforeUnload
    );

    return () => {
      window.removeEventListener(
        "beforeunload",
        handleBeforeUnload
      );
    };
  }, [protectedState]);

  function allowNextNavigation(path) {
    allowedPath.current = path;
  }

  return {
    blocker,
    allowNextNavigation
  };
}
