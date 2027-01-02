"use client";

import { useCallback, useEffect, useState } from "react";
import { asMember, useAccount } from "./account";

export interface Points {
  points: number;
  /** Not counted yet: someone has to confirm an answer first, or two weeks have to pass. */
  waiting: number;
  /** Answers that are verified. */
  confirmed: number;
  asked: { at: string; decided: boolean; accepted: boolean | null } | null;
  leads: { area: string; ends_on: string } | null;
}

/** What makes someone ready to be a local leader. The same numbers are in the database's admin_team. */
export const READY = { points: 200, confirmed: 20 };

/** This person's points, or nothing while they load, can't be loaded or nobody is signed in. */
export function usePoints(): { points?: Points; reload: () => void } {
  const { status, email } = useAccount();
  const [found, setFound] = useState<{ email?: string; points: Points }>();
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (status !== "in") return;
    let gone = false;
    asMember("my_points", {}).then((points) => { if (!gone && points) setFound({ email, points: points as Points }); }, () => {});
    return () => { gone = true; };
  }, [status, email, round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  return { points: status === "in" && found?.email === email ? found?.points : undefined, reload };
}
