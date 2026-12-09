import Link from "next/link";
import { notFound } from "next/navigation";
import { money } from "@segueprosolar/shared";
import { pageMetadata } from "../../seo";
import { findProduct, products } from "../catalog";
import { ProductArt } from "../product-art";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export function generateStaticParams() { return products.map(({ id }) => ({ slug: id })); }

async function resolve({ params }: Props) {
  const { slug } = await params;
  return findProduct(slug) ?? notFound();
}

export async function generateMetadata(props: Props) {
  const product = await resolve(props);
  return pageMetadata(`${product.brand} ${product.name}`,
    `View the indicative price, equipment and warranty for ${product.brand} ${product.name} in India.`, `/store/${product.id}`);
}

export default async function ProductPage(props: Props) {
  const product = await resolve(props);
  return <main className="wrap workspace reading-page product-detail">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/store">Solar Store</Link><span aria-hidden="true">/</span><span>{product.brand}</span></nav>
    <h1>{product.brand} {product.name}</h1>
    <ProductArt category={product.category}/>
    <div className="panel product-info"><h2>Product estimate</h2><p>{money(product.price)} hardware estimate</p>
      <p>{product.warranty} yr indicative product warranty</p>
      <p>Confirm model, stock, installation price and applicable eligibility with the fulfilling partner.</p></div>
    <h2>Bill of materials</h2><ul>{product.bom.map(item => <li key={item}>{item}</li>)}</ul>
    <Link href={`/store?product=${encodeURIComponent(product.id)}`} className="button button-dark">Review in Solar Store</Link>
  </main>;
}
