import Link from "next/link";

export default function NotFound() {
  return <div className="space-y-3"><h1>There is nothing at this address</h1><p><Link href="/">Go to the dashboard</Link></p></div>;
}
