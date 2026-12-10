import { Outlet } from "react-router-dom";
import Navbar from "./Navbar";

// Every page inside this layout gets the navbar. <Outlet /> is where the
// matched child page (Home, Login, ...) is rendered.
export default function Layout() {
  return (
    <div className="flex min-h-screen flex-col bg-[#0B0B0D] text-[#E4E4E7]">
      <Navbar />
      <div className="flex-1">
        <Outlet />
      </div>
      <footer className="mt-16 border-t border-white/[0.06] bg-[#0B0B0D]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-xs text-zinc-500">
          <span>CineBook · Cinema Seat Reservations</span>
          <span className="font-mono text-zinc-500">Cinema Noir</span>
        </div>
      </footer>
    </div>
  );
}
