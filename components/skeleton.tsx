export function PageSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-48 animate-pulse rounded bg-black/5" />
      <div className="card h-64 animate-pulse" />
    </div>
  );
}
