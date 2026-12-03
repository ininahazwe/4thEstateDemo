import { MetadataRoute } from 'next';

const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://thefourthestategh.com";
const WP_API = process.env.NEXT_PUBLIC_WP_API_URL || "https://cms.thefourthestategh.com/wp-json/wp/v2";

interface WPPost {
  id: number;
  slug: string;
  date: string;
  modified: string;
}

// WordPress caps per_page at 100, so the full catalogue only fits by paging
// through the REST API. Fetching just page 1 (the previous behaviour) meant
// the sitemap silently capped out at the 100 most recent articles, however
// many were actually published — starving Google's discovery of everything
// older than that.
const PER_PAGE = 100;
// Safety cap so a corrupted total-pages header (or a runaway API) can't spin
// this into an unbounded crawl. 500 pages = 50k posts, in line with the
// per-sitemap URL limit in Google's sitemap spec; split into a sitemap index
// if the catalogue ever actually grows past that.
const MAX_PAGES = 500;

async function getArticles(): Promise<WPPost[]> {
  const all: WPPost[] = [];
  let page = 1;
  let totalPages = 1;

  try {
    do {
      const response = await fetch(
        `${WP_API}/posts?per_page=${PER_PAGE}&page=${page}&status=publish&_fields=slug,date,modified`,
        { next: { revalidate: 3600 } } // Cache for 1 hour
      );

      if (!response.ok) break;

      if (page === 1) {
        const totalPagesHeader = response.headers.get('X-WP-TotalPages');
        const parsed = totalPagesHeader ? parseInt(totalPagesHeader, 10) : 1;
        totalPages = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
      }

      const batch: WPPost[] = await response.json();
      if (!batch.length) break;

      all.push(...batch);
      page++;
    } while (page <= Math.min(totalPages, MAX_PAGES));
  } catch {
    // Return whatever was fetched before the failure rather than nothing —
    // a partial sitemap still beats an empty one.
  }

  return all;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const articles = await getArticles();

  const articleRoutes: MetadataRoute.Sitemap = articles.map((post) => {
    const date = new Date(post.date);
    const year = String(date.getFullYear());
    const month = String(date.getMonth() + 1).padStart(2, "0");

    return {
      url: `${baseUrl}/${year}/${month}/${post.slug}`,
      lastModified: new Date(post.modified || post.date),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    };
  });

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: 'daily' as const,
      priority: 1.0,
    },
    {
      url: `${baseUrl}/abonnements`,
      lastModified: new Date(),
      changeFrequency: 'monthly' as const,
      priority: 0.9,
    },
    {
      url: `${baseUrl}/podcasts`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    },
    {
      url: `${baseUrl}/tv`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    },
    {
      url: `${baseUrl}/contact-us`,
      lastModified: new Date(),
      changeFrequency: 'yearly' as const,
      priority: 0.5,
    },
  ];

  return [...staticRoutes, ...articleRoutes];
}
