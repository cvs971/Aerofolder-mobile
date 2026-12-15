import { Redirect } from "expo-router";

/** Page de retour de connexion à Google Drive / OneDrive : ne sert que dans la version web. */
export default function CloudLoginReturn() {
  return <Redirect href="/" />;
}
