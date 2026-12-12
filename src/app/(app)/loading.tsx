export default function Loading() {
  return (
    <div className="space-y-4 pt-2" aria-busy>
      <div className="skeleton h-44" />
      <div className="grid grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-20" />)}</div>
      <div className="skeleton h-64" />
    </div>
  );
}
