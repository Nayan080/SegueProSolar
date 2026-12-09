import catalog from "../../../../../packages/shared/data/store-catalog.json";

export const products = catalog;
export function findProduct(slug: string) { return products.find(product => product.id === slug); }
