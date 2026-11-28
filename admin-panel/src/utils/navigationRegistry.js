export function createNavigationRegistry() {
  const guards = new Map();

  function register(id, guard) {
    guards.set(id, guard);

    return () => {
      if (guards.get(id) === guard) {
        guards.delete(id);
      }
    };
  }

  function getState() {
    const result = {
      dirty: false,
      busy: false,
      uncertain: false
    };

    for (const guard of guards.values()) {
      const state = guard();

      result.dirty ||= Boolean(state.dirty);
      result.busy ||= Boolean(state.busy);
      result.uncertain ||= Boolean(state.uncertain);
    }

    return result;
  }

  return { register, getState };
}

export function canSaveAndLeave({
  dirty = false,
  busy = false,
  uncertain = false,
  independentDirty = false,
  saveAvailable = true
} = {}) {
  return Boolean(
    dirty &&
    !busy &&
    !uncertain &&
    !independentDirty &&
    saveAvailable
  );
}

export function hasPendingInputs(values = {}) {
  return Object.values(values).some(
    value => typeof value === "string" && value.length > 0
  );
}

export function getLogoutDecision(state = {}) {
  if (state.busy) return "blocked";

  if (state.dirty || state.uncertain) {
    return "confirm";
  }

  return "allow";
}

export const navigationRegistry =
  createNavigationRegistry();
