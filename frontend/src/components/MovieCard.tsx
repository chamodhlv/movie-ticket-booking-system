import { Link } from "react-router-dom";
import type { Movie } from "../types/catalog";

// `search` is the current filter query string. Passing it on means the movie page
// opens with the SAME city/date/language/format the user was browsing with.
export default function MovieCard({
  movie,
  search,
}: {
  movie: Movie;
  search: string;
}) {
  return (
    <Link
      to={{ pathname: `/movies/${movie._id}`, search: search && `?${search}` }}
      className="group block overflow-hidden rounded-xl border border-white/[0.07] bg-[#121216] transition hover:-translate-y-1 hover:border-[#F5C518]/60 hover:ring-1 hover:ring-[#F5C518]/40"
    >
      {movie.posterUrl ? (
        <img
          src={movie.posterUrl}
          alt={movie.title}
          loading="lazy"
          className="aspect-[2/3] w-full bg-[#1A1A20] object-cover"
        />
      ) : (
        <div className="flex aspect-[2/3] w-full items-center justify-center bg-[#1A1A20] text-4xl">
          🎬
        </div>
      )}
      <div className="space-y-1 p-3.5">
        <h3 className="truncate font-semibold text-[#E4E4E7] transition-colors group-hover:text-[#F5C518]">
          {movie.title}
        </h3>
        <p className="truncate text-xs text-zinc-400">
          {movie.genres.join(" · ")}
        </p>
        <p className="text-xs text-zinc-500">
          {movie.durationMinutes} min · {movie.certificate}
        </p>
      </div>
    </Link>
  );
}
