import { Link } from "react-router-dom";
import { FiZap, FiGrid, FiArrowRight } from "react-icons/fi";
import { FaHammer, FaPaintRoller } from "react-icons/fa";
import { GiBrickWall } from "react-icons/gi";
import { MdPlumbing, MdAcUnit, MdVideocam, MdChair, MdPestControl } from "react-icons/md";
import Container from "../components/common/Container";

const SERVICES = [
  { name: "Electrician", icon: FiZap, color: "text-blue-600", bg: "bg-blue-50", q: "Electrician" },
  { name: "Plumber", icon: MdPlumbing, color: "text-sky-700", bg: "bg-sky-50", q: "Plumber" },
  { name: "Carpenter", icon: FaHammer, color: "text-amber-800", bg: "bg-amber-50", q: "Carpenter" },
  { name: "Painter", icon: FaPaintRoller, color: "text-orange-500", bg: "bg-orange-50", q: "Painter" },
  { name: "AC Repair", icon: MdAcUnit, color: "text-teal-700", bg: "bg-teal-50", q: "AC Repair" },
  { name: "CCTV Installation", icon: MdVideocam, color: "text-violet-700", bg: "bg-violet-50", q: "CCTV" },
  { name: "Mason", icon: GiBrickWall, color: "text-orange-600", bg: "bg-orange-50", q: "Mason" },
  { name: "Interior Design", icon: MdChair, color: "text-emerald-600", bg: "bg-emerald-50", q: "Interior" },
  { name: "Pest Control", icon: MdPestControl, color: "text-lime-600", bg: "bg-lime-50", q: "Pest Control" },
  { name: "More Services", icon: FiGrid, color: "text-navy-700", bg: "bg-navy-50", to: "/services" },
];

function Categories() {
  return (
    <section id="categories" className="pb-8 pt-10 sm:pt-12">
      <Container>
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-semibold text-navy-800 sm:text-xl">
            Popular Services
          </h2>
          <Link
            to="/services"
            className="inline-flex items-center gap-1 text-sm font-medium text-orange-500 hover:text-orange-600"
          >
            View All Services <FiArrowRight aria-hidden="true" />
          </Link>
        </div>

        <ul className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-10">
          {SERVICES.map(({ name, icon: Icon, color, bg, q, to }) => (
            <li key={name}>
              <Link
                to={to || `/workers/search?q=${encodeURIComponent(q)}`}
                className="group flex h-full flex-col items-center gap-2 rounded-xl border border-navy-100 bg-white px-2 py-4 text-center shadow-soft transition hover:-translate-y-1 hover:border-orange-200 hover:shadow-card"
              >
                <span className={`flex h-12 w-12 items-center justify-center rounded-full text-2xl ${bg} ${color}`}>
                  <Icon aria-hidden="true" />
                </span>
                <span className="text-xs font-medium leading-tight text-navy-700">{name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

export default Categories;
