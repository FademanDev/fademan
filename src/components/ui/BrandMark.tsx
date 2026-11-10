/**
 * FADEMAN logo mark (owner asset fademanlogo.png, 2026-11-10). Decorative (alt=""): the wordmark next to it carries the
 * accessible name. The artwork has its own dark background, so it is shown as a rounded tile with a hairline border.
 */
import Image from "next/image";

const PX = { nav: 46, loader: 52, footer: 56 } as const;

export function BrandMark({ size = "nav" }: { size?: keyof typeof PX }) {
  const px = PX[size];
  return (
    <Image
      className={`brand-mark ${size}`}
      src="/assets/brand/fademan-logo.png"
      alt=""
      width={px}
      height={px}
      priority={size !== "footer"}
    />
  );
}
