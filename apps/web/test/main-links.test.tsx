import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { MainLinks } from "../src/app/main-links";

const all = ["/", "/dealers", "/store", "/ai", "/contact", "/planner"];
const cases = [
  ["/planner", "/planner"], ["/store", "/store"], ["/dealers", "/dealers"], ["/ai", "/ai"],
  ["/store/waaree-3kw-dcr", "/store"], ["/", "/"], ["/contact", "/contact"],
  ["/about", null], ["/storefront", null],
] as const;

for (const [pathname, hidden] of cases) {
  test(`navigation shows the other pages on ${pathname}`, () => {
    const html = renderToStaticMarkup(<PathnameContext.Provider value={pathname}><MainLinks/></PathnameContext.Provider>);
    const hrefs = [...html.matchAll(/ href="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(hrefs, all.filter(href => href !== hidden));
  });
}
