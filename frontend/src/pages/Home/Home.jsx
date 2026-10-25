import { Helmet } from "react-helmet-async";
import Hero from "../../sections/Hero";
import Categories from "../../sections/Categories";
import SafetyBanner from "../../sections/SafetyBanner";
import WhyChooseUs from "../../sections/WhyChooseUs";
import HowItWorks from "../../sections/HowItWorks";
import FAQ from "../../sections/FAQ";

/**
 * Desktop home is an information page. The booking, worker-search, sign-in and
 * partner sign-up sections are not shown here (the phone app keeps them).
 */
function Home() {
  return (
    <>
      <Helmet>
        <title>KaamSetu — Har Kaam Ke Liye, Sahi Insaan Se Jude</title>
        <meta
          name="description"
          content="Learn how KaamSetu connects you with approved electricians, plumbers, painters, carpenters and more. Pay only after the job is complete."
        />
        <link rel="canonical" href="https://www.kaamsetu.in/" />
      </Helmet>

      <Hero />
      <Categories />
      <HowItWorks />
      <SafetyBanner />
      <WhyChooseUs />
      <FAQ />
    </>
  );
}

export default Home;
