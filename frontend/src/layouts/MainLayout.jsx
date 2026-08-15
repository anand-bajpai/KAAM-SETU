import { Outlet } from "react-router-dom";
import Navbar from "../components/Navbar/Navbar";
import Footer from "../components/Footer/Footer";
import EmailVerificationBanner from "../components/auth/EmailVerificationBanner";

function MainLayout() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden">
      <EmailVerificationBanner />
      <Navbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

export default MainLayout;
