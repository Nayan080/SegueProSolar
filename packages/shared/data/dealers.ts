import type { DealerTier, InstallationSegment, Point } from "../src/index.js";
import { distanceKm } from "../src/planning.js";

export const tierNames: Record<DealerTier, string> = {
  national_epc: "National EPC", manufacturer_network: "Manufacturer network", local_empaneled: "Regional installer",
};
type DealerRow = [
  name: string, city: string, lat: number, lng: number, minKw: number, maxKw: number,
  source: string, listedFor?: string[], currentList?: boolean,
];
const up = "https://www.upnedasolarrooftopportal.com/Approved-Firms";
const telangana = "https://www.tgredco.telangana.gov.in/Updates_2026/List_of_Empanelled_Suppliers_2026.pdf";
const groups: Record<DealerTier, DealerRow[]> = {
  national_epc: [
    ["Tata Power Solar", "Mumbai", 19.0760, 72.8777, 1, 100000, "https://www.tatapowersolar.com/"],
    ["Jakson Group", "Noida", 28.5355, 77.3910, 10, 100000, "https://www.jakson.com/"],
    ["Vikram Solar", "Kolkata", 22.5726, 88.3639, 20, 100000, "https://www.vikramsolar.com/"],
    ["Sterling and Wilson Renewable Energy", "Mumbai", 19.0760, 72.8777, 500, 100000, "https://www.sterlingandwilsonre.com/"],
    ["Fourth Partner Energy", "Hyderabad", 17.3850, 78.4867, 50, 100000, "https://www.fourthpartner.co/"],
  ],
  manufacturer_network: [
    ["Waaree Energies", "Mumbai", 19.0760, 72.8777, 1, 5000, "https://waaree.com/"],
    ["Adani Solar", "Ahmedabad", 23.0225, 72.5714, 5, 5000, "https://www.adanisolar.com/"],
    ["Loom Solar", "Faridabad", 28.4089, 77.3178, 1, 500, "https://www.loomsolar.com/"],
    ["Luminous Solar", "Gurugram", 28.4595, 77.0266, 1, 100, "https://www.luminousindia.com/"],
    ["Havells Solar", "Noida", 28.5708, 77.3271, 1, 500, "https://havells.com/"],
    ["Goldi Solar", "Surat", 21.1702, 72.8311, 5, 5000, "https://goldisolar.com/"],
    ["Rayzon Solar", "Surat", 21.1702, 72.8311, 5, 5000, "https://rayzonsolar.com/"],
  ],
  local_empaneled: [
    ["Hindon Solar Power", "Indirapuram, Ghaziabad", 28.6401, 77.3710, 1, 250, up, ["PVVNL"], true],
    ["Shree Ram Enterprises", "Rajnagar, Ghaziabad", 28.6819, 77.4487, 1, 100, up, ["PVVNL"], true],
    ["Redsun Solar Solution LLP", "Greater Noida", 28.4815, 77.5257, 1, 500, up, ["PVVNL"], true],
    ["Newgen Technologies", "Lucknow", 26.8649, 81.0000, 1, 250, up, ["MVVNL"], true],
    ["Birkan Engineering Industries", "Sahibabad, Ghaziabad", 28.6635, 77.3391, 1, 500, up, ["PVVNL"], true],
    ["Verde Solaire", "Delhi NCR", 28.6139, 77.2090, 2, 500, "https://www.verdesolaire.com/learn/verify-your-pm-surya-ghar-vendor", ["BRPL", "DHBVN"]],
    ["Surya Power System", "Jaipur", 26.9190, 75.7138, 1, 300, "https://marketplace.solarbuddy.in/installer/surya-power-system-jaipur-sirsi-road-jaipur", ["JVVNL"]],
    ["U R Energy (India)", "Makarba, Ahmedabad", 23.0085, 72.4967, 1, 1000, "https://connect.torrentpower.com/tplcp/media/cms/solarpolicy/Agency_list_21.09.19.pdf", ["TORRENT_AHD"]],
    ["SolarSquare Energy", "Wakad, Pune", 18.6002, 73.7642, 1, 250, "https://www.solarsquare.in/solar-company-in-pune"],
    ["EcoSoch Solar", "Bengaluru", 13.0614, 77.5893, 1, 250, "https://www.ecosoch.com/"],
    ["Axis Solar Systems", "Kukatpally, Hyderabad", 17.4831, 78.4195, 1, 300, telangana, ["TGSPDCL"], true],
    ["Avghni Renewable Energy Systems India", "Secunderabad", 17.4514, 78.5094, 1, 500, telangana, ["TGSPDCL"], true],
    ["Daystar Solar", "Chennai", 13.0827, 80.2707, 1, 500, "https://www.tnebltd.gov.in/usrp/files/empanelledvendors18042024.pdf", ["TNPDCL"]],
  ],
};
export const dealerDirectory = (Object.keys(groups) as DealerTier[]).flatMap((tier) =>
  groups[tier].map(([name, city, lat, lng, minKw, maxKw, source, listedFor = [], currentList = false], index) => {
    const local = tier === "local_empaneled";
    const network = tier === "manufacturer_network";
    return {
      id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name, city, lat, lng, minKw, maxKw, tier, source,
      listedFor, currentList, serviceRadiusKm: local ? 150 : 5000,
      // Modelled comparison assumptions. Brand choices, ratings and commitments require a quote.
      homeRate: 58500 + index * 650 + (local ? 0 : 4500),
      businessRate: 39000 + index * 450 + (local ? 0 : 3000),
      panelBrands: network ? [name] : [],
      inverterBrands: [] as string[],
      workmanship: null as number | null, performance: null as number | null,
      installDays: null as number | null, rating: null as number | null,
    };
  }));
export type Dealer = (typeof dealerDirectory)[number];
export const dealerSorts = ["distance", "price", "rating", "speed"] as const;
export type DealerQuery = {
  point: Point; kw: number; segment: InstallationSegment; discomCode: string; radius: number | null;
  central: number; state: number; eligibleOnly: boolean; tier?: DealerTier; sort: (typeof dealerSorts)[number];
};
export function matchDealers(query: DealerQuery, candidates = dealerDirectory, distances?: ReadonlyMap<string, number>) {
  return candidates.flatMap((dealer) => {
    if (query.kw < dealer.minKw || query.kw > dealer.maxKw || (query.tier && dealer.tier !== query.tier)) return [];
    const km = distances?.get(dealer.name) ?? distanceKm(query.point, dealer);
    if (km > Math.min(dealer.serviceRadiusKm, query.radius ?? Infinity)) return [];
    const eligible = dealer.currentList && dealer.listedFor.includes(query.discomCode);
    if (query.eligibleOnly && !eligible) return [];
    const rate = query.segment === "residential" || query.segment === "rwa" ? dealer.homeRate : dealer.businessRate;
    const gross = Math.round(query.kw * rate);
    const conditionalAid = eligible ? Math.min(gross, query.central + query.state) : 0;
    return [{ ...dealer, km, eligible, rate, gross, conditionalAid, net: gross - conditionalAid }];
  }).sort((a, b) => {
    const order = {
      price: a.net - b.net, distance: a.km - b.km,
      rating: (b.rating ?? -1) - (a.rating ?? -1),
      speed: (a.installDays ?? Number.MAX_SAFE_INTEGER) - (b.installDays ?? Number.MAX_SAFE_INTEGER),
    };
    return order[query.sort] || a.km - b.km || a.name.localeCompare(b.name);
  });
}
export type DealerMatch = ReturnType<typeof matchDealers>[number];
