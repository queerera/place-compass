import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page">
      <h1>We can’t find that page</h1>
      <Link href="/" className="button">Find a place</Link>
    </div>
  );
}
