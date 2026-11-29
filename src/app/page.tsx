import { Suspense } from "react";
import { RaceViewer } from "@/components/RaceViewer";
import { ChoicesPlaceholder } from "@/components/StartChooser";
import { StartScreen } from "@/components/StartScreen";

export default function Home() {
  return (
    // The viewer reads the query string, which a prerendered page only knows in the browser.
    <Suspense
      fallback={
        <StartScreen>
          <ChoicesPlaceholder />
        </StartScreen>
      }
    >
      <RaceViewer />
    </Suspense>
  );
}
