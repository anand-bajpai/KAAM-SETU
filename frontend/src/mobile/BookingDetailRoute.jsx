import { lazy } from "react";
import { useAuth } from "../context/AuthContext";
import useIsMobile from "../hooks/useIsMobile";
import MobileBookingDetail from "./MobileBookingDetail";
const BookingDetails = lazy(() => import("../pages/Bookings/BookingDetails"));

/**
 * /bookings/:bookingId. Customers on a phone get the mobile screen. Everyone
 * else (desktop, or a worker on any device) keeps the existing page.
 */
function BookingDetailRoute() {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  if (isMobile && user?.role === "user") return <MobileBookingDetail />;
  return <BookingDetails />;
}

export default BookingDetailRoute;
