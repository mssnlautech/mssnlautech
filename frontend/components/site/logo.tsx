import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";
// Web versions cropped from public/mssn_logo.png (the brand-guide export).
import logoColor from "@/public/brand/mssn-logo.png";
import logoWhite from "@/public/brand/mssn-logo-white.png";

/** MSSN LAUTECH logo. Use `tone="light"` on deep-green or dark backgrounds. */
export function Logo({
  tone = "dark",
  preload = false,
  className,
}: {
  tone?: "dark" | "light";
  preload?: boolean;
  className?: string;
}) {
  return (
    <Link href="/" className={cn("inline-flex shrink-0", className)}>
      <Image
        src={tone === "light" ? logoWhite : logoColor}
        alt="MSSN LAUTECH Branch — home"
        preload={preload}
        className="h-full w-auto"
        sizes="200px"
      />
    </Link>
  );
}
