import type { ReactNode } from "react";

/** Policies and About. These are plain-language drafts for the test version. Queer Era must review them before launch. */
export interface InfoPage { slug: string; title: string; group: "policy" | "about"; draft?: boolean; body: ReactNode }

export const CONTACT = "support@queerera.org";
const mail = <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;
const site = <a href="https://queerera.org">Queer Era</a>;

const PIN_KEY = [
  ["cafe-step-free", "Blue circle: step-free entrance"],
  ["cafe-sometimes", "Yellow diamond: sometimes, or only partly"],
  ["cafe-steps", "White square: not step-free"],
  ["cafe-step-free-unchecked", "Dashed: what OpenStreetMap says about wheelchair access"],
  ["cafe-unknown", "Small, gray and dashed: nothing known yet"],
  ["cafe-unknown-restroom", "Toilet: has restrooms"],
  ["cafe-unknown-restroom-accessible", "Dark toilet badge: accessible restroom"],
  ["cafe-unknown-restroom-all-gender", "Square toilet badge: all-gender restroom"],
];

export const PAGES: InfoPage[] = [
  {
    slug: "about", title: "About Place Compass", group: "about",
    body: (
      <>
        <p>Know before you go. Place Compass helps you find out if a place works for you: whether you can get in, get around, use a restroom and feel comfortable there.</p>
        <p>It is a {site} project, starting with popular places in Burlington, Vermont, and then the rest of New England.</p>
        <h2>How it works</h2>
        <ul>
          <li>People who have been to a place answer up to 56 questions about it. They come from the Queer Era accessibility rubric.</li>
          <li>Every answer keeps the date it was last verified.</li>
          <li>If nobody has answered a question, we say so. We never guess.</li>
        </ul>
        <h2 id="pins">What the pins mean</h2>
        <ul className="plain pin-key">
          {PIN_KEY.map(([pin, words]) => (
            // eslint-disable-next-line @next/next/no-img-element
            <li key={pin} className="with-icon"><img src={`/pins/${pin}.svg`} alt="" width={48} height={48} />{words}</li>
          ))}
        </ul>
        <p>A solid outline means someone here answered. A dashed outline means nobody here has checked, and any facts come from OpenStreetMap. The picture inside shows the kind of place.</p>
        <h2>This is a test version</h2>
        <p>There are no accounts yet, and what you add stays on your device. Shared answers, sign-in, and local leaders come later.</p>
        <h2>Open source</h2>
        <p>The code is public on <a href="https://github.com/queerera/place-compass">GitHub</a>.</p>
        <h2>Contact</h2>
        <p>Write to {mail}.</p>
      </>
    ),
  },
  {
    slug: "data-sources", title: "Data sources and credits", group: "about",
    body: (
      <>
        <h2>Places</h2>
        <p>The starting list of places comes from the <a href="https://overturemaps.org">Overture Maps Foundation</a>, from records by Meta, Microsoft and BrightQuery, under the CDLA Permissive 2.0 license. We edited it by hand.</p>
        <p>The small dashed pins come straight from public maps and have not been checked here. That list combines © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> and the Overture Maps Foundation, and is available under the <a href="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License</a>: <a href="https://github.com/queerera/place-compass/tree/main/scripts">see how it is made</a>, or write to us for a copy. Answers and photos added here are not part of it.</p>
        <h2>Access facts from OpenStreetMap</h2>
        <p>Some place pages have a “From OpenStreetMap” box, with facts such as wheelchair access or Wi-Fi. They are © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, from the data of December 21, 2026, under the <a href="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License</a>. <a href="/openstreetmap/LICENSE.txt">The files are part of this app</a>. Nobody here has checked them, so they stay apart from people’s answers. The map shows them with dashed pins. Filters include them and say how many are not checked. What OpenStreetMap doesn’t say, we leave out.</p>
        <h2>Map</h2>
        <p>The map is © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> and the Overture Maps Foundation, under the Open Database License. It is drawn with MapLibre.</p>
        <h2>Accessibility questions</h2>
        <p>The questions are the {site} accessibility rubric. The answers come from people using this app.</p>
        <h2>Typeface</h2>
        <p>Atkinson Hyperlegible Next, made by the Braille Institute to be easy to read.</p>
      </>
    ),
  },
  {
    slug: "terms", title: "Terms and conditions", group: "policy", draft: true,
    body: (
      <>
        <p>By using Place Compass, you agree to these terms.</p>
        <h2>What the app is for</h2>
        <p>Place Compass shares what people know about how accessible places are. Places change, and people make mistakes. Check with the place before a trip that depends on an answer.</p>
        <p>Answers are not legal findings. They don’t say whether a place follows the Americans with Disabilities Act or any other law. Don’t rely on this app in an emergency. Call 911.</p>
        <h2>What you add</h2>
        <ul>
          <li>Add only what you believe is true.</li>
          <li>Add only photos and words you have the right to share.</li>
          <li>Follow the community guidelines and the submission policy.</li>
          <li>You keep the rights to what you add. In this test version it stays on your device. Before sharing starts, we will ask you to agree to how it can be used.</li>
        </ul>
        <h2>What we promise</h2>
        <p>This is a free test version, offered as it is. It may change, stop working or lose what you saved. As far as the law allows, we are not responsible for losses from using it.</p>
        <h2>Changes</h2>
        <p>If these terms change, we will update this page and its date.</p>
        <h2>Contact</h2>
        <p>Questions? Write to {mail}.</p>
      </>
    ),
  },
  {
    slug: "privacy", title: "Privacy policy", group: "policy", draft: true,
    body: (
      <>
        <p>In this test version, the places, answers and photos you add stay on your device. We don’t receive them. What you search for, and roughly where you look on the map, goes to our database so it can send back places.</p>
        <h2>What stays on your device</h2>
        <ul>
          <li>Your display name and profile photo</li>
          <li>Your needs and saved places</li>
          <li>Places, answers and photos you add</li>
          <li>Your settings</li>
        </ul>
        <p>You can download or clear all of it in Settings. Clearing your browser’s data removes it too.</p>
        <h2>Searches and the map</h2>
        <p>The app asks our own database for the places in the part of the map you are looking at, in squares about a kilometer wide. A search sends the words you type and the middle of your map, rounded to about a kilometer. The background map also comes from our storage. We don’t save your searches or connect them to you.</p>
        <p>Supabase runs our database and storage. Like any host, it receives technical details with each request, such as your IP address, and keeps them in its logs for a short time. Your needs and saved places are never sent.</p>
        <h2>Location</h2>
        <p>We ask for your location only when you tap “Use my location”. It sets the pin for the place you are adding, and your live location isn’t saved or sent to us.</p>
        <h2>Photos</h2>
        <p>Photos are saved as new, smaller copies. That removes hidden details such as where and when they were taken.</p>
        <h2>What our hosting company sees</h2>
        <p>Vercel hosts this app. Like any web host, it receives technical details when you open a page, such as your IP address, your browser and which page you opened. The app has no ads and no tracking tools, and it sets no cookies of its own.</p>
        <h2>Links to other apps</h2>
        <p>Directions, websites and social media open in other apps or sites, which have their own policies. A directions link tells the map app which place you chose.</p>
        <h2>Changes</h2>
        <p>Accounts and shared answers will change what we collect. We will update this policy before they start.</p>
        <h2>Contact</h2>
        <p>Questions? Write to {mail}.</p>
      </>
    ),
  },
  {
    slug: "guidelines", title: "Community guidelines", group: "policy", draft: true,
    body: (
      <>
        <h2>Say what you saw</h2>
        <p>Answer from your own visit. If you don’t know, leave it blank or choose Unsure. An honest “No” helps as much as a “Yes”.</p>
        <h2>Protect people’s privacy</h2>
        <p>Never name, describe or photograph someone without their permission. Don’t share who was at a place, or anything about their disability, health, gender or sexuality.</p>
        <h2>Be respectful</h2>
        <p>No harassment, hate speech or discrimination. Describe barriers, not the people who work there.</p>
        <h2>Don’t game it</h2>
        <p>Don’t invent answers for badges, praise your own business or run down a competitor. If you own or work for a place, say so on the form.</p>
        <h2>Report a problem</h2>
        <p>Tell us at {mail}. We may correct or remove anything that breaks these guidelines.</p>
      </>
    ),
  },
  {
    slug: "submissions", title: "Submission policy", group: "policy", draft: true,
    body: (
      <>
        <p>This covers the places, answers and photos you add.</p>
        <h2>Places</h2>
        <ul>
          <li>Add real places that the public can visit. Never add someone’s home or a confidential location, such as a domestic violence shelter.</li>
          <li>Check that the place isn’t already here.</li>
          <li>Put the pin on the entrance people should use.</li>
        </ul>
        <h2>Answers</h2>
        <ul>
          <li>Use the date you checked in person, not the date you filled in the form.</li>
          <li>Choose Sometimes when it depends on the day, the door or the staff, and explain it in the notes.</li>
          <li>Only someone who owns, runs or works for a place should set its queer alignment.</li>
        </ul>
        <h2>Photos</h2>
        <ul>
          <li>Show entrances, ramps, doorways, restrooms and seating.</li>
          <li>Never take photos of people in restrooms, and leave out faces, license plates and private papers.</li>
          <li>Describe each photo for people who can’t see it, and credit the photographer.</li>
        </ul>
      </>
    ),
  },
  {
    slug: "accessibility", title: "Accessibility statement", group: "policy", draft: true,
    body: (
      <>
        <p>We want everyone to be able to use Place Compass. Our goal is to meet the Web Content Accessibility Guidelines (WCAG) 2.2, level AA.</p>
        <h2>What we do</h2>
        <ul>
          <li>Every place on the map is also in a list.</li>
          <li>Answers use shapes and words, never color alone.</li>
          <li>The app works with a keyboard, and swiping always has a button that does the same.</li>
          <li>Text can be made larger in Settings.</li>
        </ul>
        <h2>What we haven’t done yet</h2>
        <p>We run automatic checks on every page. Disabled people have not tested the app yet, and automatic checks miss many problems.</p>
        <h2>Tell us about a barrier</h2>
        <p>Write to {mail}. Please say which page you were on and what you use, such as a screen reader.</p>
      </>
    ),
  },
  {
    slug: "copyright", title: "Copyright policy", group: "policy", draft: true,
    body: (
      <>
        <p>Add only photos and words that are yours, or that you have permission to share.</p>
        <h2>If something here is yours</h2>
        <p>Write to {mail} with a link to the page, what belongs to you and how to reach you. We will look into it and remove it if it shouldn’t be here.</p>
        <p>In this test version, photos stay on the device of the person who added them, so nobody else can see them.</p>
      </>
    ),
  },
];
export const UPDATED = "December 30, 2026";
