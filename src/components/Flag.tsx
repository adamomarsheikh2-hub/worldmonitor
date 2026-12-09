// Country flag from the server's bundled SVGs (emoji flags don't render on Windows).
export function Flag({ iso3, size = 16 }: { iso3: string; size?: number }) {
  return (
    <img
      className="flag"
      src={`/api/flags/${iso3.toLowerCase()}.svg`}
      alt=""
      width={Math.round(size * 1.5)}
      height={size}
      loading="lazy"
      onError={(e) => {
        (e.currentTarget as HTMLImageElement).style.visibility = 'hidden';
      }}
    />
  );
}
