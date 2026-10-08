import { useShowWorkerPromos } from "../../hooks/useShowWorkerPromos";
import { Helmet } from "react-helmet-async";
import Hero from "../../sections/Hero";
import Categories from "../../sections/Categories";
import Statistics from "../../sections/Statistics";
import SafetyBanner from "../../sections/SafetyBanner";
import WhyChooseUs from "../../sections/WhyChooseUs";
import HowItWorks from "../../sections/HowItWorks";
import FeaturedWorkers from "../../sections/FeaturedWorkers";
import EmergencyBooking from "../../sections/EmergencyBooking";
import Testimonials from "../../sections/Testimonials";
import BecomePartner from "../../sections/BecomePartner";
import CitiesWeServe from "../../sections/CitiesWeServe";
import FAQ from "../../sections/FAQ";

function Home() {
  const showWorkerPromos = useShowWorkerPromos();
  return (
    <>
      <Helmet>
        <title>KaamSetu — Har Kaam Ke Liye, Sahi Insaan Se Jude</title>
        <meta
          name="description"
          content="Hire verified, background-checked electricians, plumbers, painters, carpenters and more across 120+ Indian cities. Transparent pricing, service warranty, 30-minute emergency booking."
        />
        <link rel="canonical" href="https://www.kaamsetu.in/" />
      </Helmet>

      <Hero />
      <Categories />
      <Statistics />
      <HowItWorks />
      <SafetyBanner />
      <WhyChooseUs />
      <FeaturedWorkers />
      <EmergencyBooking />
      <Testimonials />
      {showWorkerPromos && <BecomePartner />}
      <CitiesWeServe />
      <FAQ />
    </>
  );
}

export default Home;
