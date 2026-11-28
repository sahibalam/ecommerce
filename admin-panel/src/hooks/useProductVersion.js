import {
  useState,
  useSyncExternalStore
} from "react";

import {
  createProductVersionController
} from "../utils/productVersionController.js";

export default function useProductVersion(
  initialVersion = null
) {
  const [controller] = useState(() =>
    createProductVersionController(initialVersion)
  );

  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState
  );

  return {
    controller,
    ...state,

    blocked:
      Boolean(state.conflict) ||
      state.uncertain
  };
}
