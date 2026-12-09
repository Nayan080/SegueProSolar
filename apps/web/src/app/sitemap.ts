import type { MetadataRoute } from "next";
import { siteUrl } from "./seo";
import { localities } from "./solar/localities";
import { products } from "./store/catalog";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["/", "/planner", "/ai", "/store", "/dealers", "/about", "/contact", "/privacy", "/terms", "/subsidy-disclaimer",
    ...localities.map(([city, locality]) => `/solar/${city}/${locality}`),
    ...products.map(product => `/store/${product.id}`),
  ];
  return paths.map(path => ({ url: new URL(path, siteUrl).href }));
}
