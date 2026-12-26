import { ImageOff } from "lucide-react";
import { usePagePhoto } from "~/hooks/use-page-photo";
import { cn } from "~/lib/utils";

export function PagePhotoImage({
  anchorId,
  alt,
  className,
}: {
  anchorId: string;
  alt: string;
  className?: string;
}) {
  const { url, missing } = usePagePhoto(anchorId);
  if (url) return <img src={url} alt={alt} draggable={false} className={cn("m-0!", className)} />;
  return (
    <span
      role={missing ? "img" : undefined}
      aria-label={missing ? "Photo not available on this device yet" : undefined}
      title={missing ? "Photo not available on this device yet" : undefined}
      className={cn(
        "flex aspect-[3/4] items-center justify-center bg-muted text-muted-foreground",
        { "animate-pulse": !missing },
        className,
      )}
    >
      {missing ? <ImageOff className="size-4" /> : null}
    </span>
  );
}

export function photoLabel(printedPage: number | null | undefined): string {
  return printedPage == null ? "Photo" : `Printed page ${printedPage}`;
}
