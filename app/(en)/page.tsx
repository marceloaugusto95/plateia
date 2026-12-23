import { Home, homeMetadata } from "@/components/home";

export const metadata = homeMetadata("en");

export default function EnglishHome() {
  return <Home lang="en" />;
}
