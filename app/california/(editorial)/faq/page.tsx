import { ChevronDown } from "lucide-react";
import s from "@/components/sandbox/SandboxEditorial.module.css";
import { FAQ } from "@/lib/faq";

export const metadata = {title: "FAQ · Neptune", alternates: {canonical: "https://dashboard.projectneptune.co/california/faq"}};

// The FAQ from the menu, in the same shell as the other About Neptune pages.
// Each question is a native <details> drop-down: no client JavaScript, and a
// link to #<id> opens its answer.
export default function CaliforniaFaqPage() {
  return <>
    {/* Just the questions on screen; the heading is for screen readers. */}
    <h1 className={s.srOnly}>Frequently asked questions</h1>
    <div className={s.faqList}>
      {FAQ.map((item) => <details key={item.id} id={item.id} className={s.faqItem}>
        <summary>{item.question}<ChevronDown size={20} aria-hidden="true" /></summary>
        <div className={s.faqAnswer}>{item.answer.map((para, j) => <p key={j}>{para}</p>)}</div>
      </details>)}
    </div>
  </>;
}
