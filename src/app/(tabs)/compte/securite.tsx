import { Redirect } from "expo-router";

/** Code et Face ID : réglage de la version web seulement (voir securite.web.tsx). */
export default function SecurityScreen() {
  return <Redirect href="/compte" />;
}
