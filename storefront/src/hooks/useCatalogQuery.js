import {
  useCallback,
  useEffect,
  useMemo,
  useState
} from "react";

import { getApiError } from "../utils/apiError";

const loadingState = Object.freeze({
  data: null,
  loading: true,
  error: null
});

export default function useCatalogQuery(loader) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);

  const request = useMemo(
    () => ({ loader, revision }),
    [loader, revision]
  );

  useEffect(() => {
    const controller = new AbortController();

    Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return;

        return request.loader(controller.signal);
      })
      .then(data => {
        if (!controller.signal.aborted) {
          setResult({
            request,
            data,
            loading: false,
            error: null
          });
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setResult({
            request,
            data: null,
            loading: false,
            error: getApiError(error)
          });
        }
      });

    return () => controller.abort();
  }, [request]);

  const retry = useCallback(() => {
    setRevision(value => value + 1);
  }, []);

  const current =
    result?.request === request
      ? result
      : loadingState;

  return {
    data: current.data,
    loading: current.loading,
    error: current.error,
    retry
  };
}
