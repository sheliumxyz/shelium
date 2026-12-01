import Link from "next/link";

export default function NotFound() {
  return (
    <section className="page-top lane" style={{ minHeight: "70vh" }}>
      <p className="index m-0">404 / not here</p>
      <h1 className="h2 mt-6">
        This slot is
        <br />
        <span className="serif">padding.</span>
      </h1>
      <p className="lede">No page answers this address.</p>
      <Link href="/seal" className="btn mint mt-8">
        Seal an order instead
      </Link>
    </section>
  );
}
