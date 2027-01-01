"use client";

// Small building blocks of both apps.
import { useState, type ReactNode } from "react";
import { photoUrl } from "@/lib/data";

export const Title = ({ children }: { children: ReactNode }) => <h1 className="ca-h1">{children}</h1>;

export const Stepper = ({ value, label, less, more, min = -Infinity, max = Infinity }: { value: number; label: ReactNode; less: () => void; more: () => void; min?: number; max?: number }) => (
  <div className="ca-step"><button type="button" onClick={less} disabled={value <= min} aria-label="−1">−</button><b aria-live="polite">{label}</b><button type="button" onClick={more} disabled={value >= max} aria-label="+1">+</button></div>
);

/** A photo by its reference (an uploaded one, a link or a sample), cropped to the box its class gives it. */
export function Photo({ id, size = 200, tall, alt = "", className = "" }: { id: string | null | undefined; size?: number; tall?: boolean; alt?: string; className?: string }) {
  const [bad, setBad] = useState(false);
  return <span className={`ca-pic ${className}`}>{id && !bad ? <img src={photoUrl(id, size, Math.round(size * (tall ? 1.15 : 1)))} alt={alt} loading="lazy" decoding="async" onError={() => setBad(true)} /> : <i>🎂</i>}</span>;
}
