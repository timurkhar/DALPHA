export function ProductMark() {
  return (
    <svg aria-hidden="true" className="product-mark" fill="none" viewBox="0 0 32 32">
      <path
        className="product-mark-frame"
        d="M16 3.8 26.6 9.9v12.2L16 28.2 5.4 22.1V9.9L16 3.8Z"
        pathLength="1"
      />
      <path className="product-mark-flow" d="M8.8 18.3c3.2-5.6 9.7-7.7 14.4-3.7" pathLength="1" />
      <path className="product-mark-flow secondary" d="M9.1 13.4c3.7 1.6 5.9 4.5 6.7 8.4" pathLength="1" />
      <circle className="product-mark-node" cx="16" cy="16" r="2.45" />
      <circle className="product-mark-dot" cx="23.2" cy="14.8" r="1.45" />
    </svg>
  );
}
