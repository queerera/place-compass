import rubric from "@/data/rubric.json";

/**
 * The full question list, copied word for word from the Queer Era rubric
 * (queer-era-app, src/lib/accessibility-constants.js), so answers can move
 * between the two databases. Change a question in both places.
 */
export const RUBRIC = rubric;

/** The one question answered with a number instead of a drop-down. */
export const CAPACITY = "venue_capacity";

export const RUBRIC_KEYS = RUBRIC.flatMap((section) => section.items.map((item) => item.key));
/** A new place needs at least one answer in each of these, as on Queer Era. */
export const REQUIRED_SECTIONS = ["venue_access", "restroom_family"];

/** Queer Era's live category list, plus Park and Transit for a general map. */
export const CATEGORIES = [
  "Apparel", "Art Studio", "Assisted Living", "Bakery", "Bank", "Bar", "Beauty", "Brewery", "Business", "Cafe", "Childcare", "Clinic", "Collective", "Comedy", "Community Center", "Creative", "Culinary Teaching", "Cultural Center", "Dance Studio", "Daycare", "Eldercare", "Event Planner", "Event Venue", "Farm", "Farmstand", "Financial", "Fitness", "Florist", "Food", "Gallery", "Gym", "Hair", "Healthcare", "Heritage Site", "Hospital", "Hospitality", "Hotel", "Institute of Learning", "Landscaping", "Legal", "Library", "Marketing", "Medicine", "Meditation", "Museum", "Mutual-Aid", "Nature Preserve", "Nightclub", "Non-Profit", "Nutrition Services", "Outdoor", "Park", "Photography", "Real Estate", "Rehabilitation", "Restaurant", "Retail", "Service Provider", "Spa", "Summer Camp", "Support Group", "Tattoo / Piercings", "Tech", "Theater", "Therapy", "Third-Space", "Tool Library", "Transit", "Veterinary", "Wellness", "Winery", "Worship", "Yoga-Studio", "Other",
];

/** Queer Era's list. Only someone from the place can choose one. */
export const ALIGNMENTS = [
  { value: "queer_owned", label: "Queer-Owned & Operated", help: "Owned, founded, or led by members of the 2SLGBTQIA+ community." },
  { value: "queer_centric", label: "Queer-Centric / Dedicated Space", help: "Dedicated exclusively to the 2SLGBTQIA+ community, though not necessarily queer-owned." },
  { value: "community_led", label: "Community-Led / Non-Profit / Collective", help: "Operated by and for the community, often focused on support and mutual aid rather than profit." },
  { value: "ally_friendly", label: "Ally-Owned / Proactively Inclusive", help: "Owned by allies who keep a safe, inclusive, and affirming environment year-round." },
  { value: "occasional_events", label: "Occasional Queer Events / Pop-Up Venue", help: "Serves a general audience but regularly hosts specific queer programming." },
  { value: "safe_affirming", label: "Safe & Affirming Service Provider", help: "Serves a general audience with proactive safety measures and affirming policies." },
  { value: "general_public", label: "Queer-Neutral / General Public / Legacy Venue", help: "Serves a general audience with no specific current queer programming." },
];

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export type Day = (typeof DAYS)[number];
export interface DayHours { start: string; end: string; start2?: string; end2?: string }
export type Hours = Partial<Record<Day, DayHours>>;

/** Facebook and LinkedIn take a link. The others take a username. */
export const SOCIALS = [
  { key: "facebook", label: "Facebook" },
  { key: "instagram", label: "Instagram", base: "https://www.instagram.com/" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "tiktok", label: "TikTok", base: "https://www.tiktok.com/@" },
  { key: "bluesky", label: "Bluesky", base: "https://bsky.app/profile/" },
  { key: "x", label: "X", base: "https://x.com/" },
  { key: "youtube", label: "YouTube", base: "https://www.youtube.com/@" },
] as const;
