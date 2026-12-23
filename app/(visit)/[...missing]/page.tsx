import { notFound } from "next/navigation";

/** Any address that no other page answers. It gives the 404 page the language of the visitor. */
export default function AnythingElse() {
  notFound();
}
