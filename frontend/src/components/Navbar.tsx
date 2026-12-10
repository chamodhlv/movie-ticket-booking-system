import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/auth-context";

export default function Navbar() {
  const { user, isLoading, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate("/");
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `transition-colors ${isActive ? "font-medium text-white" : "text-zinc-400 hover:text-[#E4E4E7]"}`;

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0B0B0D]/90 backdrop-blur-md">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#E4E4E7] transition hover:opacity-90"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F5C518] text-[#0B0B0D]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M7 4v16M17 4v16M3 8h4M3 16h4M17 8h4M17 16h4" />
            </svg>
          </span>
          <span>CineBook</span>
        </Link>

        <div className="flex items-center gap-5 text-sm">
          {/* Show nothing while we still don't know, to avoid flashing "Login" for a logged-in user */}
          {!isLoading && !user && (
            <>
              <Link
                to="/login"
                className="text-zinc-300 transition-colors hover:text-[#F5C518]"
              >
                Login
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-[#F5C518] px-3.5 py-1.5 font-semibold text-[#0B0B0D] transition hover:bg-[#E0B20F]"
              >
                Sign up
              </Link>
            </>
          )}

          {user && (
            <>
              {(user.role === "staff" || user.role === "admin") && (
                <NavLink to="/staff/scan" className={navLinkClass}>
                  Scan tickets
                </NavLink>
              )}
              {user.role === "admin" && (
                <NavLink to="/admin" className={navLinkClass}>
                  Admin
                </NavLink>
              )}
              <NavLink to="/account" className={navLinkClass}>
                My bookings
              </NavLink>
              <span className="hidden h-4 w-px bg-white/10 sm:inline-block" />
              <span className="hidden text-zinc-400 sm:inline">
                {user.name}
              </span>
              <button
                onClick={handleLogout}
                className="text-zinc-400 transition-colors hover:text-red-400"
              >
                Logout
              </button>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
