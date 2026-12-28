import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getNewsById } from "@/lib/site-data";
import { SITE_URL } from "@/lib/site-url";
import { OPERATOR_NAME } from "@/lib/dummy-data";
import { formatJaDateTime } from "@/lib/format";
import { Breadcrumbs } from "@/components/site/breadcrumbs";
import { JsonLd } from "@/components/site/json-ld";

export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const item = await getNewsById(id);
  if (!item) return { title: "ニュースが見つかりません" };
  const url = `${SITE_URL}/news/${item.id}`;
  const description = `出典：国土交通省ウェブサイト（${item.url}）`;
  return {
    title: item.title,
    description,
    robots: { index: false, follow: true },
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      title: `解体ナレッジ | ${item.title}`,
      description,
      url,
      siteName: "解体ナレッジ",
      locale: "ja_JP",
      publishedTime: item.publishedAt,
    },
    twitter: {
      card: "summary",
      title: `解体ナレッジ | ${item.title}`,
      description,
    },
  };
}

export default async function NewsDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const item = await getNewsById(id);
  if (!item) notFound();

  const pageUrl = `${SITE_URL}/news/${item.id}`;
  const newsLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: item.title,
    datePublished: item.publishedAt,
    dateModified: item.publishedAt,
    mainEntityOfPage: pageUrl,
    url: pageUrl,
    inLanguage: "ja-JP",
    author: {
      "@type": "Organization",
      name: "国土交通省",
    },
    publisher: {
      "@type": "Organization",
      name: OPERATOR_NAME,
      url: SITE_URL,
    },
    isBasedOn: item.url,
  };
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "ホーム", item: SITE_URL },
      {
        "@type": "ListItem",
        position: 2,
        name: "ニュース",
        item: `${SITE_URL}/news`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: item.title,
        item: pageUrl,
      },
    ],
  };

  return (
    <article className="mx-auto max-w-3xl md:px-4 md:py-6">
      <JsonLd data={newsLd} />
      <JsonLd data={breadcrumbLd} />
      <div className="hidden md:block">
        <Breadcrumbs
          items={[
            { href: "/", label: "トップ" },
            { href: "/news", label: "ニュース" },
            { label: item.title },
          ]}
        />
      </div>

      <header className="px-4 pt-5 md:px-0 md:pt-2">
        <p className="text-[12px] font-medium text-slate-500">
          国土交通省
          <span aria-hidden className="mx-1.5 text-slate-300">
            ·
          </span>
          <time dateTime={item.publishedAt}>
            {formatJaDateTime(item.publishedAt)}
          </time>
        </p>
        <h1 className="mt-3 text-[24px] font-black leading-snug tracking-tight text-ink md:font-serif md:text-[28px]">
          {item.title}
        </h1>
      </header>

      <div className="mt-6 space-y-6 px-4 pb-10 md:px-0">
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
          <p className="text-[14px] leading-relaxed text-slate-700">
            出典：国土交通省ウェブサイト（
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all text-navy-700 underline"
            >
              {item.url}
            </a>
            ）
          </p>
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex h-12 items-center justify-center rounded-lg bg-navy-700 text-sm font-bold text-white active:bg-navy-800"
          >
            国土交通省ウェブサイト
          </a>
        </section>

        <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold text-navy-700">
          <Link href="/news" className="hover:underline">
            ← ニュース一覧へ
          </Link>
        </div>
      </div>
    </article>
  );
}
