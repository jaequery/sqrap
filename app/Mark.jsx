// Sqrap's mark, "Saved page": a solid page with a bookmark ribbon cut out of it.
// One color, from the parent's `currentColor`; the parent's CSS sizes it. Used by
// server and client components alike, so keep server-only imports out of here.
// The tab icon (app/icon.svg) is the same shape redrawn on a 16px grid.
export default function Mark() {
  return (
    <svg viewBox="6 6 52 52" aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" d="M18 8H46A10 10 0 0 1 56 18V46A10 10 0 0 1 46 56H18A10 10 0 0 1 8 46V18A10 10 0 0 1 18 8ZM29 8V39L37 32L45 39V8Z" />
    </svg>
  );
}
