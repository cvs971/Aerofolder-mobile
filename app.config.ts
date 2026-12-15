import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Complète app.json selon la version construite (variable APP_VARIANT, fixée dans eas.json) :
 * la version de développement a son propre identifiant et son propre nom, pour s'installer
 * à côté de la version publiée sans la remplacer. L'identifiant définitif reste à choisir.
 */
const IS_DEV = process.env.APP_VARIANT === "development";
/** Programme Windows (dossier desktop/) : la version web, en une seule page servie par le programme. */
const IS_DESKTOP = process.env.AEROFOLDER_DESKTOP === "1";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: IS_DEV ? "AeroFolder (dev)" : config.name!,
  slug: config.slug!,
  scheme: IS_DEV ? "aerofolder-dev" : config.scheme,
  ios: { ...config.ios, bundleIdentifier: IS_DEV ? "com.aerofolder.mobile.dev" : config.ios?.bundleIdentifier },
  android: { ...config.android, package: IS_DEV ? "com.aerofolder.mobile.dev" : config.android?.package },
  web: IS_DESKTOP ? { ...config.web, output: "single" } : config.web,
});
