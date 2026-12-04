/**
 * 53 ft dry van, interior. Figures are typical of common manufacturer spec
 * sheets for a 53 ft x 102 in wide composite or plate dry van:
 *   interior length  ~52 ft 6 in  = 630 in
 *   interior width   ~100 to 101 in (we use 100)
 *   interior height  ~108 to 110 in at the rear door opening, which is the
 *                    binding height for loading (we use 108)
 *   legal payload    ~45,000 lb (80,000 lb gross minus tractor and trailer
 *                    tare), about 20,412 kg
 * Axle geometry is an approximation for balance reporting only: kingpin
 * about 36 in behind the nose wall, trailer tandem centre at about 40 ft
 * (480 in) behind the kingpin with the slider fully back.
 */
export interface TrailerSpec {
  name: string;
  /** interior, inches; x runs nose (0) to door (length) */
  length: number;
  width: number;
  height: number;
  maxPayloadKg: number;
  kingpinX: number;
  tandemX: number;
  /** acceptable band for the longitudinal centre of gravity, as a fraction of length from the nose */
  cogBand: [number, number];
}

export const LB_PER_KG = 2.20462;

export const TRAILER_53: TrailerSpec = {
  name: "53 ft dry van",
  length: 630,
  width: 100,
  height: 108,
  maxPayloadKg: Math.round(45000 / LB_PER_KG),
  kingpinX: 36,
  tandemX: 516,
  cogBand: [0.4, 0.6],
};
