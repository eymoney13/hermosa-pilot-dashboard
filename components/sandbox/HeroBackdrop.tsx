"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import s from "./HeroBackdrop.module.css";

// Photos sit in public/home-hero, resized from the originals to 2400px on the
// long side; next/image serves each screen a smaller copy.
const PHOTOS = [
  { src: "/home-hero/hermosa-pier.jpg", alt: "Hermosa Beach pier" },
  { src: "/home-hero/manhattan-beach-pier.jpg", alt: "Manhattan Beach pier" },
  { src: "/home-hero/laguna-beach.jpg", alt: "Laguna Beach" },
  { src: "/home-hero/santa-barbara.jpg", alt: "A beach in Santa Barbara" },
  { src: "/home-hero/san-francisco.jpg", alt: "A beach in San Francisco" },
];

const INTERVAL_MS = 20_000;

/**
 * The homepage hero's background: every photo stacked in the same spot, one
 * visible at a time, cross-fading to the next every 20 seconds, under a navy
 * wash that keeps the white headline and search readable.
 *
 * The first photo is preloaded and the rest are only added to the page once
 * it has loaded, so they never compete with it. Decorative: hidden from
 * screen readers.
 */
export default function HeroBackdrop() {
  const [current, setCurrent] = useState(0);
  const [restReady, setRestReady] = useState(false);

  useEffect(() => {
    if (!restReady) return;
    // Readers who ask for less motion keep the first photo.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setCurrent((i) => (i + 1) % PHOTOS.length), INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [restReady]);

  const shown = restReady ? PHOTOS : PHOTOS.slice(0, 1);

  return (
    <div className={s.root} aria-hidden="true">
      {shown.map((photo, i) => (
        <Image
          key={photo.src}
          src={photo.src}
          alt=""
          fill
          sizes="100vw"
          preload={i === 0}
          className={`${s.photo} ${i === current ? s.visible : ""}`}
          onLoad={i === 0 ? () => setRestReady(true) : undefined}
        />
      ))}
      <div className={s.wash} />
    </div>
  );
}
