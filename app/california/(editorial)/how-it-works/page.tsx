import HowItWorks from "@/app/sandbox/(editorial)/how-it-works/HowItWorks";

export const metadata = {title: "How Neptune Works · Neptune", alternates: {canonical: "https://dashboard.projectneptune.co/california/how-it-works"}};

// Same page as /sandbox. Its lab-testing vs Neptune section carries the
// #behind-the-forecast anchor the old forecast comparison used.
export default function CaliforniaHowItWorksPage() {
  return <HowItWorks />;
}
