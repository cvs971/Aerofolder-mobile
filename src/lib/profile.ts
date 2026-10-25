import Storage from "expo-sqlite/kv-store";
import { useEffect, useState } from "react";

/** Profil local (prénom, nom) : sert à l'accueil et au récapitulatif PDF. Reste sur le téléphone. */
export type Profile = { first_name: string; last_name: string };

const KEY = "profil";
const EMPTY: Profile = { first_name: "", last_name: "" };
const listeners = new Set<() => void>();

export function readProfile(): Profile {
  try {
    const raw = Storage.getItemSync(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<Profile>) : {};
    return { first_name: typeof v.first_name === "string" ? v.first_name : "", last_name: typeof v.last_name === "string" ? v.last_name : "" };
  } catch {
    return EMPTY;
  }
}

export function saveProfile(p: Profile): void {
  Storage.setItemSync(KEY, JSON.stringify({ first_name: p.first_name.trim().slice(0, 60), last_name: p.last_name.trim().slice(0, 60) }));
  for (const l of listeners) l();
}

export function useProfile(): Profile {
  const [profile, setProfile] = useState(readProfile);
  useEffect(() => {
    const l = () => setProfile(readProfile());
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return profile;
}

export function fullName(p: Profile): string {
  return [p.first_name, p.last_name].filter(Boolean).join(" ");
}
