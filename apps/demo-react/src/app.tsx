import { BeltHost } from "./belt-host";

export function App() {
  return (
    <>
      <a className="skip-link" href="#belt-root">
        Skip to content
      </a>
      {/* The Astryx header goes here (step 3c-2), once the Astryx CLI has been run on your machine. */}
      <BeltHost />
    </>
  );
}
