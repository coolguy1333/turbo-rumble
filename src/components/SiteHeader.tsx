import Link from "next/link";
import Logo from "@/components/Logo";
import NavLinks from "@/components/NavLinks";

export { Logo };

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-ink-700 bg-ink-950/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <Link href="/" aria-label="Turbo Rumble home" className="shrink-0">
          <Logo />
        </Link>
        <NavLinks />
      </div>
    </header>
  );
}
