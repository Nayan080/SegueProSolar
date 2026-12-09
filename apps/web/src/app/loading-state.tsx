export function LoadingState({ title }: { title: string }) {
  return <main className="wrap workspace" aria-busy="true"><h1>{title}</h1><p role="status">Loading…</p>
    <div className="loading-grid" aria-hidden="true"><div className="panel loading-block"/><div className="panel loading-block"/></div>
  </main>;
}
