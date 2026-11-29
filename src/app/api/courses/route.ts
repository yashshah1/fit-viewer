import { courseLibraryListings } from "@/lib/course/courseLibrary";

/** The course library is committed with the app, so this is prerendered at build time. */
export function GET() {
  return Response.json(courseLibraryListings());
}
