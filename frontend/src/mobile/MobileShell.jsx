import BottomNav from "./BottomNav";

/**
 * Frame for every mobile screen. Full-height on a phone; on a tablet or
 * desktop preview it sits in a phone-width column so the layout stays intact.
 *
 * `nav` controls the bottom tab bar (Home / Bookings / Wallet). Full-screen
 * flows like splash, login and booking turn it off.
 */
function MobileShell({ children, nav = false, className = "" }) {
  return (
    <div className="min-h-[100dvh] bg-slate-100">
      <div
        className={`relative mx-auto flex min-h-[100dvh] w-full max-w-[430px] flex-col bg-slate-50 ${
          nav ? "pb-[calc(4.5rem+env(safe-area-inset-bottom))]" : ""
        } ${className}`}
      >
        {children}
      </div>
      {nav && <BottomNav />}
    </div>
  );
}

export default MobileShell;
