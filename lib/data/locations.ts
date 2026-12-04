/**
 * Depot and the fixed pool of delivery locations. Coordinates sit in
 * commercial / light-industrial areas of each suburb; labels are generic
 * ("Customer 07 · Eagan") and do not name any real business.
 */
export interface Place {
  id: string;
  label: string;
  area: string;
  lat: number;
  lng: number;
}

export const DEPOT: Place = {
  id: "depot",
  label: "DC · Maplewood",
  area: "Maplewood, MN",
  lat: 44.9945,
  lng: -93.0298,
};

const POOL: Array<[string, number, number]> = [
  ["Eagan", 44.8402, -93.1575],
  ["Burnsville", 44.7742, -93.2775],
  ["Bloomington", 44.8601, -93.2969],
  ["Edina", 44.8829, -93.3496],
  ["Roseville", 45.0109, -93.1655],
  ["Blaine", 45.1663, -93.2272],
  ["Coon Rapids", 45.1717, -93.3088],
  ["Woodbury", 44.9358, -92.9318],
  ["Plymouth", 45.0336, -93.4458],
  ["Maple Grove", 45.0952, -93.4425],
  ["Eden Prairie", 44.8601, -93.4253],
  ["Shakopee", 44.7948, -93.4991],
  ["Lakeville", 44.6726, -93.2452],
  ["Apple Valley", 44.7316, -93.2048],
  ["Inver Grove Heights", 44.8676, -93.0396],
  ["Cottage Grove", 44.8235, -92.9384],
  ["Stillwater", 45.0436, -92.8346],
  ["Oakdale", 44.9926, -92.9668],
  ["White Bear Lake", 45.0735, -93.0086],
  ["Shoreview", 45.0817, -93.1360],
  ["Fridley", 45.0773, -93.2559],
  ["Brooklyn Park", 45.1141, -93.3498],
  ["Minnetonka", 44.9142, -93.4630],
  ["St. Louis Park", 44.9471, -93.3592],
  ["Chanhassen", 44.8614, -93.5354],
  ["Savage", 44.7661, -93.3500],
  ["Rosemount", 44.7366, -93.1212],
  ["Hastings", 44.7471, -92.8722],
  ["Anoka", 45.2006, -93.3816],
  ["Hudson, WI", 44.9802, -92.7206],
  ["New Brighton", 45.0640, -93.1916],
  ["Golden Valley", 44.9909, -93.3570],
];

export const LOCATION_POOL: Place[] = POOL.map(([area, lat, lng], i) => {
  const n = String(i + 1).padStart(2, "0");
  return { id: `c${n}`, label: `Customer ${n} · ${area}`, area, lat, lng };
});
