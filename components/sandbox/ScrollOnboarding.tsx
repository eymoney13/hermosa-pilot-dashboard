"use client";

import { useState } from "react";
import { ArrowDown, ArrowRight } from "lucide-react";
import s from "./ScrollOnboarding.module.css";

// The four bands of the Neptune Index (1–10), as on the beach page.
const readings = [
  { label: "Good · 1–3", color: "#426c39", background: "#edf4e7", title: "A lower predicted bacteria risk.", text: "The model detects conditions linked to lower bacteria risk and predicts a low chance of exceeding water-quality standards. Check your beach’s details and official advisories before heading in." },
  { label: "Moderate · 4–5", color: "#806316", background: "#f8f0d7", title: "A reason to use caution.", text: "The model detects conditions linked to elevated bacteria risk and predicts a 40–59% chance of exceeding water-quality standards. Use caution and check official advisories before heading in." },
  { label: "Sensitive · 6–7", color: "#8f4a0a", background: "#fcebd8", title: "Unhealthy for sensitive groups.", text: "The model predicts a 60–79% chance of exceeding water-quality standards. Children, older adults and anyone with a weakened immune system or open cuts should stay out. Check official advisories." },
  { label: "Unhealthy · 8–10", color: "#a63d36", background: "#fbece7", title: "Reconsider getting in the water.", text: "The model predicts an 80% or greater chance of exceeding water-quality standards. Check official advisories and consider another beach or another day." },
];

export default function ScrollOnboarding() {
  const [selected, setSelected] = useState(0);
  const reading = readings[selected];
  return <section id="read-the-water" className={s.guide} aria-labelledby="water-guide-title">
    <div className={s.introduction}>
      <h2 id="water-guide-title">Water Quality is Invisible</h2>
      <p>You can’t see bacteria. Project Neptune has a unique method that fuses oceanic and atmospheric variables to produce daily predictions for bacterial risk in the ocean.</p>
      <a href="#behind-the-forecast">How does the forecast work? <ArrowDown size={15} aria-hidden="true" /></a>
    </div>
    <div className={s.explorer}>
      <p className={s.kicker}>THE NEPTUNE INDEX</p>
      <p className={s.try}>Tap a color to learn what it means.</p>
      <div className={s.choices} role="group" aria-label="Explore risk categories">{readings.map((item, index) => <button key={item.label} aria-pressed={selected === index} onClick={() => setSelected(index)} style={{ color: item.color, background: selected === index ? item.background : undefined }}><i style={{ background: item.color }} />{item.label}</button>)}</div>
      <div className={s.reading} aria-live="polite" style={{ background: reading.background, color: reading.color }}><h3>{reading.title}</h3><p>{reading.text}</p></div>
      <p className={s.note}>A forecast is an estimate, not a current lab result or a guarantee of safe swimming.</p>
    </div>
    <a className={s.next} href="#sandbox-pro"><span><strong>Today’s a start. What about your next beach day?</strong></span><ArrowRight size={22} aria-hidden="true" /></a>
  </section>;
}
