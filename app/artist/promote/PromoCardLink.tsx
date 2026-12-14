export function PromoCardLink({ dropId }: { dropId: string }) {
  return (
    <a
      href={`/api/artist/drops/${dropId}/promo-card`}
      download
      className="inline-block rounded-lg border border-line-strong px-3 py-2 text-xs font-bold transition-colors hover:bg-surface-2"
    >
      Download story card (PNG)
    </a>
  );
}
