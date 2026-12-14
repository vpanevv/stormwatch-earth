/**
 * Real photos of the aurora taken by astronauts on the International Space Station, from NASA's image library
 * (images.nasa.gov). NASA imagery is public domain; NASA asks only for the credit. Each is served from
 * /aurora-space/<id>.webp (1920 px) and <id>-640.webp (the thumbnail).
 */

export type SpacePhoto = {
  id: string;
  /** Short caption, e.g. "Red and green aurora over Ontario". */
  title: string;
  /** Where the station was, for the caption. */
  where: string;
  /** Date taken, YYYY-MM-DD. */
  date: string;
  /** NASA's credit line. */
  credit: string;
  /** Longer description for alt text and the page. */
  alt: string;
};

export const SPACE_PHOTOS: SpacePhoto[] = [
  {
    id: "iss072e451023",
    title: "Red and green aurora over Ontario",
    where: "260 miles above James Bay, Canada",
    date: "2025-01-04",
    credit: "NASA",
    alt: "A red and green aurora shimmers above Ontario, Canada, seen from the International Space Station, with a solar panel at the right.",
  },
  {
    id: "iss074e0672747",
    title: "Aurora australis during a solar storm",
    where: "273 miles above the Indian Ocean, south of Perth",
    date: "2026-06-05",
    credit: "NASA/Jessica Meir",
    alt: "Green curtains of the southern lights stream across the night side of Earth, under the space station's robotic arm.",
  },
  {
    id: "iss071e564695",
    title: "Stars over a swirling aurora",
    where: "268 miles above the Indian Ocean",
    date: "2024-08-11",
    credit: "NASA",
    alt: "Long exposure from the space station: stars glitter above green and red auroras swirling through Earth's atmosphere.",
  },
  {
    id: "iss029e012564",
    title: "Northern lights over the US Midwest",
    where: "Over the Midwestern United States",
    date: "2011-09-29",
    credit: "NASA/Mike Fossum",
    alt: "City lights of the Midwestern United States glow yellow under a green band of the aurora borealis on the horizon.",
  },
  {
    id: "iss072e188141",
    title: "Bright green aurora above the Pacific",
    where: "269 miles above the North Pacific, south of the Aleutians",
    date: "2024-11-15",
    credit: "NASA",
    alt: "A bright green aurora borealis streams above a cloudy North Pacific Ocean, seen from the space station.",
  },
  {
    id: "iss046e015599",
    title: "A vivid aurora over the northern hemisphere",
    where: "Over the northern hemisphere",
    date: "2016-01-20",
    credit: "NASA/Scott Kelly",
    alt: "A brilliant red and green aurora borealis glows over clouds lit by the moon, seen by Expedition 46 on the space station.",
  },
  {
    id: "iss072e725406",
    title: "Canada's city lights under an aurora",
    where: "262 miles above North America",
    date: "2025-03-05",
    credit: "NASA",
    alt: "City lights dot the Canadian landscape under an atmospheric glow and an aurora borealis, around 12:15 am local time.",
  },
  {
    id: "iss074e0672727",
    title: "The southern lights arc over Earth",
    where: "271 miles above the Indian Ocean, southwest of Perth",
    date: "2026-06-05",
    credit: "NASA/Jessica Meir",
    alt: "The aurora australis arcs in a green band across the night side of Earth during an active solar event.",
  },
];

export const spaceFull = (p: SpacePhoto) => `/aurora-space/${p.id}.webp`;
export const spaceThumb = (p: SpacePhoto) => `/aurora-space/${p.id}-640.webp`;
export const spaceNasaUrl = (p: SpacePhoto) => `https://images.nasa.gov/details/${p.id}`;

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "4 Jan 2025". */
export const spaceDate = (p: SpacePhoto) => {
  const [y, m, d] = p.date.split("-").map(Number);
  return `${d} ${MON[m - 1]} ${y}`;
};
