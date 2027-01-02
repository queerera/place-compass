"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { useAllPhotos } from "@/lib/photos";
import { CONTACT, PAGES } from "@/lib/pages";
import { deleteAccount, Refused, signOut, useAccount } from "@/lib/account";
import { clearDevice, DIRECTIONS, setPrefs, TEXT_SIZES, useDevice, type Prefs } from "@/lib/store";

const STARTS = [{ value: "map", label: "Map" }, { value: "list", label: "List" }] as const;

export default function Page() {
  const { prefs, needs } = useDevice();
  return (
    <div className="page">
      <title>Settings | Place Compass</title>
      <Link href="/profile" className="back"><Icon name="back" size={22} />Profile</Link>
      <h1>Settings</h1>
      <h2>Display</h2>
      <Choice name="text" title="Text size" options={TEXT_SIZES} value={prefs.text} />
      <Choice name="start" title="Open Explore as a" options={STARTS} value={prefs.start} />
      <p className="quiet">Animations follow your device’s reduced motion setting.</p>
      <h2>Places</h2>
      <Choice name="directions" title="Open directions in" options={DIRECTIONS} value={prefs.directions} />
      <LinkList links={[{ href: "/needs", label: "My needs", note: needs.length ? `${needs.length} chosen` : "None chosen" }]} />
      <h2>Your data</h2>
      <YourData />
      <h2>Account</h2>
      <YourAccount />
      <h2>Terms and policies</h2>
      <LinkList links={PAGES.filter((p) => p.group === "policy").map((p) => ({ href: `/${p.slug}`, label: p.title }))} />
      <h2>About and help</h2>
      <LinkList links={PAGES.filter((p) => p.group === "about").map((p) => ({ href: `/${p.slug}`, label: p.title }))} />
      <a href={`mailto:${CONTACT}`} className="button secondary">Email us for help</a>
    </div>
  );
}

function Choice<K extends keyof Prefs>({ name, title, options, value }: { name: K; title: string; options: readonly { value: Prefs[K]; label: string }[]; value: Prefs[K] }) {
  return (
    <fieldset className="choice">
      <legend>{title}</legend>
      <div>
        {options.map((option) => (
          <label key={option.value}>
            <input type="radio" name={name} checked={value === option.value} onChange={() => setPrefs({ [name]: option.value })} />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function LinkList({ links }: { links: { href: string; label: string; note?: string }[] }) {
  return (
    <ul className="plain link-list">
      {links.map(({ href, label, note }) => (
        <li key={href}><Link href={href}><span className="grow">{label}</span>{note && <span className="quiet">{note}</span>}<Icon name="next" size={20} /></Link></li>
      ))}
    </ul>
  );
}

function YourAccount() {
  const { status, email } = useAccount();
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState("");
  const remove = async () => {
    try {
      await deleteAccount();
      setAsking(false);
      setMessage("Your account was deleted.");
    } catch (error) {
      setMessage(error instanceof Refused && error.said === "last_admin" ? "You are the only admin. Make someone else an admin first." : "Your account couldn’t be deleted. Please try again.");
    }
  };
  return (
    <>
      {status === "out" && <><p>You’re not signed in.</p><Link href="/sign-in?next=/settings" className="button secondary">Sign in or join</Link></>}
      {status === "in" && <p>Signed in as <strong className="email">{email}</strong>. Only you can see this.</p>}
      {status === "in" && (asking ? (
        <div className="panel" role="group" aria-label="Confirm deleting the account">
          <p>Delete your account? Your email address is erased from our accounts. The answers, places and photos you shared stay on the map, and nothing shows they came from you. For 90 days our team can still see that they came from one deleted account, to undo misuse. This can’t be undone.</p>
          <div className="button-row">
            <button type="button" className="button" onClick={remove}>Delete my account</button>
            <button type="button" className="button secondary" autoFocus onClick={() => setAsking(false)}>Keep it</button>
          </div>
        </div>
      ) : (
        <div className="button-row">
          <button type="button" className="button secondary" onClick={() => signOut().then(() => setMessage("You’re signed out."))}>Sign out</button>
          <button type="button" className="button secondary" onClick={() => { setAsking(true); setMessage(""); }}>Delete account</button>
        </div>
      ))}
      <p role="status">{message}</p>
    </>
  );
}

const asText = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

function YourData() {
  const { saved, needs, checks, added, kept, name, prefs } = useDevice();
  const account = useAccount();
  const photos = useAllPhotos();
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState("");

  const download = async () => {
    try {
      const pictures = await Promise.all((photos ?? []).map(async ({ blob, ...photo }) => ({ ...photo, picture: await asText(blob) })));
      const file = new Blob([JSON.stringify({ name, saved, needs, prefs, checks, added, kept, photos: pictures, account: account.status === "in" ? { email: account.email, shared: account.activity } : undefined }, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(file);
      Object.assign(document.createElement("a"), { href: url, download: "place-compass-my-data.json" }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setMessage("Your data was downloaded.");
    } catch {
      setMessage("Your data couldn’t be downloaded. Please try again.");
    }
  };
  const clear = async () => {
    setAsking(false);
    await signOut();
    setMessage(await clearDevice().then(() => "Your data was cleared.", () => "Your answers were cleared, but some photos could not be. Clear this site’s data in your browser to remove them."));
  };

  return (
    <>
      <p>Your name, needs, saved places and settings stay on this device, and so do photos you don’t choose to share. {account.status === "in" ? "The answers and places you add are shared with everyone." : "So does everything you add, until you sign in and share it."}</p>
      {asking ? (
        <div className="panel" role="group" aria-label="Confirm clearing">
          <p>Clear your profile, unshared answers and places, photos, needs, saved places and settings from this device{account.status === "in" && ", and sign out"}? This can’t be undone. What you shared stays on the map.</p>
          <div className="button-row">
            <button type="button" className="button" onClick={clear}>Clear everything</button>
            <button type="button" className="button secondary" autoFocus onClick={() => setAsking(false)}>Keep it</button>
          </div>
        </div>
      ) : (
        <div className="button-row">
          <button type="button" className="button secondary" onClick={download}>Download my data</button>
          <button type="button" className="button secondary" onClick={() => { setAsking(true); setMessage(""); }}>Clear my data</button>
        </div>
      )}
      <p role="status">{message}</p>
    </>
  );
}
