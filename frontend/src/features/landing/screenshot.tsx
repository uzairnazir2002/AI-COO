import Image, { type StaticImageData } from "next/image";

import { cn } from "@/lib/utils/cn";

/** A picture of the app in the visitor's own colours, light or dark. */
export function Screenshot({
  light,
  dark,
  alt,
  sizes,
  priority,
  className,
}: {
  light: StaticImageData;
  dark: StaticImageData;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  const frame = cn("h-auto w-full rounded-2xl border border-border shadow-trust", className);
  return (
    <>
      <Image src={light} alt={alt} sizes={sizes} priority={priority} className={cn(frame, "dark:hidden")} />
      <Image src={dark} alt={alt} sizes={sizes} className={cn(frame, "hidden dark:block")} />
    </>
  );
}
