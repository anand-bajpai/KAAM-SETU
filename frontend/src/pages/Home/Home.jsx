import { useShowWorkerPromos } from "../../hooks/useShowWorkerPromos";
import { Helmet } from "react-helmet-async";
import Hero from "../../sections/Hero";
import Categories from "../../sections/Categories";
import SafetyBanner from "../../sections/SafetyBanner";
import WhyChooseUs from "../../sections/WhyChooseUs";
import HowItWorks from "../../sections/HowItWorks";
import FeaturedWorkers from "../../sections/FeaturedWorkers";
import EmergencyBooking from "../../sections/EmergencyBooking";
import BecomePartner from "../../sections/BecomePartner";
import FAQ from "../../sections/FAQ";

function Home() {
  const showWorkerPromos = useShowWorkerPromos();
  return (
    <>
      <Helmet>
        <title>KaamSetu — Har Kaam Ke Liye, Sahi Insaan Se Jude</title>
        <meta
          name="description"
          content="Book approved electricians, plumbers, painters, carpenters and more. Pay only after the job is complete."
        />
        <link rel="canonical" href="https://www.kaamsetu.in/" />
      </Helmet>

      <Hero />
      <Categories />
      <HowItWorks />
      <SafetyBanner />
      <WhyChooseUs />
      <FeaturedWorkers />
      <EmergencyBooking />
      {showWorkerPromos && <BecomePartner />}
      <FAQ />
    </>
  );
}

export default Home;
