import { Helmet } from "react-helmet-async";
import Hero from "../../sections/Hero";
import Categories from "../../sections/Categories";
import Statistics from "../../sections/Statistics";
import WhyChooseUs from "../../sections/WhyChooseUs";
import HowItWorks from "../../sections/HowItWorks";
import FeaturedWorkers from "../../sections/FeaturedWorkers";
import EmergencyBooking from "../../sections/EmergencyBooking";
import AIFeatures from "../../sections/AIFeatures";
import Testimonials from "../../sections/Testimonials";
import DownloadApp from "../../sections/DownloadApp";
import BecomePartner from "../../sections/BecomePartner";
import CitiesWeServe from "../../sections/CitiesWeServe";
import FAQ from "../../sections/FAQ";

function Home() {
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
      <WhyChooseUs />
      <HowItWorks />
      <FeaturedWorkers />
      <EmergencyBooking />
      <AIFeatures />
      <Testimonials />
      <DownloadApp />
      <BecomePartner />
      <CitiesWeServe />
      <FAQ />
    </>
  );
}

export default Home;
