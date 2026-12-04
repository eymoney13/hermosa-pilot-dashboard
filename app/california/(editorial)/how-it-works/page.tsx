import HowItWorks from "@/app/sandbox/(editorial)/how-it-works/HowItWorks";
import ForecastComparison from "@/components/sandbox/ForecastComparison";

export const metadata = {title: "How Neptune Works · Neptune", alternates: {canonical: "https://dashboard.projectneptune.co/california/how-it-works"}};

// Same page as /sandbox, plus the forecast-vs-traditional comparison, which
// moved here from the homepage.
export default function CaliforniaHowItWorksPage() {
  return <HowItWorks afterIntro={<div id="behind-the-forecast"><ForecastComparison /></div>} />;
}
