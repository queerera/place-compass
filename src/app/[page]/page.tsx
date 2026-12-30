import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { PAGES, UPDATED } from "@/lib/pages";

type Props = { params: Promise<{ page: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => PAGES.map(({ slug }) => ({ page: slug }));

const find = async ({ params }: Props) => {
  const { page } = await params;
  return PAGES.find((p) => p.slug === page);
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await find(props))?.title };
}

export default async function Page(props: Props) {
  const page = await find(props);
  if (!page) notFound();
  return (
    <article className="page prose">
      <Link href="/settings" className="back"><Icon name="back" size={22} />Settings</Link>
      <h1>{page.title}</h1>
      {page.draft && <p className="panel">Draft for the test version. Last updated {UPDATED}.</p>}
      {page.body}
    </article>
  );
}
