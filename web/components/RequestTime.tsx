import { Suspense } from "react";
import { connection } from "next/server";

async function Marker() {
  await connection();
  return null;
}

/** Draws nothing. It tells Next that a route whose metadata depends on its address (a link card
 *  drawn for that player or that group, `opengraph-image.tsx`) is meant to be worked out for
 *  each request, which Next otherwise reports as a mistake on a page it could prepare ahead. */
export function RequestTime() {
  return (
    <Suspense>
      <Marker />
    </Suspense>
  );
}
