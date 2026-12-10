import { NavLink, Outlet } from "react-router-dom";

const LINKS = [
  { to: "/admin/movies", label: "Movies" },
  { to: "/admin/cinemas", label: "Cinemas" },
  { to: "/admin/halls", label: "Halls & seats" },
  { to: "/admin/showtimes", label: "Showtimes" },
  { to: "/admin/users", label: "Users" },
  { to: "/admin/analytics", label: "Analytics" },
];

// Sidebar + the page for the current /admin/... URL (rendered at <Outlet />).
// Access control is NOT done here: App.tsx wraps this in <ProtectedRoute roles={["admin"]}>,
// and the real protection is on the backend anyway.
export default function AdminLayout() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 md:flex-row">
      <aside className="md:w-48 md:shrink-0">
        <h1 className="mb-3 text-lg font-bold">Admin</h1>
        <nav className="flex flex-wrap gap-2 md:flex-col md:flex-nowrap">
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              // NavLink gives us `isActive`, so the current section is highlighted.
              // It also stays active on nested URLs such as /admin/movies/new.
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm transition ${isActive ? "bg-[#F5C518] font-semibold text-[#0B0B0D]" : "text-zinc-300 hover:bg-white/[0.06] hover:text-white"}`
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  );
}
