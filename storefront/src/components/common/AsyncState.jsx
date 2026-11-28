export function LoadingState() {
  return (
    <div className="state-panel" role="status">
      <span className="spinner" aria-hidden="true" />
      <p>Loading...</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="state-panel" role="alert">
      <h2>Unable to load</h2>
      <p>{message}</p>
      {onRetry && (
        <button className="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title = "No products found",
  message = "Please explore our other products."
}) {
  return (
    <div className="state-panel">
      <h2>{title}</h2>
      <p>{message}</p>
    </div>
  );
}
