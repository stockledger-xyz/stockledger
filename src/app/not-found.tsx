import Link from "next/link";

export default function NotFound() {
  return (
    <div className="sl-page grid min-h-[50vh] content-center gap-4">
      <p className="text-[12px] text-muted">404</p>
      <h1 className="sl-h1">Nothing at this address</h1>
      <p className="sl-intro">This page does not exist. Stock pages are listed on the supply board, or search a ticker with ⌘ + K.</p>
      <p>
        <Link href="/board" className="sl-primary">
          Open the supply board
        </Link>
      </p>
    </div>
  );
}
