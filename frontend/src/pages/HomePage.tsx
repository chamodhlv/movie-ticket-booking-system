import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchMovies } from "../api/catalog";
import { useBrowseFilters } from "../hooks/useBrowseFilters";
import FilterBar from "../components/FilterBar";
import MovieCard from "../components/MovieCard";
import heroBg from "../assets/hero-bg.jpg";

export default function HomePage() {
  const { filters, page, search, setPage, clearFilters } = useBrowseFilters();

  const { data, isLoading, isError, isFetching } = useQuery({
    // Everything the request depends on goes in the key. When the filters or page
    // change, React Query sees a NEW key and fetches again automatically.
    queryKey: ["movies", filters, page],
    queryFn: () => fetchMovies(filters, page),
    // Keep showing the previous results while the new ones load, so the grid
    // doesn't flash empty every time you click a filter.
    placeholderData: keepPreviousData,
  });

  function goToPage(p: number) {
    setPage(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div>
      {/* Cinema Noir Hero Banner */}
      <section className="relative overflow-hidden border-b border-white/[0.08] bg-[#0B0B0D]">
        <img
          src={heroBg}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-45"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0B0B0D] via-[#0B0B0D]/80 to-[#0B0B0D]/35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0B0B0D] via-transparent to-[#0B0B0D]/60"
        />

        <div className="relative mx-auto max-w-6xl px-4 py-12 sm:py-16">
          <span className="inline-flex items-center gap-1.5 rounded bg-[#F5C518] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#0B0B0D]">
            ★ CineBook Box Office
          </span>
          <h1 className="mt-4 text-3xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl">
            Pick your film.
            <br />
            Claim your seat.
          </h1>
          <p className="mt-3 max-w-md text-sm text-zinc-400 sm:text-base">
            Browse curated IMDb-rated screenings across IMAX, Dolby Atmos, and
            standard halls with instant seat selection.
          </p>
        </div>
      </section>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-2xl font-bold tracking-tight text-[#E4E4E7]">
            Now showing
          </h2>
          {data && (
            <span className="font-mono text-xs text-zinc-400">
              {data.total} {data.total === 1 ? "title" : "titles"} available
            </span>
          )}
        </div>

        <FilterBar />

        {isLoading && <p className="text-zinc-400">Loading movies…</p>}
        {isError && (
          <p className="rounded-xl border border-red-800/60 bg-red-950/60 px-4 py-3 text-sm text-red-300">
            Couldn't load movies. Please try again.
          </p>
        )}

        {data && data.items.length === 0 && (
          <div className="rounded-2xl border border-white/[0.08] bg-[#121216] p-8 text-center">
            <p className="mb-3 text-zinc-300">No movies match these filters.</p>
            <button
              onClick={clearFilters}
              className="text-sm font-medium text-[#F5C518] hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}

        {data && data.items.length > 0 && (
          <>
            {/* Fade the grid slightly while a refetch is in flight */}
            <div
              className={`grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 ${isFetching ? "opacity-60" : ""}`}
            >
              {data.items.map((m) => (
                <MovieCard key={m._id} movie={m} search={search} />
              ))}
            </div>

            {data.pages > 1 && (
              <div className="flex items-center justify-center gap-4 pt-2">
                <button
                  disabled={page <= 1}
                  onClick={() => goToPage(page - 1)}
                  className="rounded-lg border border-white/10 bg-[#1A1A20] px-4 py-2 text-sm text-[#E4E4E7] transition hover:bg-white/10 disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="font-mono text-xs text-zinc-400">
                  Page {page} of {data.pages}
                </span>
                <button
                  disabled={page >= data.pages}
                  onClick={() => goToPage(page + 1)}
                  className="rounded-lg border border-white/10 bg-[#1A1A20] px-4 py-2 text-sm text-[#E4E4E7] transition hover:bg-white/10 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
