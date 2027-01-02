"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount } from "@/lib/account";
import { useAdmin } from "@/lib/admin";
import { Exchange } from "./Exchange";
import { Activity, Home, Reports } from "./Home";
import { MemberPage, Members, Team, TrailPage } from "./Members";
import { adminLink, Load, Role, Say } from "./parts";
import { Photos } from "./Photos";
import { PlacePage, Places } from "./Places";
import { Review } from "./Review";
import { SecondStep } from "./SecondStep";

const VIEWS = [
  { view: "home", label: "Overview", leaders: true },
  { view: "reports", label: "Reports", leaders: true },
  { view: "review", label: "Review", leaders: true },
  { view: "places", label: "Places", leaders: true },
  { view: "photos", label: "Photos" },
  { view: "members", label: "Members" },
  { view: "team", label: "Team" },
  { view: "exchange", label: "Queer Era" },
  { view: "activity", label: "Activity log" },
];
/** A page that opens from one of the lists keeps that list marked. */
const UNDER: Record<string, string> = { place: "places", member: "members", trail: "members" };

interface Me { role: "admin" | "leader"; second_step: boolean }

export function Admin() {
  const account = useAccount();
  if (account.status === "loading") return <div className="page"><h1>Admin</h1><p role="status">Loading…</p></div>;
  if (account.status === "out") {
    return (
      <div className="page">
        <h1>Admin</h1>
        <p>This part is for Queer Era’s team and local leaders. Sign in to continue.</p>
        <Link href="/sign-in?next=/admin" className="button">Sign in</Link>
      </div>
    );
  }
  return <Door />;
}

function Door() {
  const me = useAdmin<Me | null>("admin_me");
  const { data, reload } = me;
  if (data === undefined) return <div className="page"><h1>Admin</h1><Load from={me}>{() => null}</Load></div>;
  if (!data) {
    return (
      <div className="page">
        <h1>This part is for the team</h1>
        <p>Your account isn’t on Place Compass’s team. You can help by answering questions about places you know.</p>
        <Link href="/" className="button">Find a place</Link>
      </div>
    );
  }
  if (data.second_step) return <SecondStep done={reload} />;
  return <Shell role={data.role} />;
}

function Shell({ role }: { role: Me["role"] }) {
  const query = useSearchParams();
  const asked = query.get("view") ?? "home";
  const id = query.get("id") ?? "";
  const views = VIEWS.filter((v) => role === "admin" || v.leaders);
  const here = UNDER[asked] ?? asked;
  const view = views.some((v) => v.view === here) ? asked : "home";
  const [message, setMessage] = useState("");
  const status = useRef<HTMLParagraphElement>(null);
  const say = useCallback((text: string) => {
    setMessage(text);
    if (text) requestAnimationFrame(() => status.current?.focus({ preventScroll: true }));
  }, []);
  // What was said belongs to the page it was said on.
  const address = query.toString();
  useEffect(() => setMessage(""), [address]);
  return (
    <Role.Provider value={role}>
      <Say.Provider value={say}>
        <div className="admin">
          <nav className="admin-nav" aria-label="Admin">
            <ul className="plain">
              {views.map((v) => <li key={v.view}><Link href={v.view === "home" ? "/admin" : adminLink(v.view)} aria-current={v.view === (UNDER[view] ?? view) ? "page" : undefined}>{v.label}</Link></li>)}
            </ul>
          </nav>
          <div className="page admin-page">
            <p ref={status} role="status" tabIndex={-1} className="said" data-empty={!message || undefined}>{message}</p>
            {view === "home" && <Home />}
            {view === "reports" && <Reports />}
            {view === "review" && <Review />}
            {view === "places" && <Places />}
            {view === "place" && <PlacePage key={id} id={id} />}
            {view === "photos" && <Photos />}
            {view === "members" && <Members />}
            {view === "member" && <MemberPage key={id} id={id} />}
            {view === "trail" && <TrailPage key={id} id={id} />}
            {view === "team" && <Team />}
            {view === "exchange" && <Exchange />}
            {view === "activity" && <Activity />}
          </div>
        </div>
      </Say.Provider>
    </Role.Provider>
  );
}
