import { router } from "expo-router";
import { useState } from "react";

import { FormScreen, FormSection, TextField } from "@/components/form";
import { useT } from "@/lib/i18n/locale";
import { readProfile, saveProfile } from "@/lib/profile";

export default function ProfileScreen() {
  const t = useT();
  const [values, setValues] = useState(readProfile);

  function save() {
    saveProfile(values);
    router.back();
  }

  return (
    <FormScreen title={t("Profil")} onSave={save} saveBelow>
      <FormSection>
        <TextField label={t("Prénom")} value={values.first_name} onChange={(first_name) => setValues((v) => ({ ...v, first_name }))} autoComplete="given-name" />
        <TextField label={t("Nom")} value={values.last_name} onChange={(last_name) => setValues((v) => ({ ...v, last_name }))} autoComplete="family-name" />
      </FormSection>
    </FormScreen>
  );
}
