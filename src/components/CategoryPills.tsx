/** Colored category labels, in the same order of colors as Queer Era. */
export function CategoryPills({ categories, max = Infinity }: { categories: string[]; max?: number }) {
  if (!categories.length) return null;
  const extra = categories.length - max;
  return (
    <ul className="plain pills" aria-label="Categories">
      {categories.slice(0, max).map((name, i) => <li key={name} className={`pill pill-${i % 6}`}>{name}</li>)}
      {extra > 0 && <li>+{extra}</li>}
    </ul>
  );
}
