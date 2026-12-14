import Link from "next/link";

// Every blocking item in one place, so nothing depends on the artist noticing
// a single card further down the page. Renders nothing when all is clear.
export function NeedsAttention({ items }: { items: { label: string; href: string }[] }) {
  if (items.length === 0) return null;
  return (
    <section
      aria-labelledby="needs-attention"
      className="mb-8 rounded-xl border border-[#ff4d6d]/40 bg-surface p-4"
    >
      <h2 id="needs-attention" className="mb-2 text-sm font-bold text-[#ff4d6d]">
        Needs attention ({items.length})
      </h2>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={`${item.href}-${item.label}`}>
            <Link href={item.href} className="text-sm text-paper underline underline-offset-2">
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
